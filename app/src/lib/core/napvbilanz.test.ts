import { describe, expect, it } from 'vitest';
import { napvBilanz, fristOffen, schlaegeImJahr, type NFeld, type NGabe } from './napvbilanz';
import { befreit } from '../laender/at/napv';

// zwei Schläge zum Nachrechnen: Hausacker 4,82 ha Weizen, Lange Lüss 6,15 ha Mais
const F: NFeld[] = [
  { id:'f1', name:'Hausacker', ha:4.82, gruen:false, gemuese:false, kultur:'Winterweizen', bedarfHa:125, ueberMittel:true, ernteT:37.6 },
  { id:'f2', name:'Lange Lüss', ha:6.15, gruen:false, gemuese:false, kultur:'Körnermais', bedarfHa:155, ueberMittel:false, ernteT:null },
  { id:'f6', name:'Hofwiese', ha:1.8, gruen:true, gemuese:false, kultur:'Grünland', bedarfHa:null, ueberMittel:true, ernteT:null },
];
const G: NGabe[] = [
  { feld:'f1', ha:4.82, nHa:54, wirksamHa:54, art:'min' },          // 200 kg NAC 27 %
  { feld:'f1', ha:4.82, nHa:55.2, wirksamHa:55.2, art:'min' },      // 120 kg Harnstoff 46 %
  { feld:'f2', ha:6.15, nHa:87.5, wirksamHa:61.25, art:'wd' },      // 25 m³ Gülle 3,5 kg N, 70 % anrechenbar
];

describe('Fläche je Jahr: Schläge, die im Jahr bewirtschaftet wurden', () => {
  // Pachtacker 2025 bewirtschaftet (Fruchtfolge), 2026 zurückgegeben und ausgeblendet; Neuer Acker erst ab 2026
  const S = [
    { id:'f1', hidden:false, rot:{ 2025:'WW', 2026:'KM' }, ha:10 },
    { id:'fp', hidden:true, rot:{ 2025:'WG' } as Record<number, string>, ha:8 },
    { id:'fn', hidden:false, rot:{ 2026:'SM' } as Record<number, string>, ha:4 },
    { id:'fa', hidden:true, rot:{} as Record<number, string>, ha:3 },      // nur eine Arbeit 2025
  ];
  const A = [{ at:'2025-09-20T08:00', fields:[{ fieldId:'fa' }] }];
  const ids = (y: number) => schlaegeImJahr(S, A, y, 2026).map(f => f.id);
  it('ausgeblendeter Schlag zählt 2025 mit (Eintrag), 2026 nicht', () => {
    expect(ids(2025)).toEqual(['f1', 'fp', 'fa']);
    expect(ids(2026)).toEqual(['f1', 'fn']);
  });
  it('sichtbarer Schlag ohne Eintrag zählt ab dem laufenden Jahr, nicht rückwirkend', () => {
    const ohne = [{ id:'fx', hidden:false, rot:{} as Record<number, string>, ha:2 }];
    expect(schlaegeImJahr(ohne, [], 2026, 2026)).toHaveLength(1);
    expect(schlaegeImJahr(ohne, [], 2027, 2026)).toHaveLength(1);
    expect(schlaegeImJahr(ohne, [], 2025, 2026)).toHaveLength(0);
  });
  it('LN, gedüngte LN, Befreiung und 170 kg je Jahr: 2025 21 ha (aufzeichnungspflichtig), 2026 14 ha (befreit bis 15 ha)', () => {
    const nf = (y: number): NFeld[] => schlaegeImJahr(S, A, y, 2026).map(f => ({ id:f.id, name:f.id, ha:f.ha, gruen:false, gemuese:false, kultur:'x', bedarfHa:null, ueberMittel:false, ernteT:null }));
    const g25: NGabe[] = [{ feld:'fp', ha:8, nHa:100, wirksamHa:70, art:'wd' }];
    const b25 = napvBilanz(nf(2025), g25, null, befreit), b26 = napvBilanz(nf(2026), [], null, befreit);
    expect([b25.ln, b25.lnGeduengt]).toEqual([21, 8]);
    expect(b25.befreit).toBeNull();
    expect(b26.ln).toBe(14);
    expect(b26.befreit).not.toBeNull();
    // 170 kg (§ 7): 800 kg N Wirtschaftsdünger 2025 auf 21 ha = 38,1 kg/ha (mit „heute sichtbar“ wären es 800 / 14 = 57,1)
    expect(Math.round(b25.wd.uebernahme / b25.ln * 10) / 10).toBe(38.1);
  });
});

describe('NAPV § 8: Jahresbilanz', () => {
  const b = napvBilanz(F, G, null, befreit);
  it('Flächen: LN gesamt und mit N gedüngt', () => {
    expect(b.ln).toBe(12.77);
    expect(b.lnGeduengt).toBe(10.97);
  });
  it('ausgebrachte N-Menge (Handrechnung): mineralisch 4,82 × (54 + 55,2) = 526,344 kg, Gülle 6,15 × 87,5 = 538,125 kg, zusammen 1 064,469', () => {
    expect(b.ausgebracht).toEqual({ wd:538.1, org:0, min:526.3, gesamt:1064.5 });
    expect(b.jahreswirksam).toBe(r(526.344 + 6.15 * 61.25));
  });
  it('ohne Tierhaltung: Anfall 0, Abgabe 0, Übernahme = ausgebrachter Wirtschaftsdünger', () => {
    expect(b.wd).toEqual({ anfall:0, abgabe:0, uebernahme:538.1, ausgebracht:538.1 });
  });
  it('Schnittstelle für die Tierhaltung wird übernommen', () => {
    expect(napvBilanz(F, G, { anfall:900, abgabe:400, uebernahme:0, ausgebracht:500 }, befreit).wd).toEqual({ anfall:900, abgabe:400, uebernahme:0, ausgebracht:500 });
  });
  it('N-Bedarf je Kultur mit Fläche, Grünland ohne Richtwert nicht in der Summe, aber als „ohne Wert“ ausgewiesen', () => {
    expect(b.bedarf).toEqual([{ kultur:'Körnermais', ha:6.15, kg:953 }, { kultur:'Winterweizen', ha:4.82, kg:603 }]);
    expect(b.bedarfSumme).toBe(1556);
    expect(b.ohneWert).toEqual([{ kultur:'Grünland', ha:1.8 }]);
    // Fläche geht nicht verloren: mit und ohne Richtwert zusammen = LN
    expect([...b.bedarf, ...b.ohneWert].reduce((s, x) => s + x.ha, 0)).toBeCloseTo(b.ln, 2);
  });
  it('Ernte nur für über mittlerer Ertragslage gedüngte Acker-Schläge', () => {
    expect(b.ernte).toEqual([{ feld:'Hausacker', kultur:'Winterweizen', ha:4.82, t:37.6 }]);
  });
  it('Plan und Ist: hoch 2 ohne Erntemenge → Beleg fehlt; mit Ernte und Beleg nicht; Ernte unter dem Plan-Bereich nur Info', () => {
    const p = (stufe: string, bereich: string, von: number | null) => ({ stufe, bereich, von });
    const fs: NFeld[] = [
      { ...F[0], plan:p('hoch 2', '7,5–9 t', 7.5), ueberMittel:true, ernteT:null, tHa:null, beleg:false },
      { ...F[1], plan:p('hoch 1', '10,5–12 t', 10.5), ueberMittel:true, ernteT:61.5, tHa:10, beleg:true },
      { ...F[2], plan:null },   // Grünland: keine Zeile
    ];
    const e = napvBilanz(fs, [], null, befreit).ertrag;
    expect(e.map(x => [x.feld, x.plan, x.belegFehlt, x.unterPlan])).toEqual([['Hausacker', 'hoch 2', true, false], ['Lange Lüss', 'hoch 1', false, true]]);
    // Ernte eingetragen, aber ohne Beleg → fehlt weiter
    expect(napvBilanz([{ ...fs[0], ernteT:40, tHa:8.3 }], [], null, befreit).ertrag[0].belegFehlt).toBe(true);
    expect(napvBilanz([{ ...fs[0], ernteT:40, tHa:8.3, beleg:true }], [], null, befreit).ertrag[0].belegFehlt).toBe(false);
  });
  it('12,77 ha → nicht aufzeichnungspflichtig; über 15 ha → pflichtig', () => {
    expect(b.befreit).toMatch(/höchstens 15 ha/);
    expect(napvBilanz([...F, { ...F[1], id:'f9', ha:5 }], G, null, befreit).befreit).toBeNull();
  });
});
describe('Frist 31. Jänner', () => {
  it('im Jänner das Vorjahr, ab Februar nichts', () => {
    expect(fristOffen('2027-01-01', '01-31')).toBe(2026);
    expect(fristOffen('2027-01-31', '01-31')).toBe(2026);
    expect(fristOffen('2027-02-01', '01-31')).toBeNull();
    expect(fristOffen('2026-12-31', '01-31')).toBeNull();
  });
});
const r = (v: number) => Math.round(v * 10) / 10;
