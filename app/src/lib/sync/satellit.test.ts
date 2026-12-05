// A11/1 Stufe 20 (sat_feld) im Abgleich: nur der Hof-Server schreibt, neue Geräte bekommen die Zeilen samt Raster,
// alte Apps (Stufe 19 bzw. 0.1.25 ohne die Tabelle) übergehen sie ohne Fehler, kein Gerät kann sie schicken oder fälschen.
import { describe, it, expect, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../db/schema';
import { takeRows, applyRow, readRow, encodeRow, decodeRow, markAllSql, SYNC, NUR_SERVER, type Q } from './core';
import { initLog, logRow, pushRows, pullRows } from '../../../../server/abgleich.ts';
import { initUsers, join, invite, type Device } from '../../../../server/users.ts';

const HOF = 'ABCD-EFGH';
function open(stufen = MIGRATIONS.length, server = false) {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS.slice(0, stufen)) db.exec(m);
  const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  if (server) { q('UPDATE sync_flag SET applying = 1'); initLog(q); initUsers(q); }
  return q;
}
const asDevice = (me: { id: string; name: string; role: string }) => ({ ...me, created:'', seen:null, revoked:0 }) as Device;
const raster = Uint8Array.from([0, 12, 200, 255, 0, 90]);
const satZeile = (id = 'f1@S2C_T33UXP_20261028T095122_L2A') => ({ id, field_id:'f1', datum:'2026-10-28', szene:'S2C_T33UXP_20261028T095122_L2A',
  anteil:1, n:4, mittel:0.31, median:0.3, p5:0.12, p25:0.2, p75:0.4, p95:0.5, zone:33, x0:540000, y0:5378000, res:20, w:3, h:2, raster,
  updated:'2026-12-03T10:00:00.000Z', deleted:0 });
/** wie server/satellit.ts: Zeile schreiben und im Änderungsprotokoll als Server-Änderung führen */
function serverSchreibt(s: Q, row = satZeile()) { applyRow(s, 'sat_feld', row); logRow(s, 'sat_feld', row.id, 'srv'); }
/** Gerät holt alles (wie sync.svelte.ts: syncApply mit applyRow) – Fehler würden hier geworfen */
function holen(g: Q, s: Q, dev: Device) {
  const p = pullRows(s, dev.id, 0, false, dev.role);
  g('UPDATE sync_flag SET applying = 1');
  const ok = p.rows.map(x => applyRow(g, x.tbl, decodeRow(x.row)));
  g('UPDATE sync_flag SET applying = 0');
  return { tabellen:p.rows.map(x => x.tbl), ok };
}

let s: Q, chef: Device, sepp: Device;
beforeEach(() => {
  s = open(MIGRATIONS.length, true);
  chef = asDevice(join(s, HOF, HOF, 'Chef PC')!.me);
  sepp = asDevice(join(s, HOF, invite(s, 'Sepp', 'mitarbeit').code, '')!.me);
});

describe('Stufe 20: sat_feld', () => {
  it('ist Stufe 20, Schlüssel id, nur der Hof-Server schreibt', () => {
    expect(MIGRATIONS.length).toBe(20);
    expect(SYNC.sat_feld).toEqual(['id']);
    expect(NUR_SERVER).toContain('sat_feld');
  });

  it('neues Gerät bekommt die Zeile samt Raster über den Abgleich (Betriebsführer und Mitarbeiter)', () => {
    serverSchreibt(s);
    for (const dev of [chef, sepp]) {
      const g = open();
      const r = holen(g, s, dev);
      expect(r.tabellen).toEqual(['sat_feld']);
      const z = readRow(g, 'sat_feld', 'f1@S2C_T33UXP_20261028T095122_L2A')!;
      expect(z.median).toBe(0.3);
      expect(Array.from(z.raster as Uint8Array)).toEqual(Array.from(raster));
      // keine Merkliste: das Gerät schickt die Zeile nie zurück
      expect(g("SELECT count(*) AS n FROM sync_out")[0].n).toBe(0);
    }
  });

  it('alte App (Datenbank Stufe 19, Tabelle fehlt) übergeht sat_feld ohne Fehler – andere Zeilen kommen an', () => {
    serverSchreibt(s);
    applyRow(s, 'field', { id:'f1', name:'Hausacker', ha:4.82, updated:'2026-12-03T10:00:01.000Z', deleted:0 });
    logRow(s, 'field', 'f1', 'd-chef');
    const alt = open(19);
    let r!: ReturnType<typeof holen>;
    expect(() => { r = holen(alt, s, sepp); }).not.toThrow();
    expect(r.tabellen).toEqual(['sat_feld', 'field']);
    expect(r.ok).toEqual([false, true]);
    expect(alt("SELECT name FROM field WHERE id = 'f1'")[0].name).toBe('Hausacker');
    expect(alt("SELECT count(*) AS n FROM sqlite_master WHERE name = 'sat_feld'")[0].n).toBe(0);
  });

  it('alte App 0.1.25 (kennt die Tabelle gar nicht): applyRow mit unbekannter Tabelle → nichts, kein Fehler', () => {
    // 0.1.25 hat sat_feld nicht in SYNC – nachgestellt mit einer Tabelle, die es nirgends gibt (gleicher Weg: !SYNC[tbl] → false)
    const alt = open(19);
    expect(applyRow(alt, 'gibt_es_nicht', { id:'x', updated:'2026-12-03T10:00:00.000Z' })).toBe(false);
  });

  it('kein Gerät kann sat_feld schicken – auch der Betriebsführer nicht; die Fassung des Servers bleibt', () => {
    serverSchreibt(s);
    for (const dev of [chef, sepp]) {
      const falsch = { ...satZeile(), median:0.99, updated:'2026-12-03T11:00:00.000Z' };
      const r = pushRows(s, dev.id, dev, [{ tbl:'sat_feld', row:encodeRow(falsch) }]);
      expect(r.accepted).toBe(0);
      expect(r.back[0].tbl).toBe('sat_feld');
      expect(readRow(s, 'sat_feld', falsch.id)!.median).toBe(0.3);
      // neue Zeile eines Geräts: wird nicht angelegt
      pushRows(s, dev.id, dev, [{ tbl:'sat_feld', row:encodeRow(satZeile('f9@fremd')) }]);
      expect(readRow(s, 'sat_feld', 'f9@fremd')).toBeNull();
    }
  });

  it('Stand des Abrufs (setting satStand) schreibt nur der Hof-Server', () => {
    const r = pushRows(s, chef.id, chef, [{ tbl:'setting', row:{ key:'satStand', value:'{"ok":true}', updated:'2026-12-03T11:00:00.000Z', deleted:0 } }]);
    expect(r.accepted).toBe(0);
    expect(readRow(s, 'setting', 'satStand')).toBeNull();
    // andere Einstellungen gehen wie bisher
    expect(pushRows(s, chef.id, chef, [{ tbl:'setting', row:{ key:'module', value:'{"satellit":true}', updated:'2026-12-03T11:00:00.000Z', deleted:0 } }]).accepted).toBe(1);
  });

  it('vollständiges Nachholen (markAllSql) merkt sat_feld und satStand nicht vor', () => {
    const g = open();
    g('UPDATE sync_flag SET applying = 1');
    applyRow(g, 'sat_feld', satZeile());
    applyRow(g, 'setting', { key:'satStand', value:'{}', updated:'2026-12-03T10:00:00.000Z', deleted:0 });
    applyRow(g, 'setting', { key:'farm', value:'{}', updated:'2026-12-03T10:00:00.000Z', deleted:0 });
    g('UPDATE sync_flag SET applying = 0');
    for (const sql of markAllSql().split('\n')) g(sql);
    const vor = g('SELECT tbl, pk FROM sync_out ORDER BY tbl, pk');
    expect(vor).toEqual([{ tbl:'setting', pk:'farm' }]);
    expect(takeRows(g, 4e6).rows.map(x => x.tbl)).toEqual(['setting']);
  });

  it('Gerät legt lokal eine sat_feld-Zeile an (z. B. Beispiel-Aufnahme): keine Merkliste', () => {
    const g = open();
    applyRow(g, 'sat_feld', satZeile());   // ohne applying-Flag: es gibt schlicht keinen Trigger
    expect(g('SELECT count(*) AS n FROM sync_out')[0].n).toBe(0);
  });
});
