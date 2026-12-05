import { describe, expect, it } from 'vitest';
import { TAB1, TAB1_FEST, VORFRUCHT_TAB, obergrenze, vorfrucht, jahreswirksam, WD_ARTEN, N_REGELN, ZUORDNUNGEN, vorschlagZuordnung } from './dueng';
import { bereichText, stufeFuer, vorschlag, lvlLesen, lvlSchreiben } from '../../core/ertragslage';
import { AT } from './index';
import { art as oepulArt } from './oepul';
import { CROPS, SAAT } from '../at';

// Kopie der NAPV Anlage 3 Abschnitt I Tabelle 1 (BGBl. II Nr. 495/2022, Seiten 11–12), Zeile für Zeile abgeschrieben.
// Einzige Änderung: Bindestriche und Leerzeichen in den Bereichen vereinheitlicht („4-5,25“, „12– 13,5“ → „4–5,25“, „12–13,5“).
const KOPIE = `
Weizen >= 14% RP | <4 105 | 4–5,5 145 | 5,5–6,75 170 | 6,75–8 180 | >8 195
Weizen < 14% RP | <5 105 | 5–6 145 | 6–7,5 170 | 7,5–9 180 | >9 195
Durum-Weizen | <4 105 | 4–5,25 145 | 5,25–6,5 170 | 6,5–7,75 180 | >7,75 195
Roggen | <4 80 | 4–5,5 110 | 5,5–7 130 | 7–8,5 140 | >8,5 150
Dinkel (mit Spelzen) | <3,5 80 | 3,5–5,5 110 | 5,5–6,5 130 | 6,5–7,5 140 | >7,5 150
Winterfuttergerste | <5 95 | 5–6 130 | 6–7,5 155 | 7,5–9 170 | >9 180
Winterbraugerste | <4,5 70 | 4,5–5,5 100 | 5,5–7 115 | 7–8,5 125 | >8,5 135
Triticale | <5 90 | 5–6 120 | 6–7,5 145 | 7,5–9 155 | >9 165
Sommerfuttergerste | <4 80 | 4–5,5 110 | 5,5–7 130 | 7–8,5 140 | >8,5 150
Sommerbraugerste | <3,5 65 | 3,5–5 80 | 5–6,5 95 | 6,5–8 105 | >8 110
Hafer | <3,5 70 | 3,5–5 100 | 5–6,5 115 | 6,5–8 125 | >8 135
Körnermais (incl. CCM) | <8,5 110 | 8,5–10,5 155 | 10,5–12 180 | 12–13,5 195 | >13,5 210
Silomais (FM) | <40 130 | 40–50 175 | 50–57,5 210 | 57,5–65 225 | >65 240
Zuckerrübe | <55 110 | 55–75 155 | 75–85 180 | 85–95 195 | >95 210
Futterrübe | <60 110 | 60–100 155 | >100 180 | --- --- | --- ---
Speise/Industriekartoffel | <33 120 | 33–45 165 | 45–55 195 | 55–65 210 | >65 225
Früh-, Pflanzkartoffel | <15 90 | 15–20 120 | >20 145 | ---- ---- | ---- ----
Körnerhirse/-sorghum | <6,5 110 | 6,5–8 155 | 8–9,5 180 | 9,5–10,5 195 | >10,5 210
Silohirse/-sorghum (FM) | <55 130 | 55–68 175 | 68–77 210 | 77–86 225 | >86 240
Körnerraps | <3 110 | 3–3,5 155 | 3,5–4,25 180 | 4,25–5 195 | >5 210
Sonnenblume | <2 50 | 2–3 65 | 3–4 80 | 4–5 85 | >5 90
Ölkürbis | <0,6 65 | 0,6–0,8 90 | >0,8 105 | --- --- | --- ---
`.trim().split('\n').map(l => l.split(' | '));

describe('NAPV Anlage 3 Tabelle 1: jede Zahl gegen die Kopie der Verordnung', () => {
  it('alle Zeilen der Tabelle (ohne Wein) sind übernommen, keine erfunden', () => {
    expect(Object.values(TAB1).map(t => t.zeile).sort()).toEqual(KOPIE.map(z => z[0]).sort());
  });
  for (const [zeile, ...zellen] of KOPIE) it(zeile, () => {
    const t = Object.values(TAB1).find(x => x.zeile === zeile)!;
    expect(t.stufen).toHaveLength(5);
    zellen.forEach((z, i) => {
      if (z.startsWith('---')) { expect(t.stufen[i]).toBeNull(); return; }
      const [bereich, kg] = z.split(' ');
      expect(bereichText(t.stufen[i]!)).toBe(bereich);
      expect(t.stufen[i]!.kgN).toBe(Number(kg));
    });
  });
  it('ohne Ertragslage: Soja, Erbse, Bohne 0 (60), Zwischenfrucht mit/ohne Leguminosen 40/80, Stilllegung 0', () => {
    expect(TAB1_FEST.leguminosen.varianten.map(v => v.kgN)).toEqual([0, 60]);
    expect([TAB1_FEST.zfMit.kgN, TAB1_FEST.zfOhne.kgN, TAB1_FEST.stilllegung.kgN]).toEqual([40, 80, 0]);
  });
});

describe('Kulturen der App → Obergrenze (Abnahme)', () => {
  const kg = (c: string, lvl: number) => { const o = obergrenze(c)!; return o.art === 'stufen' ? o.stufen[lvl]!.kgN : o.varianten[lvl].kgN; };
  it('Körnermais mittel 155, Silomais mittel 175, Triticale hoch 2 155, Sonnenblume mittel 65', () => {
    expect([kg('KM', 1), kg('SM', 1), kg('TR', 3), kg('SB', 1)]).toEqual([155, 175, 155, 65]);
  });
  it('Weizen mittel: 145 kg N, 5–6 t, bei ≥ 14 % RP 4–5,5 t', () => {
    const o = obergrenze('WW')!;
    if (o.art !== 'stufen') throw new Error('Weizen hat Ertragslagen');
    expect([o.stufen[1]!.kgN, bereichText(o.stufen[1]!), o.zweit!.stufen[1]!.kgN, bereichText(o.zweit!.stufen[1]!)]).toEqual([145, '5–6', 145, '4–5,5']);
    // gleiche kg N je Stufe in beiden Zeilen
    expect(o.stufen.map(s => s?.kgN)).toEqual(o.zweit!.stufen.map(s => s?.kgN));
  });
  it('Futter-/Braugerste getrennt: Winterbraugerste mittel 100, Sommerbraugerste mittel 80; WG/SG = Futtergerste', () => {
    expect([kg('WBG', 1), kg('SBG', 1)]).toEqual([100, 80]);
    expect(obergrenze('WG')!.zeile).toBe('Winterfuttergerste');
    expect(obergrenze('SG')!.zeile).toBe('Sommerfuttergerste');
  });
  it('für ÖPUL und Fruchtfolge zählt Braugerste wie Gerste', () => {
    expect([oepulArt('WBG', 'Winterbraugerste'), oepulArt('SBG', 'Sommerbraugerste')]).toEqual(['gerste', 'gerste']);
    expect([CROPS.WBG.grp, CROPS.SBG.grp, CROPS.WBG.winter, !!CROPS.SBG.winter]).toEqual(['getr', 'getr', true, false]);
  });
  it('Hartweizen (Winter und Sommer) → Zeile Durum-Weizen, mittel 145 kg (4–5,25 t); für ÖPUL Art Durum, für die Fruchtfolge Getreide', () => {
    for (const c of ['WDU', 'SDU']) {
      const o = obergrenze(c)!;
      if (o.art !== 'stufen') throw new Error('Durum hat Ertragslagen');
      expect([o.zeile, o.stufen[1]!.kgN, bereichText(o.stufen[1]!)]).toEqual([TAB1.durum.zeile, 145, '4–5,25']);
    }
    expect([oepulArt('WDU', CROPS.WDU.name), oepulArt('SDU', CROPS.SDU.name)]).toEqual(['durum', 'durum']);
    expect([CROPS.WDU.grp, CROPS.SDU.grp, CROPS.WDU.winter, !!CROPS.SDU.winter]).toEqual(['getr', 'getr', true, false]);
  });
  it('Ackerbohne: Obergrenze wie Soja/Erbse („Bohne“), als Vorfrucht 20 kg; für ÖPUL eigene Art, Leguminose', () => {
    expect(obergrenze('AB')).toMatchObject({ art:'fest', zeile:TAB1_FEST.leguminosen.zeile, varianten:[{ kgN:0 }, { kgN:60 }] });
    expect(vorfrucht('AB')).toEqual({ zeile:'Vorfruchtwirkung Ackerbohne', kgN:20 });
    expect([oepulArt('AB', 'Ackerbohne'), CROPS.AB.grp]).toEqual(['ackerbohne', 'leg']);
  });
  it('eigene Kultur: Zuordnung zu einer Zeile; ohne bzw. „keine“ kein Wert; Vorschlag nach dem Namen', () => {
    expect(obergrenze('X1')).toBeNull();
    expect(obergrenze('X1', 'keine')).toBeNull();
    expect(obergrenze('X1', 'durum')!.zeile).toBe('Durum-Weizen');
    expect(obergrenze('X1', 'kartoffel')!.zeile).toBe('Speise/Industriekartoffel');
    expect(obergrenze('X1', 'fest:zfMit')).toMatchObject({ art:'fest', varianten:[{ kgN:40 }] });
    expect(obergrenze('WW', 'durum')!.zeile).toBe('Weizen < 14% RP');   // Katalog-Kultur: feste Zuordnung
    expect(vorfrucht('X1', 'koernerraps')).toEqual({ zeile:'Ernterückstände Rapsstroh', kgN:0 });
    expect(vorfrucht('X1', 'fest:leguminosen')).toBeNull();               // Soja 0 / Erbse 20 – nicht eindeutig
    expect([['Winterhartweizen (Durum)', true], ['Durum', false], ['Sommerbraugerste', false], ['Wintergerste', true], ['Kartoffel', false],
      ['Frühkartoffel', false], ['Grünmais', false], ['Sorghum', false], ['Ackerbohne', false], ['Kleegras', false]].map(([n, w]) => vorschlagZuordnung(n as string, w as boolean)))
      .toEqual(['durum', 'durum', 'sbg', 'wfg', 'kartoffel', 'fruehkartoffel', 'silomais', 'koernerhirse', 'fest:leguminosen', null]);
    expect(ZUORDNUNGEN.map(z => z.id)).toEqual([...Object.keys(TAB1), 'fest:leguminosen', 'fest:zfMit', 'fest:zfOhne', 'fest:stilllegung', 'keine']);
  });
  it('neue Katalog-Kulturen ohne Saat-Vorgaben und Preis (keine belegte Quelle)', () => {
    expect([SAAT.WDU, SAAT.SDU, SAAT.AB, CROPS.WDU.price, CROPS.AB.price]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
  it('Soja und Erbse 0 (60 bei nicht beimpftem Saatgut), Grünland und eigene Kulturen ohne Wert', () => {
    expect(obergrenze('SO')).toMatchObject({ art:'fest', varianten:[{ kgN:0 }, { kgN:60 }] });
    expect(obergrenze('EB')).toMatchObject({ art:'fest', varianten:[{ kgN:0 }, { kgN:60 }] });
    expect(obergrenze('GL')).toBeNull();
    expect(obergrenze('X12')).toBeNull();
  });
});

describe('Abschnitt III: Vorfrucht je Kultur', () => {
  it('Weizen nach Sojabohne 0, nach Körnererbse 20, nach Raps 0; Rübenblatt 0, Ölkürbis 10', () => {
    expect([vorfrucht('SO')!.kgN, vorfrucht('EB')!.kgN, vorfrucht('WR')!.kgN, vorfrucht('ZR')!.kgN, vorfrucht('KU')!.kgN]).toEqual([0, 20, 0, 0, 10]);
    expect(vorfrucht('WW')).toBeNull();   // nicht in der Tabelle → kein Abzug
  });
  it('Tabellenwerte', () => {
    expect(Object.fromEntries(Object.entries(VORFRUCHT_TAB).map(([k, v]) => [k, v.kgN])))
      .toEqual({ ruebenblatt:0, rapsstroh:0, oelkuerbis:10, ackerbohne:20, koernererbse:20, sojabohne:0, zfGenutzt:10, zfUngenutzt:20 });
  });
});

describe('§ 1 Abs. 2 Z 12: jahreswirksamer Stickstoff aus Wirtschaftsdünger', () => {
  it('Stallmist 10 t × 5 kg N = 50 × 0,91 × 0,5 = 22,75 kg; Rindergülle 20 m³ × 3,5 kg N = 70 × 0,87 × 0,7 = 42,63 kg', () => {
    expect(50 * jahreswirksam('stallmist')!).toBeCloseTo(22.75, 10);
    expect(70 * jahreswirksam('rinderguelle')!).toBeCloseTo(42.63, 10);
  });
  it('Faktoren und Verluste je Art', () => {
    expect(Object.fromEntries(WD_ARTEN.map(a => [a.id, [a.verlust, a.faktor]]))).toEqual({
      rinderguelle:[.13, .7], schweineguelle:[.13, .8], huehnerguelle:[.13, .85], jauche:[.13, 1],
      stallmist:[.09, .5], rottemist:[.09, .3], stallmistkompost:[.09, .1], biokompost:[.09, .1], kompost:[.09, .1], biogas:[.13, null],
      'klaerschlamm-nass':[0, .7], 'klaerschlamm-fest':[0, .5], sonstig:[0, null] });
    expect(WD_ARTEN.find(a => a.id === 'rottemist')!.annahme).toMatch(/Annahme|nennt die NAPV nicht/);
  });
  it('Wirtschaftsdünger nach der Begriffsbestimmung: Kompost (Bio), Klärschlamm, Handelsdünger zählen nicht zu den 170 kg', () => {
    const wd = Object.fromEntries(WD_ARTEN.map(a => [a.id, a.wirtschaftsduenger]));
    expect(wd).toEqual({ rinderguelle:true, schweineguelle:true, huehnerguelle:true, jauche:true, stallmist:true, rottemist:true,
      stallmistkompost:true, biokompost:false, kompost:true, biogas:true, 'klaerschlamm-nass':false, 'klaerschlamm-fest':false, sonstig:false });
    // frühere Art „Kompost“: vorsichtig Wirtschaftsdünger, nicht mehr wählbar (kein stilles Umstufen)
    expect(WD_ARTEN.find(a => a.id === 'kompost')).toMatchObject({ alt:true, wirtschaftsduenger:true });
  });
  it('Klärschlamm: nur der Faktor (0,7 bzw. 0,5), ohne Ausbringungsverlust – 10 t × 3 kg N = 30 kg → 21 bzw. 15 kg jahreswirksam', () => {
    expect(jahreswirksam('klaerschlamm-nass')).toBe(.7);
    expect(jahreswirksam('klaerschlamm-fest')).toBe(.5);
    expect(30 * jahreswirksam('klaerschlamm-nass')!).toBeCloseTo(21, 10);
    for (const id of ['klaerschlamm-nass', 'klaerschlamm-fest']) expect(WD_ARTEN.find(a => a.id === id)!.annahme, id).toBe('Ausbringungsverlust nennt die NAPV für Klärschlamm nicht – ohne Abzug gerechnet.');
    expect(WD_ARTEN.find(a => a.id === 'biogas')!.annahme).toMatch(/Annahme/);
    expect(WD_ARTEN.find(a => a.id === 'sonstig')!.selbst).toBe(true);
    expect(jahreswirksam('sonstig')).toBeNull();
  });
  it('Biogasgülle: Faktor des überwiegenden Tieranteils; ohne Tierart kein Wert', () => {
    expect(jahreswirksam('biogas', 'schwein')).toBe(jahreswirksam('schweineguelle'));
    expect(jahreswirksam('biogas', 'huhn')).toBeCloseTo(.87 * .85, 12);
    expect(jahreswirksam('biogas')).toBeNull();
    expect(jahreswirksam('unbekannt')).toBeNull();
  });
});

describe('Ertragslage: Plan aus eigenen Ernten, Speichern für ältere Apps', () => {
  const ww = (obergrenze('WW') as { stufen: any[] }).stufen;
  it('Weizen 7,8 t (2024) und 6,9 t (2025) → Ø 7,35 t = hoch 1 (6–7,5 t)', () => {
    const v = vorschlag([{ jahr:2025, t:6.9 }, { jahr:2024, t:7.8 }], ww)!;
    expect(v.jahre.map(j => j.jahr)).toEqual([2024, 2025]);
    expect(v.mittel).toBeCloseTo(7.35, 10);
    expect(N_REGELN.stufen[v.stufe]).toBe('hoch 1');
  });
  it('Grenzen: unter „bis“ niedrig, „von–bis“ einschließlich bis, darüber die nächste; Stufen ohne Wert übersprungen', () => {
    expect([stufeFuer(ww, 4.9), stufeFuer(ww, 5), stufeFuer(ww, 6), stufeFuer(ww, 6.01), stufeFuer(ww, 12)]).toEqual([0, 1, 1, 2, 4]);
    const kuerbis = (obergrenze('KU') as { stufen: any[] }).stufen;
    expect(stufeFuer(kuerbis, 1.5)).toBe(2);   // hoch 2/3 gibt es beim Ölkürbis nicht
  });
  it('alle 5 Stufen speichern: yield_level bleibt 0–3 – eine 0.1.18-App (Tabelle mit 4 Zeilen) liest nie über das Ende', () => {
    const alt = [['niedrig', '', 110], ['mittel', '', 140], ['hoch', '', 165], ['sehr hoch', '', 185]] as const;   // NBED aus 0.1.18
    for (let lvl = 0; lvl < 5; lvl++) {
      const r = lvlSchreiben(lvl);
      expect(alt[r.yield_level ?? 1][2]).toBeTypeOf('number');   // so rechnet 0.1.18: table[lvl][2]
      expect(lvlLesen(r.yield_level, r.ertragslage)).toBe(lvl);
    }
  });
  it('alte Stufen 0–3 bleiben: 2 (früher „hoch“) = hoch 1; ändert eine ältere App die Stufe, gilt ihre Wahl', () => {
    expect(lvlLesen(2, null)).toBe(2);
    expect(lvlLesen(1, 4)).toBe(1);      // hoch 3 gespeichert, dann in 0.1.18 auf „mittel“ gestellt
    expect(lvlLesen(3, 4)).toBe(4);
    expect(lvlLesen(null, null)).toBeNull();
  });
  it('im Länderpaket Österreich eingetragen', () => {
    expect(AT.nRegeln).toBe(N_REGELN);
    expect(N_REGELN.stufen).toHaveLength(5);
  });
});
