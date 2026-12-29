// O8: Ein Gerät wurde am Hof-Server ersetzt oder entfernt („Gerät unbekannt“) – beim Neu-Verbinden mit demselben Hof
// („Daten vom Hof-Server übernehmen“) gingen seine noch nicht abgeglichenen Einträge mit dem Leeren der Datenbank verloren.
// Darum vorher aus der Merkliste holen, nach dem ersten Holen wieder einspielen und wieder vormerken.
import { SYNC, NUR_CHEF, NUR_SERVER, type Row, type Taken } from './core';

type Role = 'chef' | 'mitarbeit' | 'ansehen';
export type Offen = { rows: { tbl: string; row: Row }[]; sent: { tbl: string; pk: string }[] };

/** Nur beim selben Hof-Server (Server-ID von der alten Verbindung oder vom „Verbindung lösen“) und nur beim Übernehmen */
export const behaltenBeiTake = (how: 'take' | 'give', vorher: string | undefined, serverId: string) => how === 'take' && !!vorher && vorher === serverId;

/** Zusatz für die Meldung nach dem Verbinden. n = wieder eingespielt und vorgemerkt. „vorgemerkt“, nicht „angekommen“:
 *  Der Hof-Server prüft die Rechte wie immer (ein Mitarbeiter mit neuer Geräte-ID ändert früher abgeglichene Arbeiten nicht mehr). */
export const behaltenText = (n: number | undefined) => n ? ` – ${n === 1 ? '1 noch nicht abgeglichener Eintrag' : `${n} noch nicht abgeglichene Einträge`} dieses Geräts wieder zum Abgleich vorgemerkt` : '';

/** Nötige Teile der Datenbank (db/client) – hier, damit es ohne Worker testbar ist */
export type EinspielDb = {
  syncApply(rows: Offen['rows']): Promise<unknown>;
  batch(stmts: { sql: string; params: unknown[] }[]): Promise<unknown>;
};
/**
 * Nach dem ersten Holen einspielen (die jüngere Fassung gilt) und wieder vormerken. Fehlt ein Verweis (z. B. am Hof-Server
 * ganz entfernt), einzeln, damit der Rest bleibt. Gibt zurück, wie viele wirklich eingespielt und vorgemerkt sind.
 */
export async function einspielen(d: EinspielDb, o: Offen): Promise<number> {
  const vormerken = (s: Offen['sent']) => d.batch(s.map(x => ({ sql:'INSERT OR IGNORE INTO sync_out (tbl, pk) VALUES (?, ?)', params:[x.tbl, x.pk] })));
  try { await d.syncApply(o.rows); await vormerken(o.sent); return o.rows.length; }
  catch {
    let n = 0;
    for (let i = 0; i < o.rows.length; i++) {
      try { await d.syncApply([o.rows[i]]); await vormerken([o.sent[i]]); n++; } catch (e) { console.warn('Eintrag nicht wiederhergestellt', o.sent[i], e); }
    }
    return n;
  }
}

/**
 * Was davon zurückkommt: nichts für „Nur ansehen“ (darf nichts schicken), Pacht nur für den Betriebsführer.
 * Reihenfolge wie SYNC (Kulturen und Schläge vor den Arbeiten), damit Verweise beim Einspielen schon da sind.
 */
export function behalten(t: Pick<Taken, 'rows' | 'sent'>, role: Role): Offen {
  if (role === 'ansehen') return { rows:[], sent:[] };
  const weg = (tbl: string) => !SYNC[tbl] || NUR_SERVER.includes(tbl) || (role !== 'chef' && NUR_CHEF.includes(tbl));
  const ord = Object.keys(SYNC), pos = (tbl: string) => ord.indexOf(tbl);
  const idx = t.rows.map((_, i) => i).filter(i => !weg(t.rows[i].tbl)).sort((a, b) => pos(t.rows[a].tbl) - pos(t.rows[b].tbl) || a - b);
  return { rows:idx.map(i => t.rows[i]), sent:idx.map(i => ({ tbl:t.sent[i].tbl, pk:t.sent[i].pk })) };
}
