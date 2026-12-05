// Zwischenfrucht als Vorfrucht (NAPV Anlage 3 Abschnitt III) – echte Datenbank, Musterhof:
// Kirchfeld: Raps 2026 (Rapsstroh 0), Begrünung c1 nach der Ernte 2026, Winterweizen 2027
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load, F } from './data.svelte';
import { saveCover, zfAngaben } from './actions';
import { nStatus } from './logic';
import { W, openWizard, saveWizard } from './wizard.svelte';
import { zwischenfrucht } from './laender/at/dueng';

const kirchfeld = () => nStatus(F('f3')!, 2027);
async function angaben(leg: boolean | null, genutzt: boolean | null) {
  const c = alle("SELECT * FROM cover WHERE id = 'c1'")[0];
  await saveCover({ id:'c1', fieldId:'f3', year:c.year, variant:c.variant, sown:c.sown, ended:c.ended, note:c.note }, { leg, genutzt });
}

describe('Länderpaket: Zwischenfrucht vor der Kultur', () => {
  it('über 60 % Leguminosen: genutzt 10, ungenutzt 20, offen 20 (vorsichtig, Hinweis); sonst 0; Anteil offen: 0 mit Hinweis', () => {
    expect(zwischenfrucht(true, true)).toEqual({ zeile:'Genutzte Zwischenfrucht > 60 % Leguminosenanteil', kgN:10 });
    expect(zwischenfrucht(true, false)).toEqual({ zeile:'Ungenutzte Zwischenfrucht > 60 % Leguminosenanteil', kgN:20 });
    expect(zwischenfrucht(true, null)).toMatchObject({ kgN:20, offen:'nutzung' });
    expect(zwischenfrucht(false, null).kgN).toBe(0);
    expect(zwischenfrucht(null, null)).toMatchObject({ kgN:0, offen:'leg' });
  });
});

describe('Düngebedarf der Folgekultur (Aufgabe 3)', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });
  const ohne = async () => { const n = kirchfeld(); return n.bedarf!; };

  it('Leguminosen > 60 %, ungenutzt → −20; genutzt → −10; Nutzung offen → −20 mit Hinweis; ≤ 60 % → 0', async () => {
    const bedarf = await ohne();
    await angaben(true, false);
    expect([kirchfeld().vf, kirchfeld().erlaubt, kirchfeld().zf?.zeile]).toEqual([20, bedarf - 20, 'Ungenutzte Zwischenfrucht > 60 % Leguminosenanteil']);
    await angaben(true, true);
    expect(kirchfeld().vf).toBe(10);
    await angaben(true, null);
    expect([kirchfeld().vf, kirchfeld().zf?.offen]).toEqual([20, 'nutzung']);
    await angaben(false, null);
    expect(kirchfeld().vf).toBe(0);
    expect(zfAngaben('c1')).toEqual({ leg:false, genutzt:null });
  });
  it('Musterhof: Kirchfeld über 60 % Leguminosen, ungenutzt → −20', () => {
    expect([kirchfeld().vf, kirchfeld().zf?.kgN]).toEqual([20, 20]);
  });
  it('ohne Angaben: kein Abzug, Hinweis „Leguminosenanteil angeben“', async () => {
    alle("DELETE FROM setting WHERE key = 'zfVf'");
    await load();
    expect(kirchfeld()).toMatchObject({ vf:0, zf:{ kgN:0, offen:'leg' } });
  });
  it('mit Hauptfrucht-Vorfrucht zusammen: nicht addiert – der größere Abzug (Erbse 20 + genutzte Zwischenfrucht 10 → 20)', async () => {
    alle("UPDATE rotation SET crop_id = 'EB' WHERE field_id = 'f3' AND year = 2026");
    await load();
    await angaben(true, true);
    expect([kirchfeld().vfHaupt, kirchfeld().zf?.kgN, kirchfeld().vf]).toEqual([20, 10, 20]);
  });
  it('Ackerbohne als Vorfrucht → −20', async () => {
    alle("UPDATE rotation SET crop_id = 'AB' WHERE field_id = 'f3' AND year = 2026");
    alle("UPDATE cover SET deleted = 1 WHERE id = 'c1'");
    await load();
    expect([kirchfeld().vfZeile, kirchfeld().vf]).toEqual(['Vorfruchtwirkung Ackerbohne', 20]);
  });
  it('Assistent: Säen einer Zwischenfrucht speichert die Angaben zur Begrünung (für alle gewählten Schläge)', async () => {
    openWizard({ field:'f2' });
    Object.assign(W, { type:'saat', name:'Begrünung anbauen', machine:'m1', tool:'g2', product:'p12', rate:25, at:'2026-11-02T08:00', cover:0 });
    W.fields = ['f2', 'f9'];
    W.zf = { leg:true, genutzt:null };
    await saveWizard();
    const ids = alle("SELECT id FROM cover WHERE field_id IN ('f2', 'f9') AND year = 2026 AND deleted = 0").map(r => r.id);
    expect(ids).toHaveLength(2);
    expect(ids.map(zfAngaben)).toEqual([{ leg:true, genutzt:null }, { leg:true, genutzt:null }]);
  });
});
