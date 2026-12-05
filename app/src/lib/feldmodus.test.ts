// A7/4: „Erledigt“ je Schlag = eigene Arbeit mit plan_id (Stufe 19); offene Schläge abgeleitet; Rückgängig; fertige Aufträge (Musterhof)
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { data, load, Pr } from './data.svelte';
import { W, openWizard, schlagErledigen, saveWizard, openStart, startArbeit, valid, fromTemplate, withoutTemplate, editMeasure, deleteMeasure } from './wizard.svelte';
import { feldAuftrag, feldZahlen, zuruecknehmen } from './feldmodus.svelte';
import { fertigeAuftraegeSchliessen, sync } from './sync/sync.svelte';
import { nav, runToastAction } from './nav.svelte';
import { isoDate } from './fmt';

const plan = (id = 'a3') => data.plans.find(a => a.id === id);
const geloescht = (id = 'a3') => alle('SELECT deleted FROM plan WHERE id = ?', [id])[0].deleted;
async function erledigen(f: string) {
  schlagErledigen('a3', f);
  expect(W.fields).toEqual([f]);
  expect(W.step).toBe(4);   // alles aus dem Auftrag da → gleich „Prüfen“
  await saveWizard();
}

describe('Feld-Modus: Schlag erledigt', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });

  it('Musterhof: Auftrag a3 Herbst-Herbizid über 3 Schläge, alle offen', () => {
    expect(plan()).toMatchObject({ alle:['f3', 'f1', 'f4'], fields:['f3', 'f1', 'f4'], erledigt:{} });
  });

  it('ein Schlag: eigene Arbeit nur für diesen Schlag mit plan_id; Auftrag bleibt mit den anderen; Lager abgebucht', async () => {
    const lager = Pr('p8')!.stock!;
    await erledigen('f1');
    const m = data.measures.find(x => x.planId === 'a3')!;
    expect(m.fields.map(f => f.fieldId)).toEqual(['f1']);
    expect(m).toMatchObject({ productId:'p8', rate:1, water:250, toolId:'g3' });
    expect(alle('SELECT plan_id FROM measure WHERE id = ?', [m.id])[0].plan_id).toBe('a3');
    expect(plan()).toMatchObject({ fields:['f3', 'f4'], alle:['f3', 'f1', 'f4'], erledigt:{ f1:m.id } });
    expect(JSON.parse(String(alle("SELECT fields FROM plan WHERE id = 'a3'")[0].fields))).toEqual(['f3', 'f1', 'f4']);   // nie umgeschrieben
    expect(geloescht()).toBe(0);
    expect(Pr('p8')!.stock).toBeCloseTo(lager - 4.82, 6);
  });

  it('alle Schläge erledigt: Auftrag gelöscht; Rückgängig holt ihn mit dem Schlag zurück und bucht das Lager zurück', async () => {
    const lager = Pr('p8')!.stock!;
    expect(feldAuftrag('a3')).toMatchObject({ fertig:false });   // Feld-Modus offen (die Ansicht fragt das ab)
    for (const f of ['f3', 'f1', 'f4']) await erledigen(f);
    expect(plan()).toBeUndefined();
    expect(geloescht()).toBe(1);
    expect(feldAuftrag('a3')).toMatchObject({ fertig:true, fields:[] });   // zuletzt geöffnet → bleibt sichtbar
    const letzte = feldAuftrag('a3')!.erledigt.f4;
    await zuruecknehmen(letzte);
    expect(geloescht()).toBe(0);
    expect(plan()).toMatchObject({ fields:['f4'] });
    expect(alle('SELECT deleted FROM measure WHERE id = ?', [letzte])[0].deleted).toBe(1);
    expect(Pr('p8')!.stock).toBeCloseTo(lager - 4.82 - 3.4, 6);
  });

  it('A7.1: Arbeit normal löschen (Assistent) nach „alle erledigt“ holt den Auftrag zurück; Rückgängig des Löschens schließt ihn wieder', async () => {
    for (const f of ['f3', 'f1', 'f4']) await erledigen(f);
    expect(geloescht()).toBe(1);
    const id = alle("SELECT m.id FROM measure m JOIN measure_field mf ON mf.measure_id = m.id WHERE m.plan_id = 'a3' AND mf.field_id = 'f1'")[0].id as string;
    await editMeasure(id);
    await deleteMeasure();
    expect(geloescht()).toBe(0);
    expect(plan()).toMatchObject({ fields:['f1'] });
    await new Promise(r => setTimeout(r, 0));
    runToastAction();   // „Rückgängig“ in der Meldung „Gelöscht“
    await vi.waitFor(() => expect(geloescht()).toBe(1));
    expect(plan()).toBeUndefined();
  });

  it('A7.1: Arbeit mitten im Auftrag löschen: Schlag wieder offen, Auftrag bleibt', async () => {
    await erledigen('f3');
    await editMeasure(plan()!.erledigt.f3);
    await deleteMeasure();
    expect(plan()).toMatchObject({ fields:['f3', 'f1', 'f4'], erledigt:{} });
    expect(geloescht()).toBe(0);
  });

  it('Rückgängig mitten im Auftrag: Schlag wieder offen, Auftrag unverändert', async () => {
    await erledigen('f3');
    const id = plan()!.erledigt.f3;
    await zuruecknehmen(id);
    expect(plan()).toMatchObject({ fields:['f3', 'f1', 'f4'], erledigt:{} });
  });

  it('„Erledigen“ des ganzen Auftrags (Heute/Assistent) nimmt nur die offenen Schläge – nichts doppelt', async () => {
    await erledigen('f1');
    openWizard({ plan:'a3' });
    expect(W.fields).toEqual(['f3', 'f4']);
    await saveWizard();
    expect(plan()).toBeUndefined();
    const arbeiten = data.measures.filter(m => m.planId === 'a3');
    expect(arbeiten.flatMap(m => m.fields.map(f => f.fieldId)).sort()).toEqual(['f1', 'f3', 'f4']);
  });

  it('im Assistenten einen Schlag herausgenommen: Auftrag bleibt für diesen Schlag offen (früher: still weg)', async () => {
    openWizard({ plan:'a3' });
    W.fields = ['f3', 'f1'];
    await saveWizard();
    expect(plan()).toMatchObject({ fields:['f4'] });
  });

  it('Schlag, der nicht (mehr) offen ist: kein Assistent', () => {
    W.open = false;
    schlagErledigen('a3', 'f2');
    expect(W.open).toBe(false);
  });

  it('zwei Geräte haben die letzten Schläge gleichzeitig erledigt: nach dem Abgleich schließt das Gerät den Auftrag', async () => {
    // wie nach dem Abgleich: drei Arbeiten mit plan_id von verschiedenen Geräten, Auftrag noch nicht gelöscht
    for (const [id, f] of [['x1', 'f3'], ['x2', 'f1'], ['x3', 'f4']]) {
      alle("INSERT INTO measure (id, at, type, name, plan_id) VALUES (?, '2026-10-24T09:00', 'psm', 'Herbst-Herbizid Getreide', 'a3')", [id]);
      alle("INSERT INTO measure_field (measure_id, field_id, ha) VALUES (?, ?, 1)", [id, f]);
    }
    await load();
    expect(plan()).toBeUndefined();
    expect(data.planFertig).toEqual(['a3']);
    await fertigeAuftraegeSchliessen();
    expect(geloescht()).toBe(1);
    expect(data.planFertig).toEqual([]);
  });

  it('Zahlen oben (Musterhof a3): 13,94 ha, 2 Füllungen – 3000 l mit 12 l, letzte 485 l mit 1,94 l; nach einem Schlag neu gerechnet', async () => {
    let z = feldZahlen(plan()!);
    expect(z.restHa).toBeCloseTo(13.94, 6);
    expect(z.r.fuellungen).toEqual({ anzahl:2, voll:{ menge:3000, mittel:12 }, letzte:{ menge:485, mittel:1.94 }, einheit:'l' });
    expect(z.r.stunden).toBeCloseTo(13.94 / 6, 6);
    await erledigen('f1');
    z = feldZahlen(plan()!);
    expect(z.restHa).toBeCloseTo(9.12, 6);
    expect(z.gesamtHa).toBeCloseTo(13.94, 6);
    expect(z.r.fuellungen).toEqual({ anzahl:1, voll:null, letzte:{ menge:2280, mittel:9.12 }, einheit:'l' });
  });

  it('Zahlen ohne Behälter am Gerät: nur Gesamtmenge und Brühe', async () => {
    alle("UPDATE tool SET settings = NULL WHERE id = 'g3'"); await load();
    const z = feldZahlen(plan()!);
    expect(z.r).toMatchObject({ fuellungen:null, bruehe:3485 });
    expect(z.r.mittel).toBeCloseTo(13.94, 6);
  });

  it('A7/5 „Arbeit starten“: Vorlage, Schläge, Menge → „Starten“ legt Auftrag (heute) an und öffnet den Feld-Modus; Mitarbeiter darf', async () => {
    sync.conf = { url:'x', code:'', server:'s', name:'', dev:'d', since:0, role:'mitarbeit' };
    openStart();
    expect(W.open && W.start).toBe(true);
    expect(valid(0)).toBe(false);   // ohne Vorlage kein Start
    withoutTemplate('psm');
    expect(valid(0)).toBe(false);
    fromTemplate('t1');
    expect(valid(0)).toBe(true);
    W.fields = ['f2', 'f5'];
    W.rate = 1.2;   // Menge geändert → wird beim Auftrag gespeichert, Mittel wie Vorlage → nicht
    const vorher = data.measures.length;
    const id = (await startArbeit())!;
    expect(W.open).toBe(false);
    expect(nav.view).toBe('feld');
    expect(nav.field).toBe(id);
    expect(data.measures.length).toBe(vorher);   // eingetragen wird erst beim „Erledigt“
    expect(alle('SELECT template_id, fields, product_id, rate, date, deleted FROM plan WHERE id = ?', [id])[0])
      .toMatchObject({ template_id:'t1', fields:'["f2","f5"]', product_id:null, rate:1.2, date:isoDate(0), deleted:0 });
    expect(feldAuftrag(id)).toMatchObject({ fields:['f2', 'f5'], fertig:false, rate:1.2 });
    sync.conf = null;
  });

  it('A7/5: „Nur ansehen“ kann nicht starten', async () => {
    sync.conf = { url:'x', code:'', server:'s', name:'', dev:'d', since:0, role:'ansehen' };
    W.open = false;
    openStart();
    expect(W.open).toBe(false);
    W.start = true; W.tpl = 't1'; W.fields = ['f2'];   // selbst wenn der Zustand passt
    expect(await startArbeit()).toBeNull();
    expect(alle("SELECT count(*) AS n FROM plan WHERE fields = '[\"f2\"]'")[0].n).toBe(0);
    sync.conf = null;
  });

  it('gelöschte Arbeit zählt nicht als erledigt', async () => {
    alle("INSERT INTO measure (id, at, type, name, plan_id, deleted) VALUES ('x1', '2026-10-24T09:00', 'psm', 'X', 'a3', 1)");
    alle("INSERT INTO measure_field (measure_id, field_id, ha) VALUES ('x1', 'f3', 1)");
    await load();
    expect(plan()!.fields).toEqual(['f3', 'f1', 'f4']);
  });
});
