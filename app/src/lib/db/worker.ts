/// <reference lib="webworker" />
// Die Datenbank läuft in einem eigenen Hintergrund-Thread (Web Worker), damit die Oberfläche nie hängt.
// Gespeichert wird im privaten Dateispeicher des Browsers (OPFS) über den "SAH-Pool" von SQLite –
// der braucht keine speziellen Server-Header, die Kartenbilder funktionieren also weiter.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { MIGRATIONS } from './schema';
import { applyRow, readRow, takeRows, SYNC, pkWhere, pkParams, serverFassung, type Q, type Row, type Taken } from '../sync/core';
import { openSnapshot, type Snapshot } from './snapshot';

export type Stmt = { sql: string; params?: unknown[] };
export type Req =
  | { id: number; op: 'all' | 'run'; sql: string; params?: unknown[] }
  | { id: number; op: 'batch'; stmts: Stmt[] }
  | { id: number; op: 'export' | 'info' | 'wipe' }
  | { id: number; op: 'import'; bytes: ArrayBuffer }
  | { id: number; op: 'syncTake'; limit: number; stage?: number }
  | { id: number; op: 'syncDone'; sent: Sent[] }
  | { id: number; op: 'syncApply'; rows: { tbl: string; row: Row }[]; gleich?: boolean }
  | { id: number; op: 'syncForce'; rows: { tbl: string; pk: string; row?: Row }[] };
export type Sent = { tbl: string; pk: string; updated: unknown };
export type { Taken };

const FILE = '/agraropen.sqlite3';
let sqlite3: any, pool: any, db: any, persistent = false;
/** statt OPFS: Stand in IndexedDB sichern (Desktop-Programm unter Linux, siehe snapshot.ts) */
let snap: Snapshot | null = null, seen = 0, dirty = false, saving: Promise<void> | null = null;

function migrate() {
  const v = db.selectValue('PRAGMA user_version') as number;
  for (let i = v; i < MIGRATIONS.length; i++) {
    db.transaction(() => { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version = ${i + 1}`); });
  }
  // Bestehende Datenbank auf eine neue Stufe gebracht: beim nächsten Abgleich einmal alles vom Hof-Server holen –
  // Zeilen neuer Tabellen und Spalten, die die alte Fassung beim Abgleich übergangen hat, kommen sonst nie an
  if (v > 0 && v < MIGRATIONS.length && db.selectValue("SELECT count(*) FROM sqlite_master WHERE name = 'sync_state'"))
    db.exec("INSERT OR REPLACE INTO sync_state (k, v) VALUES ('repull', '1')");
}
function openDb(image?: Uint8Array | null) {
  if (image) {
    // Stand in eine Datenbank im Arbeitsspeicher laden; SQLite übernimmt den Speicherblock
    const { capi, wasm } = sqlite3, p = wasm.allocFromTypedArray(image);
    db = new sqlite3.oo1.DB(':memory:', 'ct');
    db.checkRc(capi.sqlite3_deserialize(db.pointer, 'main', p, image.byteLength, image.byteLength, capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE));
  } else db = persistent && !snap ? new pool.OpfsSAHPoolDb(FILE) : new sqlite3.oo1.DB(':memory:', 'ct');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate();
  seen = sqlite3.capi.sqlite3_total_changes(db);
}
/** Stand sichern; läuft schon eine Sicherung, nimmt sie die neue Änderung gleich mit */
function flush(): Promise<void> {
  dirty = true;
  saving ??= (async () => {
    try { while (dirty) { dirty = false; await snap!.save(sqlite3.capi.sqlite3_js_db_export(db)); } }
    finally { saving = null; }
  })();
  return saving;
}
async function start() {
  sqlite3 = await sqlite3InitModule();
  let image: Uint8Array | null = null;
  try {
    pool = await sqlite3.installOpfsSAHPoolVfs({ name:'agraropen' });
    persistent = true;
  } catch (e) {
    if (self.location.protocol === 'tauri:' && typeof indexedDB !== 'undefined') {
      snap = await openSnapshot();
      image = await snap.load();
      persistent = true;
    } else {
      // z. B. über http im Heimnetz: kein dauerhafter Speicher – Daten nur bis zum Neuladen
      console.warn('OPFS nicht verfügbar, Datenbank nur im Speicher:', e);
    }
  }
  openDb(image);
  if (snap) await flush();   // neu angelegt oder neue Aufbau-Stufe
}
const ready = start();

const rows = (sql: string, params: unknown[] = []) =>
  db.exec({ sql, bind:params.length ? params : undefined, rowMode:'object', returnValue:'resultRows' });

async function handle(r: Req): Promise<unknown> {
  await ready;
  switch (r.op) {
    case 'all': return rows(r.sql, r.params);
    case 'run': rows(r.sql, r.params); return db.changes();
    case 'batch': db.transaction(() => r.stmts.forEach(s => rows(s.sql, s.params))); return r.stmts.length;
    case 'info': return { persistent, sqlite:sqlite3.version.libVersion, schema:db.selectValue('PRAGMA user_version') };
    case 'export': return persistent ? pool.exportFile(FILE) : sqlite3.capi.sqlite3_js_db_export(db);
    case 'import':
      if (!persistent) throw new Error('Wiederherstellen geht nur mit dauerhaftem Speicher (https oder localhost).');
      if (snap) {
        const bytes = new Uint8Array(r.bytes);
        if (new TextDecoder().decode(bytes.subarray(0, 15)) !== 'SQLite format 3') throw new Error('Das ist keine AgrarOpen-Sicherung.');
        db.close(); openDb(bytes); await flush(); return true;
      }
      db.close(); await pool.importDb(FILE, r.bytes); openDb(); return true;
    case 'wipe':
      db.close();
      if (snap) { await snap.clear(); openDb(); await flush(); return true; }
      if (persistent) pool.unlink(FILE); openDb(); return true;
    case 'syncTake': return takeRows(q, r.limit, r.stage ?? Infinity);
    case 'syncDone':
      // nur abhaken, was seit dem Schicken nicht wieder geändert wurde
      db.transaction(() => r.sent.forEach(s => {
        const cur = readRow(q, s.tbl, s.pk);
        if (!cur || cur.updated === s.updated) rows('DELETE FROM sync_out WHERE tbl = ? AND pk = ?', [s.tbl, s.pk]);
      }));
      return true;
    case 'syncApply': {
      let n = 0;
      db.transaction(() => {
        rows('UPDATE sync_flag SET applying = 1');
        try { for (const x of r.rows) if (applyRow(q, x.tbl, x.row, !!r.gleich)) n++; }
        finally { rows('UPDATE sync_flag SET applying = 0'); }
      });
      return n;
    }
    case 'syncForce':
      // Der Hof-Server hat Änderungen nicht angenommen (Rolle) oder selbst ergänzt: seine Fassung gilt, auch wenn sie älter ist
      db.transaction(() => {
        rows('UPDATE sync_flag SET applying = 1');
        try {
          for (const x of r.rows) {
            if (!SYNC[x.tbl]) continue;
            // Spalten, die ein älterer Hof-Server nicht kennt, behalten (sync/core.ts serverFassung)
            const cur = x.row ? readRow(q, x.tbl, x.pk) : null;
            rows(`DELETE FROM ${x.tbl} WHERE ${pkWhere(x.tbl)}`, pkParams(x.tbl, x.pk));
            if (x.tbl === 'measure') rows('DELETE FROM measure_field WHERE measure_id = ?', [x.pk]);
            if (x.row) applyRow(q, x.tbl, serverFassung(cur, x.row));
            rows('DELETE FROM sync_out WHERE tbl = ? AND pk = ?', [x.tbl, x.pk]);
          }
        } finally { rows('UPDATE sync_flag SET applying = 0'); }
      });
      return r.rows.length;
  }
}

const q: Q = (sql, params = []) => rows(sql, params);

self.onmessage = async (ev: MessageEvent<Req>) => {
  const r = ev.data;
  try {
    const result = await handle(r);
    // erst antworten, wenn die Änderung gesichert ist
    if (snap) { const n = sqlite3.capi.sqlite3_total_changes(db); if (n !== seen) { seen = n; await flush(); } }
    postMessage({ id:r.id, result });
  }
  catch (e: any) { postMessage({ id:r.id, error:String(e?.message ?? e) }); }
};
