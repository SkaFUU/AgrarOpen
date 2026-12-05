// Eigene Kultur einer NAPV-Zeile zuordnen und mit der Katalog-Kultur zusammenführen (echte Datenbank, Musterhof)
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load, F } from './data.svelte';
import { setCropCfg, zusammenfuehren } from './actions';
import { nStatus, ohneZuordnung, katalogGleich, zuordnungVorschlag, zusammenfuehrenUmfang } from './logic';
import { FORMS } from './forms';

/** Musterhof: eigene Kultur „Winterhartweizen (Durum)“ wie aus dem eAMA-Import (Hinterfeld 2024 mit Ernte e31);
 *  dazu hier Kirchfeld 2027 mittel mit dieser Kultur, gesät (e15) und „Kultur jetzt“ */
async function eigeneDurum() {
  neu(demoStmts());
  alle("UPDATE rotation SET crop_id = 'Xdur', yield_level = 1, ertragslage = 1 WHERE field_id = 'f3' AND year = 2027");
  alle("UPDATE measure_field SET crop_id = 'Xdur' WHERE measure_id = 'e15'");
  alle("UPDATE field SET cur_crop = 'Xdur' WHERE id = 'f3'");
  await load();
}

describe('Musterhof Hinterfeld: Winterhartweizen 2027 nach Ackerbohne', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });
  it('Ertragslage mittel → Durum-Weizen 145 kg N, Vorfrucht Ackerbohne −20 → 125', () => {
    const n = nStatus(F('f11')!, 2027);
    expect([n.c, n.zeile, n.bedarf, n.vfZeile, n.vf, n.erlaubt]).toEqual(['WDU', 'Durum-Weizen', 145, 'Vorfruchtwirkung Ackerbohne', 20, 125]);
  });
  it('eigene Kultur „Winterhartweizen (Durum)“ aus dem Import: nicht zugeordnet, Vorschlag Durum-Weizen, Katalog-Kultur zum Zusammenführen', () => {
    expect([ohneZuordnung('Xdur'), zuordnungVorschlag('Xdur'), katalogGleich('Xdur')]).toEqual([true, 'durum', 'WDU']);
  });
});

describe('Eigene Kultur → NAPV-Zeile (Aufgabe 2)', () => {
  beforeEach(eigeneDurum);

  it('ohne Zuordnung: kein Wert, Hinweis; Vorschlag nach dem Namen (nicht gesetzt)', () => {
    expect(nStatus(F('f3')!, 2027)).toMatchObject({ c:'Xdur', none:true });
    expect(ohneZuordnung('Xdur')).toBe(true);
    expect(zuordnungVorschlag('Xdur')).toBe('durum');
    expect(alle("SELECT cfg FROM crop WHERE id = 'Xdur'")[0].cfg).toBeNull();
  });
  it('nach der Zuordnung „Durum-Weizen“: mittel 145 kg N mit Zeilenname', async () => {
    await setCropCfg('Xdur', { napv:'durum' });
    const n = nStatus(F('f3')!, 2027);
    expect([n.zeile, n.bedarf, ohneZuordnung('Xdur')]).toEqual(['Durum-Weizen', 145, false]);
  });
  it('Formular: Zuordnung wird in crop.cfg gespeichert (Saat-Vorgaben bleiben), leer = nicht festgelegt', async () => {
    await setCropCfg('Xdur', { k:350 });
    const d = FORMS.crop.from('Xdur'); expect(d.napv).toBe('');
    d.napv = 'durum'; await FORMS.crop.save(d, 'Xdur');
    expect(JSON.parse(alle("SELECT cfg FROM crop WHERE id = 'Xdur'")[0].cfg)).toMatchObject({ k:350, napv:'durum' });
    d.napv = ''; await FORMS.crop.save(d, 'Xdur');
    expect(JSON.parse(alle("SELECT cfg FROM crop WHERE id = 'Xdur'")[0].cfg).napv).toBeUndefined();
  });
  it('Zusammenführen mit Winterhartweizen (Durum): Fruchtfolge, Arbeiten, Kultur jetzt → WDU; eingefrorene Werte unverändert; eigene ausgeblendet', async () => {
    expect(katalogGleich('Xdur')).toBe('WDU');
    expect(zusammenfuehrenUmfang('Xdur')).toEqual({ rot:2, arbeiten:2, jetzt:1, saatgut:0 });
    const werte = alle("SELECT werte FROM measure WHERE id = 'e15'")[0].werte;
    alle('DELETE FROM sync_out');
    await zusammenfuehren('Xdur', 'WDU');
    expect(alle("SELECT crop_id FROM rotation WHERE field_id = 'f3' AND year = 2027")[0].crop_id).toBe('WDU');
    expect(alle("SELECT crop_id FROM measure_field WHERE measure_id = 'e15'")[0].crop_id).toBe('WDU');
    expect(alle("SELECT cur_crop FROM field WHERE id = 'f3'")[0].cur_crop).toBe('WDU');
    expect(alle("SELECT werte FROM measure WHERE id = 'e15'")[0].werte).toBe(werte);
    expect(alle("SELECT id, active FROM crop WHERE id IN ('Xdur', 'WDU') ORDER BY id")).toEqual([{ id:'WDU', active:1 }, { id:'Xdur', active:0 }]);
    expect(nStatus(F('f3')!, 2027)).toMatchObject({ c:'WDU', zeile:'Durum-Weizen', bedarf:145 });
    // geht an den Hof-Server: die Arbeit (mit den neuen Schlag-Kulturen), Fruchtfolge, Schlag, Kulturen
    expect(alle("SELECT crop_id FROM rotation WHERE field_id = 'f11' AND year = 2024")[0].crop_id).toBe('WDU');
    expect(alle("SELECT tbl || ':' || pk k FROM sync_out ORDER BY k").map(r => r.k))
      .toEqual(['crop:WDU', 'crop:Xdur', 'field:f3', 'measure:e15', 'measure:e31', 'rotation:f11|2024', 'rotation:f3|2027']);
  });
});
