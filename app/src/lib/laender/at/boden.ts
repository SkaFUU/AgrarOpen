// Bodenuntersuchung auswerten nach den „Richtlinien für die sachgerechte Düngung im Ackerbau und Grünland“
// (BML, 8. Auflage, aktualisierte Version 2023): Tabellen 2, 4, 5, 7, 8, 14–17, 42–44. Werte in mg je 1.000 g Feinboden (CAL bzw. CaCl₂).
// Reines TypeScript (Tests). Ohne Gewähr – maßgeblich ist die Richtlinie bzw. der Laborbefund.

import type { Schwere, Stufe } from '../types';
export type { Schwere, Stufe };

/** Tabelle 2: Bodenschwere nach Tongehalt */
export const schwereAusTon = (ton: number): Schwere => ton < 15 ? 'leicht' : ton <= 25 ? 'mittel' : 'schwer';

/** Grenzen: Wert ≤ Obergrenze der Stufe (A, B, C, D; darüber E) */
const stufe = (v: number, g: [number, number, number, number]): Stufe => v < g[0] ? 'A' : v < g[1] ? 'B' : v < g[2] ? 'C' : v < g[3] ? 'D' : 'E';
/** Tabelle 14: Phosphor (CAL) – Acker: A < 26, B 26–46, C 47–111, D 112–174, E > 174; Grünland C nur bis 68 */
export const stufeP = (p: number, gruen = false) => stufe(p, [26, 47, gruen ? 69 : 112, 175]);
/** Tabelle 16: Kalium (CAL) nach Bodenschwere; Grünland eigene Spalte */
export function stufeK(k: number, s: Schwere, gruen = false) {
  const g: Record<Schwere, [number, number, number, number]> = { leicht:[50, 88, 179, 292], mittel:[66, 113, 213, 333], schwer:[83, 138, 246, 375] };
  return stufe(k, gruen ? [50, 88, 171, 333] : g[s]);
}
/** Tabelle 17: Magnesium (CaCl₂ nach Schachtschabel) nach Bodenschwere (leicht hat keine Stufe A) */
export function stufeMg(mg: number, s: Schwere) {
  const g: Record<Schwere, [number, number, number, number]> = { leicht:[0, 50, 76, 151], mittel:[30, 56, 106, 191], schwer:[40, 76, 136, 221] };
  return stufe(mg, g[s]);
}
/** Tabelle 4: Humus (Elementaranalyse) – Acker niedrig < 2 %, mittel 2–4,5 %, hoch > 4,5 % */
export const stufeHumus = (h: number, gruen = false): 'A' | 'C' | 'E' => h < (gruen ? 4.5 : 2) ? 'A' : h <= (gruen ? 9 : 4.5) ? 'C' : 'E';
/** Tabelle 5: anzustrebender Humusgehalt im Acker */
export const humusZiel = (s: Schwere) => ({ leicht:2, mittel:2.5, schwer:3 })[s];

/** Tabelle 7: Bodenreaktion (pH in CaCl₂) */
export function phText(ph: number) {
  return ph < 4.2 ? 'stark sauer' : ph <= 5.5 ? 'sauer' : ph <= 6.5 ? 'schwach sauer' : ph <= 7.2 ? 'neutral' : ph <= 8 ? 'alkalisch' : 'stark alkalisch';
}
/** Tabelle 8: anzustrebender pH im Ackerland (Hafer, Roggen, Kartoffel vertragen weniger) und Grünland */
export function phZiel(s: Schwere, kultur: 'tolerant' | 'uebrige' | 'gruen' = 'uebrige') {
  if (kultur === 'gruen') return { leicht:5, mittel:5.5, schwer:6 }[s];
  return kultur === 'tolerant' ? { leicht:5, mittel:5.5, schwer:6 }[s] : { leicht:5.5, mittel:6, schwer:6.5 }[s];
}

/** Tabelle 42: Richtwerte P₂O₅ / K₂O in kg/ha und Jahr bei Gehaltsklasse C (Schlüssel = Kultur der App bzw. Gruppe) */
export const PK_C: Record<string, { p: number; k: number }> = {
  getr:{ p:55, k:80 }, KM:{ p:85, k:200 }, SM:{ p:90, k:225 }, ZR:{ p:85, k:320 }, EB:{ p:65, k:100 }, SO:{ p:65, k:90 },
  WR:{ p:75, k:200 }, SB:{ p:65, k:200 }, KU:{ p:50, k:180 }, zw:{ p:25, k:80 },
};
/** Richtwert für eine Kultur: eigene Zeile oder über die Gruppe (Getreide), sonst keiner */
export const richtwert = (cropId: string, grp: string) => PK_C[cropId] ?? (grp === 'getr' ? PK_C.getr : grp === 'zw' ? PK_C.zw : null);

export type Probe = { p?: number | null; k?: number | null; mg?: number | null; ph?: number | null; humus?: number | null; ton?: number | null; schwere?: Schwere | null; pw?: number | null };
const HACK = new Set(['KM', 'SM', 'ZR']);   // Hackfrüchte laut Tabelle 42 (Kartoffel gibt es in der App noch nicht)

/**
 * Tabelle 43: Korrekturfaktor je Gehaltsklasse. C ist geteilt: C2 = obere Hälfte (P 90–111; K je Bodenschwere), dort weniger.
 * D: P nur bei Hackfrüchten mit zu wenig wasserlöslichem P (Tabelle 15) und mehr als 15 % Ton halb, sonst 0; K bei Getreide 0, sonst halb.
 */
export function faktorP(p: number, cropId: string, grp: string, probe: Probe = {}) {
  const st = stufeP(p);
  if (st === 'A') return { f:1.5, st, why:'Gehaltsklasse A: Aufdüngung (× 1,5)' };
  if (st === 'B') return { f:1.25, st, why:'Gehaltsklasse B: Zuschlag (× 1,25)' };
  if (st === 'C') return p >= 90 ? { f:.5, st, why:'obere Gehaltsklasse C (C2, 90–111): halbe Gabe' } : { f:1, st, why:'Gehaltsklasse C: Richtwert' };
  if (st === 'D') {
    const min = p < 130 ? 8.7 : p < 160 ? 6.5 : 4.4;   // Tabelle 15
    const ton = probe.ton ?? (probe.schwere === 'leicht' ? 10 : probe.schwere ? 20 : null);
    if (HACK.has(cropId) && probe.pw != null && probe.pw < min && (ton ?? 0) > 15) return { f:.5, st, why:`Gehaltsklasse D, wasserlösliches P unter ${min}: halbe Gabe als Unterfußdüngung` };
    return { f:0, st, why:'Gehaltsklasse D: keine Phosphordüngung nötig' };
  }
  return { f:0, st, why:'Gehaltsklasse E: keine Phosphordüngung' };
}
export function faktorK(k: number, s: Schwere, cropId: string, grp: string) {
  const st = stufeK(k, s), getr = grp === 'getr';
  if (st === 'A') return { f:1.5, st, why:'Gehaltsklasse A: Aufdüngung (× 1,5)' };
  if (st === 'B') return { f:1.25, st, why:'Gehaltsklasse B: Zuschlag (× 1,25)' };
  if (st === 'C') {
    const c2 = { leicht:148, mittel:177, schwer:205 }[s];
    return k >= c2 ? { f:getr ? .5 : .75, st, why:`obere Gehaltsklasse C (C2): ${getr ? 'halbe' : 'drei Viertel'} Gabe` } : { f:1, st, why:'Gehaltsklasse C: Richtwert' };
  }
  if (st === 'D') return getr ? { f:0, st, why:'Gehaltsklasse D, Getreide: keine Kalidüngung' } : { f:.5, st, why:'Gehaltsklasse D: halbe Gabe' };
  return { f:0, st, why:'Gehaltsklasse E: keine Kalidüngung' };
}

/**
 * P₂O₅/K₂O-Empfehlung in kg/ha für eine Kultur nach Bodenprobe (Tabellen 42, 43; Tabelle 44 Ertragserwartung und K/Mg nur bei C).
 * ertrag: 0 niedrig, 1 mittel, 2 hoch (wie bei der N-Düngung). null = für diese Kultur kein Richtwert.
 */
export function pkEmpfehlung(probe: Probe, cropId: string, grp: string, ertrag: 0 | 1 | 2 = 1) {
  const rw = richtwert(cropId, grp); if (!rw) return null;
  const s = probe.schwere ?? (probe.ton != null ? schwereAusTon(probe.ton) : 'mittel');
  const adj = [-.1, 0, .15][ertrag];
  const out: { p?: { kg: number; why: string; st: Stufe }; k?: { kg: number; why: string; st: Stufe } } = {};
  if (probe.p != null) {
    const f = faktorP(probe.p, cropId, grp, { ...probe, schwere:s });
    out.p = { kg:Math.round(rw.p * f.f * (f.st === 'C' ? 1 + adj : 1)), why:f.why, st:f.st };
  }
  if (probe.k != null) {
    const f = faktorK(probe.k, s, cropId, grp);
    let a = f.st === 'C' ? adj : 0;
    if (probe.mg != null && probe.mg > 0 && probe.k / probe.mg > 5) a -= .1;   // K/Mg über 5: 10 % weniger (gilt für alle Klassen)
    out.k = { kg:Math.round(rw.k * f.f * (1 + a)), why:f.why + (probe.mg && probe.k / probe.mg > 5 ? ', K/Mg über 5: −10 %' : ''), st:f.st };
  }
  return out;
}
