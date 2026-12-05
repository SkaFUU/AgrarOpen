// Pacht: Verträge, Jahresbetrag, Abrechnung je Verpächter, Pacht je Schlag, Erinnerung vor dem Ablauf.
// Reine Rechenregeln ohne Datenbank (getestet in pacht.test.ts). Keine Rechtsaussagen: Fristen trägt der Nutzer selbst ein.

export type Pacht = { id: string; verpaechter: string; kontakt: string | null; grundstuecke: string | null; flaecheHa: number | null;
  beginn: string | null; ende: string | null; kuendigungMonate: number | null; zinsArt: 'ha' | 'pauschal'; zins: number | null;
  faellig: string | null; notiz: string | null; fields: string[] };
export type Zahlung = { pachtId: string; jahr: number; betrag: number | null; bezahltAm: string | null };
/** Fläche eines Schlags in ha (0, wenn unbekannt) */
export type HaOf = (fieldId: string) => number;

const r2 = (x: number) => Math.round(x * 100) / 100;
/** Monatsnummer fortlaufend (Jahr × 12 + Monat 0–11) */
const ym = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;

/**
 * Monate des Kalenderjahres, in denen der Vertrag gilt. Regel: Beginn- und Endmonat zählen voll
 * (Beginn 1. November → November und Dezember = 2 Monate; Ende 31. Oktober → Jänner bis Oktober = 10 Monate).
 */
export function monateImJahr(p: Pick<Pacht, 'beginn' | 'ende'>, jahr: number): number {
  const von = p.beginn ? ym(p.beginn) : -Infinity, bis = p.ende ? ym(p.ende) : Infinity;
  return Math.max(0, Math.min(jahr * 12 + 11, bis) - Math.max(jahr * 12, von) + 1);
}
/** Summe der Schlagflächen eines Vertrags */
export const schlagHa = (p: Pacht, haOf: HaOf) => p.fields.reduce((s, f) => s + haOf(f), 0);
/** Fläche, nach der gerechnet wird: Vertragsfläche, sonst Summe der Schläge */
export const vertragsHa = (p: Pacht, haOf: HaOf) => p.flaecheHa ?? schlagHa(p, haOf);
/** voller Jahresbetrag (12 Monate): € je ha × Vertragsfläche oder pauschal */
export const jahresbetrag = (p: Pacht, haOf: HaOf) => r2(p.zinsArt === 'ha' ? (p.zins ?? 0) * vertragsHa(p, haOf) : (p.zins ?? 0));
/** Betrag im Jahr: anteilig nach Monaten (monateImJahr) */
export const betragImJahr = (p: Pacht, jahr: number, haOf: HaOf) => r2(jahresbetrag(p, haOf) * monateImJahr(p, jahr) / 12);
/** Vertragsfläche weicht von der Summe der Schläge ab (mehr als 0,01 ha) – Betrag gilt nach Vertrag, mit Hinweis */
export function flaechenHinweis(p: Pacht, haOf: HaOf): string | null {
  if (p.flaecheHa == null || !p.fields.length) return null;
  const s = schlagHa(p, haOf);
  return Math.abs(s - p.flaecheHa) > 0.01 ? `Vertragsfläche ${fmt2(p.flaecheHa)} ha, Schläge ${fmt2(s)} ha` : null;
}
const fmt2 = (x: number) => x.toLocaleString('de-AT', { minimumFractionDigits:2, maximumFractionDigits:2 });

export type AbrVertrag = { p: Pacht; monate: number; ha: number; betrag: number; zahlung: Zahlung | null; hinweis: string | null };
export type AbrGruppe = { verpaechter: string; vertraege: AbrVertrag[]; ha: number; summe: number };
/** Pachtabrechnung eines Jahres: je Verpächter die Verträge, die im Jahr gelten, mit Betrag; Summe */
export function abrechnung(pachten: Pacht[], jahr: number, haOf: HaOf, zahlungen: Zahlung[] = []) {
  const g = new Map<string, AbrGruppe>();
  for (const p of pachten) {
    const monate = monateImJahr(p, jahr); if (!monate) continue;
    const v: AbrVertrag = { p, monate, ha:vertragsHa(p, haOf), betrag:betragImJahr(p, jahr, haOf),
      zahlung:zahlungen.find(z => z.pachtId === p.id && z.jahr === jahr) ?? null, hinweis:flaechenHinweis(p, haOf) };
    const k = p.verpaechter.trim();
    const x = g.get(k) ?? { verpaechter:k, vertraege:[], ha:0, summe:0 };
    x.vertraege.push(v); x.ha += v.ha; x.summe = r2(x.summe + v.betrag);
    g.set(k, x);
  }
  const gruppen = [...g.values()].sort((a, b) => a.verpaechter.localeCompare(b.verpaechter, 'de'));
  return { gruppen, ha:gruppen.reduce((s, x) => s + x.ha, 0), summe:r2(gruppen.reduce((s, x) => s + x.summe, 0)) };
}

/**
 * Pacht eines Schlags im Jahr: jeder Vertrag nach Schlagfläche auf seine Schläge verteilt (Betrag nach Vertrag).
 * Fixkosten – nicht Teil des Deckungsbeitrags.
 */
export function feldPacht(fieldId: string, jahr: number, pachten: Pacht[], haOf: HaOf) {
  let eur = 0; const hinweise: string[] = [], vertraege: Pacht[] = [];
  for (const p of pachten) {
    if (!p.fields.includes(fieldId)) continue;
    const b = betragImJahr(p, jahr, haOf), s = schlagHa(p, haOf);
    if (!b || !s) continue;
    eur += b * haOf(fieldId) / s; vertraege.push(p);
    const h = flaechenHinweis(p, haOf); if (h) hinweise.push(h);
  }
  return { eur:r2(eur), hinweise, vertraege };
}

/** Für field.pacht_bis: spätestes Vertragsende des Schlags, 'unbefristet' oder null (keine Pacht) */
export function pachtBis(fieldId: string, pachten: Pacht[]): string | null {
  const ps = pachten.filter(p => p.fields.includes(fieldId));
  if (!ps.length) return null;
  if (ps.some(p => !p.ende)) return 'unbefristet';
  return ps.map(p => p.ende!).sort().at(-1)!;
}

/** Datum (YYYY-MM-DD) um n Monate verschieben; Tag wird auf das Monatsende begrenzt (31.10. − 1 Monat = 30.9.) */
export function plusMonate(d: string, n: number): string {
  const m = ym(d) + n, y = Math.floor(m / 12), mo = m - y * 12;
  const letzter = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return `${y}-${String(mo + 1).padStart(2, '0')}-${String(Math.min(Number(d.slice(8, 10)), letzter)).padStart(2, '0')}`;
}
/**
 * Erinnerung auf „Heute“: ab (Ende − Kündigungsfrist − 1 Monat) bzw. 3 Monate vor dem Ende, wenn keine Frist eingetragen ist,
 * bis zum Ende „läuft aus“; danach „abgelaufen“ (der Aufrufer zeigt das nur, solange ein Schlag des Vertrags sichtbar ist).
 */
export function erinnerung(p: Pacht, heute: string): { art: 'laeuftAus' | 'abgelaufen'; ab: string } | null {
  if (!p.ende) return null;
  const ab = plusMonate(p.ende, -(p.kuendigungMonate != null ? p.kuendigungMonate + 1 : 3));
  if (heute > p.ende) return { art:'abgelaufen', ab };
  return heute >= ab ? { art:'laeuftAus', ab } : null;
}
