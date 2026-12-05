import { describe, it, expect } from 'vitest';
import { mgiLambertToWgs, readShp, readDbf, amaSchlaege, cropOfSnar, groupOfSnar, matchFields, unzip, invekosCollections, invekosSchlag, type AmaSchlag } from './ama';
import { areaHa, type LatLon } from './geo';

describe('MGI Austria Lambert → WGS84', () => {
  it('Ursprung der Projektion liegt bei 47,5° N / 13,333° O (plus Datumsverschiebung von gut 100 m)', () => {
    const [la, lo] = mgiLambertToWgs(400000, 400000);
    expect(la).toBeCloseTo(47.5, 2);
    expect(lo).toBeCloseTo(13.3333, 2);
  });
  it('Wien liegt in Österreich und Abstände stimmen (1 km Rechtswert ≈ 1 km)', () => {
    const a = mgiLambertToWgs(625000, 483000), b = mgiLambertToWgs(626000, 483000);
    expect(a[0]).toBeGreaterThan(48.1); expect(a[0]).toBeLessThan(48.4);
    expect(a[1]).toBeGreaterThan(16.2); expect(a[1]).toBeLessThan(16.5);
    const km = (b[1] - a[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180);
    expect(km).toBeCloseTo(1, 1);
  });
});

// kleines Shapefile im Speicher bauen: ein Quadrat 100 × 100 m
function shpSquare(x0: number, y0: number, s = 100) {
  const pts = [[x0, y0], [x0, y0 + s], [x0 + s, y0 + s], [x0 + s, y0], [x0, y0]];
  const rec = 44 + 4 + pts.length * 16, buf = new ArrayBuffer(100 + 8 + rec), v = new DataView(buf);
  v.setInt32(0, 9994); v.setInt32(24, (100 + 8 + rec) / 2); v.setInt32(28, 1000, true); v.setInt32(32, 5, true);
  v.setInt32(100, 1); v.setInt32(104, rec / 2);
  const s0 = 108; v.setInt32(s0, 5, true); v.setInt32(s0 + 36, 1, true); v.setInt32(s0 + 40, pts.length, true); v.setInt32(s0 + 44, 0, true);
  pts.forEach(([x, y], i) => { v.setFloat64(s0 + 48 + i * 16, x, true); v.setFloat64(s0 + 56 + i * 16, y, true); });
  return buf;
}
function dbf(rows: Record<string, string>[]) {
  const names = Object.keys(rows[0]), len = 30, head = 32 + names.length * 32 + 1, rlen = 1 + names.length * len;
  const b = new Uint8Array(head + rows.length * rlen + 1), v = new DataView(b.buffer);
  b[0] = 3; v.setUint32(4, rows.length, true); v.setUint16(8, head, true); v.setUint16(10, rlen, true);
  names.forEach((n, i) => { for (let k = 0; k < n.length; k++) b[32 + i * 32 + k] = n.charCodeAt(k); b[32 + i * 32 + 11] = 67; b[32 + i * 32 + 16] = len; });
  b[head - 1] = 0x0d;
  rows.forEach((r, j) => { const o = head + j * rlen; b[o] = 0x20; names.forEach((n, i) => { const t = r[n].padEnd(len); for (let k = 0; k < len; k++) b[o + 1 + i * len + k] = t.charCodeAt(k) & 0xff; }); });
  return b.buffer;
}

describe('Shapefile', () => {
  it('liest Polygon und Sachdaten (Umlaute in Windows-1252)', () => {
    const g = readShp(shpSquare(635000, 470000));
    expect(g).toHaveLength(1); expect(g[0][0]).toHaveLength(5);
    const r = readDbf(dbf([{ FSNAME:'GRÜNBRACHE' }]));
    expect(r[0].FSNAME).toBe('GRÜNBRACHE');
  });
  it('macht daraus Schläge mit Jahr, Kultur und 1 ha Fläche', () => {
    const s = amaSchlaege({
      'x.shp':shpSquare(635000, 470000),
      'x.dbf':dbf([{ FART:'MFA2026', FSNR:'3.00000', FSNAME:'BRÜNDL FELD  54', SLNR:'1', SNAR_CODE:'138', SNAR:'WINTERWEICHWEIZEN', CODES:'', BEGR_VAR:'', FLAECHE_NE:'1.0000' }]),
    });
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ year:2026, fs:3, sl:1, fsName:'Bründl Feld 54', snar:'Winterweichweizen', ha:1 });
    expect(areaHa(s[0].geom)).toBeCloseTo(1, 2);
  });
});

describe('Kulturen', () => {
  it('ordnet Schlagnutzungsarten zu', () => {
    expect(cropOfSnar('WINTERWEICHWEIZEN')).toBe('WW');
    expect(cropOfSnar('KÖRNERMAIS')).toBe('KM');
    expect(cropOfSnar('GRÜNBRACHE')).toBe('BR');
    expect(cropOfSnar('HIRSE')).toBeNull();
    expect([cropOfSnar('WINTERHARTWEIZEN (DURUM)'), cropOfSnar('SOMMERHARTWEIZEN (DURUM)'), cropOfSnar('ACKERBOHNEN (PFERDEBOHNEN)')]).toEqual(['WDU', 'SDU', 'AB']);
    expect(groupOfSnar('WINTERHARTWEIZEN (DURUM)')).toBe('getr');
  });
});

describe('Zuordnung zu Schlägen der App', () => {
  const sq = (la: number, lo: number, d = .001): LatLon[][] => [[[la, lo], [la + d, lo], [la + d, lo + d], [la, lo + d], [la, lo]]];
  const S = (fs: number, sl: number, snar: string, geom: LatLon[][], fsName = 'A'): AmaSchlag => ({ year:2026, fs, fsName, sl, snarCode:'', snar, codes:'', oepul:'', ha:1, geom });
  it('mit Grenze nach Überdeckung, ohne Grenze nach Name; Rest ist frei', () => {
    const a = S(1, 1, 'Winterweichweizen', sq(48, 16)), b = S(2, 1, 'Hirse', sq(48.01, 16), 'Kleines Feld'), c = S(3, 1, 'Grünbrache', sq(48.02, 16));
    const m = matchFields([{ id:'f1', name:'X', geom:sq(48.0001, 16.0001, .0008) }, { id:'f2', name:'KLEINES FELD', geom:null }], [a, b, c]);
    expect(m.hits.get('f1')!.get(2026)![0].s).toBe(a);
    expect(m.hits.get('f2')!.get(2026)![0].s).toBe(b);
    expect(m.free).toEqual([c]);
  });
});

describe('Offene INVEKOS-Daten', () => {
  it('nimmt je Jahr den letzten Stand', () => {
    const m = invekosCollections(['i009501:invekos_schlaege_2021_polygon', 'i009501:invekos_schlaege_2024_1_polygon', 'i009501:invekos_schlaege_2024_2_polygon', 'i009501:invekos_schlaege_2024_2_point']);
    expect([...m]).toEqual([[2021, 'i009501:invekos_schlaege_2021_polygon'], [2024, 'i009501:invekos_schlaege_2024_2_polygon']]);
  });
  it('liest ein Feature (Länge/Breite → Breite/Länge)', () => {
    const s = invekosSchlag({ properties:{ fs_kennung:115784498, geo_id:111257116, snar_code:'138', snar_bezeichnung:'WINTERWEICHWEIZEN', sl_flaeche_brutto_ha:4.86 },
      geometry:{ type:'Polygon', coordinates:[[[16.53, 48.08], [16.54, 48.08], [16.54, 48.09], [16.53, 48.08]]] } }, 2025)!;
    expect(s).toMatchObject({ year:2025, snar:'Winterweichweizen', ha:4.86, src:'open' });
    expect(s.geom[0][0]).toEqual([48.08, 16.53]);
  });
});

describe('ZIP', () => {
  it('entpackt gespeicherte und gepackte Dateien', async () => {
    // ZIP mit einer gepackten Datei „a.txt“ = "hallo hallo hallo"
    const data = new TextEncoder().encode('hallo hallo hallo');
    const packed = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const name = new TextEncoder().encode('a.txt'), lh = 30 + name.length, ch = 46 + name.length;
    const z = new Uint8Array(lh + packed.length + ch + 22), v = new DataView(z.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(8, 8, true); v.setUint32(18, packed.length, true); v.setUint32(22, data.length, true); v.setUint16(26, name.length, true); z.set(name, 30); z.set(packed, lh);
    const c = lh + packed.length;
    v.setUint32(c, 0x02014b50, true); v.setUint16(c + 10, 8, true); v.setUint32(c + 20, packed.length, true); v.setUint32(c + 24, data.length, true); v.setUint16(c + 28, name.length, true); v.setUint32(c + 42, 0, true); z.set(name, c + 46);
    const e = c + ch; v.setUint32(e, 0x06054b50, true); v.setUint16(e + 8, 1, true); v.setUint16(e + 10, 1, true); v.setUint32(e + 12, ch, true); v.setUint32(e + 16, c, true);
    const f = await unzip(z.buffer);
    expect(new TextDecoder().decode(f['a.txt'])).toBe('hallo hallo hallo');
  });
});
