// A11/2 Ablauf am Hof-Server (server/satellit.ts satLauf) ohne Netz: künstliche Suche und künstliche Kachel.
// Prüft: Wolken-Schlag wird nicht gespeichert, Bänder nur für wolkenfreie Schläge, Kennzahlen, Fortsetzen, Fehler.
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { satLauf, satPruefen, type Bild, type Fenster, type Lauf, type SatStand } from '../../../../server/satellit.ts';
import { initLog, pullRows } from '../../../../server/abgleich.ts';
import { MIGRATIONS } from '../db/schema';
import type { Q } from './core';
import { ausUtm, SAT_QUELLE, dequant } from '../core/satellit';
import type { LatLon } from '../core/geo';
import fx from '../core/testdaten/s2-ausschnitt.json';

const OX = 600000, OY = 5400000, R = 20, N = 5490;
/** Schlag als Rechteck in Pixeln der Kachel 33UXP (Spalten c0…c1, Zeilen r0…r1) – etwas innen, damit die Pixelmitten sicher drin sind */
const schlag = (id: string, c0: number, r0: number, c1: number, r1: number) => {
  const p = (c: number, r: number): LatLon => { const [lo, la] = ausUtm(OX + c * R, OY - r * R, 33); return [la, lo]; };
  return { id, geom:[[p(c0 + .01, r0 + .01), p(c1 - .01, r0 + .01), p(c1 - .01, r1 - .01), p(c0 + .01, r1 - .01)]] };
};
// Schlag A: 8 × 8 Pixel klar; Schlag B: 8 × 8 Pixel, davon die Hälfte Wolke (SCL 9)
const A = schlag('fA', 100, 100, 108, 108), B = schlag('fB', 200, 100, 208, 108);
const sclVon = (c: number, r: number) => c >= 200 && c < 204 ? 9 : 4;
const b05Von = (c: number) => 1500 + (c % 8) * 10, b8aVon = (c: number) => 3500 + (c % 8) * 40;
function kachel(wert: (c: number, r: number) => number, zaehler: string[], name: string): Bild {
  return { ox:OX, oy:OY, res:R, breite:N, hoehe:N, lesen:async (f: Fenster) => {
    zaehler.push(name);
    const out: number[] = [];
    for (let r = f[1]; r < f[3]; r++) for (let c = f[0]; c < f[2]; c++) out.push(wert(c, r));
    return out;
  } };
}
const item = (id: string, zeit: string) => ({ id, bbox:[15.6, 47.8, 17.1, 48.8], properties:{ datetime:zeit, 'proj:code':'EPSG:32633', 'eo:cloud_cover':20 },
  assets:{ rededge1:{ href:`https://k/${id}/B05.tif`, 'raster:bands':[{ scale:1e-4, offset:-0.1 }] }, nir08:{ href:`https://k/${id}/B8A.tif`, 'raster:bands':[{ scale:1e-4, offset:-0.1 }] },
    scl:{ href:`https://k/${id}/SCL.tif` } } });
function lauf(items: any[], p: Partial<Lauf> = {}) {
  const abrufe: string[] = [], suchen: unknown[] = [];
  const o: Lauf = { quelle:SAT_QUELLE, schlaege:[A, B], seit:'2026-10-01T00:00:00.000Z', bis:'2026-12-03T00:00:00.000Z',
    suchen:async (url, body) => { suchen.push({ url, body }); return { features:items }; },
    leser:async href => href.endsWith('SCL.tif') ? kachel(sclVon, abrufe, 'SCL') : href.endsWith('B05.tif') ? kachel(b05Von, abrufe, 'B05') : kachel(b8aVon, abrufe, 'B8A'),
    vorhanden:() => false, pause:0, jetzt:'2026-12-03T18:00:00.000Z', ...p };
  return { o, abrufe, suchen };
}

describe('Satellit-Lauf am Hof-Server', () => {
  it('Schlag mit Wolke wird nicht gespeichert; der klare bekommt Kennzahlen und Raster', async () => {
    const { o, abrufe, suchen } = lauf([item('S1', '2026-10-28T09:57:14.819Z')]);
    const r = await satLauf(o);
    expect(r.fehler).toBeUndefined();
    expect(r.zeilen.map(z => z.field_id)).toEqual(['fA']);
    const z = r.zeilen[0] as any;
    expect(z).toMatchObject({ id:'fA@S1', datum:'2026-10-28', szene:'S1', anteil:1, n:64, zone:33, res:20, w:8, h:8, x0:OX + 100 * R, y0:OY - 100 * R });
    // Raster-Pixel 4 = Spalte 104 (c % 8 = 0): B05 1500 → 0,05, B8A 3500 → 0,25; Stufe der 8-Bit-Speicherung ≈ 0,004
    const v = (0.25 - 0.05) / (0.25 + 0.05);
    expect(Math.abs(dequant(z.raster[4]) - v)).toBeLessThan(0.0021);
    expect(z.p5).toBeLessThan(z.median); expect(z.median).toBeLessThan(z.p95);
    expect(r.geprueft).toBe('2026-10-28T09:57:14.819Z');
    // Bänder nur für den klaren Schlag: SCL zweimal, B05 und B8A je einmal
    expect(abrufe.sort()).toEqual(['B05', 'B8A', 'SCL', 'SCL']);
    // Suche: Gebiet um beide Schläge, Sammlung aus der Einstellung
    expect((suchen[0] as any).url).toBe('https://earth-search.aws.element84.com/v1/search');
    expect((suchen[0] as any).body.collections).toEqual(['sentinel-2-c1-l2a']);
  });

  it('schon ausgewertet (z. B. Nachbarkachel am selben Tag): übersprungen', async () => {
    const { o, abrufe } = lauf([item('S1', '2026-10-28T09:57:14.819Z')], { vorhanden:(f, d) => f === 'fA' && d === '2026-10-28' });
    const r = await satLauf(o);
    expect(r.zeilen).toEqual([]);
    expect(abrufe).toEqual(['SCL']);   // nur B (bewölkt) geprüft
  });

  it('nur Aufnahmen neuer als die letzte geprüfte; höchstens maxSzenen je Lauf, der nächste macht weiter', async () => {
    const items = [item('S0', '2026-10-01T00:00:00.000Z'), item('S2', '2026-11-02T09:57:00.000Z'), item('S1', '2026-10-28T09:57:14.819Z')];
    const { o } = lauf(items, { maxSzenen:1 });
    const r = await satLauf(o);
    expect(r.zeilen.map(z => z.szene)).toEqual(['S1']);
    expect(r.geprueft).toBe('2026-10-28T09:57:14.819Z');
    expect(r.weitere).toBe(true);
    const r2 = await satLauf(lauf(items, { seit:r.geprueft! }).o);
    expect(r2.zeilen.map(z => z.szene)).toEqual(['S2']);
    // STAC schreibt Mikrosekunden: dieselbe Aufnahme gilt trotzdem als schon geprüft
    const mikro = [item('S1', '2026-10-28T09:57:14.819000Z'), item('S2', '2026-11-02T09:57:00.000000Z')];
    expect((await satLauf(lauf(mikro, { seit:'2026-10-28T09:57:14.819Z' }).o)).zeilen.map(z => z.szene)).toEqual(['S2']);
    expect((await satLauf(lauf(mikro, { seit:'2026-11-02T09:57:00.000Z' }).o)).zeilen).toEqual([]);
  });

  it('Suche geht nicht (Mirror weg): Fehler, nichts gespeichert, Zeitpunkt bleibt', async () => {
    const { o } = lauf([], { suchen:async () => { throw new Error('fetch failed'); } });
    const r = await satLauf(o);
    expect(r).toMatchObject({ zeilen:[], szenen:0, geprueft:null, fehler:'Suche: fetch failed' });
    const r2 = await satLauf(lauf([], { suchen:async () => ({ message:'not found' }) }).o);
    expect(r2.fehler).toMatch(/^Suche: /);
  });

  it('Bild bricht bei der zweiten Aufnahme ab: die erste ist gespeichert, weiter beim nächsten Lauf', async () => {
    const gespeichert: string[] = [];
    const base = lauf([item('S1', '2026-10-28T09:57:14.819Z'), item('S2', '2026-11-02T09:57:00.000Z')]);
    const r = await satLauf({ ...base.o, fertig:z => gespeichert.push(...z.map(x => String(x.id))),
      leser:async href => { if (href.includes('/S2/')) throw new Error('keine Antwort nach 30 s'); return base.o.leser(href); } });
    expect(gespeichert).toEqual(['fA@S1']);
    expect(r.geprueft).toBe('2026-10-28T09:57:14.819Z');
    expect(r.fehler).toBe('Aufnahme 2026-11-02: keine Antwort nach 30 s');
  });

  it('ohne Schläge mit Grenze: keine Abfrage', async () => {
    const { o, suchen } = lauf([item('S1', '2026-10-28T09:57:14.819Z')], { schlaege:[{ id:'x', geom:[] }] });
    expect((await satLauf(o)).zeilen).toEqual([]);
    expect(suchen).toEqual([]);
  });

  it('echter Ausschnitt (Testdaten) über den ganzen Ablauf: gleiches NDRE-Mittel wie unabhängig gerechnet', async () => {
    const [c0, r0, c1, r1] = fx.fenster;
    const s = schlag('fx', c0, r0, c1, r1);
    const aus = (arr: number[]) => (c: number, r: number) => arr[(r - r0) * 12 + (c - c0)];
    const leser = async (href: string): Promise<Bild> => kachel(aus(href.endsWith('SCL.tif') ? fx.scl : href.endsWith('B05.tif') ? fx.b05 : fx.b8a), [], '');
    const r = await satLauf(lauf([item('S2C_T33UXP_20261028T095122_L2A', fx.item.properties.datetime)], { schlaege:[s], leser }).o);
    expect(r.zeilen).toHaveLength(1);
    expect(Math.abs((r.zeilen[0] as any).mittel - fx.vergleich.ndreMittel)).toBeLessThan(0.0006);
    expect((r.zeilen[0] as any).n).toBe(144);
  });
});

describe('Satellit am Hof-Server: einmal am Tag, Modul, Speichern', () => {
  function hof(modul: boolean | null) {
    const db = new DatabaseSync(':memory:');
    for (const m of MIGRATIONS) db.exec(m);
    const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
    const tx = <T>(f: () => T): T => { db.exec('BEGIN'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
    q('UPDATE sync_flag SET applying = 1'); initLog(q);
    if (modul !== null) q("INSERT INTO setting (key, value) VALUES ('module', ?)", [JSON.stringify({ satellit:modul })]);
    for (const s of [A, B]) q('INSERT INTO field (id, name, ha, geom) VALUES (?, ?, 1, ?)', [s.id, s.id, JSON.stringify(s.geom)]);
    q("INSERT INTO field (id, name, ha) VALUES ('ohne', 'ohne Grenze', 1)");
    return { q, tx };
  }
  const stand = (q: Q) => JSON.parse(String(q("SELECT value FROM setting WHERE key = 'satStand'")[0]?.value ?? 'null')) as SatStand | null;
  const mit = (items: any[], fehler?: string) => {
    const l = lauf(items);
    return { suchen:fehler ? async (u: string, b: unknown) => { l.suchen.push({ url:u, body:b }); throw new Error(fehler); } : l.o.suchen, leser:l.o.leser, pause:0, anfragen:l.suchen };
  };
  const S1 = item('S1', '2026-10-28T09:57:14.819Z'), S2 = item('S2', '2026-11-02T09:57:00.000Z');
  const T0 = new Date('2026-11-01T06:00:00.000Z');

  it('Modul aus (Standard) oder nicht gesetzt: keine einzige Abfrage, nichts geschrieben', async () => {
    for (const m of [false, null]) {
      const { q, tx } = hof(m), o = mit([S1]);
      expect(await satPruefen(q, tx, { ...o, zeit:T0, erzwingen:true })).toBeNull();
      expect(o.anfragen).toEqual([]);
      expect(stand(q)).toBeNull();
    }
  });

  it('Musterhof (farm.demo): keine Abfrage, auch mit Modul an', async () => {
    const { q, tx } = hof(true), o = mit([S1]);
    q("INSERT INTO setting (key, value) VALUES ('farm', ?)", [JSON.stringify({ name:'Musterhof', demo:true })]);
    expect(await satPruefen(q, tx, { ...o, zeit:T0, erzwingen:true })).toBeNull();
    expect(o.anfragen).toEqual([]);
  });

  it('Modul an: Auswertung gespeichert, im Änderungsprotokoll, Geräte bekommen sat_feld und satStand', async () => {
    const { q, tx } = hof(true), o = mit([S1]);
    const st = await satPruefen(q, tx, { ...o, zeit:T0 });
    expect(st).toMatchObject({ ok:true, neu:1, geprueft:S1.properties.datetime, weitere:false, lauf:T0.toISOString(), zuletztOk:T0.toISOString() });
    expect(stand(q)).toEqual(st);
    // erste Suche: 30 Tage zurück
    expect((o.anfragen[0] as any).body.datetime).toBe('2026-10-02T06:00:00.000Z/2026-11-01T06:00:00.000Z');
    const zeilen = q('SELECT id, field_id, n FROM sat_feld');
    expect(zeilen).toEqual([{ id:'fA@S1', field_id:'fA', n:64 }]);
    const p = pullRows(q, 'geraet', 0, false, 'mitarbeit');
    expect(p.rows.map(r => r.tbl + ':' + (r.row.id ?? r.row.key)).sort()).toEqual(['sat_feld:fA@S1', 'setting:satStand']);
  });

  it('nicht fällig innerhalb von 20 Stunden; „Jetzt nachsehen“ sucht nur Neueres', async () => {
    const { q, tx } = hof(true);
    await satPruefen(q, tx, { ...mit([S1]), zeit:T0 });
    const o = mit([S1, S2]);
    expect(await satPruefen(q, tx, { ...o, zeit:new Date(T0.getTime() + 19 * 3600_000) })).toBeNull();
    expect(o.anfragen).toEqual([]);
    const st = await satPruefen(q, tx, { ...o, zeit:new Date(T0.getTime() + 3600_000), erzwingen:true });
    expect((o.anfragen[0] as any).body.datetime).toMatch(/^2026-10-28T09:57:14\.819Z\//);
    expect(st).toMatchObject({ ok:true, neu:1, geprueft:S2.properties.datetime });
    expect(q('SELECT id FROM sat_feld ORDER BY id').map(r => r.id)).toEqual(['fA@S1', 'fA@S2']);
    // nach 20 h wieder fällig
    expect(await satPruefen(q, tx, { ...mit([]), zeit:new Date(T0.getTime() + 22 * 3600_000) })).toMatchObject({ ok:true, neu:0, geprueft:S2.properties.datetime });
  });

  it('Mirror falsch / weg: Fehler steht in satStand, letzter guter Lauf und Stand bleiben, nichts wirft', async () => {
    const { q, tx } = hof(true);
    await satPruefen(q, tx, { ...mit([S1]), zeit:T0 });
    q("INSERT OR REPLACE INTO setting (key, value) VALUES ('satQuelle', ?)", [JSON.stringify({ stac:'https://falsch.example', sammlung:'sentinel-2-c1-l2a' })]);
    const o = mit([], 'getaddrinfo ENOTFOUND falsch.example');
    const st = await satPruefen(q, tx, { ...o, zeit:new Date(T0.getTime() + 86400_000) });
    expect((o.anfragen[0] as any).url).toBe('https://falsch.example/search');
    expect(st).toMatchObject({ ok:false, fehler:'Suche: getaddrinfo ENOTFOUND falsch.example', zuletztOk:T0.toISOString(), geprueft:S1.properties.datetime, neu:0 });
    expect(stand(q)).toEqual(st);
    expect(q('SELECT count(*) AS n FROM sat_feld')[0].n).toBe(1);
  });

  it('noch mehr Aufnahmen offen: der nächste Schritt (30 min) macht gleich weiter', async () => {
    const { q, tx } = hof(true);
    const st = await satPruefen(q, tx, { ...mit([S1, S2]), zeit:T0, maxSzenen:1 });
    expect(st).toMatchObject({ weitere:true, geprueft:S1.properties.datetime });
    const st2 = await satPruefen(q, tx, { ...mit([S1, S2]), zeit:new Date(T0.getTime() + 1800_000), maxSzenen:1 });
    expect(st2).toMatchObject({ neu:1, geprueft:S2.properties.datetime });
  });
});
