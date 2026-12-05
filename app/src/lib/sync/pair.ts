// Verbinden per QR-Code – gemeinsam für App und Hof-Server.
// Der QR-Code enthält einen normalen Link:  https://192.168.1.20:8443/#hof=K7QM-4TXA&k=<Fingerabdruck>
// Mit der Handy-Kamera gescannt, öffnet sich die App im Browser und Adresse und Hof-Code sind schon eingetragen.
// Der Teil nach # geht nie übers Netz (bleibt im Browser). k = Fingerabdruck des Server-Zertifikats
// (SHA-256 des öffentlichen Schlüssels): die Handy-App vertraut später genau diesem Server, ohne Zertifikatswarnung.
import { encode } from 'uqr';

export type Pair = { code: string; pin?: string };

const CODE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const PIN = /^[A-Za-z0-9_-]{43}$/;

export function pairLink(base: string, code: string, pin?: string) {
  return `${base.replace(/\/+$/, '')}/#hof=${code}${pin ? '&k=' + pin : ''}`;
}

/** Hof-Code und Fingerabdruck aus dem Teil nach # lesen (oder null) */
export function readPair(hash: string): Pair | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const code = (p.get('hof') ?? '').toUpperCase(), pin = p.get('k') ?? '';
  if (!CODE.test(code)) return null;
  return PIN.test(pin) ? { code, pin } : { code };
}

/** QR-Code als Zeilen aus 0/1 (1 = dunkel), ohne Rand */
export function qrRows(text: string): string[] {
  // Fehlerkorrektur L reicht am Bildschirm und hält den Code klein (Proxmox-Konsole)
  return encode(text, { ecc:'L', border:0 }).data.map(r => r.map(b => b ? '1' : '0').join(''));
}

/** QR-Code als SVG-Pfad (ein Pfad, 1 Einheit je Punkt) – Rand macht der Aufrufer */
export function qrPath(rows: string[]) {
  let d = '';
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] === '1') { let w = 1; while (r[x + w] === '1') w++; d += `M${x} ${y}h${w}v1h-${w}z`; x += w - 1; } });
  return d;
}

/** QR-Code für dunkle Konsolen (Linux, Proxmox, Eingabeaufforderung): helle Flächen als Blockzeichen, je 2 Zeilen in einer */
export function qrText(rows: string[], indent = '  ') {
  const n = rows.length, q = 2, light = (x: number, y: number) => x < 0 || y < 0 || x >= n || y >= n || rows[y][x] === '0';
  const out: string[] = [];
  for (let y = -q; y < n + q; y += 2) {
    let s = indent;
    for (let x = -q; x < n + q; x++) {
      const a = light(x, y), b = light(x, y + 1);
      s += a && b ? '█' : a ? '▀' : b ? '▄' : ' ';
    }
    out.push(s);
  }
  return out.join('\n');
}
