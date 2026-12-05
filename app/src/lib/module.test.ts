// Module (A6): Standard aus den Daten, Abgleich zwischen zwei Geräten, Ausschalten löscht nichts, Pacht-Rechte unverändert.
// Echte Datenbank (dbmock, alle Stufen) bzw. für den Abgleich node:sqlite mit den Server-Funktionen aus server/abgleich.ts.
import { describe, expect, it, vi, beforeEach, afterEach, onTestFinished } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { DatabaseSync } from 'node:sqlite';
import { neu, alle } from './test/dbmock';
import { neuStmts, demoStmts, demoTiereStmts } from './db/seed';
import { MIGRATIONS } from './db/schema';
import { load, data } from './data.svelte';
import { setSetting, setModul } from './actions';
import { modul, modulStand, modulGesetzt, modulStandard, MODULE } from './module';
import { pachtSicht } from './pacht';
import { bioVorhanden, bioModul } from './bio.svelte';
import { tierhaltung, tiereModul } from './tiere';
import { hints, napvJahr, pachtHinweise, wirtschaftsduengerN } from './logic';
import { sync } from './sync/sync.svelte';
import { satGesperrt } from './satellit.svelte';
import { takeRows, applyRow, encodeRow, type Q } from './sync/core';
import { initLog, pushRows, pullRows } from '../../../server/abgleich.ts';
import { initUsers, join } from '../../../server/users.ts';

/** Eintrag „Leer beginnen“ (seed.ts, seit A6) – Satellit fehlt dort und ist damit aus */
const AUS_EINTRAG = { bio:false, tiere:false, pacht:false, wetter:false };
const AUS = { ...AUS_EINTRAG, satellit:false };
/** Zeilen je Tabelle (ohne setting) – zum Vergleich vor/nach dem Umschalten */
const zaehlen = () => Object.fromEntries((alle("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('setting', 'sync_out', 'sync_flag')") as { name: string }[])
  .map(t => [t.name, alle(`SELECT count(*) AS n FROM "${t.name}"`)[0].n]));

describe('Module: Standard aus den Daten', () => {
  afterEach(() => { sync.conf = null; });

  it('Leer beginnen: alle Module aus (Eintrag gespeichert)', async () => {
    neu(neuStmts()); await load();
    expect(data.settings.module).toEqual(AUS_EINTRAG);
    expect(modulStand()).toEqual(AUS);
  });

  it('Musterhof (Ackerbau): Bio und Pacht aus den Daten, Wetter ein, Tiere aus – ohne Eintrag', async () => {
    neu(demoStmts()); await load();
    expect(data.settings.module).toBeUndefined();
    expect(modulStand()).toEqual({ bio:true, tiere:false, pacht:true, wetter:true, satellit:false });
  });

  it('Musterhof mit Tieren: Tiere ein, Bio und Pacht aus, Wetter ein', async () => {
    neu(demoTiereStmts()); await load();
    expect(modulStand()).toEqual({ bio:false, tiere:true, pacht:false, wetter:true, satellit:false });
  });

  // Spritpreise seit 0.1.29 ganz entfernt: „sprit“ aus alter Datenbank bzw. von einem alten Gerät wird still ignoriert
  it('altes „sprit“ in settings.module (und homeSprit): kein Fehler, kein Modul, andere Einträge gelten, beim Umschalten bleibt es stehen', async () => {
    neu(demoStmts()); await load();
    await setSetting('module', { sprit:true, wetter:false });
    await setSetting('homeSprit', true);
    await setSetting('fuel', { type:'DIE', st:[{ id:1, name:'Alt', addr:'', city:'', lat:48, lon:16 }] });
    expect(() => modulStand()).not.toThrow();
    expect(modulStand()).toEqual({ bio:true, tiere:false, pacht:true, wetter:false, satellit:false });
    expect(Object.keys(modulStand())).not.toContain('sprit');
    expect(MODULE as readonly string[]).not.toContain('sprit');
    await setModul('bio', false);
    expect(data.settings.module).toEqual({ sprit:true, wetter:false, bio:false });
    expect(modulStand()).toEqual({ bio:false, tiere:false, pacht:true, wetter:false, satellit:false });
    // keine neue Schema-Stufe: die alte Tabelle fuel_price bleibt, wird aber nicht mehr gelesen
    expect(alle("SELECT name FROM sqlite_master WHERE name = 'fuel_price'")).toHaveLength(1);
    expect('fuelLog' in data).toBe(false);
  });

  it('Satellit: Standard aus (auch Musterhof, auch mit Aufnahmen), nur mit Eintrag ein; andere Schalter lassen ihn stehen', async () => {
    neu(demoStmts()); await load();
    expect(modul('satellit')).toBe(false);
    expect(modulStandard('satellit')).toBe(false);
    const d = { settings:{ module:{ satellit:true } }, fields:[], tiere:[], wdLager:[], wdAbgabe:[], pacht:[] } as any;
    expect(modul('satellit', d)).toBe(true);
    expect(modulGesetzt('wetter', false, d)).toEqual({ satellit:true, wetter:false });
    // nur echtes true zählt (gleiche Regel wie am Hof-Server)
    expect(modul('satellit', { ...d, settings:{ module:{ satellit:'ja' } } })).toBe(false);
  });

  it('Satellit braucht einen Hof-Server: ohne Server gesperrt, älterer Server gesperrt, ab Stufe 20 frei', () => {
    const vorher = sync.schema, farm = data.settings.farm;
    onTestFinished(() => { sync.schema = vorher; data.settings.farm = farm; });
    data.settings.farm = { name:'Testhof' };   // kein Musterhof (der wird unten geprüft)
    sync.conf = null;
    expect(satGesperrt()).toMatch(/^braucht einen Hof-Server/);
    sync.conf = { url:'x', code:'', server:'s', name:'', dev:'d', since:0, role:'chef' };
    sync.schema = 19;
    expect(satGesperrt()).toBe('geht, sobald der Hof-Server aktualisiert ist');
    sync.schema = 20;
    expect(satGesperrt()).toBeUndefined();
    // Musterhof: erfundene Schläge → gesperrt, auch mit Hof-Server
    data.settings.farm = { name:'Musterhof', demo:true };
    expect(satGesperrt()).toMatch(/^im Musterhof nicht verfügbar/);
  });

  it('bestehender Betrieb nach dem Update: Tierbestand ohne alten Schalter → Tiere ein', async () => {
    neu(demoTiereStmts()); alle("DELETE FROM setting WHERE key = 'tierhaltung'"); await load();
    expect(modul('tiere')).toBe(true);
    expect(modul('wetter')).toBe(true);
  });

  it('nur „Pacht bis“ am Schlag (Mitarbeiter-Gerät ohne Verträge) → Pacht ein', () => {
    const d = { settings:{}, fields:[{ ww:[], pachtBis:'2027-10-31' }], tiere:[], wdLager:[], wdAbgabe:[], pacht:[] } as any;
    expect(modulStandard('pacht', d)).toBe(true);
    expect(modulStandard('bio', d)).toBe(false);
  });

  it('ein Eintrag gilt vor dem Standard; fehlende Module bleiben beim Standard', () => {
    const d = { settings:{ module:{ wetter:false } }, fields:[], tiere:[], wdLager:[], wdAbgabe:[], pacht:[] } as any;
    expect(modul('wetter', d)).toBe(false);
    expect(modul('bio', d)).toBe(false);   // Standard aus den (leeren) Daten
    expect(modulGesetzt('bio', true, d)).toEqual({ wetter:false, bio:true });
  });
});

describe('Module ausschalten: blendet nur aus', () => {
  beforeEach(() => { sync.conf = null; });

  it('Musterhof: alles aus → Pacht/Bio ausgeblendet, keine Zeile gelöscht; wieder ein → alles zurück', async () => {
    neu(demoStmts()); await load();
    const vorher = zaehlen(), heute = '2026-12-02';
    expect(pachtSicht()).toBe(true);
    expect(bioVorhanden()).toBe(true);
    expect(pachtHinweise(heute).length).toBeGreaterThan(0);
    for (const n of MODULE) await setSetting('module', modulGesetzt(n, false));
    expect(modulStand()).toEqual(AUS);
    expect([pachtSicht(), bioVorhanden(), bioModul()]).toEqual([false, false, false]);
    expect(pachtHinweise(heute)).toEqual([]);
    expect(zaehlen()).toEqual(vorher);
    expect(data.pacht).toHaveLength(3);
    expect(data.fields.some(f => f.ww.some(w => w.art !== 'konv'))).toBe(true);
    for (const n of MODULE) await setSetting('module', modulGesetzt(n, true));
    expect([pachtSicht(), bioVorhanden()]).toEqual([true, true]);
    expect(pachtHinweise(heute).length).toBeGreaterThan(0);
  });

  it('Musterhof mit Tieren: Tiere aus → Reiter weg, NAPV-Bilanz und 170 kg rechnen weiter mit dem Bestand (Pflicht)', async () => {
    neu(demoTiereStmts()); await load();
    const j = 2026, vorher = { wd:wirtschaftsduengerN(j), napv:napvJahr(j) };
    await setSetting('module', modulGesetzt('tiere', false));
    expect(tiereModul()).toBe(false);
    expect(tierhaltung()).toBe(true);   // Rechnung: Bestand ist eingetragen
    expect(wirtschaftsduengerN(j)).toEqual(vorher.wd);
    expect(napvJahr(j)).toEqual(vorher.napv);
    // Hinweise des Moduls (Lagerraum) aus, die 170-kg-Prüfung bleibt
    expect(hints().some(h => h.html.includes('Lagerraum'))).toBe(false);
  });

  it('schnell hintereinander mehrere Schalter: jeder Klick zählt (nicht nur der letzte)', async () => {
    neu(demoStmts()); await load();
    const p = (['bio', 'pacht', 'wetter'] as const).map(n => setModul(n, false));
    await Promise.all(p);
    expect(modulStand()).toEqual(AUS);
    await Promise.all((['wetter', 'bio'] as const).map(n => setModul(n, true)));
    expect(modulStand()).toEqual({ ...AUS, wetter:true, bio:true });
  });

  it('Pacht-Rechte unverändert: Mitarbeiter sieht Pacht auch mit Modul ein nicht', async () => {
    neu(demoStmts()); await load();
    await setSetting('module', modulGesetzt('pacht', true));
    expect(pachtSicht()).toBe(true);
    sync.conf = { url:'x', code:'', server:'s', name:'', dev:'d', since:0, role:'mitarbeit' };
    expect(pachtSicht()).toBe(false);
    expect(pachtHinweise('2026-12-02')).toEqual([]);
  });
});

describe('Module: Abgleich zwischen zwei Geräten', () => {
  function geraet() {
    const db = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS) db.exec(m);
    return ((sql, p = []) => db.prepare(sql).all(...(p as any[])) as any) as Q;
  }
  const stand = (q: Q) => {
    const settings = Object.fromEntries(q('SELECT key, value FROM setting').map((r: any) => [r.key, JSON.parse(r.value)]));
    return modulStand({ settings, fields:[], tiere:[], wdLager:[], wdAbgabe:[], pacht:[] } as any);
  };
  it('Betriebsführer schaltet am PC, das Handy hat nach dem Abgleich denselben Stand', () => {
    const s = geraet(); s('UPDATE sync_flag SET applying = 1'); initLog(s); initUsers(s);
    const chef = { ...join(s, 'ABCD-EFGH', 'ABCD-EFGH', 'Chef')!.me, created:'', seen:null, revoked:0 };
    const pc = geraet(), handy = geraet();
    pc("INSERT INTO setting (key, value) VALUES ('module', ?)", [JSON.stringify({ ...AUS, tiere:true, wetter:true })]);
    const t = takeRows(pc, 1e6);
    expect(t.rows.map(r => r.tbl)).toEqual(['setting']);
    expect(pushRows(s, 'd-pc', chef, t.rows.map(r => ({ tbl:r.tbl, row:encodeRow(r.row) }))).accepted).toBe(1);
    handy('UPDATE sync_flag SET applying = 1');
    for (const r of pullRows(s, 'd-handy', 0).rows) applyRow(handy, r.tbl, r.row);
    expect(stand(handy)).toEqual(stand(pc));
    expect(stand(handy)).toEqual({ ...AUS, tiere:true, wetter:true });
  });
});
