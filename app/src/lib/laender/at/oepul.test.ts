import { describe, it, expect } from 'vitest';
import { art, pruefe, type Schlag } from './oepul';

const S = (id: string, ha: number, jahre: Record<number, [string, boolean?, boolean?]>, opt: { fs?: string; begr?: number[] } = {}): Schlag => ({
  id, name:id, ha, fs:opt.fs ?? null, begr:new Set(opt.begr ?? []),
  jahre:Object.fromEntries(Object.entries(jahre).map(([y, [a, w, d]]) => [y, { art:a, winter:!!w, div:!!d }])),
});
const r = (l: Schlag[], y: number, ln?: number) => Object.fromEntries(pruefe(l, y, ln).map(e => [e.id, e]));

describe('Kultur = botanische Art', () => {
  it('Körner- und Silomais eine Kultur, Winter- und Sommergerste eine, Durum eigene', () => {
    expect(art('KM', '')).toBe(art('SM', ''));
    expect(art('WG', '')).toBe(art('SG', ''));
    expect(art('Xabc', 'Winterhartweizen (Durum)')).toBe('durum');
    expect(art('Xabc', 'Hirse')).toBe('hirse');
  });
});

describe('UBB Anbaudiversifizierung', () => {
  it('Getreide + Mais über 75 % und eine Kultur über 55 % werden erkannt', () => {
    const l = [S('a', 6, { 2027:['weizen'] }), S('b', 2, { 2027:['mais'] }), S('c', 2, { 2027:['soja'] })];
    const x = r(l, 2027);
    expect(x.ubb75.ok).toBe(false);   // 80 %
    expect(x.ubb55.ok).toBe(false);   // Weizen 60 %
  });
  it('Grünbrache zählt nicht für die 55 %', () => {
    const x = r([S('a', 6, { 2027:['brache'] }), S('b', 2, { 2027:['weizen'] }), S('c', 2, { 2027:['soja'] })], 2027);
    expect(x.ubb55.ok).toBe(true);
  });
});

describe('Biodiversitätsflächen', () => {
  it('7 % mit Code DIV; ohne Angabe unbekannt', () => {
    expect(r([S('a', 9.3, { 2027:['weizen'] }), S('b', .7, { 2027:['brache', false, true] })], 2027).div7.ok).toBe(true);
    expect(r([S('a', 9.5, { 2027:['weizen'] }), S('b', .5, { 2027:['brache', false, true] })], 2027).div7.ok).toBe(false);
    expect(r([S('a', 10, { 2027:['weizen'] })], 2027).div7.ok).toBeNull();
  });
  it('Feldstück über 5 ha braucht 0,15 ha (ab 10 ha Acker)', () => {
    const l = [S('a', 5.9, { 2027:['weizen'] }, { fs:'FS 3' }), S('b', .1, { 2027:['brache', false, true] }, { fs:'FS 3' }), S('c', 6, { 2027:['soja'] }, { fs:'FS 4' }), S('d', 1, { 2027:['brache', false, true] }, { fs:'FS 5' })];
    const x = r(l, 2027);
    expect(x.div015.ok).toBe(false);
    expect(x.div015.text).toMatch(/FS 3/);
  });
});

describe('GLÖZ 7', () => {
  it('bis 30 ha LN ausgenommen (seit 2026)', () => {
    expect(r([S('a', 20, { 2027:['weizen'] })], 2027, 25).gloez7.ok).toBe(true);
  });
  it('Fruchtwechsel: 4 Jahre dieselbe Kultur ist zu viel, Diversifizierung kann es trotzdem retten', () => {
    const l = [S('a', 25, { 2024:['mais'], 2025:['mais'], 2026:['mais'], 2027:['mais'] }), S('b', 10, { 2026:['weizen'], 2027:['soja'] }), S('c', 5, { 2026:['soja'], 2027:['weizen'] })];
    const x = r(l, 2027, 40);
    expect(x.gloez7.ok).toBe(true);                // 3 Kulturen, Mais 62,5 % ≤ 75 %, zwei größte 87,5 % ≤ 95 %
    expect(x.gloez7.text).toMatch(/4 Jahre dieselbe/);
  });
  it('weder noch → nicht erfüllt', () => {
    const l = [S('a', 32, { 2026:['mais'], 2027:['mais'] }), S('b', 8, { 2026:['weizen'], 2027:['weizen'] })];
    expect(r(l, 2027, 40).gloez7.ok).toBe(false);
  });
});

describe('unvollständig', () => {
  it('fehlt für viel Fläche die Kultur, wird aus „passt“ ein „prüfen“', () => {
    const x = r([S('a', 3, { 2027:['brache', false, true] }), S('b', 9, {})], 2027);
    expect(x.div7.ok).toBeNull();
    expect(x.fehlt.ok).toBeNull();
  });
});

describe('GLÖZ 6', () => {
  it('Winterung und Begrünung zählen sicher, Zuckerrübe ist ausgenommen', () => {
    const l = [S('a', 6, { 2027:['weizen', true] }), S('b', 2, { 2027:['mais'] }, { begr:[2026] }), S('c', 2, { 2027:['zuckerruebe'] })];
    expect(r(l, 2027).gloez6.ok).toBe(true);   // nötig max(8 − 2, 5,5) = 6, sicher 8
  });
  it('Grünbrache zählt als bedeckt', () => {
    expect(r([S('a', 4, { 2027:['weizen', true] }), S('b', 6, { 2027:['brache'] })], 2027).gloez6.ok).toBe(true);
  });
  it('sonst offen (Ernterückstände/Mulch sieht die App nicht)', () => {
    const l = [S('a', 4, { 2027:['weizen', true] }), S('b', 6, { 2027:['mais'] })];
    const x = r(l, 2027);
    expect(x.gloez6.ok).toBeNull();
    expect(x.gloez6.schlaege).toEqual(['b']);
  });
});

describe('Bio und UBB', () => {
  it('Hinweis nur, wenn Bio-Flächen da sind', () => {
    const bio = S('b', 4, { 2027:['weizen', true] }); bio.jahre[2027].bio = true;
    const konv = S('k', 6, { 2027:['mais'] });
    expect(r([bio, konv], 2027)['bio-ubb']).toMatchObject({ ok:null, schlaege:['b'] });
    expect(r([konv], 2027)['bio-ubb']).toBeUndefined();
  });
});
