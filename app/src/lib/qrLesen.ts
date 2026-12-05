// QR-Code lesen mit zxing-wasm (MIT; darin ZXing-C++, Apache-2.0). Ersetzt ab 0.1.29 den Google-Scanner
// (@capacitor/barcode-scanner mit ML Kit / Play-Dienste). Die WASM-Datei liegt in der App, es wird nichts aus dem
// Internet nachgeladen (zxing-wasm würde sie sonst von jsDelivr holen – darum locateFile).
import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/** Bildpunkte wie ImageData (RGBA) – im Test ohne Browser reicht ein einfaches Objekt */
export type Bild = { width: number; height: number; data: Uint8ClampedArray };

let vorbereitet = false;
/** Leser einrichten; overrides nur für Tests (z. B. { wasmBinary }) */
export function leserVorbereiten(overrides?: Record<string, unknown>) {
  prepareZXingModule({ overrides: overrides ?? { locateFile: (p: string, pre: string) => p.endsWith('.wasm') ? wasmUrl : pre + p } });
  vorbereitet = true;
}

/** nur QR-Codes, auch schief, klein oder bei schwachem Licht (tryHarder) */
export const QR_OPTIONEN: ReaderOptions = { formats: ['QRCode'], tryHarder: true, tryRotate: true, maxNumberOfSymbols: 1 };

/** Text des ersten QR-Codes im Bild, sonst null */
export async function qrAusBild(bild: Bild): Promise<string | null> {
  if (!vorbereitet) leserVorbereiten();
  const r = await readBarcodes(bild as ImageData, QR_OPTIONEN);
  const t = r.find(x => x.isValid && x.text)?.text;
  return t || null;
}

/** Was ist mit der Kamera los? (Fehler von getUserMedia) – Text für die Meldung */
export type KameraProblem = 'verweigert' | 'keine' | 'belegt' | 'sonst';
export function kameraProblem(e: unknown): KameraProblem {
  const n = (e as { name?: string })?.name ?? '';
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'verweigert';
  if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') return 'keine';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'belegt';
  return 'sonst';
}
export const KAMERA_TEXT: Record<KameraProblem, string> = {
  verweigert: 'AgrarOpen darf die Kamera nicht verwenden. Erlauben geht in den Android-Einstellungen unter Apps → AgrarOpen → Berechtigungen → Kamera. Ohne Kamera: Adresse und Code eintippen.',
  keine: 'Dieses Gerät hat keine passende Kamera. Adresse und Code eintippen.',
  belegt: 'Die Kamera ist gerade von einer anderen App belegt. Die andere App schließen und noch einmal versuchen – oder Adresse und Code eintippen.',
  sonst: 'Die Kamera lässt sich nicht starten. Noch einmal versuchen – oder Adresse und Code eintippen.',
};
