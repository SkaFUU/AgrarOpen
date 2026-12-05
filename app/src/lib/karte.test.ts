/// <reference types="node" />
// Kultur auf der Karte eintragen gegen die echte Datenbank (alle Stufen, Musterhof): ein Paket, einmal laden, Rückgängig,
// und „Kultur jetzt“ (field.cur_crop) bleibt immer unverändert – aus dem Plan wird nie ein Ist.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';

const h = vi.hoisted(() => ({ sq:null as any, batches:0, loads:0 }));
vi.mock('./db/client', () => {
  const run = (sql: string, params: unknown[] = []) => h.sq.prepare(sql).run(...params);
  return {
    now:() => '2026-11-13T08:00:00.000Z', uid:(p: string) => p + Math.random().toString(36).slice(2),
    db:{ batch:async (st: { sql: string; params?: unknown[] }[]) => { h.batches++; h.sq.exec('BEGIN'); for (const s of st) run(s.sql, s.params); h.sq.exec('COMMIT'); },
      run:async (sql: string, params?: unknown[]) => { run(sql, params); } },
  };
});
vi.mock('./data.svelte', () => ({ data:{ info:{ schema:15 }, settings:{} }, load:async () => { h.loads++; }, crop:(id: string) => ({ id, cfg:{} }) }));

import { MIGRATIONS } from './db/schema';
import { demoStmts } from './db/seed';
import { setRotation, setRotationMany } from './actions';
import { rotationAenderung, ueberschreibt, umkehren, type KSchlag } from './core/karte';
import { nav, go, zurueck } from './nav.svelte';

function neu() {
  h.sq = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) h.sq.exec(m);
  for (const s of demoStmts()) h.sq.prepare(s.sql).run(...((s.params ?? []) as any[]));
  h.batches = 0; h.loads = 0;
}
const all = (sql: string) => h.sq.prepare(sql).all() as any[];
const cur = () => Object.fromEntries(all('SELECT id, cur_crop FROM field ORDER BY id').map(r => [r.id, r.cur_crop]));
const plan = (y: number) => Object.fromEntries(all(`SELECT field_id, crop_id FROM rotation WHERE year = ${y} AND deleted = 0`).map(r => [r.field_id, r.crop_id]));
/** Schläge so, wie die App sie aus der Datenbank liest (Ausschnitt) */
const schlaege = (ids: string[]): KSchlag[] => ids.map(id => ({ id, cur:all(`SELECT cur_crop c FROM field WHERE id = '${id}'`)[0].c,
  rot:Object.fromEntries(all(`SELECT year, crop_id FROM rotation WHERE field_id = '${id}' AND deleted = 0`).map(r => [r.year, r.crop_id])) }));

describe('Kultur auf der Karte eintragen', () => {
  beforeEach(neu);

  it('Musterhof: Point mit Plan 2027 ohne Ist, Au für 2027 nicht eingeplant, Lange Lüss nach der Maisernte Soja 2027 (Stoppel)', () => {
    expect(cur().f5).toBe('NA');
    expect(plan(2027).f5).toBe('KM');
    expect(plan(2027).f9).toBeUndefined();
    expect([cur().f2, plan(2027).f2]).toEqual(['ST', 'SO']);
  });

  it('Schnellwahl: eine Kultur setzen und leeren – cur_crop bleibt', async () => {
    const vor = cur();
    await setRotation('f9', 2027, 'SO');
    expect(plan(2027).f9).toBe('SO');
    await setRotation('f9', 2027, null);
    expect(plan(2027).f9).toBeUndefined();
    expect(cur()).toEqual(vor);
  });

  it('Mehrfachauswahl: 3 Schläge in einem Paket und einmal laden; Rückgängig stellt die alten Werte her; cur_crop bleibt', async () => {
    const vor = cur(), planVor = plan(2027);
    const a = rotationAenderung(schlaege(['f1', 'f5', 'f9']), 2027, 'WW');
    expect(ueberschreibt(a)).toBe(2);   // Hausacker (W-Futtergerste) und Point (Körnermais) → vorher fragen
    await setRotationMany(2027, a);
    expect([h.batches, h.loads]).toEqual([1, 1]);
    expect([plan(2027).f1, plan(2027).f5, plan(2027).f9]).toEqual(['WW', 'WW', 'WW']);
    expect(cur()).toEqual(vor);

    await setRotationMany(2027, umkehren(a));
    expect([h.batches, h.loads]).toEqual([2, 2]);
    expect(plan(2027)).toEqual(planVor);
    expect(cur()).toEqual(vor);
  });

  it('Rückgängig behält die Ertragslage der Zeile (nur die Kultur ändert sich)', async () => {
    const lvl = () => all("SELECT yield_level l FROM rotation WHERE field_id = 'f1' AND year = 2027")[0].l;
    const vorher = lvl();
    const a = rotationAenderung(schlaege(['f1']), 2027, 'TR');
    await setRotationMany(2027, a);
    await setRotationMany(2027, umkehren(a));
    expect(lvl()).toBe(vorher);
  });
});

describe('Zurück aus der Schlagkartei', () => {
  it('Karte → Kartei → „Zur Karte“ mit demselben Schlag; Liste → Kartei → „Alle Schläge“', () => {
    go('karte', 'f3');
    go('kartei', 'f3');
    expect(nav.from).toEqual({ view:'karte', field:'f3' });
    expect(zurueck(nav.from, 'f3')).toEqual({ view:'karte', field:'f3', label:'Zur Karte' });
    go('kartei');
    go('kartei', 'f5');
    expect(zurueck(nav.from, 'f5')).toEqual({ view:'kartei', field:null, label:'Alle Schläge' });
    go('heute');
    go('kartei', 'f1');
    expect(zurueck(nav.from, 'f1').label).toBe('Zu Heute');
  });
});
