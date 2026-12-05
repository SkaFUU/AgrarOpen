// A19 (2): QR-Code lesen mit zxing-wasm statt Google ML Kit
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { leserVorbereiten, qrAusBild, kameraProblem, KAMERA_TEXT, type Bild } from './qrLesen';
import { pairLink, qrRows, readPair } from './sync/pair';

const ROOT = resolve(__dirname, '../../..');
const PIN = 'Q'.repeat(40) + '-_9';
const LINK = pairLink('https://192.168.1.20:8443', 'K7QM-4TXA', PIN);

/** QR-Code als Bild: punkt = Bildpunkte je Modul, hell/dunkel = Grauwerte, rauschen = ± zufällig, rand = Module Ruhezone */
function bild(text: string, o: { punkt?: number; hell?: number; dunkel?: number; rauschen?: number; rand?: number; groesse?: number } = {}): Bild {
  const rows = qrRows(text), n = rows.length, p = o.punkt ?? 6, q = o.rand ?? 4;
  const seite = o.groesse ?? (n + 2 * q) * p, ab = Math.floor((seite - n * p) / 2);
  const data = new Uint8ClampedArray(seite * seite * 4);
  let z = 12345; const zufall = () => (z = (z * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < seite; y++) for (let x = 0; x < seite; x++) {
    const mx = Math.floor((x - ab) / p), my = Math.floor((y - ab) / p);
    const dunkelHier = mx >= 0 && my >= 0 && mx < n && my < n && rows[my][mx] === '1';
    const v = (dunkelHier ? o.dunkel ?? 0 : o.hell ?? 255) + ((o.rauschen ?? 0) ? (zufall() * 2 - 1) * o.rauschen! : 0);
    const i = (y * seite + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: seite, height: seite, data };
}

beforeAll(() => {
  leserVorbereiten({ wasmBinary: readFileSync(resolve(ROOT, 'app/node_modules/zxing-wasm/dist/reader/zxing_reader.wasm')) });
});

describe('A19: QR-Code lesen (zxing-wasm)', () => {
  it('liest den Einladungs-Link, Adresse, Code und Fingerabdruck kommen heil an', async () => {
    const t = await qrAusBild(bild(LINK));
    expect(t).toBe(LINK);
    expect(readPair(new URL(t!).hash)).toEqual({ code: 'K7QM-4TXA', pin: PIN });
  });
  it('schwaches Licht: wenig Kontrast und Rauschen', async () => {
    expect(await qrAusBild(bild(LINK, { hell: 70, dunkel: 35, rauschen: 12 }))).toBe(LINK);
  });
  it('klein im Bild (Handy weit weg), 1280 × 1280', async () => {
    expect(await qrAusBild(bild(LINK, { punkt: 3, groesse: 1280 }))).toBe(LINK);
  });
  it('kein QR-Code im Bild: null', async () => {
    expect(await qrAusBild(bild(LINK, { dunkel: 255 }))).toBeNull();
  });
});

describe('A19: Kamera-Probleme', () => {
  it('verweigert, keine, belegt, sonst', () => {
    expect(kameraProblem({ name: 'NotAllowedError' })).toBe('verweigert');
    expect(kameraProblem({ name: 'NotFoundError' })).toBe('keine');
    expect(kameraProblem({ name: 'NotReadableError' })).toBe('belegt');
    expect(kameraProblem(new Error('x'))).toBe('sonst');
    expect(kameraProblem(undefined)).toBe('sonst');
  });
  it('jede Meldung zeigt den Ausweg: eintippen', () => {
    for (const t of Object.values(KAMERA_TEXT)) expect(t).toMatch(/eintippen/);
    expect(KAMERA_TEXT.verweigert).toContain('Berechtigungen');
  });
});

describe('A19: keine Google-Teile mehr', () => {
  const lies = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
  it('kein @capacitor/barcode-scanner in App, Android-Projekt und Lockdatei', () => {
    expect(lies('app/package.json')).not.toContain('barcode-scanner');
    expect(lies('app/package-lock.json')).not.toContain('barcode-scanner');
    for (const f of ['app/android/capacitor.settings.gradle', 'app/android/app/capacitor.build.gradle'])
      if (existsSync(resolve(ROOT, f))) expect(lies(f), f).not.toMatch(/barcode|mlkit/i);
    expect(lies('app/src/lib/native.ts')).not.toContain('CapacitorBarcodeScanner');
  });
  it('WASM-Datei kommt aus der App, nicht von jsDelivr', () => {
    const q = lies('app/src/lib/qrLesen.ts');
    expect(q).toContain("zxing_reader.wasm?url");
    expect(q).toContain('locateFile');
  });
  it('Scanner-Ansicht: Kamera über getUserMedia, Ausweg eintippen, Licht', () => {
    const s = lies('app/src/lib/ui/QrScanner.svelte');
    expect(s).toContain('getUserMedia');
    expect(s).toContain('Adresse und Code eintippen');
    expect(s).toContain('torch');
    expect(lies('app/src/lib/ui/ServerConnect.svelte')).toContain('<QrScanner');
  });
  it('A19-M1: Licht aus ohne applyConstraints(torch:false) – Kamera neu starten, Knopf gesperrt bis sie läuft', () => {
    const s = lies('app/src/lib/ui/QrScanner.svelte');
    expect(s).not.toMatch(/\{\s*torch:\s*(false|!)/);                  // nur torch:true über applyConstraints
    expect(s).toContain('advanced: [{ torch: true }');
    const aus = s.slice(s.indexOf('async function lichtUm'), s.indexOf('onMount('));
    expect(aus).toMatch(/kameraZu\(\);[\s\S]*await kamera\(\)[\s\S]*lesen\(\+\+lauf\)/);
    expect(aus).toMatch(/if \(lichtBusy \|\| aus\) return;/);
    expect(s).toContain('disabled={lichtBusy || !laeuft}');
  });
});
