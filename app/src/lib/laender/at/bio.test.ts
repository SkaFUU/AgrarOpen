import { describe, expect, it } from 'vitest';
import { stand, umstellungJahre, pruefeLeguminosen, standName, LEG_JAHRE } from './bio';

describe('Bio: Umstellung', () => {
  it('Acker und Grünland 2 Jahre, Dauerkulturen 3 Jahre', () => {
    expect(umstellungJahre('acker')).toBe(2);
    expect(umstellungJahre('gruenland')).toBe(2);
    expect(umstellungJahre('dauer')).toBe(3);
  });
  it('Acker: Beginn 1.9.2025 → Jahr 1, Jahr 2, ab 1.9.2027 Bio', () => {
    const s = (tag: string) => stand('umst', '2025-09-01', 'acker', tag);
    expect(s('2025-08-31').stand).toBe('konv');
    expect(s('2025-09-01')).toEqual({ stand:'umst1', bioAb:'2027-09-01' });
    expect(s('2026-08-31').stand).toBe('umst1');
    expect(s('2026-09-01').stand).toBe('umst2');
    expect(s('2027-08-31').stand).toBe('umst2');
    expect(s('2027-09-01').stand).toBe('bio');
  });
  it('Dauerkultur: drei Umstellungsjahre', () => {
    expect(stand('umst', '2025-03-15', 'dauer', '2027-06-01').stand).toBe('umst3');
    expect(stand('umst', '2025-03-15', 'dauer', '2028-03-15')).toEqual({ stand:'bio', bioAb:'2028-03-15' });
  });
  it('konventionell und Bio ohne Umstellung, Umstellung ohne Beginn = Jahr 1', () => {
    expect(stand('konv', null, 'acker', '2026-11-12').stand).toBe('konv');
    expect(stand('bio', null, 'acker', '2026-11-12').stand).toBe('bio');
    expect(stand('umst', null, 'acker', '2026-11-12').stand).toBe('umst1');
    expect(standName('umst2')).toBe('Umstellung 2. Jahr');
  });
});

describe('Bio: Leguminosen in der Fruchtfolge', () => {
  it(`ohne Leguminose in ${LEG_JAHRE} Jahren → Hinweis`, () => {
    expect(pruefeLeguminosen(() => false, 2027)).toMatch(/2023–2027/);
  });
  it('eine Leguminose (Haupt- oder Zwischenfrucht) im Zeitraum reicht', () => {
    expect(pruefeLeguminosen(y => y === 2024, 2027)).toBeNull();
    expect(pruefeLeguminosen(y => y === 2022, 2027)).not.toBeNull();   // vor dem Zeitraum
  });
});
