import { describe, it, expect } from 'vitest';
import { pruefe, form, befreit, NAPV, PHOSPHOR, pUeberSchwelle } from './napv';
import type { Duengung } from '../types';

const D = (o: Partial<Duengung>): Duengung => ({ at:'2026-04-10', nHa:80, form:'leicht', flaeche:'acker', kulturArt:'weizen', winterung:true, geerntet:false, ...o });

describe('NAPV § 2 Verbotszeiträume als Termine (Fristen auf „Heute“) – je Termin gegen pruefe()', () => {
  const tag = (id: string) => { const v = NAPV.verbote!.find(x => x.id === id)!; return v.tag; };
  const vorher = (md: string) => { const d = new Date(`2026-${md}T12:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  it('fünf Termine: drei Beginne, zwei Enden', () => {
    expect(NAPV.verbote!.map(v => [v.id, v.tag, v.art])).toEqual([['acker-leicht', '10-16', 'beginn'], ['acker-leicht-alle', '11-01', 'beginn'],
      ['langsam-gruenland', '11-30', 'beginn'], ['frueh-ende', '02-01', 'ende'], ['ende', '02-16', 'ende']]);
  });
  it('16.10.: leichtlöslich auf Acker (Weizen, nicht geerntet) ab hier verboten, am Tag davor nicht', () => {
    expect(pruefe(D({ at:vorher(tag('acker-leicht')), nHa:40 }))).toEqual([]);
    expect(pruefe(D({ at:`2026-${tag('acker-leicht')}`, nHa:40 }))[0]).toMatch(/16\. Oktober/);
  });
  it('1.11.: auch Gerste mit Anbau bis 15.10. verboten, am 31.10. noch nicht', () => {
    const g = { kulturArt:'gerste', nHa:40, angebaut:'2026-10-05' };
    expect(pruefe(D({ ...g, at:vorher(tag('acker-leicht-alle')) }))).toEqual([]);
    expect(pruefe(D({ ...g, at:`2026-${tag('acker-leicht-alle')}` }))[0]).toMatch(/November bis 15\. Februar/);
  });
  it('30.11.: Mist auf Acker und Grünland verboten, am 29.11. nicht (Grünland: höchstens 60 kg leichtlöslich)', () => {
    for (const o of [{ form:'langsam' as const }, { flaeche:'gruenland' as const, form:'langsam' as const }, { flaeche:'gruenland' as const, nHa:40 }]) {
      expect(pruefe(D({ ...o, at:vorher(tag('langsam-gruenland')) }))).toEqual([]);
      expect(pruefe(D({ ...o, at:`2026-${tag('langsam-gruenland')}` }))).toHaveLength(1);
    }
  });
  it('1.2.: Durum, Raps, Gerste wieder erlaubt, Weizen noch nicht', () => {
    expect(pruefe(D({ kulturArt:'gerste', at:vorher(tag('frueh-ende')) }))).toHaveLength(1);
    expect(pruefe(D({ kulturArt:'gerste', at:`2026-${tag('frueh-ende')}` }))).toEqual([]);
    expect(pruefe(D({ kulturArt:'weizen', at:`2026-${tag('frueh-ende')}` }))).toHaveLength(1);
  });
  it('16.2.: Acker und Grünland wieder erlaubt', () => {
    for (const o of [{}, { form:'langsam' as const }, { flaeche:'gruenland' as const }]) {
      expect(pruefe(D({ ...o, at:vorher(tag('ende')) }))).toHaveLength(1);
      expect(pruefe(D({ ...o, at:`2026-${tag('ende')}` }))).toEqual([]);
    }
  });
});

describe('NAPV § 2 Verbotszeiträume', () => {
  it('leichtlöslich im Winter verboten, Ende 15.02. (Durum/Raps/Gerste schon 01.02. erlaubt)', () => {
    expect(pruefe(D({ at:'2026-02-15' }))).toHaveLength(1);
    expect(pruefe(D({ at:'2026-02-16' }))).toEqual([]);
    expect(pruefe(D({ at:'2026-02-01', kulturArt:'gerste' }))).toEqual([]);
    expect(pruefe(D({ at:'2026-01-31', kulturArt:'gerste' }))).toHaveLength(1);
    expect(pruefe(D({ at:'2026-12-10' }))).toHaveLength(1);
  });
  it('nach der Ernte verboten – außer Raps/Gerste/Zwischenfrucht mit Anbau bis 15.10., dann höchstens 60 kg', () => {
    expect(pruefe(D({ at:'2026-08-20', geerntet:true, kulturArt:'weizen', nHa:40 }))[0]).toMatch(/Ernte/);
    expect(pruefe(D({ at:'2026-09-20', geerntet:true, kulturArt:'raps', nHa:50, angebaut:'2026-08-25' }))).toEqual([]);
    expect(pruefe(D({ at:'2026-09-20', geerntet:true, kulturArt:'raps', nHa:80, angebaut:'2026-08-25' }))[0]).toMatch(/60 kg/);
    expect(pruefe(D({ at:'2026-10-25', kulturArt:'gerste', nHa:40, angebaut:'2026-10-05' }))).toEqual([]);
    expect(pruefe(D({ at:'2026-10-25', kulturArt:'gerste', nHa:40, angebaut:'2026-10-20' }))[0]).toMatch(/Oktober/);
    expect(pruefe(D({ at:'2026-10-20', kulturArt:'weizen', nHa:40 }))[0]).toMatch(/16\. Oktober/);
  });
  it('langsam löslich (Mist) erst ab 30.11. verboten; Grünland 30.11.–15.02.', () => {
    expect(pruefe(D({ at:'2026-11-15', form:'langsam', geerntet:true }))).toEqual([]);
    expect(pruefe(D({ at:'2026-11-30', form:'langsam' }))).toHaveLength(1);
    expect(pruefe(D({ at:'2026-12-01', flaeche:'gruenland', form:'langsam' }))[0]).toMatch(/Grünland/);
    expect(pruefe(D({ at:'2026-10-10', flaeche:'gruenland', nHa:70 }))[0]).toMatch(/60 kg/);
  });
});

describe('NAPV § 3 Gabenteilung', () => {
  it('über 100 kg leichtlöslich teilen, außer stabilisiert oder Hackfrucht auf > 15 % Ton', () => {
    expect(pruefe(D({ nHa:120 }))[0]).toMatch(/teilen/);
    expect(pruefe(D({ nHa:120, stabilisiert:true }))).toEqual([]);
    expect(pruefe(D({ nHa:120, kulturArt:'mais', tonUeber15:true }))).toEqual([]);
  });
});

describe('Löslichkeit', () => {
  it('Mineraldünger und Gülle leicht, Mist und Kompost langsam', () => {
    expect(form({ organic:false, n:.27, name:'NAC 27 %', unit:'kg' })).toBe('leicht');
    expect(form({ organic:true, n:3.5, name:'Rindergülle', unit:'m³' })).toBe('leicht');
    expect(form({ organic:true, n:5, name:'Rindermist', unit:'t' })).toBe('langsam');
    expect(form({ organic:false, n:0, name:'Kalk', unit:'kg' })).toBe('ohne');
  });
});

describe('NAPV § 8: Aufzeichnungspflicht', () => {
  it('höchstens 15 ha LN (ohne Gemüse ab 2 ha) → befreit', () => {
    expect(befreit({ ln:14.9, gemuese:0, gruenAckerfutter:0 })).toMatch(/höchstens 15 ha/);
    expect(befreit({ ln:15, gemuese:0, gruenAckerfutter:0 })).toMatch(/§ 8 Abs\. 2 Z 1/);
    expect(befreit({ ln:15.1, gemuese:0, gruenAckerfutter:0 })).toBeNull();
    expect(befreit({ ln:14.9, gemuese:2, gruenAckerfutter:0 })).toBeNull();   // 2 ha Gemüse: nicht befreit
  });
  it('mehr als 90 % Dauergrünland/Ackerfutter → befreit, genau 90 % nicht', () => {
    expect(befreit({ ln:40, gemuese:0, gruenAckerfutter:36.4 })).toMatch(/91 %/);
    expect(befreit({ ln:40, gemuese:0, gruenAckerfutter:36 })).toBeNull();
  });
  it('Frist 31. Jänner, 7 Jahre aufbewahren', () => {
    expect(NAPV.aufzeichnung?.frist).toBe('01-31');
    expect(NAPV.aufzeichnung?.aufbewahrungJahre).toBe(7);
  });
});

describe('GLÖZ 10: Phosphor-Schwelle', () => {
  it('über 100 kg P₂O₅/ha mineralisch braucht eine Bodenuntersuchung (höchstens 5 Jahre)', () => {
    expect(pUeberSchwelle(100)).toBe(false);
    expect(pUeberSchwelle(100.5)).toBe(true);
    expect(PHOSPHOR).toMatchObject({ schwelle:100, einheit:'kg P₂O₅/ha', probeMaxJahre:5 });
  });
});
