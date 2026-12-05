// Feld-Modus: was ist noch zu tun – Menge, Füllungen, Mittel je Füllung, Zeit. Reine Funktionen (kein Zugriff auf data).
// Rechnet nur, was eindeutig ist: Pflanzenschutz über die Brühe (Wasser l/ha) in einem l-Behälter, sonst die Menge des
// Mittels in einem Behälter derselben Art (Masse kg/t oder Volumen l/m³). Keine Dichten, keine Füllzeiten.

/** Stufe, ab der eine Arbeit auf ihren Auftrag verweist (measure.plan_id) */
export const PLAN_ID_SCHEMA = 19;

/**
 * Stand eines Auftrags aus seinen Schlägen und den Arbeiten, die auf ihn verweisen (plan_id) – nie aus einem umgeschriebenen plan.fields.
 * Eine Arbeit kann mehrere Schläge haben (ganzer Auftrag im Assistenten erledigt). erledigt: Schlag → Arbeit (die neueste zuerst gefunden).
 */
export function auftragStand(planId: string, alle: string[], arbeiten: { id: string; planId?: string | null; fields: { fieldId: string }[] }[]) {
  const erledigt: Record<string, string> = {};
  for (const m of arbeiten) if (m.planId === planId) for (const f of m.fields) if (alle.includes(f.fieldId) && !erledigt[f.fieldId]) erledigt[f.fieldId] = m.id;
  return { offen:alle.filter(id => !erledigt[id]), erledigt };
}

/** Behälter am Gerät (tool.settings.behaelter; ältere Apps übergehen den Schlüssel, alle Schreibstellen behalten ihn) */
export type Behaelter = { menge: number; einheit: 'l' | 'kg' | 'm³' };
export const BEHAELTER_EINHEITEN: Behaelter['einheit'][] = ['l', 'kg', 'm³'];

export function behaelterLesen(settings: unknown): Behaelter | null {
  const b = settings && typeof settings === 'object' ? (settings as Record<string, unknown>).behaelter : null;
  if (!b || typeof b !== 'object') return null;
  const { menge, einheit } = b as Record<string, unknown>;
  return typeof menge === 'number' && isFinite(menge) && menge > 0 && BEHAELTER_EINHEITEN.includes(einheit as Behaelter['einheit'])
    ? { menge, einheit:einheit as Behaelter['einheit'] } : null;
}

/** Einheit → Art und Faktor zur Grundeinheit (kg bzw. l). Unbekannt (z. B. „Einh.“) = nicht umrechenbar */
const BASIS: Record<string, { art: 'masse' | 'volumen'; f: number }> = { kg:{ art:'masse', f:1 }, t:{ art:'masse', f:1000 }, l:{ art:'volumen', f:1 }, 'm³':{ art:'volumen', f:1000 } };

export type Fuellung = { menge: number; mittel: number };
export type Fuellungen = {
  anzahl: number;
  /** volle Füllung (Behälter) mit Mittel; null, wenn es nur eine (kleinere) Füllung gibt */
  voll: Fuellung | null;
  /** letzte Füllung, wenn kleiner als der Behälter (Restmenge); null, wenn alle voll sind */
  letzte: Fuellung | null;
  /** Einheit von menge (Behälter) */
  einheit: string;
};
export type FeldRechnung = {
  restHa: number;
  /** Pflanzenschutz: Brühe in l (null ohne Wasser) */
  bruehe: number | null;
  /** Mittel gesamt in der Einheit des Mittels (null ohne Menge je ha) */
  mittel: number | null;
  /** Füllungen; null, wenn sich das nicht sicher rechnen lässt (kein Behälter, Einheiten passen nicht, Werte fehlen) */
  fuellungen: Fuellungen | null;
  /** Stunden bis fertig (Rest-ha ÷ ha/Std.); null ohne Flächenleistung */
  stunden: number | null;
};

export type FeldEingabe = {
  restHa: number;
  /** Menge je ha in der Einheit des Mittels */
  rate: number | null;
  /** Einheit des Mittels (kg, t, l, m³, Einh.) */
  einheit: string | null;
  /** Pflanzenschutz: Wasser l/ha */
  wasser?: number | null;
  psm: boolean;
  behaelter: Behaelter | null;
  haH: number | null;
};

const pos = (x: number | null | undefined): x is number => typeof x === 'number' && isFinite(x) && x > 0;
/** Gleitkomma-Reste wegrechnen (6720 / 3000 soll nicht 2,2400000001 Füllungen werden) */
const glatt = (x: number) => Math.round(x * 1e6) / 1e6;

/**
 * Füllungen für eine Gesamtmenge `gesamt` (in Behälter-Einheit) und Mittel je Behälter-Einheit `mittelJe`.
 * Rest 0 → keine Füllung. Genau volle Füllungen → keine „letzte“.
 */
export function fuellungen(gesamt: number, behaelter: number, mittelJe: number, einheit: string): Fuellungen | null {
  if (!pos(behaelter) || !(gesamt >= 0)) return null;
  const g = glatt(gesamt);
  if (g === 0) return { anzahl:0, voll:null, letzte:null, einheit };
  const ganz = Math.floor(glatt(g / behaelter)), rest = glatt(g - ganz * behaelter);
  const f = (m: number): Fuellung => ({ menge:m, mittel:glatt(m * mittelJe) });
  return { anzahl:ganz + (rest > 0 ? 1 : 0), voll:ganz > 0 ? f(behaelter) : null, letzte:rest > 0 ? f(rest) : null, einheit };
}

export function feldRechnung(e: FeldEingabe): FeldRechnung {
  const restHa = Math.max(0, glatt(e.restHa));
  const stunden = pos(e.haH) ? glatt(restHa / e.haH) : null;
  const mittel = pos(e.rate) ? glatt(restHa * e.rate) : null;
  if (e.psm) {
    // Pflanzenschutz: Brühe = ha × Wasser; Behälter in l; Mittel je l Brühe = Aufwand ÷ Wasser
    const bruehe = pos(e.wasser) ? glatt(restHa * e.wasser) : null;
    const fl = bruehe != null && pos(e.rate) && e.behaelter?.einheit === 'l'
      ? fuellungen(bruehe, e.behaelter.menge, e.rate / e.wasser!, 'l') : null;
    return { restHa, bruehe, mittel, fuellungen:fl, stunden };
  }
  // Dünger, Saat, Gülle: Menge des Mittels im Behälter – nur bei gleicher Art (kg/t bzw. l/m³)
  const m = BASIS[e.einheit ?? ''], b = e.behaelter ? BASIS[e.behaelter.einheit] : null;
  const fl = mittel != null && m && b && m.art === b.art
    // Gesamt in Behälter-Einheit; „mittel“ je Füllung zurück in der Einheit des Mittels
    ? fuellungen(mittel * m.f / b.f, e.behaelter!.menge, b.f / m.f, e.behaelter!.einheit) : null;
  return { restHa, bruehe:null, mittel, fuellungen:fl, stunden };
}
