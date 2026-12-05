import { describe, expect, it } from 'vitest';
import { kartenKultur, ansichtJahr, ansichtName, istPlanText, naechsterOhneKultur, rotationAenderung, ueberschreibt, umkehren, type KSchlag } from './karte';

// Musterhof-artig, November 2026 → Planungsjahr 2027
const PJ = 2027;
const point: KSchlag = { id:'f5', cur:'NA', rot:{ 2026:'ZR', 2027:'KM' } };        // Plan, kein Ist
const haus: KSchlag = { id:'f1', cur:'WG', rot:{ 2026:'WW', 2027:'WG' } };         // Plan = Ist
const breite: KSchlag = { id:'f8', cur:'KU', rot:{ 2026:'KU', 2027:'WR' } };       // Ist weicht ab
const lange: KSchlag = { id:'f2', cur:'KM', rot:{ 2026:'KM' } };                   // nicht eingeplant
const bruendl: KSchlag = { id:'f4', cur:'ST', rot:{ 2026:'SO', 2027:'WW' } };      // Stoppel = Ist fehlt

describe('Kartenfarbe nach Ansicht', () => {
  it('Plan 2027: Kulturfarbe des Plans, ohne Ist heller; Stoppel zählt als kein Ist', () => {
    expect(kartenKultur(point, 'plan', PJ)).toEqual({ c:'KM', hell:true, abw:null });
    expect(kartenKultur(bruendl, 'plan', PJ)).toEqual({ c:'WW', hell:true, abw:null });
    expect(kartenKultur(haus, 'plan', PJ)).toEqual({ c:'WG', hell:false, abw:null });
  });
  it('Plan ohne Eintrag grau (null); Ist weicht ab → Plan zeigen, Ist als Hinweis', () => {
    expect(kartenKultur(lange, 'plan', PJ)).toEqual({ c:null, hell:false, abw:'KM' });
    expect(kartenKultur(breite, 'plan', PJ)).toEqual({ c:'WR', hell:false, abw:'KU' });
  });
  it('Jetzt am Feld: nur das Ist – derselbe Schlag ohne Ist ist grau (NA)', () => {
    expect(kartenKultur(point, 'ist', PJ).c).toBe('NA');
    expect(kartenKultur(breite, 'ist', PJ).c).toBe('KU');
  });
  it('Vorjahr: Fruchtfolge 2026, nie heller', () => {
    expect(kartenKultur(point, 'vorjahr', PJ)).toEqual({ c:'ZR', hell:false, abw:null });
    expect(ansichtJahr('vorjahr', PJ)).toBe(2026);
    expect(ansichtJahr('ist', PJ)).toBe(2027);
    expect(['plan', 'vorjahr', 'ist'].map(a => ansichtName(a as any, PJ))).toEqual(['Ernte 2027 · Plan', 'Ernte 2026', 'Jetzt am Feld']);
  });
  it('Kopf: „jetzt: nichts erfasst · Plan Ernte 2027: Körnermais“', () => {
    const n = (c: string) => ({ KM:'Körnermais', WG:'Winterfuttergerste', ST:'Stoppel', WW:'Winterweizen' }[c] ?? c);
    expect(istPlanText(point, PJ, n)).toEqual({ ist:'nichts erfasst', plan:'Plan Ernte 2027: Körnermais' });
    expect(istPlanText(haus, PJ, n)).toEqual({ ist:'Winterfuttergerste', plan:null });
    expect(istPlanText(lange, PJ, n).plan).toBe('Ernte 2027 nicht eingeplant');
    expect(istPlanText(bruendl, PJ, n)).toEqual({ ist:'Stoppel', plan:'Plan Ernte 2027: Winterweizen' });
  });
});

describe('Nächster Schlag ohne Kultur', () => {
  const liste = [haus, lange, point, { id:'f9', cur:'SO', rot:{ 2026:'SO' } }, breite];
  it('in Listenreihenfolge ab dem gewählten, am Ende wieder von vorn', () => {
    expect(naechsterOhneKultur(liste, PJ, null)).toBe('f2');
    expect(naechsterOhneKultur(liste, PJ, 'f2')).toBe('f9');
    expect(naechsterOhneKultur(liste, PJ, 'f9')).toBe('f2');
    expect(naechsterOhneKultur(liste, PJ, 'f8')).toBe('f2');
  });
  it('alle leeren der Reihe nach eintragen → am Ende null („alle eingetragen“)', () => {
    const l = liste.map(f => ({ ...f, rot:{ ...f.rot } }));
    const besucht: string[] = [];
    let id = naechsterOhneKultur(l, PJ, null);
    while (id) { besucht.push(id); l.find(f => f.id === id)!.rot[PJ] = 'SO'; id = naechsterOhneKultur(l, PJ, id); }
    expect(besucht).toEqual(['f2', 'f9']);
    expect(naechsterOhneKultur(l, PJ, 'f1')).toBeNull();
  });
});

describe('Mehrere Schläge: Änderungen', () => {
  it('nur geänderte; überschreiben zählt Schläge mit anderer Kultur; umkehren stellt alt her', () => {
    const a = rotationAenderung([haus, point, lange, { id:'f3', cur:'WW', rot:{ 2027:'WW' } }], PJ, 'WW');
    expect(a).toEqual([{ fieldId:'f1', alt:'WG', neu:'WW' }, { fieldId:'f5', alt:'KM', neu:'WW' }, { fieldId:'f2', alt:null, neu:'WW' }]);
    expect(ueberschreibt(a)).toBe(2);
    expect(umkehren(a)).toEqual([{ fieldId:'f1', alt:'WW', neu:'WG' }, { fieldId:'f5', alt:'WW', neu:'KM' }, { fieldId:'f2', alt:'WW', neu:null }]);
    expect(ueberschreibt(rotationAenderung([lange], PJ, 'SO'))).toBe(0);
  });
});
