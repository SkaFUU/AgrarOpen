import { describe, expect, it } from 'vitest';
import { ARTEN, art, lager, nAnfall, HOECHSTMENGE, LAGER_MONATE } from './tiere';

const a = (id: string) => { const x = art(id); if (!x) throw new Error('fehlt ' + id); return x; };

describe('NAPV Anlage 4 und Anlage 1 (am RIS-Original abgelesen, NOR40249618 / NOR40249615)', () => {
  it('42 Wertezeilen der Anlage 4 × Entmistungssystem mit Wert = 88 Tierarten, Schlüssel eindeutig', () => {
    expect(ARTEN.length).toBe(88);
    expect(new Set(ARTEN.map(x => x.id)).size).toBe(88);
  });
  it('Milchkühe (7 000 kg Milch): Gülle 89,7 · Mist Anteil 49,3 + Jauche Anteil 24,6 · Tiefstallmist 73,9 kg N; Anlage 1: 11,7 / 7,5 / 3,9 / 12,0 m³', () => {
    expect(a('milchkuh-7000:guelle')).toMatchObject({ nJahr:89.7, lager6:{ guelle:11.7 }, rgve:1 });
    expect(a('milchkuh-7000:mistjauche')).toMatchObject({ nJahr:73.9, lager6:{ festmist:7.5, jauche:3.9 } });
    expect(a('milchkuh-7000:tiefstall')).toMatchObject({ nJahr:73.9, lager6:{ festmist:12.0 } });
    expect(a('milchkuh-7000:guelle').zeile).toBe('NAPV Anlage 4, Rinder – Milchkühe ohne Nachzucht – Milchkühe (7 000 kg Milch), Spalte Gülle');
  });
  it('Jungvieh 1 bis 2 Jahr: 45,6 / 18,8 + 18,7 / 37,5 kg N; Anlage 1 Gülle 5,8 m³; RGVE 0,6', () => {
    expect(a('jungvieh-1-2:guelle')).toMatchObject({ nJahr:45.6, lager6:{ guelle:5.8 }, rgve:0.6 });
    expect(a('jungvieh-1-2:mistjauche').nJahr).toBe(37.5);
  });
  it('Mastschweine ab 32 kg LG (Standard): 7,5 kg N Gülle, 0,70 m³; Schweine ohne RGVE', () => {
    expect(a('mastschwein:guelle')).toMatchObject({ nJahr:7.5, lager6:{ guelle:0.7 } });
    expect(a('mastschwein:guelle').rgve).toBeUndefined();
  });
  it('Schafe/Pferde nur Tiefstallmist; unklare Zeilen ohne Lager- bzw. RGVE-Wert', () => {
    expect(a('mutterschaf:tiefstall')).toMatchObject({ nJahr:7.7, lager6:{ festmist:0.52 }, rgve:0.15 });
    expect(art('mutterschaf:guelle')).toBeUndefined();
    expect(a('kitz:tiefstall').lager6).toBeUndefined();          // Anlage 1 „ab 1/2 Jahr“ – unklar
    expect(a('junghenne:tiefstall').lager6).toBeUndefined();     // keine Zeile in Anlage 1
    expect(a('schaf-05-15:tiefstall').rgve).toBeUndefined();     // liegt in zwei GSP-AV-Klassen
  });
});

describe('NAPV § 6: Lagerraum', () => {
  const kuehe = (n: number, weide = 0) => [{ art:a('milchkuh-7000:guelle'), plaetze:n, weideMonate:weide }];
  it('30 Milchkühe Gülle: 30 × 11,7 = 351 m³ für 6 Monate; 600 m³ Grube = 10,26 → 10,2 Monate (abgerundet)', () => {
    const [g] = lager(kuehe(30), { guelle:600 });
    expect(g).toMatchObject({ art:'guelle', m3:351, monateNoetig:6, monateVorhanden:10.2, ok:true });
  });
  it('§ 6 Abs. 4: 2 Monate ohne Stallhaltung zwischen 1. Oktober und 1. April → 351 × (1 − 2/6) = 234 m³', () => {
    const [g] = lager(kuehe(30, 2), { guelle:200 });
    expect(g.m3).toBe(234);
    expect(g.monateVorhanden).toBe(5.1);
    expect(g.ok).toBe(false);
    // knapp darunter ist rot und zeigt abgerundet 5,9 Monate
    const knapp = lager(kuehe(30, 2), { guelle:233.9 })[0];
    expect(knapp.monateVorhanden).toBe(5.9);
    expect(knapp.ok).toBe(false);
    expect(lager(kuehe(30, 2), { guelle:234 })[0].ok).toBe(true);
    expect(lager(kuehe(30, 9), { guelle:1 })).toEqual([{ ...lager(kuehe(30, 9), { guelle:1 })[0], m3:0 }]);   // höchstens 6 Monate Abzug
  });
  it('§ 6 Abs. 2: mit Nachweis mindestens 2 Monate – 120 m³ (2,05 Monate) reicht, 100 m³ (1,7) nicht', () => {
    expect(lager(kuehe(30), { guelle:120 })[0].ok).toBe(false);
    expect(lager(kuehe(30), { guelle:120 }, true)[0]).toMatchObject({ monateNoetig:2, ok:true });
    expect(lager(kuehe(30), { guelle:100 }, true)[0].ok).toBe(false);
  });
  it('§ 6 Abs. 3: Feldmiete und höchstens 1 800 kg N → Mistlager mindestens 3 Monate; darüber 6', () => {
    const mk = (n: number) => [{ art:a('mutterkuh-4000:mistjauche'), plaetze:n, weideMonate:0 }];
    expect(nAnfall(mk(20))).toBe(1100);   // 20 × (36,6 + 18,4)
    const ohne = lager(mk(20), { festmist:80, jauche:80 }).find(x => x.art === 'festmist')!;
    expect(ohne).toMatchObject({ m3:144, monateVorhanden:3.3, monateNoetig:6, ok:false });
    expect(lager(mk(20), { festmist:80 }, false, true).find(x => x.art === 'festmist')).toMatchObject({ monateNoetig:3, ok:true });
    expect(lager(mk(20), { festmist:80 }, false, true).find(x => x.art === 'jauche')!.monateNoetig).toBe(6);   // nur Stallmist
    expect(nAnfall(mk(40))).toBe(2200);
    expect(lager(mk(40), { festmist:200 }, false, true).find(x => x.art === 'festmist')!.monateNoetig).toBe(6);
    expect(LAGER_MONATE).toEqual({ regel:6, mitNachweis:2, festmistKlein:{ bisKgN:1800, monate:3 } });
  });
});

describe('NAPV § 7 Abs. 1: 170 kg N aus Wirtschaftsdünger', () => {
  it('Anfall − Abgabe + Übernahme; ohne Tierhaltung (Anfall 0) = übernommene Menge', () => {
    expect(HOECHSTMENGE.kgHa).toBe(170);
    expect(HOECHSTMENGE.rechne({ anfall:2691, abgabe:400, uebernahme:300, ausgebracht:2400 })).toBe(2591);
    expect(HOECHSTMENGE.rechne({ anfall:0, abgabe:0, uebernahme:614.9, ausgebracht:614.9 })).toBe(614.9);
  });
  it('als Näherung bezeichnet (ausgebrachte Menge, Lagerstand über den Jahreswechsel fehlt), mit Eintrag im Nachschlagewerk', async () => {
    expect(HOECHSTMENGE.naeherung.text).toBe('Näherung nach NAPV § 7 (ausgebrachte Menge); Lagerstand über den Jahreswechsel nicht berücksichtigt');
    const { AUFLAGEN } = await import('./auflagen');
    const e = AUFLAGEN.find(a => a.id === HOECHSTMENGE.naeherung.warum)!;
    expect(e.url).toContain('ris.bka.gv.at');
    expect(e.text).toMatch(/Lagerstand|Jahresende/);
  });
});
