// Assistent gegen die echte Datenbank (Musterhof, alle Stufen): Aufzeichnungen ändern sich nicht rückwirkend.
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load } from './data.svelte';
import { W, openWizard, editMeasure, saveWizard, zaehltZu, planAbweichung, abweichungText } from './wizard.svelte';
import { kartenKultur } from './core/karte';
import { measureCost, mittelWerte, napvGaben } from './logic';

const mf = (id: string) => alle('SELECT field_id, crop_id, ha FROM measure_field WHERE measure_id = ? ORDER BY field_id', [id]);
const neueste = () => alle("SELECT id FROM measure WHERE deleted = 0 ORDER BY rowid DESC LIMIT 1")[0].id as string;

/** Musterhof, Lange Lüss: Körnermais 2026 am 20.10. geerntet (e27), Fruchtfolge 2027 Soja, am Feld Stoppel */
async function maisGeerntet() {
  neu(demoStmts());
  await load();
}
function duengung(at: string) {
  openWizard({ field:'f2' });
  Object.assign(W, { type:'dueng', name:'Harnstoff streuen', machine:'m2', tool:'g4', product:'p2', rate:150, at });
}

describe('Kultur nach Datum (Aufgabe 1)', () => {
  beforeEach(maisGeerntet);
  it('Düngung vom 10.05.2026 im November nachgetragen → zählt zu Körnermais 2026, gespeichert mit KM', async () => {
    duengung('2026-05-10T08:00');
    expect(zaehltZu('f2')).toMatchObject({ c:'KM', y:2026 });
    await saveWizard();
    expect(mf(neueste())).toEqual([{ field_id:'f2', crop_id:'KM', ha:6.15 }]);
  });
  it('Düngung nach der Maisernte → Soja 2027', async () => {
    duengung('2026-11-05T08:00');
    expect(zaehltZu('f2')).toMatchObject({ c:'SO', y:2027 });
  });
  it('„zählt zu“ von Hand geändert wird so gespeichert', async () => {
    duengung('2026-05-10T08:00');
    W.kultur = { f2:{ c:'SO', y:2027 } };
    await saveWizard();
    expect(mf(neueste())[0].crop_id).toBe('SO');
  });
});

describe('Feldzustand nur durch die neueste Arbeit (Aufgabe 3)', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });
  const cur = (id: string) => alle('SELECT cur_crop c FROM field WHERE id = ?', [id])[0].c;

  it('Juli-Ernte im Oktober nachgetragen, Wintergerste schon gesät → Feld bleibt Wintergerste (Kartei und Karte „Jetzt am Feld“)', async () => {
    alle("UPDATE measure SET deleted = 1 WHERE id = 'e9'");   // Weizenernte noch nicht eingetragen
    await load();
    openWizard({ field:'f1' });
    Object.assign(W, { type:'ernte', name:'Weizen dreschen', machine:'m3', tool:'g7', yield:7.8, at:'2026-07-15T11:00' });
    expect(zaehltZu('f1')).toMatchObject({ c:'WW', y:2026 });
    await saveWizard();
    expect(cur('f1')).toBe('WG');
    expect(mf(neueste())[0].crop_id).toBe('WW');
    const { data } = await import('./data.svelte');
    expect(kartenKultur(data.fields.find(f => f.id === 'f1')!, 'ist', 2027).c).toBe('WG');
  });
  it('Ernte als neueste Arbeit → Stoppel wie bisher', async () => {
    openWizard({ field:'f3' });
    Object.assign(W, { type:'ernte', name:'Weizen dreschen', machine:'m3', tool:'g7', yield:8, at:'2027-07-20T11:00' });
    await saveWizard();
    expect(cur('f3')).toBe('ST');
  });
  it('Säen von Körnermais, wo Silomais geplant war: Hinweis, Fruchtfolge Körnermais, Karte zeigt ihn in Plan und Ist (nicht heller)', async () => {
    alle("UPDATE rotation SET crop_id = 'SM' WHERE field_id = 'f5' AND year = 2027");
    await load();
    openWizard({ field:'f5' });
    Object.assign(W, { type:'saat', name:'Mais säen', machine:'m1', tool:'g2', product:'p11', rate:1.6, at:'2027-04-20T08:00' });
    expect(planAbweichung().map(abweichungText)).toEqual(['Plan war Silomais, gesät Körnermais']);
    await saveWizard();
    expect(alle("SELECT crop_id c FROM rotation WHERE field_id = 'f5' AND year = 2027")[0].c).toBe('KM');
    expect(cur('f5')).toBe('KM');
    const { data } = await import('./data.svelte');
    const f5 = data.fields.find(f => f.id === 'f5')!;
    expect(kartenKultur(f5, 'plan', 2027)).toEqual({ c:'KM', hell:false, abw:null });
    expect(kartenKultur(f5, 'ist', 2027).c).toBe('KM');
  });
  it('alte Saat nachgetragen, danach schon geerntet → Feldzustand bleibt, Fruchtfolge bekommt die gesäte Kultur', async () => {
    alle("UPDATE rotation SET crop_id = 'TR' WHERE field_id = 'f3' AND year = 2026");
    await load();
    openWizard({ field:'f3' });
    Object.assign(W, { type:'saat', name:'Weizen säen', machine:'m1', tool:'g2', product:'p6', rate:180, at:'2025-10-01T08:00' });
    await saveWizard();
    expect(cur('f3')).toBe('WW');
    expect(alle("SELECT crop_id c FROM rotation WHERE field_id = 'f3' AND year = 2026")[0].c).toBe('WW');
  });
});

describe('Werte eingefroren (Aufgabe 4)', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });
  const M = async (id: string) => (await import('./data.svelte')).data.measures.find(m => m.id === id)!;

  it('Preis eines Mittels und Gerätesatz ändern: Kosten früherer Arbeiten bleiben; neue Arbeit rechnet mit den neuen', async () => {
    const vorher = measureCost(await M('e6'));
    alle("UPDATE product SET price = price * 2 WHERE id = 'p2'");
    alle("UPDATE tool SET cost_ha = cost_ha + 50 WHERE id = 'g4'");
    alle("UPDATE machine SET cost_h = cost_h + 20 WHERE id = 'm2'");
    await load();
    expect(measureCost(await M('e6'))).toEqual(vorher);
    duengung('2026-11-10T08:00');
    await saveWizard();
    const n = measureCost(await M(neueste()));
    expect(n.mat).toBeCloseTo(vorher.mat * 2, 6);
  });
  it('N-Gehalt der Gülle 4,0 → 3,2 „nur ab heute“: NAPV-Gaben und Dünge-Aufzeichnung 2026 unverändert', async () => {
    const vorher = napvGaben(2026);
    const nVorher = mittelWerte(await M('e3'))!.n;
    alle("UPDATE product SET n = 3.2 WHERE id = 'p4'");
    await load();
    expect(napvGaben(2026)).toEqual(vorher);
    expect(mittelWerte(await M('e3'))!.n).toBe(nVorher);
  });
});

describe('Ändern ohne Neuschreiben (Aufgabe 2)', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });
  it('Notiz an der Ernte 2025 ändern: Kultur und Fläche der Arbeit bleiben, obwohl Schlag und Fruchtfolge heute anders sind', async () => {
    const vorher = mf('e26');
    alle("UPDATE field SET ha = 6.01 WHERE id = 'f4'");
    alle("UPDATE rotation SET crop_id = 'SO' WHERE field_id = 'f4' AND year = 2025");
    await load();
    await editMeasure('e26');
    W.note = 'Feuchte 14 %';
    await saveWizard();
    expect(alle("SELECT note FROM measure WHERE id = 'e26'")[0].note).toBe('Feuchte 14 %');
    expect(mf('e26')).toEqual(vorher);
    expect(vorher).toEqual([{ field_id:'f4', crop_id:'WW', ha:5.72 }]);
  });
  it('neu dazu genommener Schlag bekommt Kultur nach Datum und Fläche von heute; die anderen bleiben; nur auf Wunsch die heutige Fläche', async () => {
    alle("UPDATE field SET ha = 3.5 WHERE id = 'f3'");
    await load();
    await editMeasure('e6');                       // Harnstoff 20.05.2026 auf Lange Lüss (KM)
    W.fields = [...W.fields, 'f3'];
    await saveWizard();
    expect(mf('e6')).toEqual([{ field_id:'f2', crop_id:'KM', ha:6.15 }, { field_id:'f3', crop_id:'WR', ha:3.5 }]);
    alle("UPDATE field SET ha = 6.3 WHERE id = 'f2'");
    await load();
    await editMeasure('e6');
    W.haNeu = ['f2'];
    W.fields = ['f2'];
    await saveWizard();
    expect(mf('e6')).toEqual([{ field_id:'f2', crop_id:'KM', ha:6.3 }]);
  });
});
