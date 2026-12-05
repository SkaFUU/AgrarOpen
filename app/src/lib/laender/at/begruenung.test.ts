import { describe, it, expect } from 'vitest';
import { zeitraum, pruefeMischung, pruefeArbeit, fristen, antragsfrist } from './begruenung';

describe('Begrünungszeitraum (ÖPUL 2023)', () => {
  it('Variante 4: Anbau bis 31.08., Umbruch ab 15.02. des Folgejahres', () => {
    expect(zeitraum(4, 2026)).toEqual({ sowBy:'2026-08-31', end:'2027-02-15' });
  });
  it('Variante 3 endet im selben Jahr (15.11.)', () => {
    expect(zeitraum(3, 2026)?.end).toBe('2026-11-15');
  });
  it('Variante 1: 70 Tage ab Anbau, nicht vor 15.09. (Beispiel aus dem Merkblatt: 10.08. → 19.10.)', () => {
    expect(zeitraum(1, 2026, '2026-08-10')?.end).toBe('2026-10-19');
    expect(zeitraum(1, 2026, '2026-07-01')?.end).toBe('2026-09-15');
  });
  it('Antragsfrist: Var. 1–3 bis 31.08., 4–7 bis 30.09.', () => {
    expect(antragsfrist(2, 2026)).toBe('2026-08-31');
    expect(antragsfrist(5, 2026)).toBe('2026-09-30');
  });
});

describe('Mischung', () => {
  it('3 Partner aus 2 Familien reichen für 3, 4, 5, 7 – nicht für 1, 2, 6', () => {
    const r = pruefeMischung([{ art:'Phacelia', share:30 }, { art:'Gelbsenf', share:30 }, { art:'Alexandrinerklee', share:40 }]);
    expect(r.ok).toEqual([3, 4, 5, 7]);
    expect(r.why[2]).toMatch(/7/);
  });
  it('Bienenmischung mit 5 insektenblütigen aus 2 Familien → auch Variante 1', () => {
    const r = pruefeMischung(['Phacelia', 'Buchweizen', 'Sonnenblume', 'Alexandrinerklee', 'Ölrettich'].map(a => ({ art:a, share:20 })));
    expect(r.ok).toContain(1);
  });
  it('Variante 6 nur mit den erlaubten winterharten Arten; über 50 % Getreide zählt nie', () => {
    expect(pruefeMischung([{ art:'Grünschnittroggen', share:60 }, { art:'Zottelwicke', share:40 }]).ok).toEqual([]);
    expect(pruefeMischung([{ art:'Grünschnittroggen', share:40 }, { art:'Zottelwicke', share:60 }]).ok).toContain(6);
  });
});

describe('Arbeiten im Begrünungszeitraum', () => {
  const b = { variant:4, year:2026, sown:'2026-08-20' };
  it('Pflanzenschutz, Mineral-N und Bodenbearbeitung werden gewarnt', () => {
    expect(pruefeArbeit(b, { at:'2026-10-01T09:00', type:'psm' })).toHaveLength(1);
    expect(pruefeArbeit(b, { at:'2026-10-01', type:'dueng', mineralN:true })[0]).toMatch(/Stickstoff/);
    expect(pruefeArbeit(b, { at:'2027-01-10', type:'boden' })[0]).toMatch(/15\.02\.2027/);
  });
  it('vor dem Anbau und ab dem Ende passt alles; Wirtschaftsdünger ist erlaubt', () => {
    expect(pruefeArbeit(b, { at:'2026-08-10', type:'psm' })).toEqual([]);
    expect(pruefeArbeit(b, { at:'2027-02-15', type:'boden' })).toEqual([]);
    expect(pruefeArbeit(b, { at:'2026-10-01', type:'dueng', mineralN:false })).toEqual([]);
  });
  it('Fristen: Anbau offen, Antragsfrist, später der früheste Umbruch', () => {
    expect(fristen({ ...b, sown:null, field:'f1' }, '2026-08-01').map(f => f.kind)).toEqual(['anbau', 'antrag']);
    expect(fristen({ ...b, field:'f1' }, '2026-10-01').map(f => f.kind)).toEqual(['umbruch']);
  });
});
