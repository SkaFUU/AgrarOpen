// Geodaten: Fläche, Ausdünnen, Punkt im Schlag (Einlesen von Grenzen: kml.ts, ama.ts)

export type LatLon = [number, number];
export type XY = [number, number];   // Ost, Nord in Metern

// Lokale Ebene um einen Bezugspunkt (Meter) – genau genug für einzelne Schläge
const D = Math.PI / 180;
const mLat = (la: number) => 111132.92 - 559.82 * Math.cos(2 * la * D) + 1.175 * Math.cos(4 * la * D) - 0.0023 * Math.cos(6 * la * D);
const mLon = (la: number) => 111412.84 * Math.cos(la * D) - 93.5 * Math.cos(3 * la * D) + 0.118 * Math.cos(5 * la * D);
export const toLatLon = (lat0: number, lon0: number, e: number, n: number): LatLon => { const la = lat0 + n / mLat(lat0); return [la, lon0 + e / mLon(la)]; };
export const toLocal = (lat0: number, lon0: number, [la, lo]: LatLon): XY => [(lo - lon0) * mLon(la), (la - lat0) * mLat(lat0)];

/** Fläche eines Rings in m² (Gauß'sche Trapezformel) */
export const ringArea = (r: XY[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

/** Fläche eines Schlags in ha: Außengrenze minus Innengrenzen */
export function areaHa(rings: LatLon[][]) {
  if (!rings.length || !rings[0].length) return 0;
  const [lat0, lon0] = rings[0][0], loc = rings.map(r => r.map(p => toLocal(lat0, lon0, p)));
  return (ringArea(loc[0]) - loc.slice(1).reduce((s, r) => s + ringArea(r), 0)) / 10000;
}

/** Punkte ausdünnen (Douglas-Peucker), tol in Metern */
export function simplify(pts: XY[], tol = 0.3): XY[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st: [number, number][] = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop()!; let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/** Geschlossene Grenze: beim Punkt teilen, der am weitesten vom ersten entfernt ist, sonst fällt sie zu einer Linie zusammen */
export function simplifyRing(r: XY[], tol = 0.3): XY[] {
  let k = 0, md = 0;
  r.forEach((p, i) => { const d = Math.hypot(p[0] - r[0][0], p[1] - r[0][1]); if (d > md) { md = d; k = i; } });
  return simplify(r.slice(0, k + 1), tol).concat(simplify(r.slice(k).concat([r[0]]), tol).slice(1, -1));
}

export type ImportedField = { name: string; ha: number; geom: LatLon[][]; split?: boolean };
/** Ganzes Feld markieren, wenn es auch geteilt vorliegt ("X 1", "X 2" … ergeben zusammen X) */
export function markSplit(fields: ImportedField[]) {
  for (const f of fields) {
    const parts = fields.filter(g => g !== f && g.name.startsWith(f.name + ' ') && /^\d+$/.test(g.name.slice(f.name.length + 1)));
    const sum = parts.reduce((s, g) => s + g.ha, 0);
    f.split = parts.length > 1 && Math.abs(sum - f.ha) < 0.05 * f.ha;
  }
  return fields;
}

/** Mitte (Schwerpunkt der Eckpunkte) mehrerer Schläge, z. B. für das Wetter */
export function center(rings: LatLon[][]): LatLon | null {
  const pts = rings.flat(); if (!pts.length) return null;
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

/** Liegt der Punkt im Ring? (Strahlverfahren) */
export function inRing([y, x]: LatLon, r: LatLon[]) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [yi, xi] = r[i], [yj, xj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
