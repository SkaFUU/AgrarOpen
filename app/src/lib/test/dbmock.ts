/// <reference types="node" />
// Für Tests: db/client über eine echte SQLite-Datenbank im Speicher (alle Stufen, mit Abgleich-Triggern) statt des Web-Workers.
// Verwendung: vi.mock('../db/client', async () => (await import('../test/dbmock')).client);  dann neu(…) und load() wie in der App.
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../db/schema';
import type { Stmt } from '../db/worker';

export const T = { sq:null as DatabaseSync | null, batches:0, now:'2026-11-13T08:00:00.000Z', bis:MIGRATIONS.length };
const clean = (p: unknown[] = []) => p.map(v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v) as any[];
const sq = () => T.sq!;

/** Neue Datenbank bis Stufe `bis` (Standard: alle), dann die Befehle (z. B. demoStmts()) */
export function neu(stmts: Stmt[] = [], bis = MIGRATIONS.length) {
  T.sq = new DatabaseSync(':memory:'); T.batches = 0; T.bis = bis;
  for (let v = 0; v < bis; v++) { T.sq.exec(MIGRATIONS[v]); T.sq.exec(`PRAGMA user_version = ${v + 1}`); }
  for (const s of stmts) T.sq.prepare(s.sql).run(...clean(s.params));
  return T.sq;
}
export const alle = (sql: string, p: unknown[] = []) => sq().prepare(sql).all(...clean(p)) as Record<string, any>[];

export const client = {
  now:() => T.now,
  uid:(p: string) => p + Math.random().toString(36).slice(2, 10),
  db:{
    all:async (sql: string, p?: unknown[]) => alle(sql, p),
    get:async (sql: string, p?: unknown[]) => alle(sql, p)[0],
    run:async (sql: string, p?: unknown[]) => Number(sq().prepare(sql).run(...clean(p)).changes),
    batch:async (st: Stmt[]) => {
      T.batches++; sq().exec('BEGIN');
      try { for (const s of st) sq().prepare(s.sql).run(...clean(s.params)); sq().exec('COMMIT'); } catch (e) { sq().exec('ROLLBACK'); throw e; }
      return st.length;
    },
    info:async () => ({ persistent:false, sqlite:'node', schema:T.bis }),
    wipe:async () => { neu([], T.bis); return true; },
  },
};
