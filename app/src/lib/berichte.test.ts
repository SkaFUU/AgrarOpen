// Berichte nach Jahr: ein später ausgeblendeter Schlag bleibt in der Mappe früherer Jahre (echte Datenbank, Musterhof)
import { describe, expect, it, vi, beforeAll } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load, visibleFields } from './data.svelte';
import { schlaegeJahr, napvJahr, oepulSchlaege, ffHeute, seasons } from './logic';

describe('Berichte nach Jahr (Aufgabe 6)', () => {
  // Musterhof: „Pachtacker (bis 2025)“ (f10, 2,10 ha) – Soja 2025 gesät und geerntet, danach ausgeblendet
  beforeAll(async () => { neu(demoStmts()); await load(); });

  it('Kontrollmappe 2025 enthält ihn (Fläche, NAPV-Bilanz, Förderprüfung, Kosten je Erntejahr)', () => {
    const ids = schlaegeJahr(2025).map(f => f.id);
    expect(ids).toContain('f10');
    const ln = schlaegeJahr(2025).reduce((s, f) => s + f.ha, 0);
    expect(napvJahr(2025).ln).toBeCloseTo(ln, 6);
    expect(ln - schlaegeJahr(2025).filter(f => !f.hidden).reduce((s, f) => s + f.ha, 0)).toBeCloseTo(2.1, 6);
    expect(oepulSchlaege(schlaegeJahr(2025)).map(s => s.id)).toContain('f10');
    expect(seasons(schlaegeJahr(2025).find(f => f.id === 'f10')!).map(s => [s.y, s.c, s.yld])).toEqual([[2025, 'SO', 3.1]]);
  });
  it('Mappe 2026, Heute und Karte (sichtbare Schläge) nicht', () => {
    expect(schlaegeJahr(2026).map(f => f.id)).not.toContain('f10');
    expect(visibleFields().map(f => f.id)).not.toContain('f10');
    expect(ffHeute().map(x => x.f.id)).not.toContain('f10');
    expect(oepulSchlaege().map(s => s.id)).not.toContain('f10');
  });
});
