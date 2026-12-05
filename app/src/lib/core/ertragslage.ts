// Ertragslage: Plan (gewählte Stufe) und Ist (Ernten) – reine Rechnung ohne Datenbank.
import type { ErtragsStufe } from '../laender/types';

const zahl = (v: number) => v.toLocaleString('de-AT', { maximumFractionDigits:3 });
/** Ertragsbereich wie in der Verordnung: „<4“, „4–5,5“, „>8“ */
export function bereichText(s: ErtragsStufe): string {
  if (s.von == null) return `<${zahl(s.bis!)}`;
  if (s.bis == null) return `>${zahl(s.von)}`;
  return `${zahl(s.von)}–${zahl(s.bis)}`;
}

/**
 * In welche Ertragslage fällt ein Ertrag (t/ha)? Untere Stufe: unter „bis“; mittlere Stufen: bis einschließlich „bis“; oberste: darüber.
 * Stufen ohne Wert (null) zählen nicht – ein höherer Ertrag bleibt in der obersten festgelegten Stufe.
 */
export function stufeFuer(stufen: (ErtragsStufe | null)[], t: number): number {
  let letzte = 0;
  for (let i = 0; i < stufen.length; i++) {
    const s = stufen[i]; if (!s) continue;
    letzte = i;
    if (s.von == null ? t < s.bis! : s.bis == null || t <= s.bis) return i;
  }
  return letzte;
}

/** Eigene Ernten einer Kultur auf einem Schlag in früheren Jahren → Durchschnitt und Ertragslage (alle vorhandenen Jahre) */
export type ErnteJahr = { jahr: number; t: number };
export function vorschlag(ernten: ErnteJahr[], stufen: (ErtragsStufe | null)[]): { jahre: ErnteJahr[]; mittel: number; stufe: number } | null {
  if (!ernten.length) return null;
  // mehrere Ernten im selben Jahr (Teilflächen): je Jahr mitteln, dann über die Jahre
  const je = new Map<number, number[]>();
  for (const e of ernten) je.set(e.jahr, [...(je.get(e.jahr) ?? []), e.t]);
  const jahre = [...je].map(([jahr, l]) => ({ jahr, t:l.reduce((a, b) => a + b, 0) / l.length })).sort((a, b) => a.jahr - b.jahr);
  const mittel = jahre.reduce((a, b) => a + b.t, 0) / jahre.length;
  return { jahre, mittel, stufe:stufeFuer(stufen, mittel) };
}

/**
 * Speichern so, dass ältere Apps nicht brechen: yield_level bleibt 0–3 (0.1.18 liest table[yield_level] aus einer Tabelle mit 4 Zeilen),
 * die Ertragslage 0–4 steht zusätzlich in `ertragslage` (ab Stufe 15).
 */
export const lvlSchreiben = (lvl: number) => ({ yield_level:Math.min(3, Math.max(0, lvl)), ertragslage:lvl });
/**
 * Lesen: `ertragslage` gilt nur, solange sie zu yield_level passt. Ändert eine ältere App die Stufe, setzt sie nur yield_level –
 * dann zählt deren Wahl (die alte Spalte ertragslage bleibt beim Abgleich stehen und wird übergangen).
 */
export function lvlLesen(yieldLevel: number | null | undefined, ertragslage: number | null | undefined): number | null {
  if (yieldLevel == null) return ertragslage ?? null;
  return ertragslage != null && Math.min(3, ertragslage) === yieldLevel ? ertragslage : yieldLevel;
}
