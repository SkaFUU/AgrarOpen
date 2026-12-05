// Farben für Kulturen: Abstand zweier Farben (OKLab, ×100) und die Palette der Farbauswahl.
// OKLab: Abstand ≈ wie verschieden zwei Farben fürs Auge wirken (Björn Ottosson 2020). Unter etwa 2 sieht man keinen Unterschied,
// die alte Palette hatte Paare mit 1–3 (Gersten, Triticale, Roggen kaum zu unterscheiden).

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** „#rrggbb“ → OKLab [L, a, b] */
export function oklab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16)));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
/** Abstand zweier Farben in OKLab × 100 */
export function farbAbstand(a: string, b: string): number {
  const x = oklab(a), y = oklab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100;
}
/** kleinster Abstand zweier Farben einer Liste (mit dem Paar) */
export function kleinsterAbstand(l: string[]): { d: number; a: string; b: string } {
  let best = { d:Infinity, a:'', b:'' };
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const d = farbAbstand(l[i], l[j]); if (d < best.d) best = { d, a:l[i], b:l[j] }; }
  return best;
}
/** gültige Farbe „#rrggbb“ (klein geschrieben) oder null */
export const farbeOk = (v: unknown): string | null => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;

/**
 * Palette der Farbauswahl (Einrichten → Kulturen): 24 Farben, je zwei mindestens 9 auseinander (Test), auch gegen die Zustände
 * „Stoppel“ und „nicht gesetzt“. Gesucht nach Familien (Getreide warm, Mais orange, Leguminosen grün …), Reihenfolge wie in der Auswahl.
 * Die vorgegebenen Kultur-Farben (laender/at.ts) sind genau diese Farben, jede Kultur eine eigene.
 */
export const PALETTE = [
  '#fdd28a', '#f6f6e7', '#c39675', '#77503e', '#a88a09', '#e3d61c', '#feb9b8', '#a6b050', '#f98a88', '#a52c1b', '#d26c75',
  '#fc8300', '#ba5b05', '#fffa50', '#f0ae17', '#677712',
  '#7cd868', '#c9f8b0', '#178669', '#36572b', '#41b6bb', '#4884b7', '#bb6ece', '#bbc1a9',
];
