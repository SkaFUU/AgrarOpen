import { describe, expect, it } from 'vitest';
import { cropMatches, summary, toUnit, type RegData } from './register';

describe('Register', () => {
  it('Kultur über EPPO-Code', () => expect(cropMatches('WW', 'getr', true, 'Winterweichweizen (TRZAW)')).toBe(true));
  it('Sommerform passt nicht zu Winterweizen', () => expect(cropMatches('WW', 'getr', true, 'Sommerweichweizen (TRZAS)')).toBe(false));
  it('Sammelbegriff Wintergetreide', () => expect(cropMatches('WG', 'getr', true, 'Wintergetreide (1CEWG)')).toBe(true));
  it('Wintergetreide nicht für Sommergerste', () => expect(cropMatches('SG', 'getr', false, 'Wintergetreide (1CEWG)')).toBe(false));
  it('Mengen umrechnen', () => {
    expect(toUnit(500, 'ml/ha')).toEqual({ v:.5, u:'l' });
    expect(toUnit(20, 'g/ha')).toEqual({ v:.02, u:'kg' });
    expect(toUnit(null, 'l/ha')).toBeNull();
  });
  it('Wartezeit und Gewässerabstand zusammenfassen', () => {
    const r = { ind:[{ active:true, phi:['35'] }, { active:true, phi:['35'] }],
      buffers:[{ text:'', zones:[{ m:20, drift:'50 %' }, { m:10, drift:'75 %' }] }, { text:'', zones:[{ m:20, drift:'75 %' }, { m:5, drift:'90 %' }] }] } as unknown as RegData;
    expect(summary(r)).toEqual({ waiting:'35 Tage', conditions:'Gewässerabstand 20 m (50 %) / 20 m (75 %) / 5 m (90 %)' });
  });
});
