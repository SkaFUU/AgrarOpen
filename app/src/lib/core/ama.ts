// eAMA-Export (INVEKOS-GIS → Extras → GIS-Datenexport → Shapefile) einlesen: Schläge mit Kultur, Fläche und Grenze.
// Reines TypeScript ohne Bibliotheken – läuft im Browser und in Node (Tests).
// Spalten laut Export „MFA<Jahr> … FLSL“: FART (MFA2026), FSNR/FSNAME (Feldstück), SLNR (Schlag), SNAR_CODE/SNAR (Schlagnutzungsart),
// CODES (z. B. DIV, MS, GI), BEGR_VAR (ÖPUL-Begrünungsvariante), FLAECHE_NE (Nettofläche ha). Koordinaten: MGI Austria Lambert (EPSG:31287).
import { inRing, type LatLon } from './geo';

// ---------- MGI Austria Lambert (EPSG:31287) → WGS84 ----------
const D = Math.PI / 180;
const BESSEL = { a:6377397.155, f:1 / 299.1528128 }, WGS = { a:6378137, f:1 / 298.257223563 };
// Lambert-Kegelprojektion mit zwei Breitenkreisen (Snyder, Map Projections, 15-2 ff.)
const LCC = { lat1:46 * D, lat2:49 * D, lat0:47.5 * D, lon0:(13 + 1 / 3) * D, fe:400000, fn:400000 };
const eB = Math.sqrt(2 * BESSEL.f - BESSEL.f ** 2);
const mF = (p: number) => Math.cos(p) / Math.sqrt(1 - (eB * Math.sin(p)) ** 2);
const tF = (p: number) => Math.tan(Math.PI / 4 - p / 2) / ((1 - eB * Math.sin(p)) / (1 + eB * Math.sin(p))) ** (eB / 2);
const n = (Math.log(mF(LCC.lat1)) - Math.log(mF(LCC.lat2))) / (Math.log(tF(LCC.lat1)) - Math.log(tF(LCC.lat2)));
const F = mF(LCC.lat1) / (n * tF(LCC.lat1) ** n), rho0 = BESSEL.a * F * tF(LCC.lat0) ** n;
// Datum MGI → WGS84, 7 Parameter (EPSG:1618, Positionsvektor wie +towgs84 in PROJ)
const H = { tx:577.326, ty:90.129, tz:463.919, rx:5.137, ry:1.474, rz:5.297, s:2.4232 };

function toEcef(lat: number, lon: number, el: { a: number; f: number }): [number, number, number] {
  const e2 = 2 * el.f - el.f ** 2, N = el.a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return [N * Math.cos(lat) * Math.cos(lon), N * Math.cos(lat) * Math.sin(lon), N * (1 - e2) * Math.sin(lat)];
}
function fromEcef([x, y, z]: [number, number, number], el: { a: number; f: number }): [number, number] {
  const e2 = 2 * el.f - el.f ** 2, p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - e2));
  for (let i = 0; i < 6; i++) { const N = el.a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2); lat = Math.atan2(z + e2 * N * Math.sin(lat), p); }
  return [lat, Math.atan2(y, x)];
}
/** Rechtswert/Hochwert MGI Austria Lambert in Meter → [Breite, Länge] WGS84 (genau auf etwa 1 m) */
export function mgiLambertToWgs(x: number, y: number): LatLon {
  const dx = x - LCC.fe, dy = rho0 - (y - LCC.fn);
  const rho = Math.sign(n) * Math.hypot(dx, dy), theta = Math.atan2(dx, dy);
  const t = (rho / (BESSEL.a * F)) ** (1 / n), lon = theta / n + LCC.lon0;
  let lat = Math.PI / 2 - 2 * Math.atan(t);
  for (let i = 0; i < 8; i++) lat = Math.PI / 2 - 2 * Math.atan(t * ((1 - eB * Math.sin(lat)) / (1 + eB * Math.sin(lat))) ** (eB / 2));
  const [X, Y, Z] = toEcef(lat, lon, BESSEL), r = (v: number) => v / 3600 * D, k = 1 + H.s * 1e-6;
  const w: [number, number, number] = [
    H.tx + k * (X - r(H.rz) * Y + r(H.ry) * Z),
    H.ty + k * (r(H.rz) * X + Y - r(H.rx) * Z),
    H.tz + k * (-r(H.ry) * X + r(H.rx) * Y + Z),
  ];
  const [la, lo] = fromEcef(w, WGS);
  return [Math.round(la / D * 1e7) / 1e7, Math.round(lo / D * 1e7) / 1e7];
}

// ---------- Shapefile (.shp Polygone, .dbf Sachdaten) ----------
export type XYRing = [number, number][];
/** Polygone aus einer .shp-Datei: je Datensatz eine Liste von Ringen (Außengrenze + Löcher) */
export function readShp(buf: ArrayBuffer): XYRing[][] {
  const v = new DataView(buf), out: XYRing[][] = [];
  let o = 100;
  while (o + 8 <= v.byteLength) {
    const len = v.getInt32(o + 4) * 2, s = o + 8, type = v.getInt32(s, true);
    if (type === 5 || type === 15 || type === 25) {   // Polygon (auch mit Z/M)
      const np = v.getInt32(s + 36, true), npt = v.getInt32(s + 40, true), pts0 = s + 44 + 4 * np;
      const parts = Array.from({ length:np }, (_, i) => v.getInt32(s + 44 + 4 * i, true));
      out.push(parts.map((p, i) => {
        const end = i + 1 < np ? parts[i + 1] : npt, ring: XYRing = [];
        for (let k = p; k < end; k++) ring.push([v.getFloat64(pts0 + 16 * k, true), v.getFloat64(pts0 + 16 * k + 8, true)]);
        return ring;
      }));
    } else out.push([]);
    o = s + len;
  }
  return out;
}
/** Sachdaten aus einer .dbf-Datei (dBASE III). Text in Windows-1252, wie ihn die AMA exportiert */
export function readDbf(buf: ArrayBuffer): Record<string, string>[] {
  const v = new DataView(buf), b = new Uint8Array(buf), dec = new TextDecoder('windows-1252');
  const count = v.getUint32(4, true), head = v.getUint16(8, true), rlen = v.getUint16(10, true);
  const fields: { name: string; len: number }[] = [];
  for (let o = 32; b[o] !== 0x0d && o < head; o += 32) fields.push({ name:dec.decode(b.subarray(o, o + 11)).replace(/\0.*$/s, ''), len:b[o + 16] });
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < count; i++) {
    let o = head + i * rlen;
    if (b[o] === 0x2a) continue;   // gelöscht
    o++;
    const r: Record<string, string> = {};
    for (const f of fields) { r[f.name] = dec.decode(b.subarray(o, o + f.len)).trim(); o += f.len; }
    rows.push(r);
  }
  return rows;
}

// ---------- ZIP (so kommt der Export aus eAMA) ----------
/** Dateien aus einer ZIP-Datei; nur „gespeichert“ und „deflate“ (wie alle üblichen ZIP-Programme) */
export async function unzip(buf: ArrayBuffer): Promise<Record<string, ArrayBuffer>> {
  const v = new DataView(buf), b = new Uint8Array(buf), out: Record<string, ArrayBuffer> = {};
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Keine ZIP-Datei.');
  let o = v.getUint32(e + 16, true);
  const n = v.getUint16(e + 10, true), dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = v.getUint16(o + 10, true), size = v.getUint32(o + 20, true), nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true);
    const local = v.getUint32(o + 42, true), name = dec.decode(b.subarray(o + 46, o + 46 + nl));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = b.slice(start, start + size);
    if (!name.endsWith('/')) {
      if (method === 0) out[name] = data.buffer;
      else if (method === 8) out[name] = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    }
    o += 46 + nl + xl + cl;
  }
  return out;
}

// ---------- Schläge ----------
export type AmaSchlag = {
  year: number;            // Antragsjahr = Erntejahr
  fs: number; fsName: string; sl: number;
  snarCode: string; snar: string; codes: string; oepul: string;
  ha: number; geom: LatLon[][];
  /** file = eigener Export aus eAMA; open = offene INVEKOS-Daten (auch Schläge der Nachbarn, ohne Namen) */
  src?: 'file' | 'open';
};

// ---------- Offene INVEKOS-Daten (AMA, CC BY 4.0): Schläge ganz Österreichs je Jahr, abfragbar nach Gebiet ----------
export const INVEKOS_API = 'https://gis.lfrz.gv.at/api/geodata/i009501/ogc/features/v1';
/** Je Jahr die Sammlung mit Polygonen; gibt es mehrere Stände (2024_1, 2024_2), gilt der spätere */
export function invekosCollections(ids: string[]): Map<number, string> {
  const m = new Map<number, { id: string; v: number }>();
  for (const id of ids) {
    const r = /invekos_schlaege_(\d{4})(?:_(\d))?_polygon$/.exec(id); if (!r) continue;
    const y = Number(r[1]), v = Number(r[2] ?? 0);
    if (!m.has(y) || m.get(y)!.v < v) m.set(y, { id, v });
  }
  return new Map([...m].sort((a, b) => a[0] - b[0]).map(([y, x]) => [y, x.id]));
}
/** Ein Feature der OGC-API (GeoJSON, Länge/Breite) → Schlag */
export function invekosSchlag(f: { properties: Record<string, any>; geometry: { type: string; coordinates: any } }, year: number): AmaSchlag | null {
  const g = f.geometry; if (!g) return null;
  const polys: number[][][][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  if (!polys.length) return null;
  const big = polys.sort((a, b) => b[0].length - a[0].length)[0];   // Mehrteilige: größter Teil reicht für die Zuordnung
  const p = f.properties;
  return { year, fs:Number(p.fs_kennung ?? 0), fsName:'', sl:Number(p.geo_id ?? 0), snarCode:String(p.snar_code ?? ''), snar:title(String(p.snar_bezeichnung ?? '')),
    codes:'', oepul:'', ha:Number(p.sl_flaeche_brutto_ha ?? 0), geom:big.map(r => r.map(([lo, la]) => [la, lo] as LatLon)), src:'open' };
}
const title = (s: string) => s.toLowerCase().replace(/(^|[\s(\-/])(\p{L})/gu, (_, a, c) => a + c.toUpperCase());

/** Aus den Dateien eines Exports (Name → Inhalt; .shp und .dbf mit gleichem Namen) die Schläge lesen */
export function amaSchlaege(files: Record<string, ArrayBuffer>): AmaSchlag[] {
  const out: AmaSchlag[] = [];
  for (const [name, shp] of Object.entries(files)) {
    if (!/\.shp$/i.test(name)) continue;
    const base = name.replace(/\.shp$/i, ''), dbfName = Object.keys(files).find(k => k.toLowerCase() === (base + '.dbf').toLowerCase());
    if (!dbfName) continue;
    const geoms = readShp(shp), rows = readDbf(files[dbfName]);
    rows.forEach((r, i) => {
      if (!('SNAR' in r) || !('FSNR' in r)) return;   // kein Schlag-Export
      const year = Number(/(\d{4})/.exec(r.FART ?? '')?.[1] ?? /MFA(\d{4})/.exec(base)?.[1] ?? 0);
      out.push({
        year, fs:Math.round(Number(r.FSNR)), fsName:title(r.FSNAME.replace(/\s+/g, ' ')), sl:Math.round(Number(r.SLNR ?? 1)),
        snarCode:r.SNAR_CODE ?? '', snar:title(r.SNAR ?? ''), codes:r.CODES ?? '', oepul:r.BEGR_VAR ?? '',
        ha:Number(r.FLAECHE_NE || r.FLAECHE_BR || 0),
        geom:(geoms[i] ?? []).map(ring => ring.map(([x, y]) => mgiLambertToWgs(x, y))), src:'file',
      });
    });
  }
  return out;
}

/** Noch keine Kultur beantragt (neuer Antrag, z. B. MFA2027 im Herbst: Schläge vorbelegt, Nutzung „NICHT DEFINIERT“, Code 000) */
export const noCrop = (s: Pick<AmaSchlag, 'snarCode' | 'snar'>) => !s.snar || /^0+$/.test(s.snarCode) || /nicht definiert/i.test(s.snar);

/** Schlagnutzungsart → Kultur der App (nach Name, die Codes ändern sich gelegentlich). null = keine passende */
export function cropOfSnar(snar: string): string | null {
  const s = snar.toUpperCase();
  const T: [RegExp, string][] = [
    [/WINTERWEICHWEIZEN|^WINTERWEIZEN/, 'WW'], [/WINTERHARTWEIZEN|WINTERDURUM/, 'WDU'], [/HARTWEIZEN|DURUM/, 'SDU'], [/ACKERBOHNE|PFERDEBOHNE/, 'AB'],[/WINTERBRAUGERSTE/, 'WBG'], [/SOMMERBRAUGERSTE|BRAUGERSTE/, 'SBG'], [/WINTERGERSTE/, 'WG'], [/SOMMERGERSTE/, 'SG'], [/TRITICALE/, 'TR'],
    [/ROGGEN/, 'RO'], [/DINKEL/, 'DI'], [/HAFER/, 'HA'], [/KÖRNERMAIS|CORN-COB/, 'KM'], [/SILOMAIS|GRÜNMAIS/, 'SM'],
    [/SOJA/, 'SO'], [/KÖRNERERBSE|FUTTERERBSE/, 'EB'], [/ZUCKERRÜBE/, 'ZR'], [/WINTERRAPS/, 'WR'], [/SONNENBLUME/, 'SB'],
    [/ÖLKÜRBIS/, 'KU'], [/BRACHE/, 'BR'], [/WIESE|WEIDE|GRÜNLAND|HUTWEIDE|ALM/, 'GL'],
  ];
  return T.find(([r]) => r.test(s))?.[1] ?? null;
}
/** Gruppe für eine neue, eigene Kultur aus der Schlagnutzungsart (für die Fruchtfolgeregeln) */
export const groupOfSnar = (snar: string) => /WEIZEN|GERSTE|ROGGEN|HAFER|HIRSE|TRITICALE|DINKEL|EMMER|EINKORN|BUCHWEIZEN/i.test(snar) ? 'getr'
  : /MAIS/i.test(snar) ? 'mais' : /BOHNE|ERBSE|LINSE|LUPINE|WICKE|KLEE|LUZERNE/i.test(snar) ? 'leg' : '-';

// ---------- Zuordnung zu vorhandenen Schlägen ----------
/** Punkte gleichmäßig im Inneren einer Grenze (für ungefähre Überdeckung, ohne Polygon-Verschneidung) */
export function samplePoints(geom: LatLon[][], n = 120): LatLon[] {
  const outer = geom[0]; if (!outer?.length) return [];
  const la = outer.map(p => p[0]), lo = outer.map(p => p[1]);
  const [a, b, c, d] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
  const k = Math.ceil(Math.sqrt(n * 2)), pts: LatLon[] = [];
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const p: LatLon = [a + (b - a) * (i + .5) / k, c + (d - c) * (j + .5) / k];
    if (inRing(p, outer) && !geom.slice(1).some(h => inRing(p, h))) pts.push(p);
  }
  return pts;
}
export const inGeom = (p: LatLon, geom: LatLon[][]) => !!geom[0] && inRing(p, geom[0]) && !geom.slice(1).some(h => inRing(p, h));

const norm = (s: string) => s.toUpperCase().replace(/ß/g, 'SS').replace(/[^A-Z0-9ÄÖÜ]+/g, ' ').trim();
export type FieldGeo = { id: string; name: string; geom: LatLon[][] | null };
export type Hit = { s: AmaSchlag; share: number };
/**
 * Welcher eAMA-Schlag gehört zu welchem Schlag der App – je Antragsjahr.
 * Mit Grenze: Anteil der Fläche des App-Schlags, den der eAMA-Schlag überdeckt (größter zuerst).
 * Ohne Grenze: gleicher Name. free = eAMA-Schläge, die zu keinem App-Schlag gehören (überwiegend außerhalb aller Grenzen).
 */
export function matchFields(fields: FieldGeo[], sl: AmaSchlag[]) {
  const years = [...new Set(sl.map(s => s.year))].sort();
  const hits = new Map<string, Map<number, Hit[]>>();
  for (const f of fields) {
    const m = new Map<number, Hit[]>();
    for (const y of years) {
      const of = sl.filter(s => s.year === y);
      let h: Hit[] = [];
      if (f.geom?.[0]?.length) {
        const pts = samplePoints(f.geom);
        if (pts.length) h = of.map(s => ({ s, share:pts.filter(p => inGeom(p, s.geom)).length / pts.length })).filter(x => x.share >= .05);
      } else {
        h = of.filter(s => norm(s.fsName) === norm(f.name)).map(s => ({ s, share:1 / Math.max(1, of.filter(t => t.fs === s.fs).length) }));
      }
      if (h.length) m.set(y, h.sort((a, b) => b.share - a.share));
    }
    hits.set(f.id, m);
  }
  const withGeom = fields.filter(f => f.geom?.[0]?.length);
  const used = new Set([...hits.values()].flatMap(m => [...m.values()].flatMap(h => h.filter(x => x.share >= .5).map(x => x.s))));
  const free = sl.filter(s => {
    if (used.has(s)) return false;
    const p = samplePoints(s.geom, 60);
    return !p.length || p.filter(q => withGeom.some(f => inGeom(q, f.geom!))).length < p.length / 2;
  });
  return { years, hits, free };
}
