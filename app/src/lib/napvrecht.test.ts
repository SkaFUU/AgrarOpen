// NAPV-Bilanz richtigstellen (Paket 2) – echte Datenbank, Musterhof, Zahlen aus der Verordnung
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load, Pr } from './data.svelte';
import { napvJahr, wirtschaftsduengerN, wdOhneArt, nArt, napvGaben, nStatus, duengeHinweise } from './logic';
import { F, data } from './data.svelte';
import { W, openWizard, saveWizard, editMeasure, valid } from './wizard.svelte';
import { ernteOhneMenge, ernteDatum, prodTxt, seasons, hints, tierBestandFehlt } from './logic';
import { demoTiereStmts } from './db/seed';
import { zwischenfruchtMax } from './laender/at/dueng';
import { napvBilanz, type NFeld } from './core/napvbilanz';
import { befreit } from './laender/at/napv';

const T = '2026-01-01T00:00:00.000Z';
/** organischer Dünger mit Art (Einstellung wdArt wie das Formular) und eine Düngung 2026 auf dem Bründlfeld (f4, 5,72 ha) */
function organisch(id: string, name: string, nJeT: number, art: string | null, rate: number, nEff = .091) {
  alle(`INSERT INTO product (id, kind, name, unit, price, n, p, k, organic, n_eff, presets, updated) VALUES ('${id}', 'dueng', '${name}', 't', 0, ${nJeT}, 0, 0, 1, ${nEff}, '[10]', '${T}')`);
  if (art) alle(`UPDATE setting SET value = json_set(value, '$.${id}', json('{"art":"${art}"}')) WHERE key = 'wdArt'`);
  alle(`INSERT INTO measure (id, at, type, name, product_id, rate, person, updated) VALUES ('m${id}', '2026-04-02T08:00', 'dueng', 'streuen', '${id}', ${rate}, 'B', '${T}')`);
  alle(`INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m${id}', 'f4', 'SO', 5.72)`);
}

describe('Aufgabe 1: Wirtschaftsdünger getrennt von anderen organischen Düngern', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });

  it('Kompost (Bio-/Grünschnitt) zählt nicht zu den 170 kg, steht aber als „organischer Dünger“ in der Aufzeichnung', async () => {
    // Musterhof: Kompost Bio 15 t × 6 kg N auf Bründlfeld = 90 kg/ha × 5,72 ha = 514,8 kg organischer Dünger
    expect(napvJahr(2026).ausgebracht.org).toBeCloseTo(514.8, 1);
    const vorher = wirtschaftsduengerN(2026).kg, wdVorher = napvJahr(2026).ausgebracht.wd;
    organisch('pk', 'Kompost Bio', 6, 'biokompost', 20);   // dazu 20 t × 6 kg N = 120 kg N/ha × 5,72 ha = 686,4 kg
    await load();
    const b = napvJahr(2026);
    expect(b.ausgebracht.org).toBeCloseTo(514.8 + 686.4, 1);
    expect(b.ausgebracht.wd).toBeCloseTo(wdVorher, 6);
    expect(wirtschaftsduengerN(2026).kg).toBeCloseTo(vorher, 6);
    expect(b.ausgebracht.gesamt).toBeCloseTo(b.ausgebracht.wd + b.ausgebracht.org + b.ausgebracht.min, 0);
  });
  it('Stallmistkompost ist Wirtschaftsdünger; Klärschlamm und sonstiger organischer Dünger nicht', async () => {
    organisch('ps', 'Stallmistkompost', 6, 'stallmistkompost', 10);
    organisch('pn', 'Klärschlamm', 3, 'klaerschlamm-nass', 10);
    organisch('ph', 'Handelsdünger', 5, 'sonstig', 1, .5);
    await load();
    expect([nArt(Pr('ps')!), nArt(Pr('pn')!), nArt(Pr('ph')!), nArt(Pr('p1')!)]).toEqual(['wd', 'org', 'org', 'min']);
    expect(napvGaben(2026).find(g => g.nHa === 5)?.wirksamHa).toBeCloseTo(2.5, 6);   // selbst eingetragen: 50 %
  });
  it('altes Mittel ohne Art bleibt Wirtschaftsdünger (kein stilles Umstufen) und zeigt den Hinweis', () => {
    expect(nArt(Pr('p13')!)).toBe('wd');   // Hühnermist pelletiert, ohne Art
    expect(wdOhneArt(2026).map(p => p.id)).toContain('p13');
  });
  it('frühere Art „Kompost“ (vor der Trennung gespeichert): bleibt Wirtschaftsdünger, Hinweis „Art festlegen“', async () => {
    organisch('pa', 'Kompost alt', 6, 'kompost', 10);
    await load();
    expect(nArt(Pr('pa')!)).toBe('wd');
    expect(wdOhneArt(2026).map(p => p.id)).toContain('pa');
  });
  it('Art von einer neueren App, die diese App nicht kennt: kein Absturz, vorsichtig Wirtschaftsdünger', async () => {
    organisch('pz', 'Neuer Dünger', 4, 'gibt-es-noch-nicht', 10);
    await load();
    expect(nArt(Pr('pz')!)).toBe('wd');
    expect(() => napvJahr(2026)).not.toThrow();
  });
});

describe('Aufgabe 2: Befreiung nach § 8 Abs. 2', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });
  const feld = (id: string, ha: number, x: Partial<NFeld> = {}): NFeld => ({ id, name:id, ha, gruen:false, gemuese:false, kultur:'Weizen', bedarfHa:null, ueberMittel:false, ernteT:null, ...x });

  it('Zahlen der Verordnung: 91 % Dauergrünland + Ackerfutter → befreit (Z 2); 14 ha mit 2 ha Gemüse → nicht befreit (Z 1)', () => {
    expect(napvBilanz([feld('g', 60, { gruen:true }), feld('a', 31, { gruen:true }), feld('w', 9)], [], null, befreit).befreit).toMatch(/Z 2/);
    expect(napvBilanz([feld('g', 12), feld('v', 2, { gemuese:true })], [], null, befreit).befreit).toBeNull();
    expect(napvBilanz([feld('g', 12.1), feld('v', 1.9, { gemuese:true })], [], null, befreit).befreit).toMatch(/Z 1/);
  });
  it('Ackerfutter (Kleegras) zählt mit dem Grünland zu den 90 %', async () => {
    alle(`INSERT INTO crop (id, name, short, color, grp, winter, own, active, updated) VALUES ('Xkg', 'Kleegras', 'Kleegras', '#7a9', 'fut', 0, 1, 1, '${T}')`);
    alle("UPDATE rotation SET crop_id = 'Xkg' WHERE year = 2026 AND field_id NOT IN ('f6', 'f9')");   // Au (1,95 ha) bleibt Soja: 94,5 %
    await load();
    expect(napvJahr(2026).befreit).toMatch(/Z 2/);
    alle("UPDATE rotation SET crop_id = 'WW' WHERE year = 2026 AND crop_id = 'Xkg' AND field_id = 'f2'");   // 6,15 ha Weizen: unter 90 %
    await load();
    expect(napvJahr(2026).befreit).toBeNull();
  });
  it('Gemüse aus Einrichten → Kulturen: 2 ha Gemüse bei 13,9 ha → nicht befreit, 1,95 ha → befreit', async () => {
    // Jahr 2025 auf 13,9 ha verkleinern: nur Lange Lüss, Bründlfeld und Au
    alle("DELETE FROM rotation WHERE year = 2025 AND field_id NOT IN ('f2', 'f4', 'f9')");
    alle("DELETE FROM measure_field WHERE measure_id IN (SELECT id FROM measure WHERE at LIKE '2025%') AND field_id NOT IN ('f2', 'f4', 'f9')");
    alle(`INSERT INTO crop (id, name, short, color, grp, winter, own, active, cfg, updated) VALUES ('Xkar', 'Karotten', 'Karotten', '#e80', 'hack', 0, 1, 1, '{"gemuese":true}', '${T}')`);
    alle("UPDATE rotation SET crop_id = 'Xkar' WHERE year = 2025 AND field_id = 'f9'");
    await load();
    expect(napvJahr(2025).befreit).toMatch(/Z 1/);   // 13,82 ha, 1,95 ha Gemüse
    alle("UPDATE field SET ha = 2 WHERE id = 'f9'");
    await load();
    expect(napvJahr(2025).ln).toBeCloseTo(13.87, 2);
    expect(napvJahr(2025).befreit).toBeNull();
  });
  it('vergangenes Jahr ohne Fruchtfolge-Eintrag: „nicht eingetragen“, nicht die Kultur von heute', async () => {
    // Hofwiese heute Grünland; 2025 ohne Eintrag, aber eine Arbeit 2025 → zählt zur LN, aber nicht als Grünland
    alle("DELETE FROM rotation WHERE year = 2025 AND field_id = 'f6'");
    alle(`INSERT INTO measure (id, at, type, name, person, updated) VALUES ('mh', '2025-06-20T09:00', 'sonst', 'mähen', 'B', '${T}')`);
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('mh', 'f6', NULL, 1.8)");
    await load();
    const b = napvJahr(2025);
    expect(b.ohneWert.find(x => x.kultur === 'nicht eingetragen')?.ha).toBeCloseTo(1.8, 6);
    expect(b.bedarf.some(x => x.kultur === 'Grünland')).toBe(false);
  });
});

describe('Aufgabe 3: Dünger auf ungenutzte Zwischenfrucht (NAPV Anlage 3 Fußnote 3)', () => {
  // Kirchfeld (f3): Raps geerntet 08.07.2026, Begrünung c1 ab 25.07. (über 60 % Leguminosen, ungenutzt), Winterweizen gesät 10.10.2026.
  // Musterhof: Gülle 15 m³ × 4 kg N × 0,609 = 36,54 kg auf die Begrünung (e35) – für klare Zahlen in den Tests ohne diese Gabe
  beforeEach(async () => { neu(demoStmts()); alle("DELETE FROM measure_field WHERE measure_id = 'e35'"); await load(); });
  it('Musterhof: Gülle auf die Begrünung zählt beim Weizen 2027 mit 36,54 kg', async () => {
    neu(demoStmts()); await load();
    expect(kirchfeld().zfDuenger?.kg).toBeCloseTo(36.54, 6);
  });
  /** 30 kg mineralischer N je ha auf die Zwischenfrucht (Arbeit „zur Zwischenfrucht“, ohne Kultur) */
  function aufZf() {
    alle(`INSERT INTO product (id, kind, name, unit, price, n, p, k, organic, presets, updated) VALUES ('pt', 'dueng', 'N 30 %', 'kg', 0, .3, 0, 0, 0, '[100]', '${T}')`);
    alle(`INSERT INTO measure (id, at, type, name, product_id, rate, person, updated) VALUES ('mz', '2026-08-20T08:00', 'dueng', 'streuen', 'pt', 100, 'B', '${T}')`);
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('mz', 'f3', NULL, 3.4)");
  }
  async function nutzung(genutzt: boolean | null) {
    alle(`UPDATE setting SET value = json_set(value, '$.c1.genutzt', json('${genutzt}')) WHERE key = 'zfVf'`);
    await load();
  }
  const kirchfeld = () => nStatus(F('f3')!, 2027);

  it('30 kg auf die ungenutzte Zwischenfrucht → beim Weizen 2027 als gedüngt, offen −30; Zeile in der Düngekarte', async () => {
    const vorher = kirchfeld();
    aufZf(); await load();
    const n = kirchfeld();
    expect(n.zfDuenger).toEqual({ kg:30, offen:false });
    expect(n.gedüngt! - vorher.gedüngt!).toBeCloseTo(30, 6);
    expect(vorher.offen! - n.offen!).toBeCloseTo(Math.min(30, vorher.offen!), 6);
    expect(n.erlaubt).toBe(vorher.erlaubt);
  });
  it('genutzte Zwischenfrucht: kein Abzug; Nutzung offen: vorsichtig angerechnet mit Hinweis', async () => {
    aufZf();
    await nutzung(true);
    expect(kirchfeld().zfDuenger).toBeNull();
    await nutzung(null);
    expect(kirchfeld().zfDuenger).toEqual({ kg:30, offen:true });
  });
  it('Obergrenze der Zwischenfrucht selbst: Mischung mit Leguminosen → 40 kg, 50 kg darauf → Hinweis, nie Sperre', async () => {
    expect(zwischenfruchtMax(true).kgN).toBe(40);
    expect(zwischenfruchtMax(false).kgN).toBe(80);
    expect(zwischenfruchtMax(null)).toMatchObject({ kgN:40, offen:true });
    // Musterhof-Mischung p12 enthält Alexandrinerklee und Sommerwicke
    alle(`INSERT INTO product (id, kind, name, unit, price, n, p, k, organic, presets, updated) VALUES ('pt', 'dueng', 'N 30 %', 'kg', 0, .3, 0, 0, 0, '[100]', '${T}')`);
    await load();
    const h = duengeHinweise('pt', 500 / 3, '2026-08-20T08:00', ['f3']).map(x => x.text);
    expect(h.some(t => /Zwischenfrucht\(futter\)bau mit Leguminosen höchstens 40 kg/.test(t) && /50 kg/.test(t))).toBe(true);
    expect(duengeHinweise('pt', 100, '2026-08-20T08:00', ['f3']).some(x => /höchstens 40 kg/.test(x.text))).toBe(false);   // 30 kg: passt
  });
});

describe('Aufgabe 4: Beleg-Pflicht nach dem tatsächlich gedüngten N', () => {
  // Lange Lüss (f2): Körnermais 2026, Plan mittel (155 kg N/ha), gedüngt Gülle 60,9 + Harnstoff 69 = 129,9 kg; Ernte mit Wiegeschein
  beforeEach(async () => { neu(demoStmts()); await load(); });
  const zeile = () => napvJahr(2026).ertrag.find(x => x.feld === 'Lange Lüss')!;
  it('Plan mittel und gedüngt unter mittel → keine Beleg-Pflicht', () => {
    expect(nStatus(F('f2')!, 2026).gedüngt).toBeCloseTo(129.9, 6);
    expect(zeile()).toMatchObject({ plan:'mittel', ueberMittel:false });
  });
  it('Plan mittel, aber 54 kg NAC dazu (183,9 > 155) → Beleg nötig, Grund „mehr gedüngt als mittel erlaubt“', async () => {
    alle(`INSERT INTO measure (id, at, type, name, product_id, rate, person, updated) VALUES ('mn', '2026-06-01T08:00', 'dueng', 'NAC streuen', 'p1', 200, 'B', '${T}')`);
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('mn', 'f2', 'KM', 6.15)");
    await load();
    expect(zeile()).toMatchObject({ plan:'mittel', ueberMittel:true, grund:'mehr gedüngt als mittel erlaubt', belegFehlt:false });
    alle("UPDATE measure SET beleg = NULL WHERE id = 'e27'");
    await load();
    expect(zeile().belegFehlt).toBe(true);
  });
  it('Plan über mittel: Grund „Plan über mittel“ (Hausacker, Plan hoch 2)', () => {
    expect(napvJahr(2026).ertrag.find(x => x.feld === 'Hausacker')).toMatchObject({ ueberMittel:true, grund:'Plan über mittel' });
  });
});

describe('Aufgabe 5: Ernte ohne Menge („Menge folgt“)', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });
  it('Assistent speichert die Ernte mit yield = null; Aufgabe auf Heute, „Menge fehlt“ in der Mappe; Nachtragen', async () => {
    openWizard({ field:'f5' });   // Point: Zuckerrübe 2026, Plan mittel
    Object.assign(W, { type:'ernte', name:'Rüben roden', machine:'m3', tool:'g9', yield:null, at:'2026-10-25T09:00' });
    expect(valid(3)).toBe(false);
    W.mengeFolgt = true;
    expect(valid(3)).toBe(true);
    await saveWizard();
    const m = data.measures.find(x => x.type === 'ernte' && x.at === '2026-10-25T09:00')!;
    expect(m.yield).toBeNull();
    expect(ernteOhneMenge().map(x => x.id)).toContain(m.id);
    expect(ernteDatum(F('f5')!, 2026)).toBe('2026-10-25T09:00');   // Erntedatum zählt sofort
    expect(napvJahr(2026).ertrag.find(x => x.feld === 'Point')).toMatchObject({ mengeFehlt:true, t:null });
    expect(prodTxt(m)).toBe(' · Menge folgt');
    // nachtragen: Arbeit öffnen, Menge eintragen
    await editMeasure(m.id);
    expect(W.mengeFolgt).toBe(true);
    Object.assign(W, { mengeFolgt:false, yield:68 });
    await saveWizard();
    expect(ernteOhneMenge().map(x => x.id)).not.toContain(m.id);
    expect(ernteOhneMenge().map(x => x.id)).toEqual(['e36']);   // Musterhof: Ölkürbis Breite, Menge folgt
    expect(napvJahr(2026).ertrag.find(x => x.feld === 'Point')).toMatchObject({ tHa:68 });
  });
  it('Ernte mit yield null (wie von einer älteren App gelesen): Berichte, Kosten und Vorschlag stürzen nicht ab', async () => {
    alle("UPDATE measure SET yield = NULL WHERE id = 'e26'");   // Bründlfeld Weizen 2025
    await load();
    expect(() => { napvJahr(2025); seasons(F('f4')!); nStatus(F('f4')!, 2027); }).not.toThrow();
    expect(nStatus(F('f4')!, 2027).vorschlag?.jahre.map(j => j.jahr)).toEqual([2024]);   // Ernte ohne Menge zählt nicht für den Vorschlag
  });
});

describe('Aufgabe 6: Tierhaltung ohne Bestand im Jahr', () => {
  it('Musterhof mit Tieren, Bestand 2026 gelöscht → Hinweis „Tierbestand 2026 fehlt – Anfall unbekannt“ statt „passt“', async () => {
    neu(demoTiereStmts()); await load();
    expect(wirtschaftsduengerN(2026).bestandFehlt).toBe(false);
    alle("DELETE FROM tier_bestand WHERE year = 2026");
    await load();
    expect(wirtschaftsduengerN(2026).bestandFehlt).toBe(true);
    expect(hints().some(h => h.html.includes('Tierbestand 2026 fehlt – Anfall unbekannt'))).toBe(true);
  });
  it('ohne Tierhaltung: kein Hinweis', async () => {
    neu(demoStmts()); await load();
    expect(tierBestandFehlt(2026)).toBe(false);
  });
});
