// Werte einer Arbeit einfrieren (Stufe 16) – wie ein Chargenprotokoll: eine Arbeit hält fest, was am Tag der Arbeit galt.
// Mittel: N/P/K je Einheit, n_eff, Preis je Einheit (Nachbau-Saatgut: Partiepreis); Gerät: €/ha und ha/Std.; Traktor: €/Std.
// Spätere Änderungen an den Stammdaten gelten ab jetzt; alte Einträge ändern sich nur über die Korrektur (ausdrücklich).
//
// EIN SQL für alle: App beim Speichern, Hof-Server und App beim Übernehmen einer Arbeit (sync/core.ts applyRow – eine ältere App
// schickt sie ohne Werte), und Stufe 16 für alle bestehenden Arbeiten (bestmögliche Annahme: die Stammdaten von heute).
// Reines TypeScript ohne Browser- oder Node-Zeug (lädt auch der Server).

export type WerteP = { id: string; n: number | null; p: number | null; k: number | null; n_eff: number | null; price: number | null };
export type WerteG = { id: string; cost_ha: number | null; ha_h: number | null };
/** cost_h: Kostensatz €/Std. beim Einfrieren; dp: Dieselpreis des Kostenrechners dazu */
export type WerteM = { id: string; cost_h: number | null; dp: number | null };
export type Werte = { p: WerteP | null; g: WerteG | null; m: WerteM | null };

export const WERTE_SCHEMA = 16;

/** Teile, die fehlen oder nicht mehr zur Arbeit passen (Mittel/Gerät/Traktor geändert, z. B. von einer älteren App) */
export const WERTE_FEHLEN = `(werte IS NULL OR json_extract(werte, '$.p.id') IS NOT product_id OR json_extract(werte, '$.g.id') IS NOT tool_id
  OR json_extract(werte, '$.m.id') IS NOT machine_id)`;

const behalten = (k: string, id: string, frisch: string) =>
  `json(CASE WHEN werte IS NOT NULL AND json_extract(werte, '$.${k}.id') IS ${id} THEN json_extract(werte, '$.${k}') ELSE (${frisch}) END)`;
const P = `SELECT json_object('id', p.id, 'n', p.n, 'p', p.p, 'k', p.k, 'n_eff', p.n_eff,
    'price', CASE WHEN l.cat = 'nachbau' AND p.unit = 'kg' THEN coalesce(c.price, 0) / 1000.0 + coalesce(l.clean, 0) + coalesce(l.fee, 0) ELSE p.price END)
  FROM product p LEFT JOIN seed_lot l ON l.product_id = p.id AND l.id = (CASE WHEN json_valid(measure.seed) THEN json_extract(measure.seed, '$.lot') END)
    LEFT JOIN crop c ON c.id = p.crop_id
  WHERE p.id = measure.product_id`;
const G = `SELECT json_object('id', g.id, 'cost_ha', g.cost_ha, 'ha_h', g.ha_h) FROM tool g WHERE g.id = measure.tool_id`;
const M = `SELECT json_object('id', m.id, 'cost_h', m.cost_h, 'dp', CASE WHEN json_valid(m.calc) THEN json_extract(m.calc, '$.dp') END)
  FROM machine m WHERE m.id = measure.machine_id`;

/**
 * Fehlende Werte der Arbeiten (`where`, z. B. "id = ?") aus den Stammdaten von jetzt einfrieren; passende Teile bleiben.
 * Preis wie logic.ts seedPrice (Nachbau: Erntepreis der Kultur €/t → €/kg + Reinigen/Beizen + Nachbaugebühr).
 * Achtung: Stufe 16 verwendet dieses SQL – Änderungen hier nur so, dass bestehende Werte gleich bleiben.
 */
export const werteSql = (where: string) =>
  `UPDATE measure SET werte = json_object('p', ${behalten('p', 'product_id', P)}, 'g', ${behalten('g', 'tool_id', G)}, 'm', ${behalten('m', 'machine_id', M)})
   WHERE ${WERTE_FEHLEN} AND (${where})`;

/** Werte lesen (JSON aus der Datenbank), kaputt = keine */
export function werteLesen(s: unknown): Werte | null {
  if (typeof s !== 'string' || !s) return null;
  try { const w = JSON.parse(s); return w && typeof w === 'object' ? { p:w.p ?? null, g:w.g ?? null, m:w.m ?? null } : null; } catch { return null; }
}
