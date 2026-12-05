// Satellit (A11): Bestandeskarte aus Sentinel-2 (NDRE). Reiner Rechenkern ohne Browser- oder Node-Zeug –
// der Hof-Server rechnet damit (server/satellit.ts), die Geräte färben und vergleichen damit (Karte, Heute).
// Quelle: Earth Search v1, Sammlung sentinel-2-c1-l2a (COG, ohne Konto).
// NIE die alte v1-Sammlung sentinel-2-l2a: dort passen Pixelwerte und angegebener Offset nicht zusammen (falsches NDRE).
import type { LatLon } from './geo.ts';

/** Woher die Aufnahmen kommen – Einstellung „satQuelle“ (für den späteren Wechsel auf Earth Search v2 ohne neue Version) */
export type SatQuelle = { stac: string; sammlung: string };
export const SAT_QUELLE: SatQuelle = { stac:'https://earth-search.aws.element84.com/v1', sammlung:'sentinel-2-c1-l2a' };
export function satQuelle(v: unknown): SatQuelle {
  const o = v && typeof v === 'object' ? v as Record<string, unknown> : {};
  // „Https://“ (Handy schreibt groß) wie „https://“ – nur der Schema-Teil wird kleingeschrieben
  const st = typeof o.stac === 'string' ? o.stac.trim().replace(/^https?(?=:\/\/)/i, m => m.toLowerCase()) : '';
  const s = /^https?:\/\/\S+$/.test(st) ? st.replace(/\/+$/, '') : SAT_QUELLE.stac;
  const c = typeof o.sammlung === 'string' && /^[\w.\-]+$/.test(o.sammlung.trim()) ? o.sammlung.trim() : SAT_QUELLE.sammlung;
  return { stac:s, sammlung:c };
}

/** Modul Satellit: Standard AUS (auch beim Musterhof – es löst echte Abfragen aus). Gleiche Regel an Gerät und Hof-Server. */
export function satModulAn(module: unknown): boolean {
  return !!module && typeof module === 'object' && (module as Record<string, unknown>).satellit === true;
}

/** Pflicht-Hinweis laut Copernicus-Rechtshinweis (wörtlich, englisch) */
export const satHinweis = (jahr: number | string) => `Contains modified Copernicus Sentinel data ${jahr}`;

// ---------- Regeln (Bericht A10, Abschnitt 3) ----------
/** gültige SCL-Klassen: 4 Vegetation, 5 offener Boden. Wolken, Schatten, Wasser, Schnee, unklassifiziert = ungültig */
export const SCL_GUELTIG = new Set([4, 5]);
/** Schlag gilt auf einer Aufnahme als wolkenfrei ab diesem Anteil gültiger Pixel … */
export const MIN_ANTEIL = 0.8;
/** … und mit mindestens so vielen gültigen Pixeln (20 m: ein Pixel = 400 m², 20 Pixel ≈ 0,8 ha) */
export const MIN_PIXEL = 20;
/**
 * Vorfilter der Suche: Wolkenangabe der ganzen Kachel (Planung 2026-12-03: 90 statt 60). Der Kachel-Wert sagt über den
 * einzelnen Schlag wenig (A10: 17,8 % Kachel-Wolken, trotzdem 15 von 20 Schlägen bedeckt – und umgekehrt), im Frühjahr und
 * Winter zählt jede freie Aufnahme. Entschieden wird je Schlag über SCL; kostet am Hof-Server rund 15 MB je geprüfter Aufnahme mehr.
 */
export const KACHEL_WOLKEN_MAX = 90;
/** Auflösung der verwendeten Bänder B05, B8A, SCL */
export const RES = 20;

// ---------- WGS84 ↔ UTM (Transverse Mercator, Snyder 1987, „Map Projections – A Working Manual“, S. 61 ff.) ----------
const A = 6378137, F = 1 / 298.257223563, K0 = 0.9996, E2 = F * (2 - F), EP2 = E2 / (1 - E2);
const rad = (d: number) => d * Math.PI / 180, deg = (r: number) => r * 180 / Math.PI;
const mittelMeridian = (zone: number) => rad((zone - 1) * 6 - 180 + 3);
export const utmZone = (lon: number) => Math.floor((lon + 180) / 6) + 1;
const meridianBogen = (p: number) => A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p)
  + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - (35 * E2 ** 3 / 3072) * Math.sin(6 * p));

/** Länge/Breite (Grad) → UTM Ost/Nord (m), Nordhalbkugel */
export function zuUtm(lon: number, lat: number, zone: number): [number, number] {
  const p = rad(lat), n = A / Math.sqrt(1 - E2 * Math.sin(p) ** 2), t = Math.tan(p) ** 2, c = EP2 * Math.cos(p) ** 2, a = Math.cos(p) * (rad(lon) - mittelMeridian(zone));
  const x = K0 * n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t ** 2 + 72 * c - 58 * EP2) * a ** 5 / 120) + 500000;
  const y = K0 * (meridianBogen(p) + n * Math.tan(p) * (a ** 2 / 2 + (5 - t + 9 * c + 4 * c ** 2) * a ** 4 / 24 + (61 - 58 * t + t ** 2 + 600 * c - 330 * EP2) * a ** 6 / 720));
  return [x, y];
}
/** UTM Ost/Nord (m) → Länge/Breite (Grad), Nordhalbkugel */
export function ausUtm(x: number, y: number, zone: number): [number, number] {
  const m = y / K0, mu = m / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256)), e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const n1 = A / Math.sqrt(1 - E2 * Math.sin(p1) ** 2), t1 = Math.tan(p1) ** 2, c1 = EP2 * Math.cos(p1) ** 2;
  const r1 = A * (1 - E2) / (1 - E2 * Math.sin(p1) ** 2) ** 1.5, d = (x - 500000) / (n1 * K0);
  const lat = p1 - (n1 * Math.tan(p1) / r1) * (d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * EP2) * d ** 4 / 24
    + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * EP2 - 3 * c1 ** 2) * d ** 6 / 720);
  const lon = mittelMeridian(zone) + (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * EP2 + 24 * t1 ** 2) * d ** 5 / 120) / Math.cos(p1);
  return [deg(lon), deg(lat)];
}

// ---------- Schlag → Pixel-Fenster und Maske ----------
type XY = [number, number];
/** Ringe eines Schlags (Breite/Länge, erster Ring außen, weitere = Löcher) in UTM */
export const ringeUtm = (geom: LatLon[][], zone: number): XY[][] => geom.map(r => r.map(([la, lo]) => zuUtm(lo, la, zone)));
/** Rechteck (Länge/Breite) um alle Schläge: [W, S, O, N] – Gebiet der STAC-Suche */
export function gebiet(geoms: LatLon[][][]): [number, number, number, number] | null {
  const p = geoms.flatMap(g => g[0] ?? []);
  if (!p.length) return null;
  return [Math.min(...p.map(x => x[1])), Math.min(...p.map(x => x[0])), Math.max(...p.map(x => x[1])), Math.max(...p.map(x => x[0]))];
}
/** Pixel-Fenster [Spalte0, Zeile0, Spalte1, Zeile1) eines Schlags in einem Raster mit Ursprung (ox, oy = linke obere Ecke) */
export function fenster(ringe: XY[][], ox: number, oy: number, res = RES, breite = Infinity, hoehe = Infinity): [number, number, number, number] {
  const xs = ringe[0].map(p => p[0]), ys = ringe[0].map(p => p[1]);
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - ox) / res)), r0 = Math.max(0, Math.floor((oy - Math.max(...ys)) / res));
  const c1 = Math.min(breite, Math.ceil((Math.max(...xs) - ox) / res)), r1 = Math.min(hoehe, Math.ceil((oy - Math.min(...ys)) / res));
  return [c0, r0, Math.max(c0, c1), Math.max(r0, r1)];
}
function imRing(x: number, y: number, r: XY[]) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** Welche Pixel des Fensters gehören zum Schlag (Pixelmitte im Außenring und in keinem Loch) – 1 = ja */
export function innen(ringe: XY[][], w: number, h: number, x0: number, y0: number, res = RES): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const x = x0 + (c + .5) * res, y = y0 - (r + .5) * res;
    if (imRing(x, y, ringe[0]) && !ringe.slice(1).some(l => imRing(x, y, l))) m[r * w + c] = 1;
  }
  return m;
}
/** Anteil gültiger Pixel (SCL 4/5) am Schlag und ihre Zahl – zuerst nur SCL lesen, Bänder nur für wolkenfreie Schläge */
export function gueltigAnteil(scl: ArrayLike<number>, maske: Uint8Array): { innen: number; gueltig: number; anteil: number } {
  let i = 0, g = 0;
  for (let k = 0; k < maske.length; k++) if (maske[k]) { i++; if (SCL_GUELTIG.has(scl[k])) g++; }
  return { innen:i, gueltig:g, anteil:i ? g / i : 0 };
}
export const wolkenfrei = (x: { anteil: number; gueltig: number }) => x.anteil >= MIN_ANTEIL && x.gueltig >= MIN_PIXEL;

// ---------- NDRE, 8-Bit-Raster und Kennzahlen ----------
/** NDRE-Bereich des 8-Bit-Rasters: 1 … 255 ↔ −0,2 … 0,8 (0 = außerhalb/ungültig). Schritt ≈ 0,004 */
const LO = -0.2, HI = 0.8;
export const quant = (v: number) => 1 + Math.round((Math.min(HI, Math.max(LO, v)) - LO) / (HI - LO) * 254);
export const dequant = (b: number) => LO + (b - 1) / 254 * (HI - LO);

/** Quantil (linear zwischen Nachbarn) einer aufsteigend sortierten Liste */
export function quantil(s: ArrayLike<number>, p: number): number {
  if (!s.length) return NaN;
  const i = (s.length - 1) * p, a = Math.floor(i), b = Math.ceil(i);
  return s[a] + (s[b] - s[a]) * (i - a);
}
export type Kennzahlen = { n: number; mittel: number; median: number; p5: number; p25: number; p75: number; p95: number };
export function kennzahlen(werte: number[]): Kennzahlen {
  const s = Float64Array.from(werte).sort();
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return { n:s.length, mittel:r3(s.reduce((a, v) => a + v, 0) / (s.length || 1)), median:r3(quantil(s, .5)), p5:r3(quantil(s, .05)), p25:r3(quantil(s, .25)),
    p75:r3(quantil(s, .75)), p95:r3(quantil(s, .95)) };
}

/**
 * Ein Schlag auf einer Aufnahme: NDRE = (B8A − B05) / (B8A + B05) je gültigem Pixel (Reflexion = DN × scale + offset, Werte
 * aus dem Asset – nie fest annehmen). Ergebnis: Kennzahlen und das 8-Bit-Raster des Fensters (0 außerhalb/ungültig).
 */
export function auswerten(e: { b05: ArrayLike<number>; b8a: ArrayLike<number>; scl: ArrayLike<number>; maske: Uint8Array; scale: number; offset: number }) {
  const raster = new Uint8Array(e.maske.length), werte: number[] = [];
  for (let k = 0; k < e.maske.length; k++) {
    if (!e.maske[k] || !SCL_GUELTIG.has(e.scl[k]) || !e.b05[k] || !e.b8a[k]) continue;   // DN 0 = keine Daten
    const r5 = e.b05[k] * e.scale + e.offset, r8 = e.b8a[k] * e.scale + e.offset;
    if (r5 + r8 <= 0) continue;
    const v = (r8 - r5) / (r8 + r5);
    werte.push(v); raster[k] = quant(v);
  }
  return { ...kennzahlen(werte), raster };
}

// ---------- STAC (Earth Search) ----------
/** Suche: Aufnahmen über dem Gebiet, neuer als `seit` (ISO), Kachel-Wolken < KACHEL_WOLKEN_MAX, älteste zuerst */
export const stacAnfrage = (sammlung: string, bbox: number[], seit: string, bis: string, limit = 50) => ({
  collections:[sammlung], bbox, datetime:`${seit}/${bis}`, limit, query:{ 'eo:cloud_cover':{ lt:KACHEL_WOLKEN_MAX } },
  sortby:[{ field:'properties.datetime', direction:'asc' }] });
export type Szene = { id: string; zeit: string; datum: string; zone: number; wolken: number; bbox: number[]; b05: string; b8a: string; scl: string; scale: number; offset: number };
/** Ein STAC-Item lesen (null = unbrauchbar: fehlende Bänder, keine UTM-Nordzone) */
export function szeneLesen(it: any): Szene | null {
  const p = it?.properties ?? {}, a = it?.assets ?? {};
  const code = Number(p['proj:epsg'] ?? String(p['proj:code'] ?? '').split(':')[1]);
  if (!(code > 32600 && code < 32661)) return null;   // nur UTM-Nordzonen (WGS84)
  const b05 = a.rededge1?.href, b8a = a.nir08?.href, scl = a.scl?.href;
  if (![b05, b8a, scl].every(h => typeof h === 'string' && /^https:\/\//.test(h)) || typeof it.id !== 'string' || typeof p.datetime !== 'string') return null;
  const rb = a.rededge1['raster:bands']?.[0] ?? {}, rb8 = a.nir08['raster:bands']?.[0] ?? {};
  const scale = Number(rb.scale ?? 1), offset = Number(rb.offset ?? 0);
  if (Number(rb8.scale ?? 1) !== scale || Number(rb8.offset ?? 0) !== offset) return null;   // beide Bänder gleich umzurechnen
  // Zeit einheitlich als ISO mit Millisekunden (STAC liefert z. B. „…14.691000Z“) – „neuer als“ wird als Text verglichen
  const t = Date.parse(p.datetime);
  if (!Number.isFinite(t)) return null;
  const zeit = new Date(t).toISOString();
  return { id:it.id, zeit, datum:zeit.slice(0, 10), zone:code - 32600, wolken:Number(p['eo:cloud_cover'] ?? 100),
    bbox:Array.isArray(it.bbox) ? it.bbox.map(Number) : [-180, -90, 180, 90], b05, b8a, scl, scale, offset };
}
/** Überschneiden sich zwei Rechtecke [W, S, O, N]? */
export const ueberlappt = (a: number[], b: number[]) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Einstellung satStand (schreibt nur der Hof-Server, alle Geräte bekommen sie): Stand des letzten Laufs */
export type SatStand = {
  /** Zeitpunkt des letzten Versuchs */ lauf: string;
  /** letzter Versuch ohne Fehler */ ok: boolean; fehler?: string;
  /** letzter Lauf ohne Fehler */ zuletztOk?: string;
  /** Aufnahmezeit der letzten geprüften Aufnahme – der nächste Lauf sucht nur Neueres */ geprueft: string | null;
  /** neue Auswertungen im letzten Lauf */ neu: number;
  /** es gibt noch mehr Aufnahmen – der nächste Lauf kommt bald */ weitere: boolean;
};

// ---------- Geräte: Kulturvergleich und Farbe ----------
/** gespeicherte Auswertung eines Schlags auf einer Aufnahme (Tabelle sat_feld) */
export type SatFeld = { id: string; fieldId: string; datum: string; szene: string; anteil: number; n: number; mittel: number; median: number;
  p5: number; p25: number; p75: number; p95: number; zone: number; x0: number; y0: number; res: number; w: number; h: number; raster: Uint8Array };
/** Bezug je Kultur auf einer Aufnahme: alle gültigen Pixel aller Schläge dieser Kultur */
export type KulturSkala = { kultur: string; schlaege: number; mittel: number; p5: number; p25: number; p95: number };

/**
 * Kulturvergleich einer Aufnahme. kultur: Schlag → Kultur (null = unbekannt, wird nicht verglichen).
 * „deutlich unter“: Median des Schlags unter P25 aller gültigen Pixel derselben Kultur. Kulturen nie mischen;
 * eine Kultur mit nur einem Schlag wird nicht verglichen (kein Bezug).
 */
export function kulturVergleich(zeilen: SatFeld[], kultur: (fieldId: string) => string | null) {
  const je = new Map<string, SatFeld[]>();
  for (const z of zeilen) { const c = kultur(z.fieldId); if (c) (je.get(c) ?? je.set(c, []).get(c)!).push(z); }
  const skalen = new Map<string, KulturSkala>(), unter: string[] = [];
  for (const [c, zs] of je) {
    const w: number[] = [];
    for (const z of zs) for (const b of z.raster) if (b) w.push(dequant(b));
    const k = kennzahlen(w);
    skalen.set(c, { kultur:c, schlaege:zs.length, mittel:k.mittel, p5:k.p5, p25:k.p25, p95:k.p95 });
    if (zs.length >= 2) for (const z of zs) if (z.median < k.p25) unter.push(z.fieldId);
  }
  return { skalen, unter };
}

/** Farbe eines NDRE-Werts relativ zur Kultur: rot (P5) → gelbgrün (Mittel der Kultur) → dunkelgrün (P95) */
const ROT: XY3 = [215, 48, 39], GELBGRUEN: XY3 = [190, 220, 70], DUNKELGRUEN: XY3 = [0, 104, 55];
type XY3 = [number, number, number];
const misch = (a: XY3, b: XY3, t: number): XY3 => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * Math.min(1, Math.max(0, t)))) as XY3;
export function farbe(v: number, s: { p5: number; mittel: number; p95: number }): XY3 {
  if (v <= s.mittel) return misch(ROT, GELBGRUEN, s.mittel > s.p5 ? (v - s.p5) / (s.mittel - s.p5) : 1);
  return misch(GELBGRUEN, DUNKELGRUEN, s.p95 > s.mittel ? (v - s.mittel) / (s.p95 - s.mittel) : 1);
}
export const FARBEN = { rot:ROT, gelbgruen:GELBGRUEN, dunkelgruen:DUNKELGRUEN };

/** Ecken des Rasters als Länge/Breite (für die Karte): [Nordwest, Nordost, Südost, Südwest] */
export function ecken(z: Pick<SatFeld, 'zone' | 'x0' | 'y0' | 'res' | 'w' | 'h'>): LatLon[] {
  const p = (x: number, y: number): LatLon => { const [lo, la] = ausUtm(x, y, z.zone); return [la, lo]; };
  const x1 = z.x0 + z.w * z.res, y1 = z.y0 - z.h * z.res;
  return [p(z.x0, z.y0), p(x1, z.y0), p(x1, y1), p(z.x0, y1)];
}
/** die vier Ecken eines Rasterpixels (NW, NO, SO, SW) als Breite/Länge */
export function pixelEcken(z: Pick<SatFeld, 'zone' | 'x0' | 'y0' | 'res'>, c: number, r: number): LatLon[] {
  const p = (x: number, y: number): LatLon => { const [lo, la] = ausUtm(x, y, z.zone); return [la, lo]; };
  const x = z.x0 + c * z.res, y = z.y0 - r * z.res;
  return [p(x, y), p(x + z.res, y), p(x + z.res, y - z.res), p(x, y - z.res)];
}
