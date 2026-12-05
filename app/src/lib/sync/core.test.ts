/// <reference types="node" />
// Abgleich-Kern mit echter SQLite-Datenbank (dieselben Tabellen und Trigger wie in der App)
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../db/schema';
import { applyRow, readRow, markAllSql, encodeRow, decodeRow, nachholen, stufeFragen, pkOf, SYNC, alteAppSchlaegeBehalten, serverFassung, type Q } from './core';
import { upsert } from '../db/upsert';
import { lvlLesen, lvlSchreiben } from '../core/ertragslage';
import { werteSql as werteSqlTest } from '../core/werte';

function open() {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) db.exec(m);
  const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  const out = () => q('SELECT tbl, pk FROM sync_out ORDER BY tbl, pk').map(r => r.tbl + ':' + r.pk);
  const applying = (on: boolean) => q(`UPDATE sync_flag SET applying = ${on ? 1 : 0}`);
  return { db, q, out, applying };
}

describe('Abgleich', () => {
  it('merkt eigene Änderungen vor und setzt den Zeitstempel selbst', () => {
    const { q, out } = open();
    q("INSERT INTO field (id, name, ha) VALUES ('f1', 'Hausacker', 4.5)");
    q("INSERT INTO rotation (field_id, year, crop_id) VALUES ('f1', 2026, 'WW')");
    q("INSERT INTO setting (key, value) VALUES ('farm', '{}')");
    expect(out()).toEqual(['field:f1', 'rotation:f1|2026', 'setting:farm']);
    const u1 = String(q("SELECT updated FROM field WHERE id = 'f1'")[0].updated);
    expect(u1).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    q("UPDATE field SET updated = '2000-01-01T00:00:00.000Z' WHERE id = 'f1'");   // ausdrücklich gesetzt → bleibt
    expect(q("SELECT updated FROM field WHERE id = 'f1'")[0].updated).toBe('2000-01-01T00:00:00.000Z');
    q("UPDATE field SET name = 'Neu' WHERE id = 'f1'");                            // ohne Zeitstempel → wird gesetzt
    expect(String(q("SELECT updated FROM field WHERE id = 'f1'")[0].updated) > '2000').toBe(true);
  });

  it('eine Arbeit reist mit ihren Schlägen; Schläge merken die Arbeit vor', () => {
    const { q, out } = open();
    q("INSERT INTO measure (id, at, type, updated) VALUES ('m1', '2026-11-06T09:00', 'boden', '2026-11-06T09:00:00.000Z')");
    q('DELETE FROM sync_out');
    q("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m1', 'f1', 'WW', 4.5)");
    expect(out()).toEqual(['measure:m1']);
    expect(readRow(q, 'measure', 'm1')?._fields).toEqual([{ field_id:'f1', crop_id:'WW', ha:4.5 }]);
  });

  it('übernimmt nur Jüngeres, ohne es wieder vorzumerken', () => {
    const { q, out, applying } = open();
    q("INSERT INTO field (id, name, ha, updated) VALUES ('f1', 'Hier', 1, '2026-11-06T10:00:00.000Z')");
    q('DELETE FROM sync_out');
    applying(true);
    expect(applyRow(q, 'field', { id:'f1', name:'Älter', ha:2, updated:'2026-11-06T09:00:00.000Z', deleted:0 })).toBe(false);
    expect(applyRow(q, 'field', { id:'f1', name:'Gleich', ha:2, updated:'2026-11-06T10:00:00.000Z', deleted:0 })).toBe(false);
    expect(applyRow(q, 'field', { id:'f1', name:'Jünger', ha:3, updated:'2026-11-06T11:00:00.000Z', deleted:0, extra:'neue Spalte' })).toBe(true);
    expect(applyRow(q, 'measure', { id:'m9', at:'x', type:'ernte', updated:'2026-11-06T11:00:00.000Z', deleted:0, _fields:[{ field_id:'f1', crop_id:null, ha:3 }] })).toBe(true);
    expect(applyRow(q, 'nix; DROP TABLE field', { id:'x' })).toBe(false);
    applying(false);
    expect(q("SELECT name, ha FROM field WHERE id = 'f1'")[0]).toEqual({ name:'Jünger', ha:3 });
    expect(q("SELECT count(*) AS n FROM measure_field WHERE measure_id = 'm9'")[0].n).toBe(1);
    expect(out()).toEqual([]);
  });

  it('erster Abgleich mit leerem Server: alles vormerken', () => {
    const { db, q, out, applying } = open();
    applying(true);
    q("INSERT INTO crop (id, name) VALUES ('WW', 'Winterweizen')");
    q("INSERT INTO rotation (field_id, year, crop_id) VALUES ('f1', 2025, 'WW')");
    applying(false);
    expect(out()).toEqual([]);
    db.exec(markAllSql());   // mehrere Befehle auf einmal, wie in der App
    expect(out()).toEqual(['crop:WW', 'rotation:f1|2025']);
  });

  it('zweimal dieselbe Zeile ändern, bevor sie beim Hof-Server war (Upsert-Fehler bis 0.1.16)', () => {
    const { q, out } = open();
    const run = (st: { sql: string; params?: unknown[] }[]) => st.forEach(s => q(s.sql, s.params));
    // so hat es die App früher gemacht: der zweite Upsert scheitert am vorgemerkten sync_out-Eintrag
    const alt = (c: string) => q(`INSERT INTO rotation (field_id, year, crop_id, updated) VALUES ('f1', 2027, ?, '2026-11-12T09:00:00.000Z')
      ON CONFLICT (field_id, year) DO UPDATE SET crop_id = excluded.crop_id`, [c]);
    alt('WG');
    expect(() => alt('TR')).toThrow(/UNIQUE/);
    // jetzt: UPDATE + INSERT, beliebig oft
    for (const c of ['TR', 'KM', 'SO']) run(upsert('rotation', { field_id:'f1', year:2027 }, { crop_id:c, deleted:0, updated:'2026-11-12T09:00:00.000Z' }));
    run(upsert('rotation', { field_id:'f2', year:2027 }, { crop_id:'WW' }));
    expect(q("SELECT field_id, crop_id FROM rotation ORDER BY field_id")).toEqual([{ field_id:'f1', crop_id:'SO' }, { field_id:'f2', crop_id:'WW' }]);
    for (const v of ['1', '2']) run(upsert('setting', { key:'ffOk' }, { value:v }));
    expect(q("SELECT value FROM setting WHERE key = 'ffOk'")[0].value).toBe('2');
    // coalesce: leerer Wert lässt das Vorhandene stehen
    run(upsert('rotation', { field_id:'f1', year:2027 }, { codes:{ keep:'DIV' } }));
    run(upsert('rotation', { field_id:'f1', year:2027 }, { codes:{ keep:null } }));
    expect(q("SELECT codes FROM rotation WHERE field_id = 'f1'")[0].codes).toBe('DIV');
    expect(out()).toEqual(['rotation:f1|2027', 'rotation:f2|2027', 'setting:ffOk']);
  });

  it('Stufe 12: Wirtschaftsweise gleicht ab, neue Spalten reisen mit', () => {
    const { q, out, applying } = open();
    q("INSERT INTO ww (field_id, year, art, beginn) VALUES ('f1', 2026, 'umst', '2025-09-01')");
    q("INSERT INTO product (id, kind, name, unit, bio, bio_src) VALUES ('p1', 'dueng', 'Biodünger', 'kg', 1, 'InfoXgen')");
    expect(out()).toEqual(['product:p1', 'ww:f1|2026']);
    expect(readRow(q, 'ww', 'f1|2026')).toMatchObject({ art:'umst', beginn:'2025-09-01' });
    expect(readRow(q, 'product', 'p1')).toMatchObject({ bio:1, bio_src:'InfoXgen' });
    applying(true);
    expect(applyRow(q, 'ww', { field_id:'f2', year:2027, art:'bio', beginn:null, updated:'2026-11-12T10:00:00.000Z', deleted:0 })).toBe(true);
    applying(false);
    expect(q("SELECT art FROM ww WHERE field_id = 'f2'")[0].art).toBe('bio');
  });

  it('alte Datenbank (bis Stufe 11) nimmt Zeilen mit den neuen Spalten an, ohne zu brechen', () => {
    const db = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS.slice(0, 11)) db.exec(m);
    const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
    q('UPDATE sync_flag SET applying = 1');
    expect(applyRow(q, 'product', { id:'p1', kind:'dueng', name:'Biodünger', unit:'kg', bio:1, bio_src:'x', herkunft:'bio', updated:'2026-11-12T10:00:00.000Z', deleted:0 })).toBe(true);
    expect(q("SELECT name FROM product WHERE id = 'p1'")[0].name).toBe('Biodünger');
  });

  it('Stufe 13: Zukauf gleicht ab, Löschen kommt als deleted = 1 an', () => {
    const { q, out, applying } = open();
    q("INSERT INTO zukauf (id, at, product_id, menge, lieferant) VALUES ('z1', '2026-03-02', 'p1', 1000, 'Lagerhaus')");
    expect(out()).toEqual(['zukauf:z1']);
    expect(readRow(q, 'zukauf', 'z1')).toMatchObject({ menge:1000, lieferant:'Lagerhaus', deleted:0 });
    applying(true);
    expect(applyRow(q, 'zukauf', { id:'z1', at:'2026-03-02', product_id:'p1', menge:1000, deleted:1, updated:'2099-01-01T00:00:00.000Z' })).toBe(true);
    applying(false);
    expect(q("SELECT deleted FROM zukauf WHERE id = 'z1'")[0].deleted).toBe(1);
  });

  it('Datenbank bis Stufe 12 läuft weiter (Stufe 13 kommt nur dazu)', () => {
    const db = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS.slice(0, 12)) db.exec(m);
    expect(() => db.exec(MIGRATIONS[12])).not.toThrow();
  });

  it('Stufe 14: Tierbestand, Lager und Abgabe gleichen ab; Merkmal „von anderem Betrieb“ reist mit dem Betriebsmittel', () => {
    const { q, out, applying } = open();
    q("INSERT INTO tier_bestand (id, year, art, plaetze, weide_monate) VALUES ('t1', 2026, 'milchkuh', 30, 2)");
    q("INSERT INTO wd_lager (id, name, art, volumen) VALUES ('l1', 'Güllegrube', 'guelle', 600)");
    q("INSERT INTO wd_abgabe (id, at, an, art, menge, einheit, n_kg) VALUES ('a1', '2026-04-02', 'Nachbar', 'guelle', 100, 'm³', 350)");
    q("INSERT INTO product (id, kind, name, unit, organic, wd_fremd) VALUES ('p1', 'dueng', 'Schweinegülle Nachbar', 'm³', 1, 1)");
    expect(out()).toEqual(['product:p1', 'tier_bestand:t1', 'wd_abgabe:a1', 'wd_lager:l1']);
    expect(readRow(q, 'tier_bestand', 't1')).toMatchObject({ year:2026, art:'milchkuh', plaetze:30, weide_monate:2 });
    expect(readRow(q, 'product', 'p1')).toMatchObject({ wd_fremd:1 });
    applying(true);
    expect(applyRow(q, 'wd_abgabe', { id:'a1', at:'2026-04-02', n_kg:350, deleted:1, updated:'2099-01-01T00:00:00.000Z' })).toBe(true);
    applying(false);
    expect(q("SELECT deleted FROM wd_abgabe WHERE id = 'a1'")[0].deleted).toBe(1);
  });

  it('Datenbank bis Stufe 13 läuft weiter (Stufe 14 kommt nur dazu); Stufe 13 nimmt Betriebsmittel mit wd_fremd an', () => {
    const db = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS.slice(0, 13)) db.exec(m);
    const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
    q('UPDATE sync_flag SET applying = 1');
    // altes Gerät (Stufe 13) bekommt die neue Spalte vom Server: wird übergangen, der Rest kommt an
    expect(applyRow(q, 'product', { id:'p1', kind:'dueng', name:'Fremdgülle', unit:'m³', organic:1, wd_fremd:1, updated:'2026-11-12T10:00:00.000Z', deleted:0 })).toBe(true);
    expect(q("SELECT name FROM product WHERE id = 'p1'")[0].name).toBe('Fremdgülle');
    q('UPDATE sync_flag SET applying = 0');
    expect(() => db.exec(MIGRATIONS[13])).not.toThrow();
    expect(MIGRATIONS.length).toBe(20);
    // wie nach einem App-Update: die Datenbank wird neu geöffnet (Spalten neu gelesen)
    { const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
    // nach dem Update bleibt das Betriebsmittel, das Merkmal ist leer …
    expect(q("SELECT name, wd_fremd FROM product WHERE id = 'p1'")[0]).toEqual({ name:'Fremdgülle', wd_fremd:null });
    // … ein normaler Abgleich mit gleichem Zeitstempel übergeht die Zeile, das Nachholen nach der neuen Stufe nimmt sie
    q('UPDATE sync_flag SET applying = 1');
    const row = { id:'p1', kind:'dueng', name:'Fremdgülle', unit:'m³', organic:1, wd_fremd:1, updated:'2026-11-12T10:00:00.000Z', deleted:0 };
    expect(applyRow(q, 'product', row)).toBe(false);
    expect(applyRow(q, 'product', row, true)).toBe(true);
    expect(applyRow(q, 'product', { ...row, name:'älter', updated:'2026-11-01T10:00:00.000Z' }, true)).toBe(false);
    expect(q("SELECT name, wd_fremd FROM product WHERE id = 'p1'")[0]).toEqual({ name:'Fremdgülle', wd_fremd:1 }); }
  });

  it('Stufe 15: Braugerste nachgetragen (nicht aktiv, wird abgeglichen), Gerste → Futtergerste nur mit altem Namen', () => {
    const db = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS.slice(0, 14)) db.exec(m);
    const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
    q("INSERT INTO crop (id, name, grp, winter, own, active) VALUES ('WG', 'Wintergerste', 'getr', 1, 0, 1), ('SG', 'Meine Sommergerste', 'getr', 0, 0, 1)");
    q('DELETE FROM sync_out');
    db.exec(MIGRATIONS[14]);
    expect(q("SELECT id, name FROM crop ORDER BY id")).toEqual([{ id:'SBG', name:'Sommerbraugerste' }, { id:'SG', name:'Meine Sommergerste' },
      { id:'WBG', name:'Winterbraugerste' }, { id:'WG', name:'Winterfuttergerste' }]);
    expect(q("SELECT active, grp FROM crop WHERE id = 'WBG'")[0]).toEqual({ active:0, grp:'getr' });
    // neue Kulturen und der neue Name gehen an den Hof-Server (und von dort an ältere Apps)
    expect(q("SELECT pk FROM sync_out WHERE tbl = 'crop' ORDER BY pk").map(r => r.pk)).toEqual(['SBG', 'WBG', 'WG']);
  });
  it('Stufe 15: Ertragslage hoch 3 – ein Gerät/Server der Stufe 14 nimmt die Zeile an, yield_level bleibt 3 (kein Absturz in 0.1.18)', () => {
    const alt = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS.slice(0, 14)) alt.exec(m);
    const q: Q = (sql, p = []) => alt.prepare(sql).all(...(p as any[])) as any;
    q('UPDATE sync_flag SET applying = 1');
    const row = { field_id:'f1', year:2027, crop_id:'WW', ...lvlSchreiben(4), updated:'2026-11-13T10:00:00.000Z', deleted:0 };
    expect(applyRow(q, 'rotation', row)).toBe(true);
    expect(q('SELECT yield_level FROM rotation')[0]).toEqual({ yield_level:3 });
    // neue Fassung liest beide Spalten
    const neu = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS) neu.exec(m);
    const qn: Q = (sql, p = []) => neu.prepare(sql).all(...(p as any[])) as any;
    qn('UPDATE sync_flag SET applying = 1');
    applyRow(qn, 'rotation', row);
    const r = qn('SELECT yield_level, ertragslage FROM rotation')[0];
    expect(lvlLesen(r.yield_level as number, r.ertragslage as number)).toBe(4);
  });

  it('Stufe 17: Hartweizen (Winter/Sommer) und Ackerbohne nachgetragen (nicht aktiv, vorgemerkt); neue Datenbank bleibt leer', () => {
    const db = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS.slice(0, 16)) db.exec(m);
    const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
    q("INSERT INTO crop (id, name, grp, own, active) VALUES ('WW', 'Winterweizen', 'getr', 0, 1), ('Xd1', 'Winterhartweizen (Durum)', 'getr', 1, 1)");
    q('DELETE FROM sync_out');
    db.exec(MIGRATIONS[16]);
    expect(q("SELECT id, name, grp, winter, active, own FROM crop WHERE id IN ('WDU', 'SDU', 'AB') ORDER BY id")).toEqual([
      { id:'AB', name:'Ackerbohne', grp:'leg', winter:0, active:0, own:0 }, { id:'SDU', name:'Sommerhartweizen (Durum)', grp:'getr', winter:0, active:0, own:0 },
      { id:'WDU', name:'Winterhartweizen (Durum)', grp:'getr', winter:1, active:0, own:0 }]);
    expect(q("SELECT active FROM crop WHERE id = 'Xd1'")[0].active).toBe(1);   // eigene Kultur bleibt (Zusammenführen nur auf Wunsch)
    expect(q("SELECT pk FROM sync_out WHERE tbl = 'crop' ORDER BY pk").map(r => r.pk)).toEqual(['AB', 'SDU', 'WDU']);
    const leer = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS) leer.exec(m);
    expect((leer.prepare('SELECT count(*) n FROM crop').get() as any).n).toBe(0);
  });
  it('ältere App (Stufe 14 = 0.1.18) nimmt Kultur mit neuem cfg-Schlüssel, Fruchtfolge mit Hartweizen und die Einstellung zfVf an', () => {
    const alt = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS.slice(0, 14)) alt.exec(m);
    const q: Q = (sql, p = []) => alt.prepare(sql).all(...(p as any[])) as any;
    q('UPDATE sync_flag SET applying = 1');
    const u = '2026-11-23T10:00:00.000Z';
    expect(applyRow(q, 'crop', { id:'Xd1', name:'Durum', grp:'getr', own:1, active:1, cfg:'{"k":350,"napv":"durum"}', updated:u, deleted:0 })).toBe(true);
    expect(applyRow(q, 'crop', { id:'WDU', name:'Winterhartweizen (Durum)', grp:'getr', winter:1, own:0, active:1, updated:u, deleted:0 })).toBe(true);
    expect(applyRow(q, 'rotation', { field_id:'f1', year:2027, crop_id:'WDU', yield_level:1, ertragslage:1, updated:u, deleted:0 })).toBe(true);
    expect(applyRow(q, 'setting', { key:'zfVf', value:'{"c1":{"leg":true,"genutzt":false}}', updated:u })).toBe(true);
    expect(JSON.parse(String(q("SELECT cfg FROM crop WHERE id = 'Xd1'")[0].cfg)).k).toBe(350);
  });

  describe('Stufe 16: Werte einer Arbeit einfrieren', () => {
    const stamm = (q: Q) => {
      q("INSERT INTO product (id, kind, name, unit, price, n, p, k, organic, n_eff) VALUES ('p4', 'dueng', 'Rindergülle', 'm³', 0, 4, 1.8, 5, 1, .609)");
      q("INSERT INTO product (id, kind, name, unit, price, crop_id) VALUES ('p6', 'saat', 'Weizen Nachbau', 'kg', .78, 'WW')");
      q("INSERT INTO crop (id, name, price) VALUES ('WW', 'Winterweizen', 200)");
      q("INSERT INTO seed_lot (id, product_id, name, cat, clean, fee) VALUES ('l1', 'p6', 'eigene', 'nachbau', .08, .03)");
      q("INSERT INTO tool (id, name, types, ha_h, cost_ha) VALUES ('g5', 'Güllefass', '[]', 2, 35)");
      q(`INSERT INTO machine (id, name, cost_h, calc) VALUES ('m1', 'Steyr', 40, '{"dp":1.5,"diesel":10}')`);
    };
    const arbeit = (q: Q, id: string, p: string, seed: string | null = null) =>
      q(`INSERT INTO measure (id, at, type, product_id, tool_id, machine_id, rate, seed, updated) VALUES (?, '2026-04-14T07:30', 'dueng', ?, 'g5', 'm1', 25, ?, '2026-04-14T07:30:00.000Z')`, [id, p, seed]);

    it('bestehende Arbeiten bekommen beim Update einmalig die Stammdaten von heute – ohne Merkliste, ohne neuen Zeitstempel', () => {
      const db = new DatabaseSync(':memory:');
      for (const m of MIGRATIONS.slice(0, 15)) db.exec(m);
      const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
      stamm(q); arbeit(q, 'a1', 'p4'); arbeit(q, 'a2', 'p6', '{"lot":"l1"}');
      q('DELETE FROM sync_out');
      db.exec(MIGRATIONS[15]);
      const w = (id: string) => JSON.parse(String(q('SELECT werte FROM measure WHERE id = ?', [id])[0].werte));
      expect(w('a1')).toEqual({ p:{ id:'p4', n:4, p:1.8, k:5, n_eff:.609, price:0 }, g:{ id:'g5', cost_ha:35, ha_h:2 }, m:{ id:'m1', cost_h:40, dp:1.5 } });
      expect(w('a2').p.price).toBeCloseTo(.2 + .08 + .03, 10);   // Nachbau: Erntepreis 200 €/t + Reinigen + Gebühr
      expect(q('SELECT count(*) n FROM sync_out')[0].n).toBe(0);
      expect(q("SELECT updated FROM measure WHERE id = 'a1'")[0].updated).toBe('2026-04-14T07:30:00.000Z');
      expect(q('SELECT applying FROM sync_flag')[0].applying).toBe(0);
    });
    it('Hof-Server (applying dauerhaft 1) bleibt nach der Stufe auf 1', () => {
      const db = new DatabaseSync(':memory:');
      for (const m of MIGRATIONS.slice(0, 15)) db.exec(m);
      db.exec('UPDATE sync_flag SET applying = 1');
      db.exec(MIGRATIONS[15]);
      expect((db.prepare('SELECT applying FROM sync_flag').get() as any).applying).toBe(1);
    });
    it('alte App (Stufe 15) legt eine Arbeit an → beim Abgleich bekommt sie gespeicherte Werte; umgekehrt kein Absturz', () => {
      const alt = new DatabaseSync(':memory:');
      for (const m of MIGRATIONS.slice(0, 15)) alt.exec(m);
      const qa: Q = (sql, p = []) => alt.prepare(sql).all(...(p as any[])) as any;
      stamm(qa); arbeit(qa, 'a9', 'p4');
      qa("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('a9', 'f2', 'KM', 6.15)");
      const row = readRow(qa, 'measure', 'a9')!;
      expect('werte' in row).toBe(false);
      const { q } = open();
      q('UPDATE sync_flag SET applying = 1');
      stamm(q);
      expect(applyRow(q, 'measure', row)).toBe(true);
      expect(JSON.parse(String(q("SELECT werte FROM measure WHERE id = 'a9'")[0].werte)).p.n).toBe(4);
      // neue Fassung (mit Werten) geht an die alte App: Spalte wird übergangen
      const back = readRow(q, 'measure', 'a9')!;
      qa('UPDATE sync_flag SET applying = 1');
      expect(applyRow(qa, 'measure', { ...back, note:'neu', updated:'2026-11-13T10:00:00.000Z' })).toBe(true);
      expect(qa("SELECT note FROM measure WHERE id = 'a9'")[0].note).toBe('neu');
    });
    it('neue App an einem älteren Hof-Server: dessen ergänzte Fassung („back“) löscht Wiegeschein und gespeicherte Werte nicht', () => {
      // Gerät (Stufe 17): Ernte mit Wiegeschein und Werten
      const { q } = open();
      stamm(q); arbeit(q, 'a1', 'p4');
      q("UPDATE measure SET beleg = 'Wiegeschein 4711' WHERE id = 'a1'");
      q(werteSqlTest("id = 'a1'"));
      q("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('a1', 'f2', 'KM', 6.15)");
      const werte = q("SELECT werte FROM measure WHERE id = 'a1'")[0].werte;
      // Hof-Server Stufe 14 (0.1.18) nimmt sie an und ergänzt „eingetragen von“ → schickt seine Fassung zurück (ohne neue Spalten)
      const srv = new DatabaseSync(':memory:');
      for (const m of MIGRATIONS.slice(0, 14)) srv.exec(m);
      const qs: Q = (sql, p = []) => srv.prepare(sql).all(...(p as any[])) as any;
      qs('UPDATE sync_flag SET applying = 1');
      applyRow(qs, 'measure', readRow(q, 'measure', 'a1')!);
      qs("UPDATE measure SET entered_by = 'Handy' WHERE id = 'a1'");
      const back = readRow(qs, 'measure', 'a1')!;
      expect(['beleg', 'werte'].some(k => k in back)).toBe(false);
      // wie db/worker.ts syncForce
      q('UPDATE sync_flag SET applying = 1');
      const cur = readRow(q, 'measure', 'a1');
      q("DELETE FROM measure WHERE id = 'a1'"); q("DELETE FROM measure_field WHERE measure_id = 'a1'");
      applyRow(q, 'measure', serverFassung(cur, back));
      expect(q("SELECT beleg, werte, entered_by FROM measure WHERE id = 'a1'")[0]).toEqual({ beleg:'Wiegeschein 4711', werte, entered_by:'Handy' });
      expect(q("SELECT crop_id, ha FROM measure_field WHERE measure_id = 'a1'")).toEqual([{ crop_id:'KM', ha:6.15 }]);
    });
    it('alte App ändert nur die Notiz, schreibt aber die Schläge mit der Kultur/Fläche von heute neu → Hof-Server behält Kultur und Fläche', () => {
      const { q } = open();
      q('UPDATE sync_flag SET applying = 1');
      stamm(q); arbeit(q, 'a1', 'p4');
      q("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('a1', 'f2', 'KM', 6.15)");
      // so schickt 0.1.18 die geänderte Arbeit: ohne werte, Schlag f2 jetzt mit Soja (Fruchtfolge 2027) und neuer Fläche, dazu ein neuer Schlag
      const alt = { id:'a1', at:'2026-04-14T07:30', type:'dueng', product_id:'p4', tool_id:'g5', machine_id:'m1', rate:25, note:'Notiz',
        updated:'2026-11-23T22:15:00.000Z', deleted:0, _fields:[{ field_id:'f2', crop_id:'SO', ha:6.3 }, { field_id:'f9', crop_id:'SO', ha:1.95 }] };
      const row = alteAppSchlaegeBehalten(q, 'measure', alt);
      expect(applyRow(q, 'measure', row)).toBe(true);
      expect(q("SELECT field_id, crop_id, ha FROM measure_field WHERE measure_id = 'a1' ORDER BY field_id")).toEqual([
        { field_id:'f2', crop_id:'KM', ha:6.15 }, { field_id:'f9', crop_id:'SO', ha:1.95 }]);
      expect(q("SELECT note FROM measure WHERE id = 'a1'")[0].note).toBe('Notiz');
      // neue App schickt werte mit → ihre Zuordnung gilt (z. B. „zählt zu“ von Hand geändert)
      const neu = { ...alt, werte:null, updated:'2026-11-23T22:16:00.000Z', _fields:[{ field_id:'f2', crop_id:'SO', ha:6.15 }] };
      expect(alteAppSchlaegeBehalten(q, 'measure', neu)).toBe(neu);
    });
    it('alte App ändert das Mittel einer Arbeit: nur dieser Teil wird neu eingefroren, Gerät und Traktor bleiben', () => {
      const { q } = open();
      q('UPDATE sync_flag SET applying = 1');
      stamm(q); arbeit(q, 'a1', 'p4');
      q(werteSqlTest('1'));
      q("UPDATE tool SET cost_ha = 99 WHERE id = 'g5'");   // Stammdaten danach geändert
      const row = { ...readRow(q, 'measure', 'a1')! }; delete row.werte;
      expect(applyRow(q, 'measure', { ...row, product_id:'p6', updated:'2026-11-13T10:00:00.000Z' })).toBe(true);
      const w = JSON.parse(String(q("SELECT werte FROM measure WHERE id = 'a1'")[0].werte));
      expect([w.p.id, w.g.cost_ha]).toEqual(['p6', 35]);
    });
  });

  it('Nachholen: erst, wenn der Server mindestens die Stufe des Geräts hat; bis dahin gemerkt', () => {
    expect(nachholen(true, 13, 14)).toBe('merken');
    expect(nachholen(false, 0, 14)).toBe('merken');     // alter Server ohne Stufen-Angabe
    expect(nachholen(true, 14, 14)).toBe('jetzt');
    expect(nachholen(true, 15, 14)).toBe('jetzt');
    expect(nachholen(false, 14, 14)).toBe('nichts');
  });

  it('Stufe des Servers: einmal je Start fragen, solange er älter ist bei jedem Abgleich (Server-Update ohne App-Neustart)', () => {
    expect(stufeFragen(false, -1, 14)).toBe(true);     // nach dem Start
    expect(stufeFragen(true, 14, 14)).toBe(false);     // Server aktuell: nicht jedes Mal fragen
    expect(stufeFragen(true, 15, 14)).toBe(false);
    expect(stufeFragen(true, 11, 14)).toBe(true);      // Server älter: weiter fragen, bis er aktualisiert ist
    expect(stufeFragen(true, 0, 14)).toBe(true);       // alter Server ohne Stufen-Angabe
  });

  it('gleicher Zeitstempel beim Nachholen ergänzt nur leere Spalten – nie überschreiben, in beide Richtungen', () => {
    const { q, applying } = open();
    applying(true);
    const p = { id:'p1', kind:'dueng', name:'Fremdgülle', unit:'m³', organic:1, updated:'2026-11-12T10:00:00.000Z', deleted:0 };
    applyRow(q, 'product', { ...p, wd_fremd:1 });
    expect(applyRow(q, 'product', { ...p, name:'anders', wd_fremd:null }, true)).toBe(false);   // leer kommt nie über gesetzt
    expect(q("SELECT name, wd_fremd FROM product WHERE id = 'p1'")[0]).toEqual({ name:'Fremdgülle', wd_fremd:1 });
    q("UPDATE product SET wd_fremd = NULL WHERE id = 'p1'");
    expect(applyRow(q, 'product', { ...p, wd_fremd:1 }, true)).toBe(true);
    expect(q("SELECT wd_fremd FROM product WHERE id = 'p1'")[0].wd_fremd).toBe(1);
  });

  // Ein kleiner Hof-Server wie server/main.ts (Änderungsprotokoll, push/pull) und Geräte wie sync.svelte.ts – mit echten Stufen 13 und 14
  describe('Stufen-Update in beliebiger Reihenfolge (Gerät 13 → 14, Hof-Server 13 → 14)', () => {
    const AKT = MIGRATIONS.length;
    const neu = (stufe: number) => {
      const db = new DatabaseSync(':memory:');
      for (const m of MIGRATIONS.slice(0, stufe)) db.exec(m);
      return { db, stufe };
    };
    const qOf = (x: { db: DatabaseSync }): Q => (sql, p = []) => x.db.prepare(sql).all(...(p as any[])) as any;   // je Öffnen neu (Spalten-Cache)
    const update = (x: { db: DatabaseSync; stufe: number; gefragt?: boolean }, gerät: boolean) => {
      for (const m of MIGRATIONS.slice(x.stufe)) x.db.exec(m);
      if (gerät) x.gefragt = false;   // neue App = Neustart
      if (gerät && x.stufe < MIGRATIONS.length) qOf(x)("INSERT OR REPLACE INTO sync_state (k, v) VALUES ('repull', '1')");   // wie db/worker.ts migrate
      x.stufe = MIGRATIONS.length;
    };
    function server(stufe: number) {
      const s = neu(stufe);
      qOf(s)('UPDATE sync_flag SET applying = 1');
      s.db.exec('CREATE TABLE srv_log (rev INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, dev TEXT, UNIQUE (tbl, pk))');
      const push = (dev: string, rows: { tbl: string; row: any }[], alle: boolean) => { const q = qOf(s); for (const x of rows) {
        if (!SYNC[x.tbl] || !q('SELECT 1 FROM sqlite_master WHERE name = ?', [x.tbl]).length) continue;   // alte Stufe kennt die Tabelle nicht
        if (!applyRow(q, x.tbl, x.row, alle)) continue;
        q('DELETE FROM srv_log WHERE tbl = ? AND pk = ?', [x.tbl, pkOf(x.tbl, x.row)]);
        q('INSERT INTO srv_log (tbl, pk, dev) VALUES (?, ?, ?)', [x.tbl, pkOf(x.tbl, x.row), dev]);
      } };
      const pull = (dev: string, since: number, alle: boolean) => { const q = qOf(s); let rev = since; const rows: { tbl: string; row: any }[] = [];
        for (const l of q('SELECT rev, tbl, pk, dev FROM srv_log WHERE rev > ? ORDER BY rev', [since])) {
          if (alle || l.dev !== dev) { const row = readRow(q, String(l.tbl), String(l.pk)); if (row) rows.push({ tbl:String(l.tbl), row:{ ...row } }); }
          rev = Number(l.rev);
        }
        return { rows, rev };
      };
      return { ...s, push, pull };
    }
    // gefragt/bekannt = checked/sync.schema in sync.svelte.ts: die Stufe des Servers wird gemerkt, nicht bei jedem Abgleich gefragt
    function gerät(name: string, stufe: number) {
      const g = { ...neu(stufe), since:0, gefragt:false, bekannt:-1 };
      const abgleich = (srv: ReturnType<typeof server>) => {
        if (stufeFragen(g.gefragt, g.bekannt, g.stufe)) { g.bekannt = srv.stufe; g.gefragt = true; }
        const q = qOf(g), st = Object.fromEntries(q('SELECT k, v FROM sync_state').map(r => [r.k, r.v]));
        const plan = nachholen(st.repull === '1', g.bekannt, g.stufe);
        if (plan === 'merken') q("INSERT OR REPLACE INTO sync_state (k, v) VALUES ('repull', '1')");
        const alle = plan === 'jetzt';
        if (alle) { g.since = 0; g.db.exec(markAllSql()); }
        const out = q('SELECT tbl, pk FROM sync_out').map(r => ({ tbl:String(r.tbl), row:readRow(q, String(r.tbl), String(r.pk)) })).filter(x => x.row);
        srv.push(name, out, alle); q('DELETE FROM sync_out');
        const p = srv.pull(name, g.since, alle);
        q('UPDATE sync_flag SET applying = 1');
        for (const x of p.rows) if (q('SELECT 1 FROM sqlite_master WHERE name = ?', [x.tbl]).length) applyRow(q, x.tbl, x.row, alle);   // Stufe 13 kennt die Tabelle nicht (ihr SYNC hat sie nicht)
        q('UPDATE sync_flag SET applying = 0');
        g.since = p.rev;
        if (alle) q("DELETE FROM sync_state WHERE k = 'repull'");
        return plan;
      };
      return Object.assign(g, { abgleich });
    }
    const tierdaten = (q: Q) => {
      q("INSERT INTO tier_bestand (id, year, art, plaetze, weide_monate) VALUES ('t1', 2026, 'milchkuh-7000:guelle', 30, 0)");
      q("INSERT INTO wd_lager (id, name, art, volumen) VALUES ('l1', 'Güllegrube', 'guelle', 600)");
      q("INSERT INTO wd_abgabe (id, at, an, art, menge, einheit, n_kg) VALUES ('a1', '2026-04-02', 'Nachbar', 'guelle', 50, 'm³', 175)");
      q("UPDATE product SET wd_fremd = 1, updated = '2026-03-02T08:00:00.000Z' WHERE id = 'tp4'");   // Merkmal setzen = neuer Zeitstempel
    };
    const stand = (q: Q) => ({
      bestand:q('SELECT count(*) AS n FROM tier_bestand')[0].n, lager:q('SELECT count(*) AS n FROM wd_lager')[0].n,
      abgaben:q('SELECT count(*) AS n FROM wd_abgabe')[0].n, merkmal:q("SELECT wd_fremd FROM product WHERE id = 'tp4'")[0]?.wd_fremd,
    });
    const soll = { bestand:1, lager:1, abgaben:1, merkmal:1 };
    const betriebsmittel = (q: Q) => q("INSERT INTO product (id, kind, name, unit, organic, updated) VALUES ('tp4', 'dueng', 'Hühnertrockenkot', 't', 1, '2026-03-01T08:00:00.000Z')");

    it('Hof-Server zuerst: Gerät 13 hat neue Tabellen und das Merkmal übergangen, nach seinem Update kommen sie an', () => {
      const srv = server(AKT), n = gerät('N', AKT), d = gerät('D', 13);   // „aktuell“ = alle Stufen (14 und jünger)
      betriebsmittel(qOf(n)); n.abgleich(srv);
      d.abgleich(srv);
      tierdaten(qOf(n)); n.abgleich(srv);
      d.abgleich(srv);                                   // Stufe 13: übergeht Tabellen und Spalte
      expect(qOf(d)("SELECT name FROM product WHERE id = 'tp4'")[0].name).toBe('Hühnertrockenkot');
      update(d, true);
      expect(stand(qOf(d))).toEqual({ bestand:0, lager:0, abgaben:0, merkmal:null });
      expect(d.abgleich(srv)).toBe('jetzt');
      expect(stand(qOf(d))).toEqual(soll);
      expect(stand(qOf(srv))).toEqual(soll);             // das Nachschicken von D hat am Server nichts geleert
      expect(d.abgleich(srv)).toBe('nichts');
    });

    it('Gerät zuerst: Gerät 14 schickt an Server 13 (geht dort verloren), merkt sich das Nachholen über einen Neustart; nach dem Server-Update kommt alles an', () => {
      const srv = server(13), d = gerät('D', 13);
      betriebsmittel(qOf(d)); d.abgleich(srv);
      update(d, true);                                   // Gerät zuerst aktualisiert
      tierdaten(qOf(d));                                 // z. B. vorher ohne Hof-Server erfasst
      expect(d.abgleich(srv)).toBe('merken');            // Server 13 kennt Tabellen und Spalte nicht
      expect(qOf(srv)("SELECT count(*) AS n FROM sqlite_master WHERE name = 'tier_bestand'")[0].n).toBe(0);
      // Neustart der App: Merker liegt in der Datenbank
      expect(qOf(d)("SELECT v FROM sync_state WHERE k = 'repull'")[0].v).toBe('1');
      expect(d.abgleich(srv)).toBe('merken');
      update(srv, false);                                // Hof-Server danach – die App läuft weiter, kein Neustart
      expect(stand(qOf(srv))).toEqual({ bestand:0, lager:0, abgaben:0, merkmal:null });
      expect(d.abgleich(srv)).toBe('jetzt');             // erkennt den neuen Server beim nächsten Abgleich
      expect(stand(qOf(srv))).toEqual(soll);
      expect(qOf(d)("SELECT count(*) AS n FROM sync_state WHERE k = 'repull'")[0].n).toBe(0);
      const n = gerät('N', AKT); n.abgleich(srv);        // ein weiteres Gerät bekommt alles
      expect(stand(qOf(n))).toEqual(soll);
      expect(stand(qOf(d))).toEqual(soll);
    });
  });

  it('Fotos kommen als Base64 unverändert an', () => {
    const img = new Uint8Array(70000).map((_, i) => i % 251);
    const back = decodeRow(JSON.parse(JSON.stringify(encodeRow({ id:'p1', img, note:null }))));
    expect(back.img).toEqual(img);
    expect(back.note).toBeNull();
  });
});
