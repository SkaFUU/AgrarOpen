// Hof-Server: was /api/info Fremden zeigt (O3) und Warten bei gesperrter Datenbank (O5) – server/hofinfo.ts
import { describe, it, expect, afterAll } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hofAngaben, schreibTx } from '../../../server/hofinfo.ts';
import { serverHatDaten } from './sync/anfrage';
import { migriereDatei } from './db/testDatei';

describe('/api/info für fremde Geräte (O3)', () => {
  it('fremd: kein Hofname, keine Anzahlen, nur „hat Daten“', () => {
    const i = hofAngaben(false, 'Testhof', 12, 340);
    expect(i).toEqual({ name:'', fields:1, measures:1, daten:true, verdeckt:true });
  });
  it('fremd, leerer Server: 0/0, daten false', () => {
    expect(hofAngaben(false, '', 0, 0)).toEqual({ name:'', fields:0, measures:0, daten:false, verdeckt:true });
  });
  it('nur ein Hofname ohne Schläge zählt als Betrieb', () => {
    expect(hofAngaben(false, 'Testhof', 0, 0).daten).toBe(true);
  });
  it('verbunden: alles', () => {
    expect(hofAngaben(true, 'Testhof', 12, 340)).toEqual({ name:'Testhof', fields:12, measures:340, daten:true });
  });
  it('alte App (bis 0.1.31, ohne „daten“): voller Server bleibt voll, leerer bleibt leer', () => {
    const alt = (i: { fields: number; measures: number; name: string }) => i.fields > 0 || i.measures > 0 || !!i.name;
    expect(alt(hofAngaben(false, 'Testhof', 0, 0))).toBe(true);
    expect(alt(hofAngaben(false, '', 5, 0))).toBe(true);
    expect(alt(hofAngaben(false, '', 0, 0))).toBe(false);
    expect(serverHatDaten(hofAngaben(false, '', 0, 3))).toBe(true);
  });
});

describe('Schreiben bei gesperrter Datenbank (O5)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-lock-'));
  const f = path.join(dir, 'hof.sqlite3');
  afterAll(() => fs.rmSync(dir, { recursive:true, force:true }));

  it('wartet, bis ein anderer Prozess die Schreibsperre freigibt, statt „database is locked“', () => {
    const db = new DatabaseSync(f, { timeout:5000 });
    migriereDatei(db);   // wie der Hof-Server: ganzes Schema, dann WAL
    db.exec('PRAGMA journal_mode = WAL; CREATE TABLE t (x INTEGER)');
    // anderer Prozess: hält 1,2 s eine Schreibsperre; meldet sich über eine Datei, sobald er sie hat
    const bereit = path.join(dir, 'bereit');
    const kind = `const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(${JSON.stringify(f)});
      d.exec('BEGIN IMMEDIATE'); require('node:fs').writeFileSync(${JSON.stringify(bereit)}, '1');
      const e = Date.now() + 1200; while (Date.now() < e) {} d.exec('COMMIT');`;
    // im Hintergrund starten und warten, bis die Sperre steht
    const p = spawn(process.execPath, ['-e', kind], { stdio:'ignore' });
    const bis = Date.now() + 10_000;
    while (!fs.existsSync(bereit) && Date.now() < bis) spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},50)']);
    expect(fs.existsSync(bereit)).toBe(true);
    const tx = schreibTx(db);
    const t0 = Date.now();
    // wie der Abgleich: erst lesen, dann schreiben – in einer Transaktion
    tx(() => { db.prepare('SELECT count(*) FROM t').get(); db.prepare('INSERT INTO t VALUES (1)').run(); });
    expect(Date.now() - t0).toBeGreaterThan(200);
    expect(Number((db.prepare('SELECT count(*) AS n FROM t').get() as { n: number }).n)).toBe(1);
    db.close(); p.kill();
  }, 20_000);
});
