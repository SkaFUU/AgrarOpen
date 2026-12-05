// Maschinenkosten: fix je Jahr (Abschreibung, Zinsen, Versicherung) + je Einheit (Reparatur, Diesel, Lohn)

export type MCalc = {
  kp: number;      // Kaufpreis €
  rw: number;      // Restwert am Ende €
  nd: number;      // Nutzungsdauer Jahre
  al: number;      // Auslastung je Jahr (Std. bzw. ha)
  zins: number;    // Zinssatz %
  rep: number;     // Reparaturen über die ganze Nutzung in % vom Kaufpreis
  vers: number;    // Versicherung, Unterstand €/Jahr
  diesel?: number; // l je Std. (nur Traktor)
  dp?: number;     // Dieselpreis €/l
  lohn?: number;   // Lohnansatz €/Std.
  lu?: number;     // Lohnunternehmer zum Vergleich €/ha (nur Gerät)
  okl?: OklIn;     // zuletzt eingetragene Werte aus den ÖKL-Richtwerten
};

// Annahmen der ÖKL-Richtwerte 2026 (öffentlich: oekl.at → Richtwerte-Online → Berechnungsgrundlagen)
export const OKL = { jahr:2026, zins:3.5, vers:1, rest:10, geb:{ einfach:24.35, massiv:35.64 }, dieselPreis:1.304, lkwh:.33, last:.4, oel:1.1 };
/** Eine Maschine aus den ÖKL-Richtwerten: Neuwert, Auslastung in Std./Jahr, Nutzungsdauer, Reparaturkostenfaktor %/100 Std., Einstellfläche */
export type OklIn = { kp: number; h: number; nd: number; rf: number; m2: number; bau: 'einfach' | 'massiv'; kw?: number };

/** Rechner nach ÖKL-Verfahren befüllen. `haH` = Flächenleistung des Geräts (ha je Std.), beim Traktor null. */
export function fromOkl(o: OklIn, haH: number | null, prev: MCalc): MCalc {
  const c: MCalc = { ...prev, okl:o, kp:o.kp, rw:o.kp * OKL.rest / 100, nd:o.nd, al:haH ? o.h * haH : o.h, zins:OKL.zins,
    rep:Math.round(o.rf * o.nd * o.h) / 100,                                 // gibt je Std. genau Neuwert · Faktor / 10 000
    vers:Math.round((o.kp * OKL.vers / 100 + o.m2 * OKL.geb[o.bau]) * 100) / 100 };
  if (!haH && o.kw) c.diesel = Math.round(o.kw * OKL.lkwh * OKL.last * OKL.oel * 10) / 10;   // mittlere Motorauslastung, +10 % Schmiermittel
  return c;
}
/** Dieselverbrauch l/Std. nach ÖKL-Tabelle 4 (0,33 l/kWh) bei 20, 40 oder 70 % Motorauslastung */
export const dieselLh = (kw: number, last = OKL.last) => Math.round(kw * OKL.lkwh * last * 10) / 10;
export type MCost = { afa: number; zi: number; vers: number; rep: number; fuel: number; lohn: number; fix: number; tot: number };

/** Kosten je Einheit bei Auslastung `al` (Standard: die eingetragene). */
export function mcost(c: MCalc, traktor: boolean, al = c.al): MCost {
  const afa = (c.kp - c.rw) / c.nd, zi = (c.kp + c.rw) / 2 * c.zins / 100, fix = afa + zi + c.vers;
  const rep = c.kp * c.rep / 100 / Math.max(1, c.nd * c.al);
  const fuel = traktor ? (c.diesel ?? 0) * (c.dp ?? 0) : 0, lohn = traktor ? (c.lohn ?? 0) : 0;
  const a = Math.max(1, al);
  return { afa:afa / a, zi:zi / a, vers:c.vers / a, rep, fuel, lohn, fix, tot:fix / a + rep + fuel + lohn };
}

/** Startwerte des Kostenrechners für ein eigenes Gerät (Beispielwerte zum Anpassen); lu = Lohnunternehmer zum Vergleich €/ha */
export const geraetStart = (lu: number): MCalc => ({ kp:25000, rw:2500, nd:10, al:200, zins:OKL.zins, rep:50, vers:200, lu });

/**
 * Gerät aus einer Typ-Vorlage: Der Richtwert ist ein Gespann-Preis (Traktor + Gerät).
 * Lohnunternehmer → Preis je ha = Richtwert. Eigenes Gerät → Kostensatz leer (später im Kostenrechner), Richtwert nur als Vergleich (lu).
 */
export function ausVorlage(v: { name: string; arten: string[]; richtwert: { eurHa: number }; lohn: boolean }, lohn = v.lohn) {
  return { n:v.name, ty:[...v.arten], lohn, eha:(lohn ? v.richtwert.eurHa : '') as number | '', calc:lohn ? null : geraetStart(v.richtwert.eurHa) };
}

/**
 * Theoretische Flächenleistung in ha je Std. = Arbeitsbreite (m) × Geschwindigkeit (km/h) / 10.
 * Ohne Feldwirkungsgrad (Wenden, Befüllen, Überlappen) – der Nutzer passt den Vorschlag selbst an. null = nicht beide Werte da.
 */
export const flaechenleistung = (breiteM: number, kmh: number) => breiteM > 0 && kmh > 0 ? Math.round(breiteM * kmh / 10 * 100) / 100 : null;

/**
 * Traktor zur Arbeit behalten? Beim Lohnunternehmer steckt der Traktor im Preis je ha – ein Traktor mit eigenem Kostensatz
 * würde doppelt zählen. Ein Platzhalter ohne Kosten (z. B. „Lohnunternehmer“) darf bleiben.
 */
export const traktorBehalten = (lohnGeraet: boolean, traktorCostH: number | null | undefined) => !lohnGeraet || !traktorCostH;

/** Eigenes Gerät ohne Kostensatz: gerechnet wird weiter mit 0, angezeigt wird „Kostensatz fehlt“ (Lohn hat seinen Preis je ha) */
export const kostensatzFehlt = (g: { costHa: number | null | undefined; contractor: boolean }) => !g.contractor && !((g.costHa ?? 0) > 0);

/** Ab welcher Auslastung (ha/Jahr) ist das eigene Gerät günstiger als der Lohnunternehmer? null = nie. */
export function breakEven(c: MCalc): number | null {
  if (!c.lu) return null;
  const m = mcost(c, false);
  return c.lu > m.rep ? m.fix / (c.lu - m.rep) : null;
}

/** Kosten einer Arbeit: Gerät je ha + Traktor je Stunde (Stunden aus Flächenleistung oder von Hand eingetragen). */
export function arbeitsKosten(ha: number, gerät?: { costHa: number; haH: number } | null, traktorCostH?: number | null, stunden?: number | null) {
  const std = stunden != null ? stunden : gerät && gerät.haH > 0 ? ha / gerät.haH : 0;
  return { std, eur:(gerät ? gerät.costHa * ha : 0) + (traktorCostH ?? 0) * std };
}
