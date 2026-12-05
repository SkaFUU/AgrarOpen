import { describe, it, expect } from 'vitest';
import { monateImJahr, jahresbetrag, betragImJahr, abrechnung, feldPacht, pachtBis, erinnerung, plusMonate, flaechenHinweis, type Pacht } from './pacht';

const HA: Record<string, number> = { f1:2.5, f2:1.5, f3:4 };
const haOf = (id: string) => HA[id] ?? 0;
const P = (x: Partial<Pacht>): Pacht => ({ id:'p', verpaechter:'Gruber Anna', kontakt:null, grundstuecke:null, flaecheHa:null, beginn:null, ende:null,
  kuendigungMonate:null, zinsArt:'ha', zins:400, faellig:null, notiz:null, fields:['f1'], ...x });

describe('Pacht: anteilig nach Monaten (Beginn- und Endmonat zählen voll)', () => {
  it('Monate im Jahr', () => {
    expect(monateImJahr(P({}), 2026)).toBe(12);                                       // unbefristet, ohne Beginn
    expect(monateImJahr(P({ beginn:'2026-11-01' }), 2026)).toBe(2);                   // Nov + Dez
    expect(monateImJahr(P({ beginn:'2026-11-15' }), 2026)).toBe(2);                   // Beginnmonat zählt voll
    expect(monateImJahr(P({ ende:'2025-10-31' }), 2025)).toBe(10);                    // Jän–Okt
    expect(monateImJahr(P({ ende:'2025-10-31' }), 2026)).toBe(0);
    expect(monateImJahr(P({ beginn:'2027-01-01' }), 2026)).toBe(0);
    expect(monateImJahr(P({ beginn:'2026-03-01', ende:'2026-08-31' }), 2026)).toBe(6);
  });
  it('Jahresbetrag: € je ha × Vertragsfläche (sonst Schläge) oder pauschal; im Jahr anteilig', () => {
    expect(jahresbetrag(P({ fields:['f1', 'f2'] }), haOf)).toBe(1600);                // 400 × 4 ha
    expect(jahresbetrag(P({ flaecheHa:4.2, fields:['f1', 'f2'] }), haOf)).toBe(1680);  // nach Vertrag
    expect(jahresbetrag(P({ zinsArt:'pauschal', zins:900 }), haOf)).toBe(900);
    expect(betragImJahr(P({ zins:450, beginn:'2026-11-01' }), 2026, haOf)).toBe(187.5); // 450 × 2,5 × 2/12
  });
});

describe('Pachtabrechnung je Verpächter', () => {
  it('Verträge des Jahres gruppiert, Summe, bezahlt', () => {
    const ps = [P({ id:'a', fields:['f1'] }), P({ id:'b', verpaechter:'Berger Franz', zinsArt:'pauschal', zins:600, fields:['f3'] }),
      P({ id:'c', fields:['f2'], ende:'2026-06-30' }), P({ id:'d', fields:['f2'], beginn:'2027-01-01' })];
    const a = abrechnung(ps, 2026, haOf, [{ pachtId:'b', jahr:2026, betrag:600, bezahltAm:'2026-11-02' }]);
    expect(a.gruppen.map(g => [g.verpaechter, g.vertraege.map(v => v.p.id), g.summe])).toEqual([['Berger Franz', ['b'], 600], ['Gruber Anna', ['a', 'c'], 1300]]);
    expect(a.summe).toBe(1900);   // 1000 + 300 (6 Monate von 600) + 600
    expect(a.gruppen[0].vertraege[0].zahlung?.bezahltAm).toBe('2026-11-02');
  });
});

describe('Pacht je Schlag (Fixkosten, nicht im DB)', () => {
  it('nach Schlagfläche verteilt; Betrag nach Vertrag mit Hinweis bei abweichender Fläche', () => {
    const p = P({ fields:['f1', 'f2'], flaecheHa:4.2 });   // 1680 €, Schläge 4 ha
    expect(feldPacht('f1', 2026, [p], haOf).eur).toBe(1050);   // 1680 × 2,5/4
    expect(feldPacht('f2', 2026, [p], haOf).eur).toBe(630);
    expect(feldPacht('f1', 2026, [p], haOf).hinweise).toEqual(['Vertragsfläche 4,20 ha, Schläge 4,00 ha']);
    expect(flaechenHinweis(P({ flaecheHa:2.5 }), haOf)).toBeNull();
    expect(feldPacht('f3', 2026, [p], haOf).eur).toBe(0);
  });
  it('„Pacht bis“ am Schlag: spätestes Ende, unbefristet, keine', () => {
    expect(pachtBis('f1', [P({ ende:'2027-10-31' }), P({ id:'x', ende:'2029-10-31' })])).toBe('2029-10-31');
    expect(pachtBis('f1', [P({ ende:'2027-10-31' }), P({ id:'x' })])).toBe('unbefristet');
    expect(pachtBis('f3', [P({})])).toBeNull();
  });
});

describe('Erinnerung vor dem Ablauf (mit festem Datum)', () => {
  it('Monate rechnen mit Monatsende', () => {
    expect(plusMonate('2027-10-31', -1)).toBe('2027-09-30');
    expect(plusMonate('2027-03-31', -1)).toBe('2027-02-28');
    expect(plusMonate('2027-01-15', -3)).toBe('2026-10-15');
  });
  it('mit Kündigungsfrist 6 Monate: ab Ende − 7 Monate', () => {
    const p = P({ ende:'2027-10-31', kuendigungMonate:6 });
    expect(erinnerung(p, '2027-03-30')).toBeNull();
    expect(erinnerung(p, '2027-03-31')).toEqual({ art:'laeuftAus', ab:'2027-03-31' });
    expect(erinnerung(p, '2027-10-31')?.art).toBe('laeuftAus');
    expect(erinnerung(p, '2027-11-01')?.art).toBe('abgelaufen');
  });
  it('ohne Frist: 3 Monate vorher; Frist 0: 1 Monat vorher; unbefristet: nie', () => {
    expect(erinnerung(P({ ende:'2027-10-31' }), '2027-07-30')).toBeNull();
    expect(erinnerung(P({ ende:'2027-10-31' }), '2027-07-31')?.art).toBe('laeuftAus');
    expect(erinnerung(P({ ende:'2027-10-31', kuendigungMonate:0 }), '2027-09-29')).toBeNull();
    expect(erinnerung(P({ ende:'2027-10-31', kuendigungMonate:0 }), '2027-09-30')?.art).toBe('laeuftAus');
    expect(erinnerung(P({}), '2099-01-01')).toBeNull();
  });
});
