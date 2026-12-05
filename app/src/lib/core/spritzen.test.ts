import { describe, expect, it } from 'vitest';
import { LIMITS, perHour, rateHour, speed, type Hour } from './spritzen';

const h = (o: Partial<Hour> = {}): Hour => ({ t:'2026-05-10T07:00', temp:15, rh:75, wind:2, gust:4, rain:0, ...o });

describe('Spritzwetter', () => {
  it('ruhiger Morgen ist gut', () => expect(rateHour(h()).level).toBe(0));
  it('4 m/s Wind: nur mit abdriftmindernden Düsen', () => expect(rateHour(h({ wind:4 }))).toEqual({ level:1, why:['Wind 4,0 m/s – nur abdriftmindernd'] }));
  it('6 m/s Wind: nicht spritzen', () => expect(rateHour(h({ wind:6 })).level).toBe(2));
  it('heiß und trocken: nicht spritzen, beide Gründe', () => {
    const r = rateHour(h({ temp:27, rh:35 }));
    expect(r.level).toBe(2); expect(r.why.length).toBe(2);
  });
  it('eigene Grenzen: 4 m/s erst ab 6 gelb', () => expect(rateHour(h({ wind:4 }), [], { ...LIMITS, wind:[6, 8] }).level).toBe(0));
  it('Regen danach: bedingt', () => expect(rateHour(h(), [h({ rain:.8 }), h({ rain:.5 })]).level).toBe(1));
  it('Wind aus u/v und Stundenregen aus Summe', () => {
    expect(speed(3, 4)).toBe(5);
    expect(perHour([0, .4, .4, 1.2])).toEqual([0, .4, 0, expect.closeTo(.8, 6)]);
  });
});
