// Pacht in der App (echte Datenbank, Musterhof): Speichern, „Pacht bis“ am Schlag, Hinweis auf „Heute“, DB unverändert
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load, data, F } from './data.svelte';
import { savePacht, deletePacht, setBezahlt } from './pacht';
import { pachtHinweise, seasons } from './logic';
import { sync } from './sync/sync.svelte';

const vertrag = { verpaechter:'Testverpächter (erfunden)', kontakt:null, grundstuecke:'KG 99999 Gst. 1', flaecheHa:null, beginn:'2020-11-01', ende:'2027-10-31',
  kuendigungMonate:6, zinsArt:'ha' as const, zins:400, faellig:'1. November', notiz:null, fields:['f1'] };

describe('Pacht in der App', () => {
  // Musterhof ohne seine Pacht (die prüft der Test unten getrennt)
  beforeEach(async () => { neu(demoStmts()); alle('DELETE FROM pacht'); alle('DELETE FROM pacht_feld'); alle('DELETE FROM pacht_zahlung'); alle("UPDATE field SET pacht_bis = NULL"); await load(); });
  afterEach(() => { sync.conf = null; });

  it('Speichern setzt „Pacht bis“ am Schlag, Schlag herausnehmen bzw. Vertrag löschen nimmt es wieder weg', async () => {
    const id = await savePacht(vertrag);
    expect(F('f1')?.pachtBis).toBe('2027-10-31');
    await savePacht({ ...vertrag, id, ende:null, fields:['f1', 'f2'] });
    expect([F('f1')?.pachtBis, F('f2')?.pachtBis]).toEqual(['unbefristet', 'unbefristet']);
    await savePacht({ ...vertrag, id, fields:['f2'] });
    expect([F('f1')?.pachtBis ?? null, F('f2')?.pachtBis]).toEqual([null, '2027-10-31']);
    expect(alle("SELECT deleted FROM pacht_feld WHERE pacht_id = ? AND field_id = 'f1'", [id])[0].deleted).toBe(1);   // gelöscht, nicht weg (Abgleich)
    await deletePacht(id);
    expect(F('f2')?.pachtBis ?? null).toBeNull();
    expect(data.pacht).toEqual([]);
  });

  it('Hinweis auf „Heute“: ab Ende − Frist − 1 Monat (6 Monate → ab 31.3.2027), danach „ausblenden?“ – nur für den Betriebsführer', async () => {
    await savePacht(vertrag);
    expect(pachtHinweise('2027-03-30')).toEqual([]);
    const h = pachtHinweise('2027-03-31');
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ warn:true, go:{ view:'setup', field:'pacht' } });
    expect(h[0].html).toContain('läuft am 31.10.2027 aus');
    const nach = pachtHinweise('2027-11-02');
    expect(nach[0].html).toContain('ausgelaufen');
    expect(nach[0].go).toEqual({ view:'setup', field:'schlag' });
    // Mitarbeiter-Gerät: kein Hinweis (es hätte auch keine Pachtdaten)
    sync.conf = { url:'x', code:'', server:'s', name:'', dev:'d', since:0, role:'mitarbeit' };
    expect(pachtHinweise('2027-03-31')).toEqual([]);
  });

  it('„bezahlt“ setzen, ändern, zurücknehmen (auch offline mehrfach hintereinander)', async () => {
    const id = await savePacht(vertrag);
    await setBezahlt(id, 2026, 1000, '2026-11-02');
    await setBezahlt(id, 2026, 1000, '2026-11-05');
    expect(data.pachtZahlung).toEqual([{ pachtId:id, jahr:2026, betrag:1000, bezahltAm:'2026-11-05' }]);
    await setBezahlt(id, 2026, 1000, null);
    expect(data.pachtZahlung).toEqual([]);
  });

  it('Musterhof: drei erfundene Verträge, Erinnerung für Point, „Pacht bis“ an den Schlägen, ein Beleg-Foto am Zukauf', async () => {
    neu(demoStmts()); await load();
    expect(data.pacht.map(p => [p.verpaechter, p.fields])).toEqual([['Berger Franz (erfunden)', ['f5']], ['Gruber Anna (erfunden)', ['f10']], ['Pfarre Musterdorf (erfunden)', ['f6']]]);
    expect([F('f5')?.pachtBis, F('f10')?.pachtBis, F('f6')?.pachtBis]).toEqual(['2027-10-31', '2025-10-31', 'unbefristet']);
    // Pachtacker ist ausgeblendet → kein „ausblenden?“; Point: Frist 12 Monate → ab 30.9.2026
    expect(pachtHinweise('2026-09-29')).toEqual([]);
    expect(pachtHinweise('2026-12-02').map(h => h.html)).toEqual([expect.stringContaining('<b>Berger Franz (erfunden)</b> läuft am 31.10.2027 aus')]);
    expect(data.belege).toEqual({ 'zukauf:z1':1 });
  });

  it('Deckungsbeitrag bleibt gleich – Pacht zählt nicht hinein', async () => {
    const vorher = data.fields.map(f => seasons(f).map(s => s.db));
    await savePacht({ ...vertrag, fields:data.fields.map(f => f.id) });
    expect(data.fields.map(f => seasons(f).map(s => s.db))).toEqual(vorher);
  });
});
