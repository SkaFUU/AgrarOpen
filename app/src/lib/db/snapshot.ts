// Dauerhafter Speicher dort, wo es OPFS nicht gibt (Desktop-Programm unter Linux: WebKitGTK kann keine Sync-Dateizugriffe).
// SQLite läuft im Arbeitsspeicher; nach jeder Änderung wandert der Stand in IndexedDB – in Stücken, geschrieben werden nur
// die geänderten, alle in einer Transaktion. Ein Abbruch mittendrin lässt also den vorigen, vollständigen Stand stehen.

export const CHUNK = 64 * 1024;

/** Nummern der Stücke, in denen sich next von prev unterscheidet (prev null = alle) */
export function changedChunks(prev: Uint8Array | null, next: Uint8Array, size = CHUNK): number[] {
  const out: number[] = [], n = Math.ceil(next.length / size);
  for (let c = 0; c < n; c++) {
    const a = c * size, b = Math.min(a + size, next.length);
    if (!prev || prev.length < b) { out.push(c); continue; }
    for (let i = a; i < b; i++) if (prev[i] !== next[i]) { out.push(c); break; }
  }
  return out;
}

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const finished = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });

export type Snapshot = { load(): Promise<Uint8Array | null>; save(bytes: Uint8Array): Promise<void>; clear(): Promise<void> };

export async function openSnapshot(name = 'agraropen-db'): Promise<Snapshot> {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('chunks'); req.result.createObjectStore('meta'); };
  const idb = await done(req);
  let last: Uint8Array | null = null;
  return {
    async load() {
      const t = idb.transaction(['chunks', 'meta'], 'readonly');
      const len = await done(t.objectStore('meta').get('length')) as number | undefined;
      if (!len) return null;
      const out = new Uint8Array(len), n = Math.ceil(len / CHUNK);
      const parts = await Promise.all(Array.from({ length:n }, (_, c) => done(t.objectStore('chunks').get(c)) as Promise<ArrayBuffer | undefined>));
      parts.forEach((p, c) => { if (!p) throw new Error('Gespeicherte Datenbank ist unvollständig.'); out.set(new Uint8Array(p), c * CHUNK); });
      last = out.slice();
      return out;
    },
    async save(bytes) {
      const list = changedChunks(last, bytes), shorter = !!last && last.length > bytes.length;
      if (!list.length && !shorter && last?.length === bytes.length) return;
      const t = idb.transaction(['chunks', 'meta'], 'readwrite', { durability:'strict' } as IDBTransactionOptions);
      const chunks = t.objectStore('chunks'), end = Math.ceil(bytes.length / CHUNK);
      for (const c of list) chunks.put(bytes.slice(c * CHUNK, Math.min((c + 1) * CHUNK, bytes.length)).buffer, c);
      if (shorter) chunks.delete(IDBKeyRange.lowerBound(end));
      t.objectStore('meta').put(bytes.length, 'length');
      await finished(t);
      last = bytes;
    },
    async clear() {
      const t = idb.transaction(['chunks', 'meta'], 'readwrite');
      t.objectStore('chunks').clear(); t.objectStore('meta').clear();
      await finished(t);
      last = null;
    },
  };
}
