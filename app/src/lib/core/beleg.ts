// Belege (Foto/PDF): Prüfen und Texte – ohne Datenbank, damit testbar (lib/belege.ts speichert)
import { BELEG_PDF_MAX } from '../sync/core.ts';

export const istPdf = (f: { type: string; name: string }) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const mb = (n: number) => (n / 1024 / 1024).toLocaleString('de-AT', { maximumFractionDigits:1 }) + ' MB';

/** Prüft eine Datei vor dem Speichern: '' = passt, sonst die Meldung */
export function pruefen(f: { type: string; name: string; size: number }): string {
  if (istPdf(f)) return f.size > BELEG_PDF_MAX ? `„${f.name}“ ist zu groß (${mb(f.size)}). Ein PDF darf höchstens ${mb(BELEG_PDF_MAX)} haben – bitte mit weniger Seiten oder kleinerer Auflösung scannen, oder ein Foto machen.` : '';
  if (f.type.startsWith('image/')) return '';
  return `„${f.name}“ ist weder Foto noch PDF.`;
}

/** „Nr. 123 (2 Anhänge)“ für Listen und Kontrollmappe; ohne Nummer nur die Anhänge */
export function belegText(nr: string | null | undefined, n: number) {
  const a = n ? `${n} ${n === 1 ? 'Anhang' : 'Anhänge'}` : '';
  return nr ? (a ? `${nr} (${a})` : nr) : a;
}
