// Zeile anlegen oder ändern – OHNE „INSERT … ON CONFLICT DO UPDATE“.
// Grund: SQLite wendet die Konfliktregel eines Upserts auch auf die Befehle in den Triggern an. Das „INSERT OR IGNORE
// INTO sync_out“ der Abgleich-Trigger (sync/core.ts) wird dadurch zu einem Fehler, sobald die Zeile schon vorgemerkt
// ist – also bei der zweiten Änderung derselben Zeile, bevor sie beim Hof-Server war (offline immer).
// Darum: zuerst UPDATE, dann INSERT nur, wenn es die Zeile noch nicht gibt. Beides in einem Paket (db.batch).
import type { Stmt } from './worker';

/** Wert, der beim Ändern nur überschreibt, wenn er nicht leer ist (`spalte = coalesce(?, spalte)`) */
export type Keep = { keep: unknown };
const isKeep = (v: unknown): v is Keep => !!v && typeof v === 'object' && 'keep' in (v as object);

/**
 * @param key   Schlüsselspalten, z. B. { field_id, year }
 * @param ins   Spalten nur fürs Anlegen (zusätzlich zu `set`)
 * @param set   Spalten fürs Ändern und Anlegen
 */
export function upsert(tbl: string, key: Record<string, unknown>, set: Record<string, unknown>, ins: Record<string, unknown> = {}): Stmt[] {
  const k = Object.keys(key), where = k.map(c => `${c} = ?`).join(' AND '), kv = k.map(c => key[c]);
  const s = Object.keys(set);
  const upd: Stmt = { sql:`UPDATE ${tbl} SET ${s.map(c => isKeep(set[c]) ? `${c} = coalesce(?, ${c})` : `${c} = ?`).join(', ')} WHERE ${where}`,
    params:[...s.map(c => isKeep(set[c]) ? (set[c] as Keep).keep : set[c]), ...kv] };
  const all = { ...key, ...ins, ...Object.fromEntries(s.map(c => [c, isKeep(set[c]) ? (set[c] as Keep).keep : set[c]])) };
  const cols = Object.keys(all);
  const add: Stmt = { sql:`INSERT INTO ${tbl} (${cols.join(', ')}) SELECT ${cols.map(() => '?').join(', ')} WHERE NOT EXISTS (SELECT 1 FROM ${tbl} WHERE ${where})`,
    params:[...cols.map(c => all[c]), ...kv] };
  return [upd, add];
}
