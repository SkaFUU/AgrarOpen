// Hof-Server: Geräte, Zugang anfragen mit Bestätigung, Entfernen (server/users.ts) – mit echter Datenbank wie am Server
import { describe, it, expect, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../db/schema';
import { migriereDatei } from '../db/testDatei';
import type { Q } from './core';
import { initUsers, join, deviceOf, invite, setDevice, allowRow, request, requestStatus, requestCancel, listRequests, countRequests, approveRequest, denyRequest,
  devicesAction, removeDevice, refusal, setup, unberuehrt, listDevices, INVITE_MINUTES, REQUEST_MAX, type Device } from '../../../../server/users.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOF = 'ABCD-EFGH';
let q: Q;
beforeEach(() => {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) db.exec(m);
  q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  initUsers(q);
});
const chef = () => { const j = join(q, HOF, HOF, 'Chef PC')!; return deviceOf(q, j.token)!; };
const arbeit = (id: string, dev: Device) =>
  q("INSERT INTO measure (id, at, type, name, updated, entered_by, entered_dev) VALUES (?, '2026-11-02T08:00', 'boden', 'Grubbern', '2026-11-02T08:00:00.000Z', ?, ?)", [id, dev.name, dev.id]);
const aendern = (id: string) => ({ ...q('SELECT * FROM measure WHERE id = ?', [id])[0], note:'geändert', updated:'2026-12-02T10:00:00.000Z' });

describe('Zugang anfragen', () => {
  it('anfragen → wartet → bestätigen → Schlüssel genau einmal; zweites Abholen leer', () => {
    chef();
    const r = request(q, '  Handy   Sepp ', '192.168.1.50');
    expect(r.check).toMatch(/^\d{3}$/);
    expect(listRequests(q)).toEqual([expect.objectContaining({ id:r.id, name:'Handy Sepp', ip:'192.168.1.50', check:r.check })]);
    expect(countRequests(q)).toBe(1);
    expect(requestStatus(q, r.id, r.secret)).toEqual({ status:'wait' });
    approveRequest(q, r.id, { role:'mitarbeit' });
    expect(countRequests(q)).toBe(0);
    const s = requestStatus(q, r.id, r.secret) as any;
    expect(s).toMatchObject({ status:'ok', me:{ name:'Handy Sepp', role:'mitarbeit' } });
    expect(deviceOf(q, s.token)).toMatchObject({ id:s.me.id, role:'mitarbeit' });
    expect(requestStatus(q, r.id, r.secret)).toBeNull();   // schon abgeholt: Anfrage gelöscht
  });
  it('falsches secret: nichts (wie unbekannt), auch nicht nach dem Bestätigen', () => {
    chef();
    const r = request(q, 'B', null);
    expect(requestStatus(q, r.id, 'falsch')).toBeNull();
    approveRequest(q, r.id, { role:'chef' });
    expect(requestStatus(q, r.id, r.secret + 'x')).toBeNull();
    expect(requestStatus(q, r.id, r.secret)).toMatchObject({ status:'ok' });
  });
  it('am Server nur der Hash des secret', () => {
    const r = request(q, 'B', null);
    expect(JSON.stringify(q('SELECT * FROM srv_request'))).not.toContain(r.secret);
  });
  it('Ablauf nach 10 Minuten: abgelaufen, danach weg; bestätigen geht nicht mehr', () => {
    const r = request(q, 'B', null);
    expect(Date.parse(String(q('SELECT expires FROM srv_request')[0].expires)) - Date.now()).toBeGreaterThan(9.9 * 60_000);
    q("UPDATE srv_request SET expires = '2020-01-01T00:00:00.000Z'");
    expect(() => approveRequest(q, r.id, { role:'mitarbeit' })).toThrow(/abgelaufen/);
    const r2 = request(q, 'C', null);
    q("UPDATE srv_request SET expires = '2020-01-01T00:00:00.000Z' WHERE id = ?", [r2.id]);
    expect(requestStatus(q, r2.id, r2.secret)).toEqual({ status:'expired' });
    expect(q('SELECT * FROM srv_request')).toHaveLength(0);
  });
  it(`höchstens ${REQUEST_MAX} offene Anfragen – die älteste fällt raus`, () => {
    const rs = Array.from({ length:REQUEST_MAX + 1 }, (_, i) => request(q, 'Gerät ' + i, null));
    expect(listRequests(q).map(x => x.name)).toEqual(['Gerät 1', 'Gerät 2', 'Gerät 3', 'Gerät 4', 'Gerät 5']);
    expect(requestStatus(q, rs[0].id, rs[0].secret)).toBeNull();
  });
  it('zurückziehen („Abbrechen“ am Gerät): nur mit richtigem secret und nur solange offen', () => {
    chef();
    const r = request(q, 'Handy', null);
    expect(requestCancel(q, r.id, 'falsch')).toBe(false);
    expect(requestCancel(q, 'gibtsnicht', r.secret)).toBe(false);
    expect(countRequests(q)).toBe(1);
    expect(requestCancel(q, r.id, r.secret)).toBe(true);
    expect(listRequests(q)).toHaveLength(0); expect(countRequests(q)).toBe(0);
    expect(requestStatus(q, r.id, r.secret)).toBeNull();
    expect(() => approveRequest(q, r.id, { role:'chef' })).toThrow();
    // schon bestätigt: nicht mehr zurückziehbar (Schlüssel wartet aufs Abholen)
    const r2 = request(q, 'PC', null);
    approveRequest(q, r2.id, { role:'mitarbeit' });
    expect(requestCancel(q, r2.id, r2.secret)).toBe(false);
    expect(requestStatus(q, r2.id, r2.secret)).toMatchObject({ status:'ok' });
  });
  it('ablehnen: das Gerät erfährt „abgelehnt“, bekommt keinen Schlüssel', () => {
    const r = request(q, 'Fremd', '10.0.0.9');
    denyRequest(q, r.id);
    expect(requestStatus(q, r.id, r.secret)).toEqual({ status:'denied' });
    expect(listRequests(q)).toHaveLength(0);
    expect(() => approveRequest(q, r.id, { role:'chef' })).toThrow();
    expect(q('SELECT * FROM srv_device')).toHaveLength(0);
  });
  it('Name begrenzt (40 Zeichen), ohne Name „Neues Gerät“', () => {
    request(q, 'x'.repeat(500), null); request(q, '', null);
    expect(listRequests(q).map(x => x.name)).toEqual(['x'.repeat(40), 'Neues Gerät']);
  });
  it('ersetzt: gleiche Geräte-ID und neuer Schlüssel – der Mitarbeiter ändert danach seine alte Arbeit', () => {
    chef();
    const inv = invite(q, 'Sepp', 'mitarbeit'), alt = join(q, HOF, inv.code, '')!;
    const sepp = deviceOf(q, alt.token)!;
    arbeit('m1', sepp);
    // Handy neu aufgesetzt: alter Schlüssel ist weg → neu anfragen, „ersetzt: Sepp“
    const r = request(q, 'Sepp neues Handy', null);
    approveRequest(q, r.id, { role:'mitarbeit', replace:sepp.id });
    const s = requestStatus(q, r.id, r.secret) as any;
    expect(s.me).toEqual({ id:sepp.id, name:'Sepp', role:'mitarbeit' });   // Name bleibt
    expect(deviceOf(q, alt.token)).toBeNull();                           // alter Schlüssel gilt nicht mehr
    const neu = deviceOf(q, s.token)!;
    expect(neu.id).toBe(sepp.id);
    expect(allowRow(q, neu, 'measure', aendern('m1'))).toMatchObject({ note:'geändert', entered_dev:sepp.id });
    expect(q('SELECT count(*) AS n FROM srv_device')[0].n).toBe(2);
  });
  it('ohne „ersetzt“: neues Gerät – die alte Arbeit gehört ihm nicht', () => {
    chef();
    const sepp = deviceOf(q, join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!.token)!;
    arbeit('m1', sepp);
    const r = request(q, 'Sepp neu', null);
    approveRequest(q, r.id, { role:'mitarbeit' });
    const neu = deviceOf(q, (requestStatus(q, r.id, r.secret) as any).token)!;
    expect(neu.id).not.toBe(sepp.id);
    expect(allowRow(q, neu, 'measure', aendern('m1'))).toBeNull();
  });
  it('ersetzt ein gesperrtes Gerät: wieder entsperrt', () => {
    const c = chef();
    const sepp = deviceOf(q, join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!.token)!;
    setDevice(q, c, sepp.id, { revoked:true });
    const r = request(q, 'Sepp', null);
    approveRequest(q, r.id, { role:'mitarbeit', replace:sepp.id });
    const s = requestStatus(q, r.id, r.secret) as any;
    expect(deviceOf(q, s.token)).toMatchObject({ id:sepp.id, revoked:0 });
  });
  it('den letzten Betriebsführer nicht durch einen Mitarbeiter ersetzen', () => {
    const c = chef();
    const r = request(q, 'x', null);
    expect(() => approveRequest(q, r.id, { role:'mitarbeit', replace:c.id })).toThrow(/mindestens ein Betriebsführer/);
    approveRequest(q, r.id, { role:'chef', replace:c.id });   // als Betriebsführer ersetzen geht
  });
  it('nur der Betriebsführer darf zulassen oder ablehnen (Mitarbeiter, Nur ansehen: 403)', () => {
    const c = chef();
    const sepp = deviceOf(q, join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!.token)!;
    const gast = deviceOf(q, join(q, HOF, invite(q, 'Gast', 'ansehen').code, '')!.token)!;
    const r = request(q, 'Fremd', null);
    for (const d of [sepp, gast]) {
      expect(devicesAction(q, d, { action:'approve', id:r.id, role:'chef' })?.status).toBe(403);
      expect(devicesAction(q, d, { action:'deny', id:r.id })?.status).toBe(403);
    }
    expect(requestStatus(q, r.id, r.secret)).toEqual({ status:'wait' });
    expect(devicesAction(q, c, { action:'approve', id:r.id, role:'ansehen' })).toBeNull();
    expect(requestStatus(q, r.id, r.secret)).toMatchObject({ status:'ok', me:{ role:'ansehen' } });
  });
  it('ein gesperrtes Gerät kann nichts (kein Gerät zum Schlüssel) – nur eine neue, bestätigte Anfrage hilft', () => {
    const c = chef();
    const j = join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!;
    setDevice(q, c, j.me.id, { revoked:true });
    expect(deviceOf(q, j.token)).toBeNull();
  });
});

describe('Ersteinrichtung (erstes Gerät wird Betriebsführer)', () => {
  it('leerer Server: setup → Betriebsführer mit eigenem Schlüssel; zweites setup abgelehnt', () => {
    expect(unberuehrt(q)).toBe(true);
    const r = setup(q, '  Hof   PC ')!;
    expect(r.me).toMatchObject({ name:'Hof PC', role:'chef' });
    expect(deviceOf(q, r.token)).toMatchObject({ id:r.me.id, role:'chef' });
    expect(JSON.stringify(q('SELECT * FROM srv_device'))).not.toContain(r.token);   // am Server nur der Hash
    expect(unberuehrt(q)).toBe(false);
    expect(setup(q, 'Zweiter')).toBeNull();
    expect(q('SELECT count(*) AS n FROM srv_device')[0].n).toBe(1);
  });
  it('Notweg bleibt: nach der Ersteinrichtung verbindet der Hof-Code weiter als Betriebsführer (alte Apps unverändert)', () => {
    setup(q, 'Erstes Handy');
    expect(join(q, HOF, HOF.toLowerCase(), 'Notweg PC')!.me).toMatchObject({ name:'Notweg PC', role:'chef' });
    expect(join(q, HOF, 'FALS-CHER', 'x')).toBeNull();
  });
  it('ohne Name: „Betriebsführer“', () => { expect(setup(q, '')!.me.name).toBe('Betriebsführer'); });
  it('Server mit Geräten (über Hof-Code verbunden): kein setup', () => {
    chef();
    expect(unberuehrt(q)).toBe(false);
    expect(setup(q, 'Fremd')).toBeNull();
  });
  it('auch ein einziges gesperrtes Gerät zählt – nie wieder einrichten', () => {
    chef();
    q('UPDATE srv_device SET revoked = 1');   // über die Oberfläche nicht möglich (letzter Betriebsführer) – hier direkt
    expect(q('SELECT count(*) AS n FROM srv_device WHERE revoked = 0')[0].n).toBe(0);
    expect(unberuehrt(q)).toBe(false);
    expect(setup(q, 'Fremd')).toBeNull();
  });
  it('nur eine offene Anfrage oder Einladung macht den Server nicht „eingerichtet“ – die Anfrage gibt keine Rechte', () => {
    const r = request(q, 'Fremd', null);
    expect(requestStatus(q, r.id, r.secret)).toEqual({ status:'wait' });
    expect(unberuehrt(q)).toBe(true);
  });
  it('Hof-Daten ohne Geräte (nur Apps bis 0.1.6 waren dran): kein Einrichten, Notweg mit Hof-Code bleibt', () => {
    q("INSERT INTO field (id, name, ha) VALUES ('f1', 'Hausacker', 2.5)");
    expect(unberuehrt(q)).toBe(false);
    expect(setup(q, 'Fremd im WLAN')).toBeNull();
    expect(q('SELECT * FROM srv_device')).toHaveLength(0);
    expect(join(q, HOF, HOF, 'Chef PC')!.me.role).toBe('chef');
  });
  it('jede Hof-Tabelle zählt, auch eine gelöschte Zeile oder nur der Betriebsname', () => {
    const faelle = [
      "INSERT INTO setting (key, value) VALUES ('farm', '{\"name\":\"Musterhof\"}')",
      "INSERT INTO measure (id, at, type, name, updated, deleted) VALUES ('m1', '2026-11-02T08:00', 'boden', 'Grubbern', '2026-11-02T08:00:00.000Z', 1)",
    ];
    for (const f of faelle) {
      const db = new DatabaseSync(':memory:');
      for (const m of MIGRATIONS) db.exec(m);
      const q2: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
      initUsers(q2);
      q2(f);
      expect(unberuehrt(q2)).toBe(false);
      expect(setup(q2, 'x')).toBeNull();
    }
  });
  it('etwas im Änderungsprotokoll des Servers (srv_log): kein Einrichten', () => {
    q('CREATE TABLE IF NOT EXISTS srv_log (rev INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, dev TEXT, UNIQUE (tbl, pk))');
    expect(unberuehrt(q)).toBe(true);
    q("INSERT INTO srv_log (tbl, pk, dev) VALUES ('field', 'f1', 'alt')");
    expect(unberuehrt(q)).toBe(false);
    expect(setup(q, 'x')).toBeNull();
  });
  it('Umzug auf einen leeren neuen Server: einrichten, danach kommen die Daten – der Server bleibt eingerichtet', () => {
    const r = setup(q, 'Chef PC')!;
    expect(r.me.role).toBe('chef');
    q("INSERT INTO field (id, name, ha) VALUES ('f1', 'Hausacker', 2.5)");
    expect(unberuehrt(q)).toBe(false);
    expect(setup(q, 'Zweiter')).toBeNull();
  });
  it('zwei gleichzeitige Aufrufe über zwei Verbindungen zur selben Datei: genau einer gewinnt', () => {
    const file = path.join(os.tmpdir(), `ao-setup-${process.pid}-${Date.now()}.sqlite3`);
    try {
      const a = new DatabaseSync(file), b = new DatabaseSync(file);
      migriereDatei(a);
      const qa: Q = (sql, p = []) => a.prepare(sql).all(...(p as any[])) as any;
      const qb: Q = (sql, p = []) => b.prepare(sql).all(...(p as any[])) as any;
      initUsers(qa);
      // b hat seinen Stand schon gelesen (wie ein zweiter Aufruf, der gleichzeitig prüft), bevor a anlegt
      expect(unberuehrt(qb)).toBe(true);
      const ra = setup(qa, 'A'), rb = setup(qb, 'B');
      expect([ra, rb].filter(Boolean)).toHaveLength(1);
      expect(qa('SELECT name, role FROM srv_device')).toEqual([{ name:'A', role:'chef' }]);
      a.close(); b.close();
    } finally { for (const s of ['', '-wal', '-shm']) fs.rmSync(file + s, { force:true }); }
  });
});

describe('Einladung (Gerät hinzufügen)', () => {
  it(`gilt ${INVITE_MINUTES} Minuten und einmal; Rolle vorab – auch Betriebsführer`, () => {
    chef();
    const inv = invite(q, 'Eigenes Handy', 'chef');
    const rest = Date.parse(inv.expires) - Date.now();
    expect(rest).toBeGreaterThan((INVITE_MINUTES - 0.1) * 60_000);
    expect(rest).toBeLessThanOrEqual(INVITE_MINUTES * 60_000);
    const j = join(q, HOF, inv.code.toLowerCase(), 'egal')!;   // klein getippt geht auch
    expect(j.me).toMatchObject({ name:'Eigenes Handy', role:'chef' });
    expect(join(q, HOF, inv.code, '')).toBeNull();               // einmal
  });
  it('Vorauswahl Mitarbeit, unbekannte Rolle → Mitarbeit', () => {
    expect(invite(q, 'A', undefined).role).toBe('mitarbeit');
    expect(invite(q, 'B', 'admin').role).toBe('mitarbeit');
  });
  it('abgelaufen → abgelehnt, kein Gerät; erscheint nicht mehr in der Liste', () => {
    const c = chef();
    const inv = invite(q, 'Sepp', 'mitarbeit');
    q("UPDATE srv_invite SET expires = '2020-01-01T00:00:00.000Z' WHERE code = ?", [inv.code]);
    expect(join(q, HOF, inv.code, '')).toBeNull();
    expect(listDevices(q).invites).toHaveLength(0);
    expect(q('SELECT id FROM srv_device').map(x => x.id)).toEqual([c.id]);
  });
  it('bestehende offene Einladung (bis 0.1.22, 7 Tage) behält ihr Ablaufdatum', () => {
    const alt = new Date(Date.now() + 6 * 864e5).toISOString();
    q('INSERT INTO srv_invite (code, name, role, created, expires) VALUES (?, ?, ?, ?, ?)', ['ALTE-EINL', 'Lehrling', 'mitarbeit', new Date().toISOString(), alt]);
    invite(q, 'Neu', 'ansehen');
    expect(q("SELECT expires FROM srv_invite WHERE code = 'ALTE-EINL'")[0].expires).toBe(alt);
    expect(join(q, HOF, 'ALTE-EINL', '')!.me).toMatchObject({ name:'Lehrling', role:'mitarbeit' });
  });
});

describe('Geräte entfernen', () => {
  it('nur gesperrte Geräte, nie das eigene; Arbeiten des entfernten Geräts bleiben unverändert', () => {
    const c = chef();
    const sepp = deviceOf(q, join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!.token)!;
    arbeit('m1', sepp);
    const vorher = q('SELECT * FROM measure WHERE id = ?', ['m1'])[0];
    expect(devicesAction(q, c, { action:'remove', id:sepp.id })).toMatchObject({ status:400, body:{ error:expect.stringMatching(/zuerst sperren/) } });
    expect(devicesAction(q, c, { action:'remove', id:c.id })).toMatchObject({ status:400, body:{ error:expect.stringMatching(/eigene/) } });
    expect(devicesAction(q, c, { action:'set', id:sepp.id, revoked:true })).toBeNull();
    expect(devicesAction(q, sepp, { action:'remove', id:sepp.id })?.status).toBe(403);
    expect(devicesAction(q, c, { action:'remove', id:sepp.id })).toBeNull();
    expect(q('SELECT id FROM srv_device').map(x => x.id)).toEqual([c.id]);
    // „eingetragen von“ bleibt (Name und Geräte-ID an der Arbeit); der Betriebsführer kann sie weiter ändern
    expect(q('SELECT * FROM measure WHERE id = ?', ['m1'])[0]).toEqual(vorher);
    expect(allowRow(q, c, 'measure', aendern('m1'))).toMatchObject({ entered_by:'Sepp', entered_dev:sepp.id });
  });
  it('das eigene Gerät auch nicht, wenn es (über ein anderes Betriebsführer-Gerät) gesperrt wäre', () => {
    const c = chef(), c2 = deviceOf(q, join(q, HOF, HOF, 'Chef Handy')!.token)!;
    setDevice(q, c2, c.id, { revoked:true });
    expect(deviceOf(q, 'egal')).toBeNull();   // gesperrt: am Server kein Gerät zum Schlüssel (siehe oben)
    expect(() => removeDevice(q, { ...c, revoked:1 }, c.id)).toThrow(/eigene/);
    removeDevice(q, c2, c.id);                // vom anderen Betriebsführer-Gerät aus geht es
    expect(q('SELECT id FROM srv_device').map(x => x.id)).toEqual([c2.id]);
  });
});

describe('Meldung am abgewiesenen Gerät', () => {
  it('gesperrt → „Gerät gesperrt“ (Freigeben hilft); entfernt oder ersetzt → „Gerät unbekannt“ (nur neu verbinden hilft)', () => {
    const c = chef();
    const a = join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!;
    const b = join(q, HOF, invite(q, 'Lehrling', 'mitarbeit').code, '')!;
    expect(refusal(q, 'gibt es nicht')).toBe('Gerät unbekannt');
    expect(refusal(q, '')).toBe('Gerät unbekannt');
    // gesperrt
    setDevice(q, c, a.me.id, { revoked:true });
    expect(refusal(q, a.token)).toBe('Gerät gesperrt');
    // dann entfernt
    removeDevice(q, c, a.me.id);
    expect(refusal(q, a.token)).toBe('Gerät unbekannt');
    // durch ein neues Gerät ersetzt (aktiv): der alte Schlüssel gehört zu keinem Gerät mehr
    const r = request(q, 'Lehrling neues Handy', null);
    approveRequest(q, r.id, { role:'mitarbeit', replace:b.me.id });
    requestStatus(q, r.id, r.secret);
    expect(deviceOf(q, b.token)).toBeNull();
    expect(refusal(q, b.token)).toBe('Gerät unbekannt');
  });
});
