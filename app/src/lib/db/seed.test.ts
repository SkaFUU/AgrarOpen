/// <reference types="node" />
// Musterhof gegen die echte Datenbank (alle Stufen, mit Abgleich-Triggern): läuft durch, und jeder Teil der Kontrollmappe hat Inhalt
import { describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
vi.mock('./client', () => ({ now:() => '2026-11-12T08:00:00.000Z', uid:(p: string) => p + Math.random().toString(36).slice(2) }));
import { MIGRATIONS } from './schema';
import { demoStmts, demoTiereStmts } from './seed';
import { TIERE, HOECHSTMENGE } from '../laender/at/tiere';

describe('Musterhof', () => {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) db.exec(m);
  for (const s of demoStmts()) db.prepare(s.sql).run(...((s.params ?? []) as any[]));
  const n = (sql: string) => (db.prepare(sql).get() as any).n;

  it('lädt ohne Fehler, mit Bio, Zukauf, Begrünung, Biodiversitätsfläche und Bodenproben', () => {
    expect(n("SELECT count(*) n FROM ww WHERE art != 'konv'")).toBe(4);
    expect(n('SELECT count(*) n FROM zukauf')).toBe(3);
    expect(n('SELECT count(*) n FROM cover')).toBe(1);
    expect(n("SELECT count(*) n FROM rotation WHERE codes LIKE '%DIV%' AND year = 2026")).toBe(1);
    expect(n("SELECT count(*) n FROM measure m JOIN measure_field f ON f.measure_id = m.id WHERE f.field_id = 'f6' AND m.at LIKE '2026%'")).toBe(2);
    expect(n('SELECT count(*) n FROM soil')).toBe(5);
  });
  it('Phosphor: Point 69 + 46 = 115 kg P₂O₅/ha (über 100), Kirchfeld 250 × 0,46 = 115', () => {
    const p = (f: string) => (db.prepare(`SELECT sum(p.p * m.rate) n FROM measure m JOIN measure_field x ON x.measure_id = m.id JOIN product p ON p.id = m.product_id
      WHERE x.field_id = ? AND p.organic = 0 AND p.p > 0 AND m.at LIKE '2026%'`).get(f) as any).n;
    expect(Math.round(p('f5'))).toBe(115);
    expect(Math.round(p('f3'))).toBe(115);
  });
  it('NAPV: Ertragslagen gesetzt (yield_level höchstens 3), Weizenernten 2024/2025 auf Bründlfeld, Hausacker 2026 hoch 2 ohne Beleg', () => {
    const all = (sql: string) => db.prepare(sql).all() as any[];
    expect(all('SELECT max(yield_level) m FROM rotation')[0].m).toBeLessThanOrEqual(3);
    expect(all("SELECT yield_level, ertragslage FROM rotation WHERE field_id = 'f1' AND year = 2026")[0]).toEqual({ yield_level:3, ertragslage:3 });
    expect(all("SELECT substr(m.at, 1, 4) j, m.yield t, m.beleg FROM measure m JOIN measure_field f ON f.measure_id = m.id WHERE f.field_id = 'f4' AND m.type = 'ernte' AND f.crop_id = 'WW' ORDER BY m.at")
      .map(r => [r.j, r.t, !!r.beleg])).toEqual([['2024', 7.8, true], ['2025', 6.9, true]]);
    expect(all("SELECT beleg FROM measure WHERE id = 'e9'")[0].beleg).toBeNull();
  });
  it('Wirtschaftsdünger mit Art: Rindergülle → n_eff 0,87 × 0,7; Hühnermist pelletiert ohne Art (Hinweis)', () => {
    const all = (sql: string) => db.prepare(sql).all() as any[];
    expect(JSON.parse(all("SELECT value FROM setting WHERE key = 'wdArt'")[0].value)).toEqual({ p4:{ art:'rinderguelle' }, p15:{ art:'biokompost' }, p16:{ art:'stallmistkompost' } });
    expect(all("SELECT n_eff FROM product WHERE id = 'p4'")[0].n_eff).toBeCloseTo(.609, 10);
    expect(all("SELECT n_eff FROM product WHERE id = 'p13'")[0].n_eff).toBe(.7);
  });
  it('Aufzeichnungen ändern sich nicht rückwirkend: jede Arbeit hat eingefrorene Werte; Mais 2026 geerntet → Soja 2027; Pachtacker ausgeblendet mit 2025', () => {
    const all = (sql: string) => db.prepare(sql).all() as any[];
    expect(n('SELECT count(*) n FROM measure WHERE werte IS NULL')).toBe(0);
    expect(JSON.parse(all("SELECT werte FROM measure WHERE id = 'e3'")[0].werte).p).toMatchObject({ id:'p4', n:4 });
    expect(all("SELECT m.at, f.crop_id FROM measure m JOIN measure_field f ON f.measure_id = m.id WHERE m.id = 'e27'")[0]).toEqual({ at:'2026-10-20T10:00', crop_id:'KM' });
    expect(all("SELECT cur_crop, hidden FROM field WHERE id IN ('f2', 'f10') ORDER BY id")).toEqual([{ cur_crop:'ST', hidden:1 }, { cur_crop:'ST', hidden:0 }]);
    expect(n("SELECT count(*) n FROM measure_field WHERE field_id = 'f10'")).toBe(2);
  });
  it('Ackerbau-Musterhof: keine Tierhaltung', () => {
    expect(n("SELECT count(*) n FROM setting WHERE key = 'tierhaltung'")).toBe(0);
    expect(n('SELECT count(*) n FROM tier_bestand')).toBe(0);
  });
});

describe('Musterhof mit Tieren', () => {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) db.exec(m);
  for (const s of demoTiereStmts()) db.prepare(s.sql).run(...((s.params ?? []) as any[]));
  const all = (sql: string) => db.prepare(sql).all() as any[];
  const vorhanden = Object.fromEntries(all('SELECT art, sum(coalesce(volumen, flaeche * hoehe)) v FROM wd_lager GROUP BY art').map(r => [r.art, r.v]));
  const jahr = (y: number) => {
    const b = all(`SELECT art, plaetze, weide_monate FROM tier_bestand WHERE year = ${y}`).map(r => ({ art:TIERE.arten.find(a => a.id === r.art)!, plaetze:r.plaetze, weideMonate:r.weide_monate ?? 0 }));
    const ampel = Object.fromEntries(TIERE.lager(b, vorhanden).map(l => [l.art, l.ok]));
    return { anfall:TIERE.nAnfall(b), ampel };
  };
  const ln = all('SELECT sum(ha) n FROM field')[0].n;
  it('Tierhaltung eingeschaltet, alle Tierarten im Länderpaket, Lager, Abgabe, Übernahme', () => {
    expect(all("SELECT value FROM setting WHERE key = 'tierhaltung'")[0].value).toBe('true');
    expect(all('SELECT art FROM tier_bestand').every(r => TIERE.arten.some(a => a.id === r.art))).toBe(true);
    expect(ln).toBe(25);
    expect(vorhanden).toEqual({ festmist:30, guelle:600, jauche:30 });
    expect(all("SELECT n_kg FROM wd_abgabe")[0].n_kg).toBe(400);
    expect(all("SELECT z.menge * p.n n FROM zukauf z JOIN product p ON p.id = z.product_id WHERE p.wd_fremd = 1")[0].n).toBe(100);
  });
  it('jede Ampel einmal grün und einmal rot: 2025 Gülle rot, 170 kg rot; 2026 Mist und Jauche rot, Gülle und 170 kg grün', () => {
    const a25 = jahr(2025), a26 = jahr(2026);
    expect(a25.ampel).toEqual({ guelle:false, jauche:true, festmist:true });
    expect(a26.ampel).toEqual({ guelle:true, jauche:false, festmist:false });
    // 2025: 45 × 89,7 + 8 × 37,5 + 8 × 12,7 + 150 × 7,5 = 5 563,1 kg N → 222,5 kg/ha
    expect(Math.round(a25.anfall * 10) / 10).toBe(5563.1);
    expect(HOECHSTMENGE.rechne({ anfall:a25.anfall, abgabe:0, uebernahme:0, ausgebracht:0 }) / ln).toBeGreaterThan(170);
    // 2026: 30 × 89,7 + 12 × 37,5 + 8 × 12,7 + 80 × 7,5 = 3 842,6 − 400 + 100 = 3 542,6 kg → 141,7 kg/ha
    expect(Math.round(a26.anfall * 10) / 10).toBe(3842.6);
    expect(HOECHSTMENGE.rechne({ anfall:a26.anfall, abgabe:400, uebernahme:100, ausgebracht:0 }) / ln).toBeLessThan(170);
  });
});
