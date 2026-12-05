// A7/1: Behälter am Gerät (tool.settings.behaelter, ohne neue Stufe) – Formular und Musterhof (echte Datenbank)
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { data, load, G } from './data.svelte';
import { FORMS } from './forms';

const settings = (id: string) => JSON.parse(String(alle('SELECT settings FROM tool WHERE id = ?', [id])[0].settings ?? 'null'));

describe('Behälter am Gerät', () => {
  beforeEach(async () => { neu(demoStmts()); await load(); });

  it('Musterhof: Spritze 3000 l, Streuer 1500 kg, Güllefass 12 m³, Sämaschine 600 kg; Einzelkorn und Grubber ohne', () => {
    expect(G('g3')!.behaelter).toEqual({ menge:3000, einheit:'l' });
    expect(G('g4')!.behaelter).toEqual({ menge:1500, einheit:'kg' });
    expect(G('g5')!.behaelter).toEqual({ menge:12, einheit:'m³' });
    expect(G('g2')!.behaelter).toEqual({ menge:600, einheit:'kg' });
    expect(G('g10')!.behaelter).toBeNull();
    expect(G('g1')!.behaelter).toBeNull();
  });

  it('Formular: Behälter ändern behält die Einstellung je Kultur; leer löscht nur den Behälter', async () => {
    let d = FORMS.tool.from('g2');
    expect(d).toMatchObject({ beh:600, behE:'kg' });
    d.beh = 800;
    await FORMS.tool.save(d, 'g2'); await load();
    expect(settings('g2')).toEqual({ WW:{ dos:'Särad grob, Getriebe 42', rw:12.5, td:3 }, WG:{ dos:'Särad grob, Getriebe 40', rw:12.5, td:3 }, behaelter:{ menge:800, einheit:'kg' } });
    d = FORMS.tool.from('g2'); d.beh = '';
    await FORMS.tool.save(d, 'g2'); await load();
    expect(settings('g2')).toEqual({ WW:{ dos:'Särad grob, Getriebe 42', rw:12.5, td:3 }, WG:{ dos:'Särad grob, Getriebe 40', rw:12.5, td:3 } });
    expect(G('g2')!.behaelter).toBeNull();
  });

  it('Formular: Feld nur bei Geräten, die Mittel ausbringen; Grubber speichert keinen Behälter', async () => {
    const show = (d: Record<string, unknown>) => FORMS.tool.fields.filter(f => f.k === 'beh').every(f => !f.show || f.show(d));
    expect(show(FORMS.tool.from('g3'))).toBe(true);
    expect(show(FORMS.tool.from('g1'))).toBe(false);
    const d = FORMS.tool.from('g1'); d.beh = 500;   // z. B. vorher Streuer, dann Art geändert
    await FORMS.tool.save(d, 'g1'); await load();
    expect(G('g1')!.behaelter).toBeNull();
  });

  it('neues Gerät mit Behälter; ohne Behälter keine settings', async () => {
    const d = FORMS.tool.blank(); d.n = 'Spritze 18 m (erfunden)'; d.ty = ['psm']; d.beh = 1200; d.behE = 'l';
    const id = await FORMS.tool.save(d, null); await load();
    expect(G(id)!.behaelter).toEqual({ menge:1200, einheit:'l' });
    const e = FORMS.tool.blank(); e.n = 'Egge (erfunden)';
    const id2 = await FORMS.tool.save(e, null); await load();
    expect(alle('SELECT settings FROM tool WHERE id = ?', [id2])[0].settings).toBeNull();
    expect(data.tools.find(t => t.id === id2)!.behaelter).toBeNull();
  });

  it('eine ältere App (Kultur-Einstellung im Assistenten) behält den Behälter: sie schreibt { ...settings, [Kultur] }', () => {
    const alt = G('g2')!.settings;
    const neu = { ...alt, WR:{ dos:'Särad fein', rw:12.5, td:2 } };   // wie wizard.svelte.ts / MaschineDetail
    expect((neu as Record<string, unknown>).behaelter).toEqual({ menge:600, einheit:'kg' });
  });
});
