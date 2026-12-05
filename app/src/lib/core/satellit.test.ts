// A11/2 Rechenkern Satellit: UTM, Maske, NDRE, Kennzahlen, Raster, STAC-Items, Kulturvergleich, Farbe – ohne Netz.
// testdaten/s2-ausschnitt.json: echter 12×12-Ausschnitt (20 m) aus sentinel-2-c1-l2a, Aufnahme 2026-10-28, über einem
// erfundenen Rechteck im Weinviertel; dazu ein unabhängig gerechnetes NDRE-Mittel (Formel des A10-Skripts).
import { describe, it, expect } from 'vitest';
import fx from './testdaten/s2-ausschnitt.json';
import { zuUtm, ausUtm, utmZone, quant, dequant, innen, gueltigAnteil, wolkenfrei, auswerten, kennzahlen, quantil, szeneLesen, stacAnfrage,
  kulturVergleich, farbe, FARBEN, satQuelle, SAT_QUELLE, satModulAn, satHinweis, fenster, ringeUtm, ecken, gebiet, ueberlappt, KACHEL_WOLKEN_MAX, type SatFeld } from './satellit';

describe('UTM', () => {
  it('Mittelmeridian: Ost 500 000 m, Nord = 0,9996 × Meridianbogen (45° N: 4 984 944,38 m)', () => {
    const [x, y] = zuUtm(15, 45, 33);
    expect(x).toBeCloseTo(500000, 3);
    expect(Math.abs(y - 0.9996 * 4984944.378)).toBeLessThan(0.5);
  });
  it('hin und zurück auf unter 1 mm (Österreich, Zonen 32 und 33)', () => {
    for (const [lo, la] of [[16.55, 48.546], [9.6, 47.2], [17.1, 48.0], [13.0, 46.5]]) {
      const z = utmZone(lo), [x, y] = zuUtm(lo, la, z), [lo2, la2] = ausUtm(x, y, z);
      expect(Math.abs(lo2 - lo) * 73000 + Math.abs(la2 - la) * 111000).toBeLessThan(0.001);
    }
    expect(utmZone(16.55)).toBe(33); expect(utmZone(9.6)).toBe(32);
  });
  it('Testausschnitt: Mitte des Rechtecks liegt im geholten Fenster (Kachel 33UXP, Ursprung 600000/5400000)', () => {
    const [x, y] = zuUtm(fx.mitte.lon, fx.mitte.lat, 33);
    const c = Math.floor((x - fx.ox) / fx.res), r = Math.floor((fx.oy - y) / fx.res);
    expect(c - fx.fenster[0]).toBe(6); expect(r - fx.fenster[1]).toBe(6);
  });
});

describe('Maske, Wolken, NDRE', () => {
  // Fenster 5 × 4 Pixel ab 600000/5400000; Schlag 3 × 2 Pixel (Spalten 1–3, Zeilen 1–2), Loch = Pixel (2, 1)
  const R = 20, x0 = 600000, y0 = 5400000;
  const q = (c0: number, r0: number, c1: number, r1: number): [number, number][] => [[x0 + c0 * R, y0 - r0 * R], [x0 + c1 * R, y0 - r0 * R], [x0 + c1 * R, y0 - r1 * R], [x0 + c0 * R, y0 - r1 * R]];
  it('Pixelmitte im Schlag, Löcher ausgenommen', () => {
    const m = innen([q(1, 1, 4, 3)], 5, 4, x0, y0, R);
    expect(Array.from(m).reduce((s, v) => s + v, 0)).toBe(6);
    const mitLoch = innen([q(1, 1, 4, 3), q(2, 1, 3, 2)], 5, 4, x0, y0, R);
    expect(Array.from(mitLoch).reduce((s, v) => s + v, 0)).toBe(5);
    expect(mitLoch[1 * 5 + 2]).toBe(0);
  });
  it('Fenster eines Schlags (an den Kachelrand geklemmt)', () => {
    expect(fenster([q(1, 1, 4, 3)], x0, y0, R)).toEqual([1, 1, 4, 3]);
    expect(fenster([q(-3, 1, 2, 3)], x0, y0, R, 5490, 5490)).toEqual([0, 1, 2, 3]);
  });
  it('wolkenfrei erst ab 80 % gültig UND 20 gültigen Pixeln; gültig = SCL 4 und 5', () => {
    const m = new Uint8Array(25).fill(1);
    const scl = Array(25).fill(4); for (let i = 0; i < 5; i++) scl[i] = 9;   // 20 von 25 = 80 %
    expect(gueltigAnteil(scl, m)).toEqual({ innen:25, gueltig:20, anteil:0.8 });
    expect(wolkenfrei(gueltigAnteil(scl, m))).toBe(true);
    scl[5] = 3;   // Wolkenschatten → 19/25
    expect(wolkenfrei(gueltigAnteil(scl, m))).toBe(false);
    expect(wolkenfrei({ anteil:1, gueltig:19 })).toBe(false);
    for (const k of [0, 1, 2, 3, 6, 7, 8, 9, 10, 11]) expect(gueltigAnteil([k], Uint8Array.of(1)).gueltig).toBe(0);
    for (const k of [4, 5]) expect(gueltigAnteil([k], Uint8Array.of(1)).gueltig).toBe(1);
  });
  it('echter Ausschnitt: NDRE-Mittel wie unabhängig gerechnet (scale/offset aus dem Asset)', () => {
    const a = auswerten({ b05:fx.b05, b8a:fx.b8a, scl:fx.scl, maske:new Uint8Array(144).fill(1), scale:fx.scale, offset:fx.offset });
    expect(a.n).toBe(fx.vergleich.gueltig);
    expect(Math.abs(a.mittel - fx.vergleich.ndreMittel)).toBeLessThan(0.0006);
    expect(a.p5).toBeLessThanOrEqual(a.p25); expect(a.p25).toBeLessThanOrEqual(a.median); expect(a.median).toBeLessThanOrEqual(a.p75); expect(a.p75).toBeLessThanOrEqual(a.p95);
    // Raster: jedes gültige Pixel als Byte 1…255, zurückgerechnet auf ±0,002 genau
    const b05 = fx.b05[0] * fx.scale + fx.offset, b8a = fx.b8a[0] * fx.scale + fx.offset;
    expect(Math.abs(dequant(a.raster[0]) - (b8a - b05) / (b8a + b05))).toBeLessThan(0.0021);
  });
  it('Offset nicht vergessen: dieselben Pixel ohne offset ergeben ein anderes NDRE (Falle der alten Sammlung)', () => {
    const m = new Uint8Array(144).fill(1);
    const mit = auswerten({ b05:fx.b05, b8a:fx.b8a, scl:fx.scl, maske:m, scale:fx.scale, offset:fx.offset });
    const ohne = auswerten({ b05:fx.b05, b8a:fx.b8a, scl:fx.scl, maske:m, scale:fx.scale, offset:0 });
    expect(Math.abs(mit.mittel - ohne.mittel)).toBeGreaterThan(0.03);
  });
  it('ungültige Pixel (Wolke, DN 0, außerhalb) zählen nicht und bleiben im Raster 0', () => {
    const a = auswerten({ b05:[1500, 0, 1500, 1500], b8a:[2500, 2500, 2500, 2500], scl:[4, 4, 9, 4], maske:Uint8Array.of(1, 1, 1, 0), scale:1e-4, offset:-0.1 });
    expect(a.n).toBe(1);
    expect(Array.from(a.raster).map(b => b > 0)).toEqual([true, false, false, false]);
    expect(a.mittel).toBeCloseTo((0.15 - 0.05) / (0.15 + 0.05), 3);   // 1500 × 0,0001 − 0,1 = 0,05; 2500 → 0,15
  });
  it('8-Bit: −0,2…0,8 auf 1…255, Werte außerhalb geklemmt', () => {
    expect(quant(-0.2)).toBe(1); expect(quant(0.8)).toBe(255); expect(quant(-1)).toBe(1); expect(quant(2)).toBe(255);
    for (const v of [-0.15, 0, 0.123, 0.5, 0.79]) expect(Math.abs(dequant(quant(v)) - v)).toBeLessThan(0.0021);
  });
  it('Kennzahlen: Quantile linear zwischen Nachbarn', () => {
    expect(quantil([1, 2, 3, 4, 5], 0.25)).toBe(2);
    expect(quantil([0, 10], 0.05)).toBe(0.5);
    expect(kennzahlen([0.1, 0.2, 0.3, 0.4])).toEqual({ n:4, mittel:0.25, median:0.25, p5:0.115, p25:0.175, p75:0.325, p95:0.385 });
  });
});

describe('STAC (Earth Search)', () => {
  const item = (p: Record<string, unknown> = {}, b5: Record<string, unknown> = { scale:1e-4, offset:-0.1 }) => ({ id:'S2C_T33UXP_20261028T095122_L2A', bbox:[15.6, 47.8, 17.1, 48.8],
    properties:{ datetime:'2026-10-28T09:57:14.819Z', 'proj:code':'EPSG:32633', 'eo:cloud_cover':5.9, ...p },
    assets:{ rededge1:{ href:'https://x/B05.tif', 'raster:bands':[b5] }, nir08:{ href:'https://x/B8A.tif', 'raster:bands':[{ scale:1e-4, offset:-0.1 }] }, scl:{ href:'https://x/SCL.tif' } } });
  it('Item lesen: Zone aus proj:code bzw. proj:epsg, Bänder, scale/offset je Asset', () => {
    expect(szeneLesen(item())).toMatchObject({ id:'S2C_T33UXP_20261028T095122_L2A', datum:'2026-10-28', zone:33, scale:1e-4, offset:-0.1, b05:'https://x/B05.tif' });
    expect(szeneLesen(item({ 'proj:code':undefined, 'proj:epsg':32632 }))?.zone).toBe(32);
    expect(szeneLesen(fx.item ? { ...item(), properties:fx.item.properties } : null)?.zone).toBe(33);
  });
  it('unbrauchbar: andere Projektion, fehlendes Band, B05 und B8A verschieden umzurechnen', () => {
    expect(szeneLesen(item({ 'proj:code':'EPSG:3035' }))).toBeNull();
    const ohne = item(); delete (ohne.assets as any).scl;
    expect(szeneLesen(ohne)).toBeNull();
    expect(szeneLesen(item({}, { scale:1e-4, offset:0 }))).toBeNull();
    expect(szeneLesen({ ...item(), assets:{ ...item().assets, scl:{ href:'s3://bucket/SCL.tif' } } })).toBeNull();
  });
  it('Vorfilter Kachel-Wolken: 90 % (Planung) – nur Vorfilter, entschieden wird je Schlag', () => {
    expect(KACHEL_WOLKEN_MAX).toBe(90);
    // eine Aufnahme mit 85 % Kachel-Wolken ist dabei (vorher bei 60 % weggefallen), der Schlag selbst entscheidet über SCL
    expect(szeneLesen(item({ 'eo:cloud_cover':85 }))?.wolken).toBe(85);
    expect(stacAnfrage('c', [0, 0, 1, 1], 'a', 'b').query).toEqual({ 'eo:cloud_cover':{ lt:90 } });
  });

  it('Suche: Gebiet, Zeitraum, Kachel-Wolken < 90 %, älteste zuerst', () => {
    expect(stacAnfrage('sentinel-2-c1-l2a', [16.5, 48.5, 16.6, 48.6], '2026-10-01T00:00:00.000Z', '2026-12-03T00:00:00.000Z', 50)).toEqual({
      collections:['sentinel-2-c1-l2a'], bbox:[16.5, 48.5, 16.6, 48.6], datetime:'2026-10-01T00:00:00.000Z/2026-12-03T00:00:00.000Z', limit:50,
      query:{ 'eo:cloud_cover':{ lt:90 } }, sortby:[{ field:'properties.datetime', direction:'asc' }] });
  });
  it('Gebiet um alle Schläge und Überschneidung', () => {
    const g = gebiet([[[[48.5, 16.5], [48.5, 16.6], [48.6, 16.6]]], [[[48.4, 16.7], [48.45, 16.7], [48.45, 16.75]]]]);
    expect(g).toEqual([16.5, 48.4, 16.75, 48.6]);
    expect(gebiet([])).toBeNull();
    expect(ueberlappt([0, 0, 1, 1], [1, 1, 2, 2])).toBe(true); expect(ueberlappt([0, 0, 1, 1], [1.1, 0, 2, 1])).toBe(false);
  });
  it('Quelle als Einstellung: Standard Earth Search v1 / c1, Unsinn fällt auf den Standard zurück', () => {
    expect(satQuelle(undefined)).toEqual(SAT_QUELLE);
    expect(SAT_QUELLE).toEqual({ stac:'https://earth-search.aws.element84.com/v1', sammlung:'sentinel-2-c1-l2a' });
    expect(satQuelle({ stac:'https://earth-search.aws.element84.com/v2/', sammlung:'sentinel-2-l2a' })).toEqual({ stac:'https://earth-search.aws.element84.com/v2', sammlung:'sentinel-2-l2a' });
    expect(satQuelle({ stac:'ftp://x', sammlung:'a b' })).toEqual(SAT_QUELLE);
  });
  it('Modul Satellit: Standard AUS, nur ausdrücklich EIN', () => {
    expect(satModulAn(undefined)).toBe(false); expect(satModulAn({})).toBe(false); expect(satModulAn({ satellit:'ja' })).toBe(false);
    expect(satModulAn({ satellit:true })).toBe(true);
    expect(satHinweis(2026)).toBe('Contains modified Copernicus Sentinel data 2026');
  });
});

describe('Kulturvergleich und Farbe (Geräte)', () => {
  const z = (fieldId: string, werte: number[]): SatFeld => {
    const k = kennzahlen(werte);
    return { id:fieldId + '@s', fieldId, datum:'2026-10-28', szene:'s', anteil:1, ...k, zone:33, x0:0, y0:0, res:20, w:werte.length, h:1, raster:Uint8Array.from(werte.map(quant)) };
  };
  it('„deutlich unter“ = Median des Schlags unter P25 aller Pixel derselben Kultur; Kulturen nie gemischt; eine Kultur mit 1 Schlag nicht verglichen', () => {
    const zeilen = [z('a', [0.40, 0.42, 0.44, 0.46]), z('b', [0.41, 0.43, 0.45, 0.47]), z('c', [0.20, 0.22, 0.24, 0.26]),   // Weizen: c deutlich unter
      z('m', [0.05, 0.06, 0.07, 0.08])];                                                                               // Mais allein
    const kultur = (f: string) => ({ a:'WW', b:'WW', c:'WW', m:'KM' } as Record<string, string>)[f];
    const r = kulturVergleich(zeilen, kultur);
    expect(r.unter).toEqual(['c']);
    // P25 der 12 Weizen-Pixel von Hand: sortiert 0.20 0.22 0.24 0.26 0.40 0.41 0.42 0.43 0.44 0.45 0.46 0.47 → Index 2,75 → 0.255
    expect(Math.abs(r.skalen.get('WW')!.p25 - 0.255)).toBeLessThan(0.004);
    expect(r.skalen.get('KM')!.schlaege).toBe(1);
    expect(r.unter).not.toContain('m');
    // ohne Kultur: nicht verglichen
    expect(kulturVergleich(zeilen, f => f === 'c' ? null : kultur(f)).unter).toEqual([]);
  });
  it('Farbe relativ: rot (P5) → gelbgrün (Mittel der Kultur) → dunkelgrün (P95), außerhalb geklemmt', () => {
    const s = { p5:0.1, mittel:0.3, p95:0.5 };
    expect(farbe(0.1, s)).toEqual(FARBEN.rot); expect(farbe(0, s)).toEqual(FARBEN.rot);
    expect(farbe(0.3, s)).toEqual(FARBEN.gelbgruen);
    expect(farbe(0.5, s)).toEqual(FARBEN.dunkelgruen); expect(farbe(0.9, s)).toEqual(FARBEN.dunkelgruen);
  });
  it('Ecken des Rasters für die Karte: zurück in UTM auf unter 1 cm', () => {
    const geom: [number, number][][] = [[[48.54, 16.54], [48.54, 16.56], [48.552, 16.56], [48.552, 16.54]]];
    const ringe = ringeUtm(geom, 33), f = fenster(ringe, 600000, 5400000, 20);
    const zz = { zone:33, x0:600000 + f[0] * 20, y0:5400000 - f[1] * 20, res:20, w:f[2] - f[0], h:f[3] - f[1] };
    const e = ecken(zz);
    const [x, y] = zuUtm(e[0][1], e[0][0], 33);
    expect(Math.abs(x - zz.x0) + Math.abs(y - zz.y0)).toBeLessThan(0.01);
    // Fenster umschließt den Schlag
    expect(e[0][0]).toBeGreaterThanOrEqual(48.552); expect(e[2][0]).toBeLessThanOrEqual(48.54);
  });
});
