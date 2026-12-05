// Feldgrenzen aus KML lesen (Google Earth, QGIS, Traktor-Terminals, AgOpenGPS „Field.kml“ …).
// Ohne DOM, damit es überall läuft (auch in den Tests): ein kleiner Tag-Leser reicht für KML.
//
// Hat die Datei einen Ordner „Boundaries“ (AgOpenGPS), zählen nur die Flächen darin – sonst kämen
// die bearbeiteten Streifen (Ordner „Sections“) als eigene Schläge mit.
import { areaHa, simplifyRing, toLatLon, toLocal, type ImportedField, type LatLon } from './geo';

type Poly = { outer: LatLon[]; inner: LatLon[][] };
type Mark = { name: string; folders: string[]; polys: Poly[] };

const text = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();

/** "lon,lat[,höhe] lon,lat …" → [Breite, Länge]; doppelter Schlusspunkt weg */
function coords(s: string): LatLon[] {
  const out: LatLon[] = [];
  for (const t of s.trim().split(/\s+/)) {
    const [lo, la] = t.split(',').map(Number);
    if (isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) out.push([la, lo]);
  }
  if (out.length > 1 && out[0][0] === out.at(-1)![0] && out[0][1] === out.at(-1)![1]) out.pop();
  return out;
}

/** Alle Placemarks mit Flächen, samt Ordnern, in denen sie liegen */
export function kmlPlacemarks(kml: string): Mark[] {
  const re = /<(\/?)(?:\w+:)?(Folder|Document|Placemark|name|Polygon|outerBoundaryIs|innerBoundaryIs|coordinates)\b[^>]*?(\/?)>/g;
  const stack: { tag: string; name: string }[] = [], marks: Mark[] = [];
  let mark: Mark | null = null, poly: Poly | null = null, ring: 'outer' | 'inner' | null = null, m: RegExpExecArray | null;
  while ((m = re.exec(kml))) {
    const [, close, tag, self] = m;
    if (self) continue;
    if (tag === 'name' && !close) {
      const end = kml.indexOf('</', re.lastIndex), v = text(kml.slice(re.lastIndex, end));
      if (mark && !poly) mark.name ||= v; else if (stack.length && !mark) stack.at(-1)!.name ||= v;
      continue;
    }
    if (tag === 'coordinates' && !close) {
      const end = kml.indexOf('</', re.lastIndex), pts = coords(kml.slice(re.lastIndex, end));
      if (poly && ring === 'outer') poly.outer = pts; else if (poly && ring === 'inner' && pts.length > 2) poly.inner.push(pts);
      continue;
    }
    if (tag === 'Folder' || tag === 'Document') { if (close) stack.pop(); else stack.push({ tag, name:'' }); continue; }
    if (tag === 'Placemark') {
      if (!close) mark = { name:'', folders:stack.filter(f => f.tag === 'Folder').map(f => f.name), polys:[] };
      else { if (mark?.polys.length) marks.push(mark); mark = null; }
      continue;
    }
    if (tag === 'Polygon') {
      if (!close) poly = { outer:[], inner:[] };
      else { if (mark && poly && poly.outer.length > 2) mark.polys.push(poly); poly = null; }
      continue;
    }
    ring = close ? null : tag === 'outerBoundaryIs' ? 'outer' : 'inner';
  }
  return marks;
}

const r7 = (x: number) => Math.round(x * 1e7) / 1e7;
/** Grenze ausdünnen (0,3 m), Fläche in ha */
function toField(name: string, p: Poly): ImportedField {
  const [lat0, lon0] = p.outer[0];
  const thin = (r: LatLon[]) => simplifyRing(r.map(x => toLocal(lat0, lon0, x))).map(([e, n]) => toLatLon(lat0, lon0, e, n).map(r7) as LatLon);
  const geom = [p.outer, ...p.inner].map(thin);
  return { name, ha:Math.round(areaHa([p.outer, ...p.inner]) * 100) / 100, geom };
}

/**
 * Schläge aus einer KML-Datei. fallback = Name, wenn ein Placemark keinen hat (Dateiname bzw. Ordnername).
 * Mehrere Flächen in einem Placemark werden „Name 1“, „Name 2“ …
 * preferFallback: Datei mit nur einer Fläche bekommt den fallback-Namen. Für AgOpenGPS (Fields\<Feld>\Field.kml):
 * Maßgeblich ist der Ordnername – im Placemark steht nach einem Umbenennen oft noch der alte Name.
 */
export function kmlFields(kml: string, fallback: string, preferFallback = false): ImportedField[] {
  let marks = kmlPlacemarks(kml);
  const aog = marks.filter(m => m.folders.some(f => /^boundar(y|ies)$/i.test(f)));
  if (aog.length) marks = aog;
  const single = preferFallback && marks.reduce((s, m) => s + m.polys.length, 0) === 1;
  const out: ImportedField[] = [];
  for (const m of marks) {
    const name = single ? fallback : m.name || fallback;
    m.polys.forEach((p, i) => out.push(toField(m.polys.length > 1 ? `${name} ${i + 1}` : name, p)));
  }
  return out.filter(f => f.ha > 0);
}
