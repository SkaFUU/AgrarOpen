// Farbauswahl (A13): 24 klar unterscheidbare Farben, Abstand in OKLab nachgewiesen
import { describe, expect, it, vi } from 'vitest';
vi.mock('../db/client', async () => (await import('../test/dbmock')).client);
import { PALETTE, farbAbstand, kleinsterAbstand, farbeOk } from './farbe';
import { STATES } from '../laender/at';
import { COLORS } from '../forms';

describe('Palette der Farbauswahl', () => {
  it('24 Farben, alle verschieden, gültig – die Farbauswahl ist genau diese Palette', () => {
    expect(PALETTE).toHaveLength(24);
    expect(new Set(PALETTE).size).toBe(24);
    expect(PALETTE.every(c => farbeOk(c) === c)).toBe(true);
    expect(COLORS).toBe(PALETTE);
  });
  it('je zwei Farben mindestens 9 auseinander (OKLab ×100), auch gegen „Stoppel“ und „nicht gesetzt“', () => {
    const k = kleinsterAbstand([...PALETTE, STATES.ST.color, STATES.NA.color]);
    expect(k.d, `${k.a} – ${k.b}`).toBeGreaterThanOrEqual(9);
  });
  it('Abstand: gleiche Farbe 0, Schwarz–Weiß 100, die alten Gersten-Farben fast gleich', () => {
    expect(farbAbstand('#123456', '#123456')).toBe(0);
    expect(farbAbstand('#000000', '#ffffff')).toBeCloseTo(100, 0);
    expect(farbAbstand('#cdb35e', '#c9b458')).toBeLessThan(2);   // Winterbraugerste / Sommerfuttergerste bis 0.1.26
  });
  it('farbeOk: nur #rrggbb, klein geschrieben', () => {
    expect([farbeOk('#A1B2C3'), farbeOk('#abc'), farbeOk('rot'), farbeOk(null)]).toEqual(['#a1b2c3', null, null, null]);
  });
});
