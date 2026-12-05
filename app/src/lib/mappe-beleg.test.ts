// Kontrollmappe, NAPV-Ernte-Tabelle: Spalte „Beleg“ mit Nummer und Zahl der Anhänge (wie beim Zukauf), nicht nur „ja“
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load } from './data.svelte';
import { napvJahr } from './logic';

const anhang = (id: string, ref: string) => alle(`INSERT INTO beleg_datei (id, tbl, ref_id, name, mime, data, at, updated)
  VALUES ('${id}', 'measure', '${ref}', 'w.jpg', 'image/jpeg', x'ffd8', '2026-08-01T10:00', '2026-12-03T10:00:00.000Z')`);

describe('Mappe: Ernte-Beleg mit Anhängen', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });

  it('Nummer und Zahl der Anhänge; ohne Anhang nur die Nummer', async () => {
    const vorher = napvJahr(2026).ertrag.find(x => x.beleg)!;
    expect(vorher.belegText).toBe('Wiegeschein LH 2026-0311');
    const m = alle("SELECT id FROM measure WHERE beleg = 'Wiegeschein LH 2026-0311'")[0].id as string;
    anhang('w1', m); anhang('w2', m); await load();
    expect(napvJahr(2026).ertrag.find(x => x.feld === vorher.feld)!.belegText).toBe('Wiegeschein LH 2026-0311 (2 Anhänge)');
  });

  it('nur ein angehängter Wiegeschein (ohne Nummer) zählt als Beleg – der Hinweis „Beleg fehlt“ fällt weg', async () => {
    const offen = napvJahr(2026).ertrag.find(x => x.belegFehlt && x.feld === 'Hausacker')!;
    expect(offen).toBeTruthy();
    const m = alle("SELECT m.id FROM measure m JOIN measure_field f ON f.measure_id = m.id WHERE m.type = 'ernte' AND f.field_id = 'f1' AND m.at LIKE '2026%' AND m.yield IS NOT NULL")[0].id as string;
    anhang('w3', m); await load();
    const z = napvJahr(2026).ertrag.find(x => x.feld === 'Hausacker')!;
    expect([z.beleg, z.belegText, z.belegFehlt]).toEqual([true, '1 Anhang', false]);
  });
});
