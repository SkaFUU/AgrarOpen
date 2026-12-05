// Stufe 18 (Belege, Pacht) im Abgleich: alte und neue Geräte/Server brechen nicht und verlieren nichts.
// Mit echter Datenbank wie am Server (node:sqlite) und den Server-Funktionen aus server/abgleich.ts.
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../db/schema';
import { migriereDatei } from '../db/testDatei';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { takeRows, applyRow, readRow, encodeRow, nurChefWegSql, nurChefZahlSql, NUR_CHEF_VACUUM, TABLE_STAGE, BELEG_PDF_MAX, type Q } from './core';
import { initLog, pushRows, pullRows, gleich } from '../../../../server/abgleich.ts';
import { initUsers, join, invite } from '../../../../server/users.ts';

/** Datenbank bis zu einer Stufe; server = wie am Hof-Server (keine Merkliste) */
function open(stufen = MIGRATIONS.length, server = false) {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS.slice(0, stufen)) db.exec(m);
  const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  if (server) { q('UPDATE sync_flag SET applying = 1'); initLog(q); initUsers(q); }
  return q;
}
const T = '2026-12-02T10:00:00.000Z';
const neueZeilen = (q: Q) => {
  q("INSERT INTO field (id, name, ha) VALUES ('f1', 'Hausacker', 2.5)");
  q("INSERT INTO zukauf (id, at, product_id, menge, beleg) VALUES ('z1', '2026-03-01', 'p1', 10, 'LS-1')");
  q("INSERT INTO beleg_datei (id, tbl, ref_id, name, mime, data, at) VALUES ('b1', 'zukauf', 'z1', 'ls.pdf', 'application/pdf', ?, '2026-03-01T10:00')", [new Uint8Array([37, 80, 68, 70])]);
  q("INSERT INTO pacht (id, verpaechter, zins_art, zins) VALUES ('p1', 'Gruber Anna (erfunden)', 'ha', 450)");
  q("INSERT INTO pacht_feld (pacht_id, field_id) VALUES ('p1', 'f1')");
};

describe('Stufe 18', () => {
  it('neue Tabellen und field.pacht_bis; Trigger merken Änderungen vor', () => {
    const q = open();
    neueZeilen(q);
    const vor = q('SELECT tbl FROM sync_out ORDER BY tbl').map(r => r.tbl);
    expect(vor).toEqual(['beleg_datei', 'field', 'pacht', 'pacht_feld', 'zukauf']);
    expect(q('PRAGMA table_info(field)').some(c => c.name === 'pacht_bis')).toBe(true);
    expect(Object.keys(TABLE_STAGE).every(t => q(`SELECT count(*) AS n FROM sqlite_master WHERE name = '${t}'`)[0].n === 1)).toBe(true);
  });
});

describe('neues Gerät, alter Hof-Server (Stufe 17)', () => {
  it('Belege und Pacht bleiben vorgemerkt, alles andere geht; nach dem Server-Update gehen auch sie', () => {
    const q = open();
    neueZeilen(q);
    const alt = takeRows(q, 4e6, 17);
    expect(alt.rows.map(r => r.tbl).sort()).toEqual(['field', 'zukauf']);
    // das Gerät hakt nur ab, was es geschickt hat – die neuen Tabellen bleiben in der Merkliste
    for (const s of alt.sent) q('DELETE FROM sync_out WHERE tbl = ? AND pk = ?', [s.tbl, s.pk]);
    expect(q('SELECT tbl FROM sync_out ORDER BY tbl').map(r => r.tbl)).toEqual(['beleg_datei', 'pacht', 'pacht_feld']);
    const neu = takeRows(q, 4e6, 18);
    expect(neu.rows.map(r => r.tbl)).toEqual(['pacht', 'pacht_feld', 'beleg_datei']);   // Anhänge zuletzt
  });
  it('ein alter Server (Stufe 17) verwirft unbekannte Tabellen ohne Fehler – darum schickt das neue Gerät sie gar nicht erst', () => {
    const s = open(17, true);
    const chef = join(s, 'ABCD-EFGH', 'ABCD-EFGH', 'Chef')!;
    const dev = { ...chef.me, created:'', seen:null, revoked:0 };
    const r = pushRows(s, 'd1', dev, [{ tbl:'pacht', row:encodeRow({ id:'p1', verpaechter:'X', zins_art:'ha', updated:T }) }]);
    expect(r.accepted).toBe(0);
    expect(r.back).toEqual([]);   // still verworfen – genau das verhindert takeRows(…, 17)
  });
  it('Anhänge kommen auch über mehrere Pakete nach ihrem Eintrag', () => {
    const q = open();
    q("INSERT INTO beleg_datei (id, tbl, ref_id, mime, data, at) VALUES ('b1', 'measure', 'm1', 'image/jpeg', ?, '2026-03-01T10:00')", [new Uint8Array(3000)]);
    q("INSERT INTO measure (id, at, type, name) VALUES ('m1', '2026-03-01T10:00', 'ernte', 'Ernte')");
    const t1 = takeRows(q, 10, 18);   // kleines Paket: nur eine Zeile
    expect(t1.rows.map(r => r.tbl)).toEqual(['measure']);
    expect(t1.more).toBe(true);
  });
});

describe('alte App / alter Server bekommen Zeilen, die sie nicht kennen', () => {
  it('Zeile einer unbekannten Tabelle wird übergangen, ohne Fehler', () => {
    const alt = open(17);
    expect(applyRow(alt, 'beleg_datei', { id:'b1', tbl:'zukauf', ref_id:'z1', mime:'application/pdf', at:'x', updated:T })).toBe(false);
    expect(applyRow(alt, 'pacht', { id:'p1', verpaechter:'X', updated:T })).toBe(false);
  });
  it('Schlag von einer alten App (ohne pacht_bis) löscht pacht_bis am neuen Server nicht', () => {
    const s = open(MIGRATIONS.length, true);
    applyRow(s, 'field', { id:'f1', name:'Hausacker', ha:2.5, pacht_bis:'2027-10-31', updated:T });
    applyRow(s, 'field', { id:'f1', name:'Hausacker neu', ha:2.5, updated:'2026-12-03T10:00:00.000Z' });
    expect(readRow(s, 'field', 'f1')).toMatchObject({ name:'Hausacker neu', pacht_bis:'2027-10-31' });
  });
});

describe('Belege: Rechte am Hof-Server (wie beim Eintrag selbst)', () => {
  const HOF = 'ABCD-EFGH';
  function hof() {
    const s = open(MIGRATIONS.length, true);
    const dev = (j: ReturnType<typeof join>) => ({ ...j!.me, created:'', seen:null, revoked:0 });
    const chef = dev(join(s, HOF, HOF, 'Chef'));
    return { s, chef, dev };
  }
  const beleg = (id: string, tbl: string, ref: string, extra: Record<string, unknown> = {}) =>
    ({ tbl:'beleg_datei', row:encodeRow({ id, tbl, ref_id:ref, mime:'image/jpeg', data:new Uint8Array(10), at:'2026-03-01T10:00', updated:T, ...extra }) });

  it('Mitarbeiter: an eigene Arbeit ja, an fremde Arbeit/Zukauf nein; „Nur ansehen“ nie; zu großes PDF nie', () => {
    const { s, chef, dev } = hof();
    const sepp = dev(join(s, HOF, invite(s, 'Sepp', 'mitarbeit').code, '')), gast = dev(join(s, HOF, invite(s, 'Gast', 'ansehen').code, ''));
    // Sepp trägt eine Ernte ein und hängt den Wiegeschein an – im selben Paket, Anhang zuerst
    const r1 = pushRows(s, 'd-sepp', sepp, [beleg('b1', 'measure', 'm1'),
      { tbl:'measure', row:encodeRow({ id:'m1', at:'2026-08-01T10:00', type:'ernte', name:'Ernte', updated:T, _fields:[] }) }]);
    expect(r1.accepted).toBe(2);
    // fremde Arbeit (vom Betriebsführer) und Zukauf: abgelehnt
    pushRows(s, 'd-chef', chef, [{ tbl:'measure', row:encodeRow({ id:'m2', at:'2026-08-02T10:00', type:'ernte', name:'Ernte', updated:T, _fields:[] }) },
      { tbl:'zukauf', row:encodeRow({ id:'z1', at:'2026-03-01', product_id:'p1', menge:1, updated:T }) }]);
    const r2 = pushRows(s, 'd-sepp', sepp, [beleg('b2', 'measure', 'm2'), beleg('b3', 'zukauf', 'z1')]);
    expect(r2.accepted).toBe(0);
    expect(r2.back.map(b => b.pk).sort()).toEqual(['b2', 'b3']);
    // eigenen Anhang nicht an eine fremde Arbeit umhängen
    expect(pushRows(s, 'd-sepp', sepp, [beleg('b1', 'measure', 'm2', { updated:'2026-12-03T10:00:00.000Z' })]).accepted).toBe(0);
    // eigenen Anhang löschen: ja
    expect(pushRows(s, 'd-sepp', sepp, [beleg('b1', 'measure', 'm1', { data:null, deleted:1, updated:'2026-12-03T11:00:00.000Z' })]).accepted).toBe(1);
    // Nur ansehen: nichts
    expect(pushRows(s, 'd-gast', gast, [beleg('b4', 'measure', 'm1')]).accepted).toBe(0);
    // Betriebsführer: ja – aber kein zu großes PDF und keine fremde Dateiart
    expect(pushRows(s, 'd-chef', chef, [beleg('b5', 'zukauf', 'z1', { mime:'application/pdf', data:new Uint8Array(BELEG_PDF_MAX) })]).accepted).toBe(1);
    expect(pushRows(s, 'd-chef', chef, [beleg('b6', 'zukauf', 'z1', { mime:'application/pdf', data:new Uint8Array(BELEG_PDF_MAX + 1) })]).accepted).toBe(0);
    expect(pushRows(s, 'd-chef', chef, [beleg('b7', 'zukauf', 'z1', { mime:'text/html' })]).accepted).toBe(0);
  });
});

describe('A9: „hat der Server die Zeile verändert?“ ohne Dateien als JSON (wackliger Beleg-Test)', () => {
  it('gleich: Dateien nach Objekt, alles andere nach Inhalt', () => {
    const d = new Uint8Array(4), a = { id:'b1', data:d, at:'x' };
    expect(gleich(a, { ...a })).toBe(true);
    expect(gleich({ ...a, at:'y' }, a)).toBe(false);
    expect(gleich({ ...a, data:new Uint8Array(4) }, a)).toBe(false);   // andere Datei (kommt bei allowRow nicht vor)
    expect(gleich({ ...a, entered_by:'Sepp' }, a)).toBe(false);
  });
  it('großes PDF (3 MB): angenommen, nicht als „verändert“ zurückgeschickt, Protokoll mit dem Gerät; schnell', () => {
    const s = open(MIGRATIONS.length, true);
    const chef = { ...join(s, 'ABCD-EFGH', 'ABCD-EFGH', 'Chef')!.me, created:'', seen:null, revoked:0 };
    pushRows(s, 'd-chef', chef, [{ tbl:'zukauf', row:encodeRow({ id:'z1', at:'2026-03-01', product_id:'p1', menge:1, updated:T }) }]);
    const row = { tbl:'beleg_datei', row:encodeRow({ id:'b5', tbl:'zukauf', ref_id:'z1', mime:'application/pdf', data:new Uint8Array(BELEG_PDF_MAX), at:'2026-03-01T10:00', updated:T }) };
    const t = performance.now();
    const r = pushRows(s, 'd-chef', chef, [row]);
    const ms = performance.now() - t;
    expect(r).toEqual({ accepted:1, back:[] });
    expect(s("SELECT dev FROM srv_log WHERE tbl = 'beleg_datei'")[0].dev).toBe('d-chef');
    expect(ms).toBeLessThan(1000);   // vorher über 1 s allein für den JSON-Vergleich; jetzt einige 10 ms (großzügige Grenze gegen Last)
  });
});

describe('Pacht nur für Betriebsführer (am Hof-Server durchgesetzt)', () => {
  const HOF = 'ABCD-EFGH';
  const dev = (j: ReturnType<typeof join>) => ({ ...j!.me, created:'', seen:null, revoked:0 });
  const pacht = [
    { tbl:'pacht', row:encodeRow({ id:'p1', verpaechter:'Gruber Anna (erfunden)', zins_art:'ha', zins:450, ende:'2027-10-31', updated:T }) },
    { tbl:'pacht_feld', row:encodeRow({ pacht_id:'p1', field_id:'f1', updated:T }) },
    { tbl:'pacht_zahlung', row:encodeRow({ pacht_id:'p1', jahr:2026, betrag:1125, bezahlt_am:'2026-11-02', updated:T }) },
    { tbl:'field', row:encodeRow({ id:'f1', name:'Hausacker', ha:2.5, pacht_bis:'2027-10-31', updated:T }) },
  ];
  function hof() {
    const s = open(MIGRATIONS.length, true);
    const chef = dev(join(s, HOF, HOF, 'Chef'));
    const sepp = dev(join(s, HOF, invite(s, 'Sepp', 'mitarbeit').code, ''));
    const gast = dev(join(s, HOF, invite(s, 'Gast', 'ansehen').code, ''));
    expect(pushRows(s, 'd-chef', chef, pacht).accepted).toBe(4);
    return { s, chef, sepp, gast };
  }
  it('Mitarbeiter- und Ansehen-pull: keine Pacht-Zeile, aber der Schlag mit „Pacht bis“; Betriebsführer-pull: alles', () => {
    const { s } = hof();
    for (const role of ['mitarbeit', 'ansehen'] as const) {
      for (const alle of [false, true]) {
        const p = pullRows(s, 'd-sepp', 0, alle, role);
        expect(p.rows.map(r => r.tbl)).toEqual(['field']);
        expect(p.rows[0].row).toMatchObject({ pacht_bis:'2027-10-31' });
      }
      // auch „nur Pacht nachholen“ liefert einem Nicht-Betriebsführer nichts
      expect(pullRows(s, 'd-sepp', 0, false, role, ['pacht', 'pacht_feld', 'pacht_zahlung']).rows).toEqual([]);
    }
    expect(pullRows(s, 'd-2', 0, false, 'chef').rows.map(r => r.tbl)).toEqual(['pacht', 'pacht_feld', 'pacht_zahlung', 'field']);
  });
  it('Mitarbeiter-push von Pacht wird abgelehnt – und die Antwort verrät den Vertrag nicht', () => {
    const { s, sepp, gast } = hof();
    for (const d of [sepp, gast]) {
      const r = pushRows(s, 'd-x', d, [{ tbl:'pacht', row:encodeRow({ id:'p1', verpaechter:'geändert', zins:1, updated:'2026-12-03T10:00:00.000Z' }) },
        { tbl:'pacht', row:encodeRow({ id:'p9', verpaechter:'neu', updated:T }) }]);
      expect(r.accepted).toBe(0);
      expect(r.back).toEqual([{ tbl:'pacht', pk:'p1' }, { tbl:'pacht', pk:'p9' }]);   // nur „gibt es nicht“, kein Inhalt
    }
    expect(readRow(s, 'pacht', 'p1')).toMatchObject({ verpaechter:'Gruber Anna (erfunden)', zins:450 });
    // Mitarbeiter ändert pacht_bis am Schlag nicht (nur cur_crop)
    pushRows(s, 'd-sepp', sepp, [{ tbl:'field', row:encodeRow({ id:'f1', name:'Hausacker', ha:2.5, pacht_bis:null, cur_crop:'WW', updated:'2026-12-03T10:00:00.000Z' }) }]);
    expect(readRow(s, 'field', 'f1')).toMatchObject({ pacht_bis:'2027-10-31', cur_crop:'WW' });
  });
  it('Gerät wird Betriebsführer: holt mit „nur“ die Pacht nach, auch eigene alte Änderungen', () => {
    const { s } = hof();
    const p = pullRows(s, 'd-chef', 999, false, 'chef', ['pacht', 'pacht_feld', 'pacht_zahlung']);
    expect(p.rows).toEqual([]);   // since hoch: nichts – nachgeholt wird mit since 0
    const n = pullRows(s, 'd-chef', 0, false, 'chef', ['pacht', 'pacht_feld', 'pacht_zahlung']);
    expect(n.rows.map(r => r.tbl)).toEqual(['pacht', 'pacht_feld', 'pacht_zahlung']);
  });
  it('Betriebsführer wird Mitarbeiter: Pacht am Gerät löschen ohne Abgleich – danach ist sie auch nicht in der Sicherung', () => {
    const q = open();
    neueZeilen(q);
    q("INSERT INTO pacht_zahlung (pacht_id, jahr, betrag) VALUES ('p1', 2026, 1125)");
    q("UPDATE field SET pacht_bis = '2027-10-31' WHERE id = 'f1'");
    q('DELETE FROM sync_out');
    expect(q(nurChefZahlSql())[0].n).toBe(3);   // die Abfrage, mit der das Gerät entscheidet, ob es löschen muss
    for (const sql of nurChefWegSql().split('\n')) q(sql.replace(/^PRAGMA (\w+) = (\d);$/, 'PRAGMA $1 = $2'));
    expect(q(nurChefZahlSql())[0].n).toBe(0);
    expect(['pacht', 'pacht_feld', 'pacht_zahlung'].map(t => q(`SELECT count(*) AS n FROM ${t}`)[0].n)).toEqual([0, 0, 0]);
    expect(q('SELECT * FROM sync_out')).toEqual([]);   // nichts zum Schicken vorgemerkt (sonst würde der Server löschen)
    expect(q("SELECT pacht_bis FROM field WHERE id = 'f1'")[0].pacht_bis).toBe('2027-10-31');   // „Pachtfläche bis“ bleibt
  });
  it('Sicherung = Datei der Datenbank: nach dem Löschen steht kein Text aus dem Vertrag mehr darin (auch nicht im freien Speicher)', () => {
    const datei = path.join(os.tmpdir(), `ao-pacht-${process.pid}-${Date.now()}.sqlite3`);
    const db = new DatabaseSync(datei);
    try {
      migriereDatei(db);
      const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
      neueZeilen(q);
      q("UPDATE pacht SET kontakt = 'Tel. 0000 111222 (erfunden)', notiz = ? WHERE id = 'p1'", ['Wertsicherung laut Vertrag '.repeat(40)]);
      expect(fs.readFileSync(datei).includes(Buffer.from('Gruber Anna'))).toBe(true);
      db.exec(nurChefWegSql()); db.exec(NUR_CHEF_VACUUM);
      const bytes = fs.readFileSync(datei);
      for (const t of ['Gruber Anna', '0000 111222', 'Wertsicherung']) expect(bytes.includes(Buffer.from(t))).toBe(false);
    } finally { db.close(); fs.rmSync(datei, { force:true }); }
  });
});

describe('Server: push/pull aus server/abgleich.ts', () => {
  it('Betriebsführer schickt Beleg und Eintrag im selben Paket (Beleg zuerst) – beide kommen an, andere Geräte bekommen sie', () => {
    const s = open(MIGRATIONS.length, true);
    const chef = join(s, 'ABCD-EFGH', 'ABCD-EFGH', 'Chef')!;
    const me = { ...chef.me, created:'', seen:null, revoked:0 };
    const r = pushRows(s, 'd1', me, [
      { tbl:'beleg_datei', row:encodeRow({ id:'b1', tbl:'zukauf', ref_id:'z1', mime:'application/pdf', data:new Uint8Array([1, 2, 3]), at:'2026-03-01T10:00', updated:T }) },
      { tbl:'zukauf', row:encodeRow({ id:'z1', at:'2026-03-01', product_id:'p1', menge:10, updated:T }) },
    ]);
    expect(r.accepted).toBe(2);
    const p = pullRows(s, 'd2', 0);
    expect(p.rows.map(x => x.tbl)).toEqual(['zukauf', 'beleg_datei']);
  });
});
