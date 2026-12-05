// A13/2 Neue Standard-Farben der Kulturen in bestehenden Betrieben, keine neue Stufe.
// A13-M1: jedes Gerät stellt selbst um, ohne neuen Zeitstempel und ohne Merkliste – eine echte Wahl gewinnt immer.
// Echte Datenbanken (node:sqlite) und die Server-Funktionen aus server/abgleich.ts + server/users.ts.
import { describe, it, expect, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../db/schema';
import { takeRows, applyRow, readRow, encodeRow, decodeRow, serverFassung, pkWhere, pkParams, type Q } from './core';
import { farbUmstellung, farbUmstellungStmts, standardFarbe, farbAenderung, type KulturFarbe } from '../kulturFarben';
import { CROPS, ALTE_FARBEN } from '../laender/at';
import { kleinsterAbstand } from '../core/farbe';
import { initLog, pushRows, pullRows } from '../../../../server/abgleich.ts';
import { initUsers, join, invite, type Device } from '../../../../server/users.ts';

const HOF = 'ABCD-EFGH';
function open(server = false) {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) db.exec(m);
  const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  if (server) { q('UPDATE sync_flag SET applying = 1'); initLog(q); initUsers(q); }
  return q;
}
let uhr = Date.parse('2026-12-03T08:00:00.000Z');
const tick = () => new Date(uhr += 1000).toISOString();
type G = { q: Q; dev: Device; since: number };
const asDevice = (me: { id: string; name: string; role: string }) => ({ ...me, created:'', seen:null, revoked:0 }) as Device;
const geraet = (dev: Device): G => ({ q:open(), dev, since:0 });

/** wie syncPush: Merkliste schicken, abgelehnte Zeilen in der Fassung des Servers übernehmen */
function schicken(g: G, s: Q) {
  const t = takeRows(g.q, 4e6, MIGRATIONS.length);
  const r = pushRows(s, g.dev.id, g.dev, t.rows.map(x => ({ tbl:x.tbl, row:encodeRow(x.row) })), false);
  for (const x of t.sent) g.q('DELETE FROM sync_out WHERE tbl = ? AND pk = ?', [x.tbl, x.pk]);
  g.q('UPDATE sync_flag SET applying = 1');
  for (const b of r.back) if (b.row) {
    const cur = readRow(g.q, b.tbl, b.pk);
    g.q(`UPDATE ${b.tbl} SET updated = NULL WHERE ${pkWhere(b.tbl)}`, pkParams(b.tbl, b.pk));
    applyRow(g.q, b.tbl, serverFassung(cur, decodeRow(b.row)));
  }
  g.q('UPDATE sync_flag SET applying = 0');
  return r;
}
/** wie syncPull; alle = vollständiges Nachholen (since 0) */
function holen(g: G, s: Q, alle = false) {
  const p = pullRows(s, g.dev.id, alle ? 0 : g.since, alle, g.dev.role);
  g.q('UPDATE sync_flag SET applying = 1');
  for (const x of p.rows) applyRow(g.q, x.tbl, decodeRow(x.row), alle);
  g.q('UPDATE sync_flag SET applying = 0');
  g.since = p.rev;
  return p.rows.length;
}
/** wie die App: schicken, holen, bei Neuem nachziehen */
const abgleich = (g: G, s: Q) => { schicken(g, s); if (holen(g, s)) nachziehen(g.q); };

const kulturen = (q: Q): KulturFarbe[] => q('SELECT id, color, own FROM crop').map(r => ({ id:String(r.id), color:String(r.color), own:!!r.own }));
/** wie farbenNachziehen in sync.svelte.ts (dort in einer Transaktion) */
function nachziehen(q: Q) {
  const u = farbUmstellung(kulturen(q));
  if (u.length) for (const s of farbUmstellungStmts(u)) q(s.sql, (s.params ?? []) as any[]);
  return u.length;
}
const farbe = (q: Q, id: string) => String(q('SELECT color FROM crop WHERE id = ?', [id])[0].color).toLowerCase();
const zeit = (q: Q, id: string) => String(q('SELECT updated FROM crop WHERE id = ?', [id])[0].updated);
const offen = (q: Q) => Number(q('SELECT count(*) AS n FROM sync_out')[0].n);
/** echte Wahl am Gerät (wie update('crop', …)) */
const waehle = (q: Q, id: string, c: string) => q('UPDATE crop SET color = ?, updated = ? WHERE id = ?', [c, tick(), id]);

let s: Q, handy: Device, pc: Device, sepp: Device;
beforeEach(() => {
  s = open(true);
  handy = asDevice(join(s, HOF, HOF, 'Chef Handy')!.me);
  pc = asDevice(join(s, HOF, HOF, 'Chef PC')!.me);
  sepp = asDevice(join(s, HOF, invite(s, 'Sepp', 'mitarbeit').code, '')!.me);
});
/** Betrieb aus 0.1.26: WW, KM, SO mit alter Standard-Farbe, ZR selbst umgefärbt, eigene Kultur X1 in alter WW-Farbe; alle drei Geräte abgeglichen */
function alterBetrieb() {
  const a = geraet(handy), b = geraet(pc), c = geraet(sepp);
  const ins = (id: string, name: string, color: string, own = 0) =>
    a.q('INSERT INTO crop (id, name, color, own, updated) VALUES (?, ?, ?, ?, ?)', [id, name, color, own, tick()]);
  ins('WW', 'Winterweizen', ALTE_FARBEN.WW.toUpperCase());   // Groß-/Kleinschreibung egal
  ins('KM', 'Körnermais', ALTE_FARBEN.KM);
  ins('SO', 'Sojabohne', ALTE_FARBEN.SO);
  ins('ZR', 'Zuckerrübe', '#123456');
  ins('X1', 'Dinkel-Mischung', ALTE_FARBEN.WW, 1);
  schicken(a, s); holen(a, s); holen(b, s); holen(c, s);
  return { a, b, c };
}

describe('A13/2 neue Standard-Farben', () => {
  it('jede Katalog-Kultur hat eine alte und eine neue Farbe; die neuen sind klar unterscheidbar', () => {
    expect(Object.keys(ALTE_FARBEN).sort()).toEqual(Object.keys(CROPS).sort());
    for (const id of Object.keys(CROPS)) expect(CROPS[id].color).not.toBe(ALTE_FARBEN[id]);
    expect(kleinsterAbstand(Object.values(CROPS).map(c => c.color)).d).toBeGreaterThanOrEqual(9);
  });

  it('nur Kulturen mit genau der alten Standard-Farbe; eigene Farben und eigene Kulturen bleiben', () => {
    const u = farbUmstellung([
      { id:'WW', color:ALTE_FARBEN.WW, own:false },
      { id:'KM', color:'#123456', own:false },
      { id:'X1', color:ALTE_FARBEN.WW, own:true },
      { id:'GL', color:CROPS.GL.color, own:false },   // schon neu
    ]);
    expect(u).toEqual([{ id:'WW', von:ALTE_FARBEN.WW, nach:CROPS.WW.color }]);
  });

  it('Umstellung: kein neuer Zeitstempel, nichts auf der Merkliste, applying danach wieder 0', () => {
    const { a } = alterBetrieb();
    const t = zeit(a.q, 'WW');
    expect(nachziehen(a.q)).toBe(3);
    expect(farbe(a.q, 'WW')).toBe(CROPS.WW.color);
    expect(zeit(a.q, 'WW')).toBe(t);
    expect(offen(a.q)).toBe(0);
    expect(a.q('SELECT applying FROM sync_flag')[0].applying).toBe(0);
    expect(farbe(a.q, 'ZR')).toBe('#123456');
    expect(farbe(a.q, 'X1')).toBe(ALTE_FARBEN.WW);
    expect(nachziehen(a.q)).toBe(0);   // zweiter Lauf: nichts mehr
  });

  it('M1 (Fall der Abnahme): PC neu, eigene Farbe gewählt; Handy mit altem Stand später aktualisiert → eigene Farbe bleibt auf beiden', () => {
    const { a:hd, b:p } = alterBetrieb();
    nachziehen(p.q);                         // PC bekommt A13
    waehle(p.q, 'WW', '#2255aa');            // … und färbt Weizen selbst
    abgleich(p, s);
    expect(farbe(s, 'WW')).toBe('#2255aa');
    nachziehen(hd.q);                        // Handy bekommt A13 später, Start vor dem ersten Abgleich (alter Stand!)
    expect(farbe(hd.q, 'WW')).toBe(CROPS.WW.color);
    abgleich(hd, s); abgleich(p, s);
    for (const q of [hd.q, p.q, s]) expect(farbe(q, 'WW')).toBe('#2255aa');
    // weitere Runden: bleibt
    for (let i = 0; i < 2; i++) { abgleich(hd, s); abgleich(p, s); nachziehen(hd.q); nachziehen(p.q); }
    for (const q of [hd.q, p.q, s]) expect(farbe(q, 'WW')).toBe('#2255aa');
  });

  it('M1 andere Reihenfolgen: Handy zuerst aktualisiert und abgeglichen, danach wählt der PC (alt oder neu) → Wahl gewinnt', () => {
    const { a:hd, b:p } = alterBetrieb();
    nachziehen(hd.q); abgleich(hd, s);       // Handy neu: schickt nichts
    expect(offen(hd.q)).toBe(0);
    waehle(p.q, 'KM', '#aa3300');            // PC noch 0.1.26 (stellt nicht um), wählt selbst
    abgleich(p, s); abgleich(hd, s);
    nachziehen(p.q); abgleich(p, s);         // PC bekommt A13 danach
    for (const q of [hd.q, p.q, s]) expect(farbe(q, 'KM')).toBe('#aa3300');
    expect(farbe(hd.q, 'SO')).toBe(CROPS.SO.color);
    expect(farbe(p.q, 'SO')).toBe(CROPS.SO.color);
  });

  it('zwei Geräte gleichzeitig: beide stellen selbst um, nichts wird geschickt, kein Hin und Her', () => {
    const { a, b } = alterBetrieb();
    nachziehen(a.q); nachziehen(b.q);
    for (let i = 0; i < 3; i++) {
      abgleich(a, s); abgleich(b, s);
      for (const g of [a, b]) { expect(offen(g.q)).toBe(0); expect(nachziehen(g.q)).toBe(0); expect(farbe(g.q, 'WW')).toBe(CROPS.WW.color); }
    }
  });

  it('Mitarbeiter-Gerät hat nach dem Abgleich die neuen Standard-Farben (stellt selbst um, schickt nichts)', () => {
    const { a, c } = alterBetrieb();
    nachziehen(c.q);
    abgleich(c, s);
    expect(offen(c.q)).toBe(0);
    for (const id of ['WW', 'KM', 'SO']) expect(farbe(c.q, id)).toBe(CROPS[id].color);
    expect(farbe(c.q, 'ZR')).toBe('#123456');
    // Betriebsführer wählt später selbst → kommt beim Mitarbeiter an
    nachziehen(a.q); waehle(a.q, 'SO', '#00aa88'); abgleich(a, s); abgleich(c, s);
    expect(farbe(c.q, 'SO')).toBe('#00aa88');
  });

  it('alte Standard-Farbe kommt wieder herein (ältere App ändert z. B. den Preis) → nächster Lauf stellt wieder um, die Änderung bleibt', () => {
    const { a, c } = alterBetrieb();
    nachziehen(c.q); abgleich(c, s);
    a.q('UPDATE crop SET price = 222, updated = ? WHERE id = ?', [tick(), 'WW']);   // Handy noch 0.1.26
    abgleich(a, s); abgleich(c, s);
    expect(farbe(c.q, 'WW')).toBe(CROPS.WW.color);
    expect(Number(c.q("SELECT price FROM crop WHERE id = 'WW'")[0].price)).toBe(222);
  });

  it('vollständiges Nachholen (nach einem Update): danach wieder die neuen Farben, eigene bleiben', () => {
    const { b } = alterBetrieb();
    nachziehen(b.q);
    if (holen(b, s, true)) nachziehen(b.q);
    expect(farbe(b.q, 'WW')).toBe(CROPS.WW.color);
    expect(farbe(b.q, 'ZR')).toBe('#123456');
  });

  it('SQL-Bedingung: inzwischen andere Farbe → Befehl ändert nichts', () => {
    const { a } = alterBetrieb();
    const u = farbUmstellung(kulturen(a.q));
    a.q('UPDATE crop SET color = ? WHERE id = ?', ['#abcdef', 'WW']);   // z. B. gerade abgeglichen
    for (const st of farbUmstellungStmts(u)) a.q(st.sql, (st.params ?? []) as any[]);
    expect(farbe(a.q, 'WW')).toBe('#abcdef');
    expect(farbe(a.q, 'KM')).toBe(CROPS.KM.color);
  });

  it('Farbe auf der Karte (Vorgaben je Kultur): Standard-Farbe nur bei Katalog-Kulturen, nur gültige und geänderte Farben', () => {
    expect(standardFarbe('WW', false)).toBe(CROPS.WW.color);
    expect(standardFarbe('X1', true)).toBeNull();
    expect(standardFarbe('GIBTSNICHT', false)).toBeNull();
    expect(farbAenderung('#123456', '#ABCDEF')).toEqual({ color:'#abcdef' });
    expect(farbAenderung('#ABCDEF', '#abcdef')).toBeNull();   // unverändert → keine Änderung im Abgleich
    expect(farbAenderung('#123456', 'rot')).toBeNull();
  });

  it('Betriebsführer färbt eine Katalog-Kultur selbst: gleicht ab, wird nicht zurückgestellt; Mitarbeiter-Gerät kann es nicht ändern', () => {
    const { a, b, c } = alterBetrieb();
    waehle(a.q, 'KM', farbAenderung(farbe(a.q, 'KM'), '#2255aa')!.color);
    abgleich(a, s); abgleich(b, s); abgleich(c, s);
    for (const q of [a.q, b.q, c.q, s]) expect(farbe(q, 'KM')).toBe('#2255aa');
    waehle(c.q, 'KM', '#000000');
    schicken(c, s);
    expect(farbe(s, 'KM')).toBe('#2255aa');
  });
});
