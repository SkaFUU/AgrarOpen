// Stammdaten ändern gilt ab jetzt; frühere Einträge nur ausdrücklich korrigieren (echte Datenbank, Musterhof)
import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu, alle } from './test/dbmock';
import { demoStmts } from './db/seed';
import { data, load } from './data.svelte';
import { FORMS } from './forms';
import { K, betroffen, korrigieren, schonAbgegeben, stammAendern } from './korrektur.svelte';
import { mittelWerte, measureCost } from './logic';
import { werteSql } from './core/werte';
import { abgegeben } from './core/napvbilanz';

const M = (id: string) => data.measures.find(m => m.id === id)!;
const n = (id: string) => mittelWerte(M(id))!.n;

describe('Stammdaten ändern (Aufgabe 5)', () => {
  beforeEach(async () => {
    neu(demoStmts());
    // Rindergülle mit 4,0 kg N je m³; drei Güllegaben (2025, 2026 ×2) mit eingefrorenen Werten
    alle("UPDATE product SET n = 4 WHERE id = 'p4'");
    alle("UPDATE measure SET werte = NULL WHERE product_id = 'p4'");
    for (const [id, at] of [['g25', '2025-04-10T08:00'], ['g26', '2026-06-02T08:00']]) {
      alle("INSERT INTO measure (id, at, type, name, machine_id, tool_id, product_id, rate) VALUES (?, ?, 'dueng', 'Gülle Schleppschuh', 'm1', 'g5', 'p4', 20)", [id, at]);
      alle("INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES (?, 'f2', 'KM', 6.15)", [id]);
    }
    alle(werteSql('1'));
    await load();
  });

  it('N-Gehalt 4,0 → 3,2 im Formular „nur ab heute“: alle Einträge bleiben 4,0; Dialog fragt nach', async () => {
    const d = FORMS.prod.from('p4'); d.N = 3.2;
    await FORMS.prod.save(d, 'p4');
    expect(K.open).toBe(true);
    expect(K.felder).toEqual([{ k:'n', alt:4, neu:3.2 }]);
    expect(betroffen().map(m => m.id).sort()).toEqual(['e3', 'e30', 'e35', 'g25', 'g26']);   // e35: Gülle auf die Begrünung Kirchfeld
    expect([n('e3'), n('e30'), n('e35'), n('g25'), n('g26')]).toEqual([4, 4, 4, 4, 4]);
  });
  it('mit Korrektur zweier Einträge: nur diese zwei ändern sich; 2025 ist schon abgegeben (Warnung), 2026 nicht', async () => {
    const d = FORMS.prod.from('p4'); d.N = 3.2;
    await FORMS.prod.save(d, 'p4');
    expect(schonAbgegeben(M('g25'), '2026-11-13')).toBe(true);
    expect(schonAbgegeben(M('g26'), '2026-11-13')).toBe(false);
    await korrigieren(['g25', 'g26']);
    expect([n('e3'), n('e30'), n('g25'), n('g26')]).toEqual([4, 4, 3.2, 3.2]);
    expect(K.open).toBe(false);
    // die Korrektur geht beim Abgleich mit (Merkliste)
    expect(alle("SELECT pk FROM sync_out WHERE tbl = 'measure' AND pk IN ('g25', 'g26') ORDER BY pk").map(r => r.pk)).toEqual(['g25', 'g26']);
  });
  it('Preis ändern: Kosten früherer Arbeiten bleiben; ohne Korrektur kein Eintrag geändert', async () => {
    const vorher = measureCost(M('e6')).mat;
    await stammAendern('p', 'p2', { price:.99 });
    expect(K.felder).toEqual([{ k:'price', alt:.55, neu:.99 }]);
    expect(measureCost(M('e6')).mat).toBe(vorher);
  });
  it('Frist: Aufzeichnung 2025 ab 1.2.2026 abgegeben', () => {
    expect(abgegeben(2025, '2026-01-31', '01-31')).toBe(false);
    expect(abgegeben(2025, '2026-02-01', '01-31')).toBe(true);
  });
});
