// O8: Gerät ersetzt/entfernt („Gerät unbekannt“) – beim Neu-Verbinden mit demselben Hof bleibt Nicht-Abgeglichenes erhalten.
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { MIGRATIONS } from '../db/schema';
import { takeRows, applyRow, type Q, type Row } from './core';
import { behalten, behaltenBeiTake, behaltenText, einspielen } from './behalten';

function open() {
  const db = new DatabaseSync(':memory:');   // Fremdschlüssel sind an (wie im Worker)
  for (const m of MIGRATIONS) db.exec(m);
  const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  return q;
}
/** Datenbank wie der Worker (db/client syncApply: ohne Merkliste-Trigger, batch) – für das echte behalten.ts einspielen */
const alsDb = (q: Q) => ({
  syncApply: async (rows: { tbl: string; row: Row }[]) => {
    q('UPDATE sync_flag SET applying = 1');
    try { for (const x of rows) applyRow(q, x.tbl, x.row); } finally { q('UPDATE sync_flag SET applying = 0'); }
  },
  batch: async (s: { sql: string; params: unknown[] }[]) => { for (const x of s) q(x.sql, x.params); },
});
const t = (rows: { tbl: string; row: Row }[]) => ({ rows, sent:rows.map(x => ({ tbl:x.tbl, pk:String(x.row.id), updated:x.row.updated })) });

describe('O8: Nicht-Abgeglichenes beim Neu-Verbinden', () => {
  it('nur beim Übernehmen vom selben Hof-Server', () => {
    expect(behaltenBeiTake('take', 'srv1', 'srv1')).toBe(true);
    expect(behaltenBeiTake('take', 'srv1', 'srv2')).toBe(false);   // anderer Hof: wie bisher alles ersetzen
    expect(behaltenBeiTake('take', undefined, 'srv1')).toBe(false);
    expect(behaltenBeiTake('take', '', 'srv1')).toBe(false);
    expect(behaltenBeiTake('give', 'srv1', 'srv1')).toBe(false);   // give schickt ohnehin alles
  });
  it('Schläge vor Arbeiten (Verweise), Pacht nur Betriebsführer, „Nur ansehen“ nichts, Satellit nie', () => {
    const x = t([{ tbl:'measure', row:{ id:'m1' } }, { tbl:'pacht', row:{ id:'p1' } }, { tbl:'field', row:{ id:'f1' } }, { tbl:'sat_feld', row:{ id:'s1' } }, { tbl:'gibtsnicht', row:{ id:'z' } }]);
    expect(behalten(x, 'chef').rows.map(r => r.tbl)).toEqual(['field', 'measure', 'pacht']);
    expect(behalten(x, 'chef').sent.map(r => r.pk)).toEqual(['f1', 'm1', 'p1']);
    expect(behalten(x, 'mitarbeit').rows.map(r => r.tbl)).toEqual(['field', 'measure']);
    expect(behalten(x, 'ansehen')).toEqual({ rows:[], sent:[] });
  });
  it('Ablauf mit echter Datenbank: neuer Schlag + Arbeit darauf überstehen das Leeren und sind wieder vorgemerkt', async () => {
    const alt = open();
    alt("INSERT INTO field (id, name, ha) VALUES ('f9', 'Neuer Schlag', 1.2)");
    alt("INSERT INTO measure (id, at, type, name) VALUES ('m9', '2026-12-29T08:00', 'boden', 'Grubbern')");
    alt("INSERT INTO measure_field (measure_id, field_id, ha) VALUES ('m9', 'f9', 1.2)");
    const o = behalten(takeRows(alt, Infinity), 'mitarbeit');
    expect(o.rows.map(r => r.tbl)).toEqual(['field', 'measure']);
    const neu = open();   // db.wipe
    expect(await einspielen(alsDb(neu), o)).toBe(2);   // Fremdschlüssel measure_field → field hält, weil der Schlag zuerst kommt
    expect(neu("SELECT name FROM measure WHERE id = 'm9'")[0]?.name).toBe('Grubbern');
    expect(neu("SELECT field_id FROM measure_field WHERE measure_id = 'm9'")).toEqual([{ field_id:'f9' }]);
    expect(takeRows(neu, Infinity).sent.map(s => s.tbl + ':' + s.pk).sort()).toEqual(['field:f9', 'measure:m9']);
  });
  it('am Hof-Server inzwischen jüngere Fassung: die bleibt (die ältere vom Gerät wird nicht darübergeschrieben)', async () => {
    const alt = open();
    alt("INSERT INTO field (id, name, ha, updated) VALUES ('f1', 'Alt', 1, '2026-12-01T00:00:00.000Z')");
    const o = behalten(takeRows(alt, Infinity), 'chef');
    const neu = open();
    neu('UPDATE sync_flag SET applying = 1');
    applyRow(neu, 'field', { id:'f1', name:'Vom Hof', ha:1, updated:'2026-12-20T00:00:00.000Z', deleted:0 });   // erstes Holen
    neu('UPDATE sync_flag SET applying = 0');
    expect(await einspielen(alsDb(neu), o)).toBe(1);
    expect(neu("SELECT name FROM field WHERE id = 'f1'")[0]?.name).toBe('Vom Hof');
  });
  it('einspielen zählt nur, was wirklich eingespielt und vorgemerkt ist', async () => {
    const o = behalten(t([{ tbl:'field', row:{ id:'f1' } }, { tbl:'field', row:{ id:'kaputt' } }, { tbl:'measure', row:{ id:'m1' } }]), 'chef');
    const gemerkt: unknown[] = [];
    const d = {
      syncApply: async (rows: { row: Row }[]) => { if (rows.some(r => r.row.id === 'kaputt')) throw new Error('FOREIGN KEY'); },
      batch: async (s: { params: unknown[] }[]) => { gemerkt.push(...s.map(x => x.params[1])); },
    };
    const warn = console.warn; console.warn = () => {};
    try { expect(await einspielen(d, o)).toBe(2); } finally { console.warn = warn; }
    expect(gemerkt).toEqual(['f1', 'm1']);
    const alle = { syncApply: async () => {}, batch: async () => {} };
    expect(await einspielen(alle, behalten(t([{ tbl:'field', row:{ id:'f1' } }]), 'chef'))).toBe(1);
  });
  it('Meldung', () => {
    expect(behaltenText(0)).toBe('');
    expect(behaltenText(undefined)).toBe('');
    expect(behaltenText(1)).toBe(' – 1 noch nicht abgeglichener Eintrag dieses Geräts wieder zum Abgleich vorgemerkt');
    expect(behaltenText(3)).toBe(' – 3 noch nicht abgeglichene Einträge dieses Geräts wieder zum Abgleich vorgemerkt');
  });
  it('connect: vor dem Leeren holen, nach dem ersten Abgleich einspielen; „Verbindung lösen“ merkt den Hof', () => {
    const src = readFileSync(new URL('./sync.svelte.ts', import.meta.url), 'utf8');
    const c = src.slice(src.indexOf('export async function connect('), src.indexOf('export async function disconnect('));
    expect(c.indexOf('behalten(await db.syncTake(Infinity)')).toBeGreaterThan(-1);
    expect(c.indexOf('behalten(await db.syncTake(Infinity)')).toBeLessThan(c.indexOf('db.wipe()'));
    expect(c.indexOf('n = await einspielen(db, offen)')).toBeGreaterThan(c.indexOf('await syncNow()'));
    expect(c).toMatch(/return n;/);
    const d = src.slice(src.indexOf('export async function disconnect('));
    expect(d.indexOf('vorher:sync.conf.server')).toBeGreaterThan(-1);
    expect(d.indexOf('vorher:sync.conf.server')).toBeLessThan(d.indexOf('DELETE FROM sync_state'));
  });
});
