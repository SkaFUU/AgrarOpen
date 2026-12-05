// Cockpit „Heute“ (A6): Fristen aus dem Länderpaket, Doku-Ampel aus bestehenden Prüfungen, Kacheln Arbeiten und Felder,
// nichts vom alten „Heute“ geht verloren. Echte Datenbank (dbmock), festes Datum (vi.setSystemTime).
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { neuStmts, demoStmts, demoTiereStmts } from './db/seed';
import { load, data } from './data.svelte';
import { hints } from './logic';
import { NAPV, VERBOTE } from './laender/at/napv';
import { fristen, verbotFristen, dokuPunkte, ampel, arbeiten, felder, restHinweise, psmOhneMenge, keinPsm, keinPsmMoeglich, FRIST_TAGE } from './cockpit';
import { psmZeilen } from './logic';
import { FORMS } from './forms';
import { setSetting } from './actions';
import { sync } from './sync/sync.svelte';

const tag = (d: string) => vi.setSystemTime(new Date(d + 'T10:00:00'));
/** kleiner Betrieb: ein Schlag, sonst leer (alle Module aus) */
async function klein() {
  neu(neuStmts());
  alle("INSERT INTO field (id, name, ha, cur_crop) VALUES ('k1', 'Testacker', 2, 'WW')");
  await load();
}

beforeEach(() => { vi.useFakeTimers({ toFake:['Date'] }); sync.conf = null; });
afterEach(() => { vi.useRealTimers(); });

describe('Fristen: NAPV-Verbotszeiträume aus laender/at/napv.ts (nächste 14 Tage)', () => {
  it('20.11.: Verbotszeitraum ab 30.11. erscheint – Text und Datum wie in napv.ts', () => {
    const f = verbotFristen('2026-11-20');
    const v = VERBOTE.find(x => x.id === 'langsam-gruenland')!;
    expect(f.map(x => [x.date, x.tage])).toEqual([['2026-11-30', 10]]);
    expect(f[0].text).toBe('Verbotszeitraum beginnt am 30.11.2026');
    expect(f[0].sub).toBe(`${v.text} (${v.par})`);
  });
  it('je Termin: genau im Fenster von 14 Tagen, am Tag selbst „heute“, danach nicht mehr', () => {
    for (const v of NAPV.verbote!) {
      const d = new Date(`2026-${v.tag}T12:00Z`), y = (n: number) => new Date(d.getTime() - n * 864e5).toISOString().slice(0, 10);
      expect(verbotFristen(y(FRIST_TAGE)).map(x => x.id)).toContain('verbot:' + v.id);
      expect(verbotFristen(y(FRIST_TAGE + 1)).map(x => x.id)).not.toContain('verbot:' + v.id);
      expect(verbotFristen(y(0)).find(x => x.id === 'verbot:' + v.id)?.tage).toBe(0);
      expect(verbotFristen(new Date(d.getTime() + 864e5).toISOString().slice(0, 10)).map(x => x.id)).not.toContain('verbot:' + v.id);
    }
  });
  it('Jahreswechsel: am 25.1. kommt das Ende für Durum/Raps/Gerste am 1.2.', () => {
    expect(verbotFristen('2027-01-25').map(x => [x.id, x.date])).toEqual([['verbot:frueh-ende', '2027-02-01']]);
  });
  it('im Sommer keine Verbots-Frist', () => {
    expect(verbotFristen('2026-06-15')).toEqual([]);
  });
});

describe('Doku-Ampel', () => {
  it('neuer Betrieb ohne Einträge: grün, „alles da“', async () => {
    tag('2026-06-15'); await klein();
    const p = dokuPunkte('2026-06-15');
    expect(p).toEqual([]);
    expect(ampel(p)).toMatchObject({ farbe:'gruen', text:'alles da' });
  });
  it('Ernte ohne Menge → rot mit Sprung zur Arbeit; Menge nachgetragen → grün', async () => {
    tag('2026-07-20'); await klein();
    alle("INSERT INTO measure (id, at, type, name) VALUES ('m1', '2026-07-18T10:00', 'ernte', 'Mähdrusch')");
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m1', 'k1', 'WW', 2)");
    await load();
    let p = dokuPunkte('2026-07-20');
    expect(p.map(x => [x.id, x.stufe])).toEqual([['menge:m1', 'rot']]);
    expect(p[0].ziel).toEqual({ measure:'m1', field:'k1' });
    expect(ampel(p)).toMatchObject({ farbe:'rot', rot:1, text:'1 fehlt' });
    alle("UPDATE measure SET yield = 7.5 WHERE id = 'm1'"); await load();
    p = dokuPunkte('2026-07-20');
    expect(ampel(p).farbe).toBe('gruen');
  });
  it('Pflanzenschutz ohne Menge bzw. Mittel ohne Registernummer → rot', async () => {
    tag('2026-05-10'); await klein();
    alle("INSERT INTO product (id, kind, name, unit) VALUES ('ps1', 'psm', 'Testmittel', 'l')");
    alle("INSERT INTO measure (id, at, type, name, product_id) VALUES ('m2', '2026-05-08T08:00', 'psm', 'Spritzen', 'ps1')");
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m2', 'k1', 'WW', 2)");
    await load();
    expect(psmOhneMenge(2026).map(m => m.id)).toEqual(['m2']);
    expect(dokuPunkte('2026-05-10').map(x => x.id).sort()).toEqual(['psm:m2', 'regnr:ps1']);
    alle("UPDATE measure SET rate = 1.2 WHERE id = 'm2'"); alle("UPDATE product SET reg_nr = '1234-0' WHERE id = 'ps1'"); await load();
    expect(dokuPunkte('2026-05-10')).toEqual([]);
  });
  it('Mittel ohne Reg.-Nr.: Ausweg „kein Pflanzenschutzmittel“ (Netzmittel) – Ampel grün, zurücknehmen → wieder rot', async () => {
    tag('2026-05-10'); await klein();
    alle("INSERT INTO product (id, kind, name, unit) VALUES ('nm1', 'psm', 'Netzmittel (erfunden)', 'l')");
    alle("INSERT INTO measure (id, at, type, name, product_id, rate) VALUES ('m3', '2026-05-08T08:00', 'psm', 'Spritzen', 'nm1', 0.1)");
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m3', 'k1', 'WW', 2)");
    await load();
    const p = dokuPunkte('2026-05-10');
    expect(p.map(x => x.id)).toEqual(['regnr:nm1']);
    expect(p[0].ziel).toEqual({ view:'setup', field:'prod:nm1' });   // Sprung zum Mittel: Reg.-Nr. oder „kein Pflanzenschutzmittel“
    await setSetting('psmFrei', ['nm1']);
    expect(keinPsm('nm1')).toBe(true);
    expect(ampel(dokuPunkte('2026-05-10')).farbe).toBe('gruen');
    await setSetting('psmFrei', []);
    expect(dokuPunkte('2026-05-10').map(x => x.id)).toEqual(['regnr:nm1']);
  });
  it('psmFrei-Mittel steht weiter in der Pflanzenschutz-Aufzeichnung (Berichte/Mappe) mit Mittel und Menge', async () => {
    tag('2026-05-10'); await klein();
    alle("INSERT INTO product (id, kind, name, unit) VALUES ('nm1', 'psm', 'Netzmittel (erfunden)', 'l')");
    alle("INSERT INTO measure (id, at, type, name, product_id, rate) VALUES ('m3', '2026-05-08T08:00', 'psm', 'Spritzen', 'nm1', 0.1)");
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m3', 'k1', 'WW', 2)");
    await load();
    const jahr = () => data.measures.filter(m => m.at.startsWith('2026'));
    const vorher = psmZeilen(jahr()).map(z => [z.m.id, z.mf.fieldId, z.p.name, z.m.rate]);
    expect(vorher).toEqual([['m3', 'k1', 'Netzmittel (erfunden)', 0.1]]);
    await setSetting('psmFrei', ['nm1']);
    expect(keinPsm('nm1')).toBe(true);
    expect(psmZeilen(jahr()).map(z => [z.m.id, z.mf.fieldId, z.p.name, z.m.rate])).toEqual(vorher);
  });
  it('Mittel mit Reg.-Nr. (Register) ist nie „kein PSM“ – nicht markierbar, alte Markierung wirkt nicht', async () => {
    tag('2026-05-10'); await klein();
    alle("INSERT INTO product (id, kind, name, unit, reg_nr) VALUES ('ps1', 'psm', 'Testmittel', 'l', '1234-0')");
    alle("INSERT INTO product (id, kind, name, unit) VALUES ('nm1', 'psm', 'Netzmittel (erfunden)', 'l')");
    await load();
    expect(keinPsmMoeglich('ps1')).toBe(false);
    expect(keinPsmMoeglich('nm1')).toBe(true);
    await setSetting('psmFrei', ['ps1']);   // z. B. markiert, bevor die Reg.-Nr. eingetragen wurde
    expect(keinPsm('ps1')).toBe(false);
  });
  it('A6.2: Reg.-Nr. speichern hebt „kein PSM“ auf – wird sie wieder gelöscht, fragt die Ampel neu (keine stille Rückkehr)', async () => {
    tag('2026-05-10'); await klein();
    alle("INSERT INTO product (id, kind, name, unit) VALUES ('nm1', 'psm', 'Netzmittel (erfunden)', 'l')");
    alle("INSERT INTO measure (id, at, type, name, product_id, rate) VALUES ('m3', '2026-05-08T08:00', 'psm', 'Spritzen', 'nm1', 0.1)");
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m3', 'k1', 'WW', 2)");
    await load();
    await setSetting('psmFrei', ['andere', 'nm1']);
    expect(dokuPunkte('2026-05-10')).toEqual([]);
    // im Formular eine Reg.-Nr. eintragen und speichern
    let d = FORMS.prod.from('nm1'); d.reg = '1234-0';
    await FORMS.prod.save(d, 'nm1'); await load();
    expect(data.settings.psmFrei).toEqual(['andere']);   // nur diese ID entfernt
    expect(dokuPunkte('2026-05-10')).toEqual([]);         // mit Reg.-Nr. alles da
    // Reg.-Nr. wieder löschen → normales PSM ohne Nummer: Ampel rot statt stiller alter Markierung
    d = FORMS.prod.from('nm1'); d.reg = '';
    await FORMS.prod.save(d, 'nm1'); await load();
    expect(keinPsm('nm1')).toBe(false);
    expect(dokuPunkte('2026-05-10').map(x => x.id)).toEqual(['regnr:nm1']);
  });
  it('A6.2: Ohne Reg.-Nr. speichern lässt die Markierung stehen', async () => {
    tag('2026-05-10'); await klein();
    alle("INSERT INTO product (id, kind, name, unit) VALUES ('nm1', 'psm', 'Netzmittel (erfunden)', 'l')");
    await load(); await setSetting('psmFrei', ['nm1']);
    const d = FORMS.prod.from('nm1'); d.n = 'Netzmittel neu (erfunden)';
    await FORMS.prod.save(d, 'nm1'); await load();
    expect(keinPsm('nm1')).toBe(true);
  });
  it('Frist naht → gelb (20.11.: Verbotszeitraum 30.11.)', async () => {
    tag('2026-11-20'); await klein();
    const p = dokuPunkte('2026-11-20');
    expect(p.map(x => [x.id, x.stufe])).toEqual([['frist:verbot:langsam-gruenland', 'gelb']]);
    expect(ampel(p)).toMatchObject({ farbe:'gelb', text:'1 Erinnerung' });
  });
  it('Musterhof mit Tieren, Bestand 2026 gelöscht → rot „Tierbestand fehlt“ (Sprung zu Einrichten → Tiere)', async () => {
    tag('2026-12-02'); neu(demoTiereStmts()); alle('DELETE FROM tier_bestand WHERE year = 2026'); await load();
    const b = dokuPunkte('2026-12-02').find(x => x.id === 'bestand');
    expect(b).toMatchObject({ stufe:'rot', ziel:{ view:'setup', field:'tiere' } });
  });
});

describe('Kacheln Arbeiten und Felder', () => {
  it('Arbeiten: Aufträge und fehlende Einträge, fälliger Auftrag zuerst als Text', async () => {
    tag('2026-07-20'); await klein();
    alle("INSERT INTO template (id, name, type) VALUES ('t1', 'Grubbern', 'boden')");
    alle(`INSERT INTO plan (id, template_id, date, note, fields) VALUES ('a1', 't1', '2026-07-25', '', '["k1"]'), ('a2', 't1', '2026-07-19', '', '["k1"]')`);
    alle("INSERT INTO measure (id, at, type, name) VALUES ('m1', '2026-07-18T10:00', 'ernte', 'Mähdrusch')");
    alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES ('m1', 'k1', 'WW', 2)");
    await load();
    expect(arbeiten('2026-07-20')).toEqual({ auftraege:2, faellig:1, fehlend:1, zahl:3, dringend:'Grubbern · Testacker · überfällig' });
    alle("DELETE FROM plan WHERE id = 'a2'"); await load();
    expect(arbeiten('2026-07-20').dringend).toBe('Erntemenge fehlt: Testacker, Winterweizen');
  });
  it('Felder: Kultur, letzte Arbeit vor wie vielen Tagen, noch erlaubter N', async () => {
    tag('2026-12-02'); neu(demoStmts()); await load();
    const z = felder('2026-12-02'), haus = z.find(x => x.name === 'Hausacker')!;
    expect(z.length).toBe(data.fields.filter(f => !f.hidden).length);
    expect(haus.kultur).toBe(data.crops[data.fields.find(f => f.id === 'f1')!.cur].name);
    expect(haus.letzte?.tage).toBeGreaterThanOrEqual(0);
    expect(z.some(x => x.nRest != null && x.nRest > 0)).toBe(true);
  });
  it('Felder: „noch … kg N“ nennt Kultur und Jahr – nach „Stoppel / unbestellt“ die geplante Kultur (A6.1)', async () => {
    tag('2026-12-02'); await klein();
    alle("UPDATE field SET cur_crop = 'ST' WHERE id = 'k1'");
    alle("INSERT INTO rotation (field_id, year, crop_id) VALUES ('k1', 2027, 'WW')");
    await load();
    const [z] = felder('2026-12-02');
    expect(z.kultur).toBe(data.crops.ST.name);
    expect(z).toMatchObject({ nKultur:'Winterweizen', nJahr:2027 });
    expect(z.nRest).toBeGreaterThan(0);
    alle("DELETE FROM rotation"); await load();   // nichts geplant → keine Obergrenze, kein „für …“
    expect(felder('2026-12-02')[0]).toMatchObject({ nRest:null, nKultur:null });
  });
  it('Einzahl/Mehrzahl: „1 Schlag ohne Kultur“, „2 Schläge ohne Kultur“ (A6.1)', async () => {
    tag('2026-06-15'); await klein();
    alle("UPDATE field SET cur_crop = 'NA'"); await load();
    expect(hints().find(h => h.art === 'ohneKultur')?.html).toMatch(/^<b>1 Schlag<\/b> ohne Kultur/);
    alle("INSERT INTO field (id, name, ha, cur_crop) VALUES ('k2', 'Zweiter', 1, 'NA')"); await load();
    expect(hints().find(h => h.art === 'ohneKultur')?.html).toMatch(/^<b>2 Schläge<\/b> ohne Kultur/);
  });
});

describe('Nichts vom alten „Heute“ geht verloren', () => {
  for (const [name, stmts, heute] of [['Musterhof', demoStmts, '2026-12-02'], ['Musterhof mit Tieren', demoTiereStmts, '2026-12-02'], ['Musterhof im Jänner', demoStmts, '2027-01-20']] as const) {
    it(`${name} (${heute}): jeder Hinweis steht als Pflicht, Frist oder Hinweis`, async () => {
      tag(heute); neu(stmts()); await load();
      const h = hints(), fr = fristen(heute, h), p = dokuPunkte(heute, h, fr), rest = restHinweise(h);
      const alsPflicht = h.filter(x => x.art === 'beleg' || x.art === 'bestand' || x.art === 'wdUeber');
      const alsFrist = fr.filter(f => f.id.startsWith('hint:'));
      expect(alsPflicht.length + alsFrist.length + rest.length).toBe(h.length);
      if (alsPflicht.some(x => x.art === 'beleg')) expect(p.some(x => x.id.startsWith('beleg:') || x.id.startsWith('menge:'))).toBe(true);
      if (alsPflicht.some(x => x.art === 'bestand')) expect(p.some(x => x.id === 'bestand')).toBe(true);
      if (alsPflicht.some(x => x.art === 'wdUeber')) expect(p.some(x => x.id === 'wd')).toBe(true);
    });
  }
  it('Musterhof: Pacht-Erinnerung steht unter Fristen und gelb in der Ampel', async () => {
    tag('2026-12-02'); neu(demoStmts()); await load();
    const fr = fristen('2026-12-02');
    expect(fr.some(f => f.text.includes('Berger Franz'))).toBe(true);
    expect(dokuPunkte('2026-12-02').some(p => p.stufe === 'gelb' && p.text.includes('Berger Franz'))).toBe(true);
  });
  it('Jänner: NAPV-Aufzeichnung des Vorjahres steht unter Fristen', async () => {
    tag('2027-01-20'); neu(demoStmts()); await load();
    expect(fristen('2027-01-20').some(f => f.text.startsWith('NAPV-Aufzeichnung 2026'))).toBe(true);
  });
});
