// Zugriff auf die Datenbank aus der Oberfläche. Jede Abfrage geht an den Hintergrund-Thread (worker.ts).
import type { Req, Stmt, Sent, Taken } from './worker';

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type:'module' });
const waiting = new Map<number, Pending>();
let next = 0;

worker.onmessage = (ev: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
  const w = waiting.get(ev.data.id); if (!w) return;
  waiting.delete(ev.data.id);
  if (ev.data.error) w.reject(new Error(ev.data.error)); else w.resolve(ev.data.result);
};

type Msg = Req extends infer R ? R extends { id: number } ? Omit<R, 'id'> : never : never;
function call<T>(msg: Msg, transfer: Transferable[] = []): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id }, transfer);
  });
}
// SQLite kennt kein undefined/true/false – vorher umwandeln
const clean = (p: unknown[] = []) => p.map(v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);

export const db = {
  all: <T = Record<string, any>>(sql: string, params?: unknown[]) => call<T[]>({ op:'all', sql, params:clean(params) }),
  get: async <T = Record<string, any>>(sql: string, params?: unknown[]) => (await db.all<T>(sql, params))[0] as T | undefined,
  run: (sql: string, params?: unknown[]) => call<number>({ op:'run', sql, params:clean(params) }),
  batch: (stmts: Stmt[]) => call<number>({ op:'batch', stmts:stmts.map(s => ({ sql:s.sql, params:clean(s.params) })) }),
  info: () => call<{ persistent: boolean; sqlite: string; schema: number }>({ op:'info' }),
  exportFile: () => call<Uint8Array>({ op:'export' }),
  importFile: (bytes: ArrayBuffer) => call<boolean>({ op:'import', bytes }, [bytes]),
  wipe: () => call<boolean>({ op:'wipe' }),
  /** stage: Stufe des Hof-Servers – Tabellen neuerer Stufen bleiben vorgemerkt (sync/core.ts takeRows) */
  syncTake: (limit: number, stage?: number) => call<Taken>({ op:'syncTake', limit, stage }),
  syncDone: (sent: Sent[]) => call<boolean>({ op:'syncDone', sent }),
  syncApply: (rows: { tbl: string; row: Record<string, unknown> }[], gleich = false) => call<number>({ op:'syncApply', rows, gleich }),
  syncForce: (rows: { tbl: string; pk: string; row?: Record<string, unknown> }[]) => call<number>({ op:'syncForce', rows })
};

export const now = () => new Date().toISOString();
export const uid = (prefix: string) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
