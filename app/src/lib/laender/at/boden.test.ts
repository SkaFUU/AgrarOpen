import { describe, it, expect } from 'vitest';
import { stufeP, stufeK, stufeMg, stufeHumus, phZiel, phText, schwereAusTon, pkEmpfehlung, faktorP, faktorK } from './boden';

describe('Gehaltsklassen (Richtlinien sachgerechte Düngung, 8. Aufl.)', () => {
  it('Phosphor Tabelle 14 (Grenzen)', () => {
    expect([25, 26, 46, 47, 111, 112, 174, 175].map(v => stufeP(v))).toEqual(['A', 'B', 'B', 'C', 'C', 'D', 'D', 'E']);
    expect(stufeP(70, true)).toBe('D');   // Grünland: C nur bis 68
  });
  it('Kalium Tabelle 16 nach Bodenschwere', () => {
    expect(stufeK(87, 'leicht')).toBe('B');
    expect(stufeK(88, 'leicht')).toBe('C');
    expect(stufeK(112, 'mittel')).toBe('B');
    expect(stufeK(246, 'schwer')).toBe('D');
    expect(stufeK(375, 'schwer')).toBe('E');
  });
  it('Magnesium Tabelle 17, leichte Böden ohne A', () => {
    expect(stufeMg(20, 'leicht')).toBe('B');
    expect(stufeMg(29, 'mittel')).toBe('A');
    expect(stufeMg(136, 'schwer')).toBe('D');
  });
  it('Humus, pH, Bodenschwere', () => {
    expect(stufeHumus(1.9)).toBe('A'); expect(stufeHumus(3)).toBe('C'); expect(stufeHumus(5)).toBe('E');
    expect(phZiel('schwer')).toBe(6.5); expect(phZiel('leicht', 'tolerant')).toBe(5);
    expect(phText(6.8)).toBe('neutral');
    expect([14, 15, 25, 26].map(schwereAusTon)).toEqual(['leicht', 'mittel', 'mittel', 'schwer']);
  });
});

describe('P/K-Empfehlung (Tabellen 42–44)', () => {
  it('Weizen bei C: Richtwert 55/80', () => {
    expect(pkEmpfehlung({ p:60, k:150, schwere:'mittel' }, 'WW', 'getr')).toEqual({
      p:{ kg:55, why:'Gehaltsklasse C: Richtwert', st:'C' }, k:{ kg:80, why:'Gehaltsklasse C: Richtwert', st:'C' } });
  });
  it('Mais bei A × 1,5, bei E nichts', () => {
    const r = pkEmpfehlung({ p:20, k:400, schwere:'schwer' }, 'KM', 'mais')!;
    expect(r.p!.kg).toBe(128); expect(r.k!.kg).toBe(0);
  });
  it('C2: obere Hälfte weniger (P halb, K Getreide halb, übrige ¾)', () => {
    expect(faktorP(95, 'WW', 'getr').f).toBe(.5);
    expect(faktorK(150, 'leicht', 'WW', 'getr').f).toBe(.5);
    expect(faktorK(150, 'leicht', 'ZR', 'hack').f).toBe(.75);
  });
  it('D: Rübe mit wenig wasserlöslichem P und > 15 % Ton halb, sonst 0', () => {
    expect(faktorP(120, 'ZR', 'hack', { ton:22, pw:5 }).f).toBe(.5);
    expect(faktorP(120, 'ZR', 'hack', { ton:22, pw:10 }).f).toBe(0);
    expect(faktorP(120, 'WW', 'getr', { ton:22, pw:5 }).f).toBe(0);
  });
  it('Ertragserwartung hoch +15 % bei C, K/Mg über 5 −10 %', () => {
    const r = pkEmpfehlung({ p:60, k:150, mg:20, schwere:'mittel' }, 'WW', 'getr', 2)!;
    expect(r.p!.kg).toBe(63);   // 55 × 1,15
    expect(r.k!.kg).toBe(84);   // 80 × (1 + 0,15 − 0,10)
  });
  it('Kultur ohne Richtwert → null', () => {
    expect(pkEmpfehlung({ p:60 }, 'GL', 'gl')).toBeNull();
  });
});
