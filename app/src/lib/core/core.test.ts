// Automatische Tests für den Rechenkern: `npm test`
// Die Sollwerte stammen aus dem Prototyp (dort per Bildschirmfoto nachgeprüft).
import { describe, expect, it } from 'vitest';
import { abdrehMenge, keimfaehigkeit, seedCalc, tkgAusProben } from './saat';
import { erntejahr, mengeFuer, nPlan, planungsjahr } from './duengung';
import { breakEven, mcost, arbeitsKosten, fromOkl, dieselLh, ausVorlage, geraetStart, flaechenleistung, traktorBehalten, kostensatzFehlt } from './maschinen';
import { fruchtfolgeWarnungen, fruchtfolgeHinweise, ffFuerHeute, ffKey } from './fruchtfolge';
import { CROPS, PAUSE } from '../laender/at';

const crops = Object.fromEntries(Object.entries(CROPS).map(([k, c]) => [k, { name:c.name, grp:c.grp }]));

describe('Saatstärke', () => {
  it('Winterweizen 350 Körner/m², TKG 46,2 g, 96 % → 168 kg/ha', () => {
    expect(Math.round(seedCalc({ k:350, tkg:46.2, kf:96 }).kgha)).toBe(168);
  });
  it('Körnermais 8,5 Körner/m² → 1,70 Einheiten/ha, Ablage alle 15,7 cm bei 75 cm', () => {
    const r = seedCalc({ k:8.5, tkg:330, kf:95, rw:75 }, 50000);
    expect(r.ein).toBeCloseTo(1.7, 5);
    expect(r.abst).toBeCloseTo(15.69, 2);
    expect(r.kha).toBe(85000);
  });
  it('Abdrehprobe auf 1/40 ha bei 168 kg/ha → 4,20 kg', () => {
    expect(abdrehMenge(168, .025)).toBeCloseTo(4.2, 5);
  });
  it('TKG aus 3 Proben à 100 Körner (4,9 / 5,1 / 5,0 g) → 50,0 g, 4 % Abweichung', () => {
    const r = tkgAusProben([4.9, 5.1, 5.0, 0], 100)!;
    expect(r.tkg).toBeCloseTo(50, 5);
    expect(r.proben).toBe(3);
    expect(r.abweichung).toBeCloseTo(4, 5);
  });
  it('Keimprobe 93 von 100 → 93 %, Unsinn → null', () => {
    expect(keimfaehigkeit(100, 93)).toBe(93);
    expect(keimfaehigkeit(100, 120)).toBeNull();
  });
});

describe('Stickstoff', () => {
  it('Kirchfeld: Bedarf 140, Vorfrucht Raps −10 → 130 offen → 2 × 240 kg NAC', () => {
    const r = nPlan({ bedarf:140, vorfruchtAbschlag:10, gaben:[], organischAnrechenbar:.7 });
    expect(r.erlaubt).toBe(130);
    expect(r.offen).toBe(130);
    expect(mengeFuer(r.offen, .27, 'kg', false, .7)).toBe(480);
    expect(mengeFuer(r.offen / 2, .27, 'kg', false, .7)).toBe(240);
  });
  it('Gülle 25 m³ × 3,5 kg N × 70 % = 61,25 kg organisch, NAC dazu mineralisch', () => {
    const r = nPlan({ bedarf:165, vorfruchtAbschlag:0, organischAnrechenbar:.7,
      gaben:[{ nJeEinheit:3.5, menge:25, organisch:true }, { nJeEinheit:.27, menge:200, organisch:false }] });
    expect(r.organisch).toBeCloseTo(61.25, 5);
    expect(r.mineralisch).toBeCloseTo(54, 5);
    expect(r.offen).toBeCloseTo(49.75, 5);
  });
  it('Zu viel gedüngt → offen 0, Überschuss angezeigt', () => {
    const r = nPlan({ bedarf:100, vorfruchtAbschlag:0, organischAnrechenbar:.7, gaben:[{ nJeEinheit:.46, menge:300, organisch:false }] });
    expect(r.offen).toBe(0);
    expect(r.ueber).toBeCloseTo(38, 5);
  });
  it('Erntejahr: Winterung im Oktober zählt zum Folgejahr, im Juli nicht', () => {
    expect(erntejahr('2026-10-05T09:30', true)).toBe(2027);
    expect(erntejahr('2026-07-15T11:00', true)).toBe(2026);
    expect(erntejahr('2026-10-05T09:30', false)).toBe(2026);
    expect(planungsjahr(new Date(2026, 9, 26))).toBe(2027);
    expect(planungsjahr(new Date(2026, 3, 1))).toBe(2026);
  });
});

describe('Maschinenkosten', () => {
  const grubber = { kp:25000, rw:3000, nd:10, al:200, zins:3, rep:50, vers:200, lu:45 };
  it('Grubber: 25.000 €, 10 Jahre, 200 ha → 20,35 €/ha', () => {
    const m = mcost(grubber, false);
    expect(m.afa).toBeCloseTo(11, 5);
    expect(m.zi).toBeCloseTo(2.1, 5);
    expect(m.rep).toBeCloseTo(6.25, 5);
    expect(m.tot).toBeCloseTo(20.35, 5);
  });
  it('Lohnunternehmer 45 €/ha → eigenes Gerät ab ~73 ha/Jahr günstiger, bei 60 €/ha ab ~52 ha', () => {
    expect(Math.round(breakEven(grubber)!)).toBe(73);
    expect(Math.round(breakEven({ ...grubber, lu:60 })!)).toBe(52);
    expect(breakEven({ ...grubber, lu:5 })).toBeNull();
  });
  it('Traktor mit Diesel und Lohn', () => {
    const m = mcost({ kp:120000, rw:30000, nd:12, al:600, zins:3, rep:60, vers:1500, diesel:14, dp:1.45, lohn:20 }, true);
    expect(m.fuel).toBeCloseTo(20.3, 5);
    expect(m.lohn).toBe(20);
    expect(m.tot).toBeCloseTo(12.5 + 3.75 + 2.5 + 10 + 20.3 + 20, 5);
  });
  it('Grubbern 4,82 ha: Gerät 14 €/ha, 1,8 ha/Std., Traktor 48 €/Std.', () => {
    const k = arbeitsKosten(4.82, { costHa:14, haH:1.8 }, 48);
    expect(k.std).toBeCloseTo(2.678, 3);
    expect(k.eur).toBeCloseTo(67.48 + 128.53, 1);
  });
  // Rechenbeispiel aus den ÖKL-Berechnungsgrundlagen 2026: Vorderwagen Hydraulik 7.500 €, 75 Std., 11 Jahre, 8 %/100 Std.
  const vw = { kp:7500, h:75, nd:11, rf:8, m2:10, bau:'einfach' as const };
  it('ÖKL: Vorderwagen → Fixkosten 1.076,51 €/Jahr, gesamt 20,35 €/Std.', () => {
    const m = mcost(fromOkl(vw, null, { kp:0, rw:0, nd:1, al:1, zins:0, rep:0, vers:0 }), true);
    expect(m.fix).toBeCloseTo(1076.51, 1);
    expect(m.rep).toBeCloseTo(6, 5);
    expect(m.tot).toBeCloseTo(20.35, 2);
  });
  it('ÖKL beim Gerät: dieselben Kosten je Std., umgerechnet auf ha', () => {
    const m = mcost(fromOkl(vw, 2, { kp:0, rw:0, nd:1, al:1, zins:0, rep:0, vers:0 }), false);
    expect(m.tot * 2).toBeCloseTo(20.35, 2);
  });
  it('ÖKL Tabelle 4: 75 kW → 9,9 l/Std. mittel, 17,3 l/Std. hoch', () => {
    expect(dieselLh(75)).toBe(9.9);
    expect(dieselLh(75, .7)).toBe(17.3);
  });
  it('Typ-Vorlage: eigenes Gerät nur mit Vergleichswert (Traktor nicht doppelt), Lohn mit Preis je ha', () => {
    const grubber = { name:'Grubber', arten:['boden'], richtwert:{ eurHa:56 }, lohn:false };
    const eigen = ausVorlage(grubber);
    expect([eigen.n, eigen.ty, eigen.lohn, eigen.eha, eigen.calc?.lu]).toEqual(['Grubber', ['boden'], false, '', 56]);
    expect(eigen.calc).toEqual(geraetStart(56));
    const lohn = ausVorlage({ name:'Mähdrescher Getreide', arten:['ernte'], richtwert:{ eurHa:176 }, lohn:true });
    expect([lohn.eha, lohn.calc]).toEqual([176, null]);
    // Lohn-Schalter umgelegt: Preis folgt
    expect(ausVorlage(grubber, true).eha).toBe(56);
  });
  it('Kostensatz fehlt: eigenes Gerät mit 0 oder leer – angezeigt, gerechnet wird weiter mit 0', () => {
    expect(kostensatzFehlt({ costHa:0, contractor:false })).toBe(true);
    expect(kostensatzFehlt({ costHa:null, contractor:false })).toBe(true);
    expect(kostensatzFehlt({ costHa:14, contractor:false })).toBe(false);
    expect(kostensatzFehlt({ costHa:176, contractor:true })).toBe(false);
    expect(arbeitsKosten(4.82, { costHa:0, haH:2.4 }, 48).eur).toBeCloseTo(48 * 4.82 / 2.4, 6);   // nur der Traktor
  });
  it('Flächenleistung theoretisch: 3 m × 8 km/h = 2,4 ha/Std., ohne erfundenen Wirkungsgrad', () => {
    expect(flaechenleistung(3, 8)).toBe(2.4);
    expect(flaechenleistung(12, 10)).toBe(12);
    expect(flaechenleistung(0, 8)).toBeNull();
    expect(flaechenleistung(3, 0)).toBeNull();
  });
  it('Lohn-Gerät im Assistenten: Kosten nur Preis je ha × Fläche, eigener Traktor fällt weg', () => {
    expect(arbeitsKosten(3.5, { costHa:176, haH:2 }, null).eur).toBe(616);
    expect(traktorBehalten(true, 48)).toBe(false);      // sonst 616 + 48 €/Std. × 1,75 Std. = doppelt
    expect(traktorBehalten(true, 0)).toBe(true);        // Platzhalter „Lohnunternehmer“ ohne Kosten
    expect(traktorBehalten(false, 48)).toBe(true);      // eigenes Gerät: Traktor gehört dazu
  });
});

describe('Fruchtfolge', () => {
  it('Hausacker: Winterfuttergerste nach Winterweizen', () => {
    expect(fruchtfolgeWarnungen({ 2022:'ZR', 2023:'WW', 2024:'KM', 2025:'SO', 2026:'WW', 2027:'WG' }, crops, PAUSE, 2026))
      .toEqual(['2027: Winterfuttergerste nach Winterweizen – Getreide nach Getreide']);
  });
  it('Braugerste zählt in der Fruchtfolge als Getreide', () => {
    expect(fruchtfolgeWarnungen({ 2026:'WW', 2027:'WBG' }, crops, PAUSE, 2026)).toEqual(['2027: Winterbraugerste nach Winterweizen – Getreide nach Getreide']);
  });
  it('Point: Zuckerrübe nach 3 Jahren wieder', () => {
    expect(fruchtfolgeWarnungen({ 2022:'WW', 2023:'ZR', 2024:'WW', 2025:'KM', 2026:'ZR', 2027:'KM' }, crops, PAUSE, 2026))
      .toEqual(['2026: Zuckerrübe schon 2023 – Anbaupause unter 4 Jahren']);
  });
  it('Grünland und gute Folgen → keine Warnung', () => {
    expect(fruchtfolgeWarnungen({ 2025:'GL', 2026:'GL' }, crops, PAUSE, 2026)).toEqual([]);
    expect(fruchtfolgeWarnungen({ 2025:'WW', 2026:'KM', 2027:'SO' }, crops, PAUSE, 2026)).toEqual([]);
  });

  // Musterhof-artig: 2026 Rübe (gesät oder nicht), 2027 Wintergerste nach Weizen
  const rot = { 2023:'ZR', 2024:'WW', 2025:'KM', 2026:'ZR', 2027:'WG' } as Record<number, string>;
  const rot2 = { ...rot, 2026:'WW' };
  it('Hinweise mit Art, Jahr und Bezug', () => {
    const hs = fruchtfolgeHinweise(rot2, crops, PAUSE, 2026);
    expect(hs.map(h => [h.jahr, h.art, h.kultur, h.bezugJahr, h.bezug])).toEqual([[2027, 'getreide', 'WG', 2026, 'WW']]);
  });
  it('Heute: ab Planungsjahr, laufendes Jahr nur ohne Saat, ältere nie', () => {
    const [p] = fruchtfolgeHinweise(rot, crops, PAUSE, 2026);                // 2026: Rübe schon 2023
    expect(p.jahr).toBe(2026);
    // November 2026 → Planungsjahr 2027
    expect(ffFuerHeute(p, 2027, 2026, () => false)).toBe(true);                 // noch nicht gesät
    expect(ffFuerHeute(p, 2027, 2026, j => j === 2026)).toBe(false);           // schon gesät
    // März 2026 → Planungsjahr 2026, gesät ist gesät
    expect(ffFuerHeute(p, 2026, 2026, j => j === 2026)).toBe(false);
    expect(ffFuerHeute({ ...p, jahr:2027 }, 2027, 2026, () => true)).toBe(true);  // kommendes Jahr immer
    expect(ffFuerHeute({ ...p, jahr:2025 }, 2026, 2026, () => false)).toBe(false); // Vergangenes nie
  });
  it('Quittung gilt je Schlag und Jahr', () => {
    const [h] = fruchtfolgeHinweise(rot2, crops, PAUSE, 2026);
    expect(ffKey('f1', h)).toBe('f1|2027|getreide|WG|2026|WW');
    expect(ffKey('f2', h)).not.toBe(ffKey('f1', h));
    expect(ffKey('f1', { ...h, jahr:2028 })).not.toBe(ffKey('f1', h));
  });
  it('Quittung verfällt, wenn eine der Kulturen geändert wird', () => {
    const ok = new Set([ffKey('f1', fruchtfolgeHinweise(rot2, crops, PAUSE, 2026)[0])]);
    // Kultur 2027 Wintergerste → Triticale: immer noch Getreide nach Getreide, aber nicht mehr quittiert
    const neu = fruchtfolgeHinweise({ ...rot2, 2027:'TR' }, crops, PAUSE, 2026);
    expect(neu.length).toBe(1);
    expect(ok.has(ffKey('f1', neu[0]))).toBe(false);
    // Vorfrucht geändert (Gerste nach Gerste statt nach Weizen): neue Art, nicht quittiert
    const vor = fruchtfolgeHinweise({ ...rot2, 2026:'WG' }, crops, PAUSE, 2026);
    expect(vor.some(x => ok.has(ffKey('f1', x)))).toBe(false);
    // unverändert: bleibt quittiert
    expect(ok.has(ffKey('f1', fruchtfolgeHinweise(rot2, crops, PAUSE, 2026)[0]))).toBe(true);
  });
});
