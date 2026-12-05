import { describe, expect, it } from 'vitest';
import { GERAETE, GERAET_NAME, VORLAGEN } from './geraete';
import { OKL_PAUSCHAL, TYPES } from '../at';
import { AT } from './index';

describe('Gerätetyp-Vorlagen aus den ÖKL-Pauschalrichtwerten', () => {
  it('jeder ÖKL-Eintrag hat eine Vorlage, jede Vorlage einen ÖKL-Eintrag', () => {
    expect(OKL_PAUSCHAL.every(p => GERAET_NAME[p.n])).toBe(true);
    expect(Object.keys(GERAET_NAME).every(n => OKL_PAUSCHAL.some(p => p.n === n))).toBe(true);
    expect(VORLAGEN).toHaveLength(OKL_PAUSCHAL.length);
  });
  it('Preis und Arbeitsart kommen aus dem ÖKL-Eintrag (nicht doppelt gepflegt)', () => {
    for (const v of VORLAGEN) {
      const p = OKL_PAUSCHAL.find(x => x.n === v.richtwert.name)!;
      expect(p).toBeTruthy();
      expect(v.richtwert.eurHa).toBe(p.v);
      expect(v.arten).toEqual([p.t]);
      expect(v.symbol).toBe(TYPES[p.t].i);
    }
  });
  it('Namen und Schlüssel eindeutig, keine erfundenen Arbeitsbreiten', () => {
    expect(new Set(VORLAGEN.map(v => v.id)).size).toBe(VORLAGEN.length);
    expect(new Set(VORLAGEN.map(v => v.name)).size).toBe(VORLAGEN.length);
    expect(VORLAGEN.every(v => v.breiteM == null)).toBe(true);
  });
  it('Grubber: Bodenbearbeitung, 56 €/ha, eigenes Gerät; Mähdrescher Getreide: Ernte, 176 €/ha, Lohn', () => {
    const g = VORLAGEN.find(v => v.name === 'Grubber')!, m = VORLAGEN.find(v => v.name === 'Mähdrescher Getreide')!;
    expect([g.arten, g.richtwert.eurHa, g.lohn, g.symbol]).toEqual([['boden'], 56, false, 'plough']);
    expect([m.arten, m.richtwert.eurHa, m.lohn]).toEqual([['ernte'], 176, true]);
  });
  it('im Länderpaket Österreich eingetragen, mit Quelle', () => {
    expect(AT.geraete).toBe(GERAETE);
    expect(GERAETE.quelle.url).toMatch(/oekl\.at/);
  });
});
