// A7/4 Stufe 19 (measure.plan_id) im Abgleich: zwei Geräte am selben Auftrag, alte App, alter Hof-Server, Rechte der Mitarbeiter.
// Echte Datenbanken (node:sqlite) und die Server-Funktionen aus server/abgleich.ts + server/users.ts.
import { describe, it, expect, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../db/schema';
import { takeRows, applyRow, readRow, encodeRow, decodeRow, serverFassung, pkWhere, pkParams, type Q } from './core';
import { auftragStand } from '../core/feldmodus';
import { initLog, pushRows, pullRows } from '../../../../server/abgleich.ts';
import { initUsers, join, invite, type Device } from '../../../../server/users.ts';

const HOF = 'ABCD-EFGH';
const dbs = new WeakMap<Q, DatabaseSync>();
function open(stufen = MIGRATIONS.length, server = false) {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS.slice(0, stufen)) db.exec(m);
  const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  dbs.set(q, db);
  if (server) { q('UPDATE sync_flag SET applying = 1'); initLog(q); initUsers(q); }
  return q;
}
/** dieselbe Datenbank neu öffnen (wie ein Neustart: core.ts merkt sich die Spalten je Zugriff) */
const neustart = (q: Q): Q => { const db = dbs.get(q)!, n: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any; dbs.set(n, db); return n; };
/** eine Stufe nachträglich ausführen (mehrere Befehle: exec) */
const stufe = (q: Q, i: number) => dbs.get(q)!.exec(MIGRATIONS[i]);
/** eindeutig steigende Zeitstempel (die Trigger schreiben auf die Millisekunde – im Test oft dieselbe) */
let uhr = Date.parse('2026-10-24T08:00:00.000Z');
const tick = () => new Date(uhr += 1000).toISOString();
type G = { q: Q; dev: Device; since: number; stufe: number };
const geraet = (s: Q, dev: Device, stufe = MIGRATIONS.length): G => ({ q:open(stufe), dev, since:0, stufe });
const asDevice = (me: { id: string; name: string; role: string }) => ({ ...me, created:'', seen:null, revoked:0 }) as Device;

/** Gerät schickt seine Merkliste (an einen Server mit `serverStufe`); abgelehnte/ergänzte Zeilen in der Fassung des Servers zurück */
function schicken(g: G, s: Q, serverStufe = MIGRATIONS.length, alle = false) {
  const t = takeRows(g.q, 4e6, serverStufe);
  const r = pushRows(s, g.dev.id, g.dev, t.rows.map(x => ({ tbl:x.tbl, row:encodeRow(x.row) })), alle);
  for (const x of t.sent) g.q('DELETE FROM sync_out WHERE tbl = ? AND pk = ?', [x.tbl, x.pk]);
  g.q('UPDATE sync_flag SET applying = 1');
  for (const b of r.back) if (b.row) {
    // wie syncForce: Fassung des Servers gilt, auch wenn sie älter ist; Spalten, die der Server nicht kennt, bleiben (serverFassung)
    const cur = readRow(g.q, b.tbl, b.pk);
    g.q(`UPDATE ${b.tbl} SET updated = NULL WHERE ${pkWhere(b.tbl)}`, pkParams(b.tbl, b.pk));
    applyRow(g.q, b.tbl, serverFassung(cur, decodeRow(b.row)));
  }
  g.q('UPDATE sync_flag SET applying = 0');
  return r;
}
function holen(g: G, s: Q, alle = false) {
  const p = pullRows(s, g.dev.id, g.since, alle, g.dev.role);
  g.q('UPDATE sync_flag SET applying = 1');
  for (const x of p.rows) applyRow(g.q, x.tbl, decodeRow(x.row), alle);
  g.q('UPDATE sync_flag SET applying = 0');
  g.since = p.rev;
}
const abgleich = (g: G, s: Q) => { schicken(g, s); holen(g, s); };

/** offene Schläge des Auftrags auf diesem Gerät */
function stand(q: Q, planId = 'a1') {
  const alle = JSON.parse(String(q('SELECT fields FROM plan WHERE id = ?', [planId])[0].fields)) as string[];
  const ms = q('SELECT id, plan_id FROM measure WHERE deleted = 0').map(m => ({ id:String(m.id), planId:(m.plan_id ?? null) as string | null,
    fields:q('SELECT field_id FROM measure_field WHERE measure_id = ?', [m.id]).map(f => ({ fieldId:String(f.field_id) })) }));
  return auftragStand(planId, alle, ms);
}
let n = 0;
/** „Schlag erledigt“ am Gerät: eigene Arbeit mit plan_id */
function erledigt(q: Q, field: string, planId = 'a1') {
  const id = `m${++n}`;
  q("INSERT INTO measure (id, at, type, name, plan_id, updated) VALUES (?, '2026-10-24T09:00', 'psm', 'Herbst-Herbizid', ?, ?)", [id, planId, tick()]);
  q('INSERT INTO measure_field (measure_id, field_id, ha) VALUES (?, ?, 2)', [id, field]);
  return id;
}
/** Zeile am Gerät ändern (mit eigenem Zeitstempel) */
const setze = (q: Q, tbl: string, id: string, set: string, p: unknown[] = []) => q(`UPDATE ${tbl} SET ${set}, updated = ? WHERE id = ?`, [...p, tick(), id]);
const auftrag = (q: Q, id: string, fields: string[]) =>
  q('INSERT INTO plan (id, template_id, date, fields, updated) VALUES (?, ?, ?, ?, ?)', [id, 't1', '2026-10-24', JSON.stringify(fields), tick()]);

let s: Q, chef: Device, sepp: Device;
beforeEach(() => {
  s = open(MIGRATIONS.length, true);
  chef = asDevice(join(s, HOF, HOF, 'Chef PC')!.me);
  sepp = asDevice(join(s, HOF, invite(s, 'Sepp', 'mitarbeit').code, '')!.me);
});
/** Chef legt Auftrag a1 über f1–f3 an, beide Geräte holen ihn */
function start() {
  const a = geraet(s, chef), b = geraet(s, sepp);
  auftrag(a.q, 'a1', ['f1', 'f2', 'f3']);
  abgleich(a, s); holen(b, s);
  return { a, b };
}
const geloescht = (q: Q, id = 'a1') => q('SELECT deleted FROM plan WHERE id = ?', [id])[0].deleted;

describe('Stufe 19: zwei Geräte am selben Auftrag', () => {
  it('erledigen offline je einen anderen Schlag → nach dem Abgleich beide erledigt, nichts doppelt, nichts zurückgesetzt', () => {
    const { a, b } = start();
    const ma = erledigt(a.q, 'f1'), mb = erledigt(b.q, 'f2');   // beide offline
    abgleich(a, s); abgleich(b, s); holen(a, s);
    for (const q of [a.q, b.q, s]) {
      expect(stand(q)).toEqual({ offen:['f3'], erledigt:{ f1:ma, f2:mb } });
      expect(q('SELECT count(*) AS n FROM measure WHERE deleted = 0')[0].n).toBe(2);
    }
    expect(JSON.parse(String(s("SELECT fields FROM plan WHERE id = 'a1'")[0].fields))).toEqual(['f1', 'f2', 'f3']);
  });

  it('die letzten Schläge gleichzeitig: keiner schließt; danach schließt der Mitarbeiter ihn (erlaubt), alle sehen ihn gelöscht', () => {
    const { a, b } = start();
    erledigt(a.q, 'f1'); abgleich(a, s); holen(b, s);
    erledigt(a.q, 'f2'); erledigt(b.q, 'f3');   // jeder sieht noch einen offenen Schlag
    abgleich(a, s); abgleich(b, s); holen(a, s);
    expect(stand(a.q).offen).toEqual([]);
    expect(stand(b.q).offen).toEqual([]);
    setze(b.q, 'plan', 'a1', 'deleted = 1');   // fertigeAuftraegeSchliessen
    abgleich(b, s); holen(a, s);
    expect(geloescht(s)).toBe(1);
    expect(geloescht(a.q)).toBe(1);
  });

  it('Rückgängig nach „alle erledigt“ durch den Mitarbeiter: eigene Arbeit weg, Auftrag kommt zurück – auch am Server und beim Chef', () => {
    const { a, b } = start();
    const m1 = erledigt(b.q, 'f1'); erledigt(b.q, 'f2'); erledigt(b.q, 'f3');
    setze(b.q, 'plan', 'a1', 'deleted = 1');
    abgleich(b, s); holen(a, s);
    expect(geloescht(a.q)).toBe(1);
    setze(b.q, 'measure', m1, 'deleted = 1');
    setze(b.q, 'plan', 'a1', 'deleted = 0');
    abgleich(b, s); holen(a, s);
    expect(geloescht(s)).toBe(0);
    expect(geloescht(a.q)).toBe(0);
    expect(stand(a.q).offen).toEqual(['f1']);
  });
});

describe('Rechte (server/users.ts): Mitarbeiter und Aufträge', () => {
  it('neuen Auftrag anlegen (am Handy „Arbeit starten“) ja; Inhalt eines bestehenden ändern nein (Server setzt zurück)', () => {
    const { a, b } = start();
    auftrag(b.q, 'a2', ['f2']);
    abgleich(b, s); holen(a, s);
    expect(a.q("SELECT fields FROM plan WHERE id = 'a2'")[0].fields).toBe('["f2"]');
    setze(b.q, 'plan', 'a1', 'fields = ?', ['["f1"]']);
    abgleich(b, s);
    expect(s("SELECT fields FROM plan WHERE id = 'a1'")[0].fields).toBe('["f1","f2","f3"]');
    expect(b.q("SELECT fields FROM plan WHERE id = 'a1'")[0].fields).toBe('["f1","f2","f3"]');
  });
  it('Mitarbeiter schließt einen Auftrag nur, wenn alle Schläge erledigt sind (sonst Fassung des Servers zurück)', () => {
    const { a, b } = start();
    setze(b.q, 'plan', 'a1', 'deleted = 1');   // offener Auftrag des Betriebsführers: nein
    const r = schicken(b, s);
    expect(r.back.map(x => x.tbl)).toEqual(['plan']);
    expect(geloescht(s)).toBe(0);
    expect(geloescht(b.q)).toBe(0);   // Gerät zurückgesetzt
    erledigt(b.q, 'f1'); erledigt(b.q, 'f2');
    setze(b.q, 'plan', 'a1', 'deleted = 1');   // noch f3 offen: nein
    schicken(b, s);
    expect(geloescht(s)).toBe(0);
    erledigt(b.q, 'f3');
    setze(b.q, 'plan', 'a1', 'deleted = 1');   // alle erledigt, im selben Paket: ja (Aufträge nach den Arbeiten)
    abgleich(b, s); holen(a, s);
    expect(geloescht(s)).toBe(1);
    expect(geloescht(a.q)).toBe(1);
  });
  it('Mitarbeiter holt einen Auftrag nur zurück, wenn wieder ein Schlag offen ist; Betriebsführer darf alles', () => {
    const { a, b } = start();
    for (const f of ['f1', 'f2', 'f3']) erledigt(b.q, f);
    setze(b.q, 'plan', 'a1', 'deleted = 1');
    abgleich(b, s);
    setze(b.q, 'plan', 'a1', 'deleted = 0');   // alles noch erledigt: nein
    schicken(b, s);
    expect(geloescht(s)).toBe(1);
    expect(geloescht(b.q)).toBe(1);
    // Betriebsführer: offenen Auftrag löschen wie bisher
    auftrag(a.q, 'a2', ['f4']); abgleich(a, s);
    setze(a.q, 'plan', 'a2', 'deleted = 1'); abgleich(a, s);
    expect(geloescht(s, 'a2')).toBe(1);
  });
  it('„Nur ansehen“ legt keinen Auftrag an', () => {
    const gast = asDevice(join(s, HOF, invite(s, 'Gast', 'ansehen').code, '')!.me);
    const g = geraet(s, gast);
    auftrag(g.q, 'a9', ['f2']);
    schicken(g, s);
    expect(s("SELECT count(*) AS n FROM plan WHERE id = 'a9'")[0].n).toBe(0);
  });
});

describe('alt ↔ neu', () => {
  it('eine alte App (Stufe 18) ändert eine Arbeit mit plan_id: plan_id bleibt am Server und bei den anderen', () => {
    const { a } = start();
    const m = erledigt(a.q, 'f1'); abgleich(a, s);
    const altPc = asDevice(join(s, HOF, invite(s, 'Alter PC', 'chef').code, '')!.me);
    const alt = geraet(s, altPc, 18);
    holen(alt, s);   // Zeile mit plan_id: die alte App übergeht die unbekannte Spalte ohne Fehler
    expect(alt.q('PRAGMA table_info(measure)').some(x => x.name === 'plan_id')).toBe(false);
    setze(alt.q, 'measure', m, 'note = ?', ['Düse getauscht']);
    schicken(alt, s, MIGRATIONS.length);
    expect(s('SELECT note, plan_id FROM measure WHERE id = ?', [m])[0]).toEqual({ note:'Düse getauscht', plan_id:'a1' });
    holen(a, s);
    expect(a.q('SELECT note, plan_id FROM measure WHERE id = ?', [m])[0]).toEqual({ note:'Düse getauscht', plan_id:'a1' });
    expect(stand(a.q).offen).toEqual(['f2', 'f3']);
  });

  it('alte App als Mitarbeiter „erledigt“ den ganzen Auftrag: Arbeit kommt an, der Auftrag bleibt offen (ohne plan_id nicht prüfbar)', () => {
    start();
    const alt = geraet(s, asDevice(join(s, HOF, invite(s, 'Altes Handy', 'mitarbeit').code, '')!.me), 18);
    holen(alt, s);
    alt.q("INSERT INTO measure (id, at, type, name, updated) VALUES ('alt1', '2026-10-24T09:00', 'psm', 'Herbst-Herbizid', ?)", [tick()]);
    for (const f of ['f1', 'f2', 'f3']) alt.q("INSERT INTO measure_field (measure_id, field_id, ha) VALUES ('alt1', ?, 2)", [f]);
    setze(alt.q, 'plan', 'a1', 'deleted = 1');
    schicken(alt, s, MIGRATIONS.length);
    expect(s("SELECT count(*) AS n FROM measure WHERE id = 'alt1'")[0].n).toBe(1);
    expect(geloescht(s)).toBe(0);
    expect(geloescht(alt.q)).toBe(0);   // zurückgesetzt: der Betriebsführer schließt ihn
  });

  it('neues Gerät an Hof-Server Stufe 18: Verweis geht dort verloren (kein Fehler); nach dem Server-Update holt das Nachholen ihn nach', () => {
    const s18 = open(18, true);
    const c = asDevice(join(s18, HOF, HOF, 'Chef PC')!.me), a = geraet(s18, c);
    auftrag(a.q, 'a1', ['f1', 'f2']);
    const m = erledigt(a.q, 'f1');
    schicken(a, s18, 18);
    expect(s18('PRAGMA table_info(measure)').some(x => x.name === 'plan_id')).toBe(false);
    expect(s18('SELECT count(*) AS n FROM measure')[0].n).toBe(1);
    expect(a.q('SELECT plan_id FROM measure WHERE id = ?', [m])[0].plan_id).toBe('a1');   // am eigenen Gerät bleibt er
    // anderes Gerät am alten Server sieht den Schlag noch offen (so im Bericht beschrieben)
    const b = geraet(s18, asDevice(join(s18, HOF, invite(s18, 'Sepp', 'mitarbeit').code, '')!.me));
    holen(b, s18);
    expect(stand(b.q).offen).toEqual(['f1', 'f2']);
    // Server-Update auf Stufe 19, dann Nachholen: das Gerät schickt alles mit „alle“ (gleicher Zeitstempel ergänzt leere Spalten)
    stufe(s18, 18);
    const s19 = neustart(s18);   // Hof-Server startet nach dem Update neu (frische Spaltenliste)
    a.q("INSERT INTO sync_out SELECT 'measure', id FROM measure");
    schicken(a, s19, 19, true);
    expect(s19('SELECT plan_id FROM measure WHERE id = ?', [m])[0].plan_id).toBe('a1');
    holen(b, s19, true);
    expect(stand(b.q).offen).toEqual(['f2']);
  });

  it('Datenbank-Update Stufe 18 → 19 ohne Datenverlust (Spalte und Index dazu, Zeilen unverändert)', () => {
    const q = open(18);
    q("INSERT INTO measure (id, at, type, name, note) VALUES ('m1', '2026-10-01T08:00', 'boden', 'Grubbern', 'Notiz')");
    q("INSERT INTO measure_field (measure_id, field_id, ha) VALUES ('m1', 'f1', 2)");
    const vor = q("SELECT * FROM measure WHERE id = 'm1'")[0];
    stufe(q, 18);
    expect(q("SELECT * FROM measure WHERE id = 'm1'")[0]).toEqual({ ...vor, plan_id:null });
    expect(q('SELECT count(*) AS n FROM measure_field')[0].n).toBe(1);
    expect(q("SELECT name FROM sqlite_master WHERE name = 'measure_plan'")).toHaveLength(1);
  });
});
