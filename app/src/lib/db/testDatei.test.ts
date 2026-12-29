// A14: Tests mit einer Datenbank-DATEI migrieren je Stufe in einer Transaktion (wie der Hof-Server) –
// sonst schreibt jede Anweisung einzeln auf die Platte und die Tests werden unter Last langsamer als 5 s.
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIGRATIONS } from './schema';
import { migriereDatei } from './testDatei';

const schemaVon = (db: DatabaseSync) => db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all();

describe('migriereDatei (nur Tests)', () => {
  it('gleiches Schema wie Anweisung für Anweisung, Stufe vermerkt, Datei ohne WAL', () => {
    const datei = path.join(os.tmpdir(), `ao-testdatei-${process.pid}-${Date.now()}.sqlite3`);
    const db = new DatabaseSync(datei);
    try {
      migriereDatei(db);
      const roh = new DatabaseSync(':memory:');
      for (const m of MIGRATIONS) roh.exec(m);
      expect(schemaVon(db)).toEqual(schemaVon(roh));
      expect((db.prepare('PRAGMA user_version').get() as any).user_version).toBe(MIGRATIONS.length);
      expect((db.prepare('PRAGMA journal_mode').get() as any).journal_mode).not.toBe('wal');   // Bytes stehen in der Datei selbst
      expect((db.prepare('SELECT count(*) n FROM sync_flag').get() as any).n).toBe(1);
      roh.close();
    } finally { db.close(); for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(datei + s, { force:true }); }
  });

  it('jeder Test mit einer Datenbank-Datei nutzt migriereDatei (keine Schleife Anweisung für Anweisung auf der Platte)', () => {
    const wurzel = fileURLToPath(new URL('..', import.meta.url));   // app/src/lib
    const dateien: string[] = [];
    const such = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes:true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) such(p); else if (e.name.endsWith('.test.ts')) dateien.push(p);
    } };
    such(wurzel);
    const mitDatei = dateien.filter(p => /os\.tmpdir\(\)/.test(fs.readFileSync(p, 'utf8')) && /new DatabaseSync\(\s*[a-z]/i.test(fs.readFileSync(p, 'utf8')));
    expect(mitDatei.map(p => path.basename(p)).sort()).toEqual(['abgleich.test.ts', 'hofinfo.test.ts', 'testDatei.test.ts', 'users.test.ts']);
    for (const p of mitDatei) {
      const src = fs.readFileSync(p, 'utf8');
      // Variable, die auf eine Datei zeigt → danach kein „for (const m of MIGRATIONS) <variable>.exec(m)“
      for (const [, v] of src.matchAll(/(?:const|let)\s+(\w+)\s*=\s*new DatabaseSync\(\s*(?:datei|file)\s*\)/g))
        expect(src, `${path.basename(p)}: ${v}`).not.toMatch(new RegExp(`of MIGRATIONS[^)]*\\)\\s*${v}\\.exec\\(`));
      if (!p.endsWith('testDatei.test.ts')) expect(src).toContain('migriereDatei(');
    }
  });
});
