// Tierhaltung Stufe 1 (Schema-Stufe 14): Bestand je Jahr, Lager für Wirtschaftsdünger, Abgaben an andere Betriebe.
// Kein Herdenmanagement. Rechnen (N-Anfall, Lagerraum, 170 kg) tut das Länderpaket (LAND.tierhaltung), hier nur Daten.
// Mit Hof-Server erst, wenn er Stufe 14 hat – sonst kämen die Einträge nicht auf die anderen Geräte.
import { db, now, uid } from './db/client';
import type { Stmt } from './db/worker';
import { data, load, type WdAbgabe, type WdArt } from './data.svelte';
import { sync } from './sync/sync.svelte';
import { say } from './nav.svelte';
import { LAND } from './laender/index';
import { fmt } from './fmt';
import { modul } from './module';

export const TIERE_SCHEMA = 14;
/** Datenbank (und Hof-Server) können Tierhaltung speichern */
export const tiereMoeglich = () => data.info.schema >= TIERE_SCHEMA && (!sync.conf || sync.schema >= TIERE_SCHEMA);
export const tiereServerAlt = () => !!sync.conf && sync.schema >= 0 && sync.schema < TIERE_SCHEMA;
/** Modul „Tiere“ (Einrichten → Betrieb → Module): Reiter Tiere, Abgabe, Lager-Hinweise – nur Anzeige */
export const tiereModul = () => !!LAND.tierhaltung && modul('tiere');
/**
 * Tierhaltung in der Rechnung (NAPV-Bilanz, 170 kg – Pflicht, bleibt im Kern): Modul ein ODER Bestand eingetragen.
 * Ein ausgeschaltetes Modul blendet nur aus; ein eingetragener Bestand zählt weiter.
 */
export const tierhaltung = () => !!LAND.tierhaltung && (modul('tiere') || data.tiere.length > 0);

const del = (tbl: string, id: string, t: string): Stmt => ({ sql:`UPDATE ${tbl} SET deleted = ?, updated = ? WHERE id = ?`, params:[1, t, id] });
const undel = (tbl: string, id: string, t: string): Stmt => ({ sql:`UPDATE ${tbl} SET deleted = ?, updated = ? WHERE id = ?`, params:[0, t, id] });
/** Löschen mit 6 Sekunden „Rückgängig“ (deleted = 1, damit es auf allen Geräten ankommt) */
async function loeschen(tbl: string, id: string, was: string) {
  await db.batch([del(tbl, id, now())]); await load();
  say(`${was} gelöscht`, { label:'Rückgängig', run:async () => { await db.batch([undel(tbl, id, now())]); await load(); say(`${was} wieder da`); } });
}

// ---------- Bestand ----------
export async function saveBestand(b: { id?: string | null; year: number; art: string; plaetze: number; weideMonate?: number | null; note?: string | null }) {
  if (!(b.plaetze >= 0)) throw new Error('Bitte die Tierplätze eintragen');
  const t = now();
  if (b.id) await db.run('UPDATE tier_bestand SET year = ?, art = ?, plaetze = ?, weide_monate = ?, note = ?, updated = ? WHERE id = ?',
    [b.year, b.art, b.plaetze, b.weideMonate ?? null, b.note?.trim() || null, t, b.id]);
  else await db.run('INSERT INTO tier_bestand (id, year, art, plaetze, weide_monate, note, updated) VALUES (?,?,?,?,?,?,?)',
    [uid('t'), b.year, b.art, b.plaetze, b.weideMonate ?? null, b.note?.trim() || null, t]);
  await load();
}
export const deleteBestand = (id: string) => loeschen('tier_bestand', id, 'Tierart');
/** Bestand des Vorjahres ins Jahr übernehmen (Arten, die es im Jahr schon gibt, bleiben) */
export async function vorjahrUebernehmen(year: number) {
  const da = new Set(data.tiere.filter(x => x.year === year).map(x => x.art)), t = now();
  const neu = data.tiere.filter(x => x.year === year - 1 && !da.has(x.art));
  if (!neu.length) { say(`Im Jahr ${year - 1} ist nichts eingetragen, was ${year} noch fehlt`); return 0; }
  await db.batch(neu.map(x => ({ sql:'INSERT INTO tier_bestand (id, year, art, plaetze, weide_monate, note, updated) VALUES (?,?,?,?,?,?,?)',
    params:[uid('t'), year, x.art, x.plaetze, x.weideMonate, x.note, t] })));
  await load(); say(`${neu.length} ${neu.length === 1 ? 'Tierart' : 'Tierarten'} aus ${year - 1} übernommen`);
  return neu.length;
}

// ---------- Lager ----------
export async function saveLager(l: { id?: string | null; name: string; art: WdArt; volumen?: number | null; flaeche?: number | null; hoehe?: number | null; note?: string | null }) {
  const t = now(), v = l.art === 'festmist' ? [null, l.flaeche ?? null, l.hoehe ?? null] : [l.volumen ?? null, null, null];
  if (l.id) await db.run('UPDATE wd_lager SET name = ?, art = ?, volumen = ?, flaeche = ?, hoehe = ?, note = ?, updated = ? WHERE id = ?',
    [l.name.trim() || 'Lager', l.art, ...v, l.note?.trim() || null, t, l.id]);
  else await db.run('INSERT INTO wd_lager (id, name, art, volumen, flaeche, hoehe, note, updated) VALUES (?,?,?,?,?,?,?,?)',
    [uid('w'), l.name.trim() || 'Lager', l.art, ...v, l.note?.trim() || null, t]);
  await load();
}
export const deleteLager = (id: string) => loeschen('wd_lager', id, 'Lager');
/** nutzbares Volumen eines Lagers in m³ (Festmist: Fläche × Stapelhöhe) */
export const lagerM3 = (l: { art: WdArt; volumen: number | null; flaeche: number | null; hoehe: number | null }) =>
  l.art === 'festmist' ? (l.flaeche ?? 0) * (l.hoehe ?? 0) : (l.volumen ?? 0);

// ---------- Abgabe ----------
export type AbgabeNeu = Omit<WdAbgabe, 'id'>;
export async function addAbgabe(a: AbgabeNeu) {
  if (!(a.nKg > 0)) throw new Error('Bitte die Stickstoffmenge (kg N) eintragen');
  const id = uid('a');
  await db.run('INSERT INTO wd_abgabe (id, at, an, art, menge, einheit, n_kg, beleg, note, updated) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [id, a.at, a.an?.trim() || null, a.art ?? null, a.menge ?? null, a.einheit ?? null, a.nKg, a.beleg?.trim() || null, a.note?.trim() || null, now()]);
  await load();
  say(`Abgabe eingetragen: ${fmt(a.nKg)} kg N${a.an ? ' an ' + a.an.trim() : ''}`);
  return id;
}
export const deleteAbgabe = (id: string) => loeschen('wd_abgabe', id, 'Abgabe');
