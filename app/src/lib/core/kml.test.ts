import { describe, expect, it } from 'vitest';
import { kmlFields } from './kml';
import { areaHa, inRing, toLatLon, type XY } from './geo';

// Rechteck 200 × 100 m mit Zwischenpunkten (fallen beim Ausdünnen weg), als KML-Koordinaten "Länge,Breite,0"
const rect: XY[] = [];
for (let x = 0; x < 200; x += 10) rect.push([x, 0]);
for (let y = 0; y < 100; y += 10) rect.push([200, y]);
for (let x = 200; x > 0; x -= 10) rect.push([x, 100]);
for (let y = 100; y > 0; y -= 10) rect.push([0, y]);
const ring = (r: XY[]) => [...r, r[0]].map(([e, n]) => { const [la, lo] = toLatLon(48.2, 16.5, e, n); return `${lo},${la},0`; }).join(' ');
const poly = (outer: string, inner = '') => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${outer}</coordinates></LinearRing></outerBoundaryIs>${inner && `<innerBoundaryIs><LinearRing><coordinates>${inner}</coordinates></LinearRing></innerBoundaryIs>`}</Polygon>`;
const hole: XY[] = [[50, 25], [100, 25], [100, 75], [50, 75]];

describe('KML', () => {
  it('Schlag aus Google Earth: Name, 2 ha, ausgedünnt', () => {
    const f = kmlFields(`<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Meine Felder</name>
      <Placemark><name><![CDATA[Hausacker & Co]]></name>${poly(ring(rect))}</Placemark></Document></kml>`, 'datei');
    expect(f).toHaveLength(1);
    expect(f[0].name).toBe('Hausacker & Co');
    expect(f[0].ha).toBe(2);
    expect(f[0].geom[0]).toHaveLength(4);
    expect(inRing(toLatLon(48.2, 16.5, 150, 50), f[0].geom[0])).toBe(true);
  });

  it('Innengrenze wird abgezogen', () => {
    const f = kmlFields(`<kml><Placemark><name>Mit Loch</name>${poly(ring(rect), ring(hole))}</Placemark></kml>`, 'x');
    expect(f[0].ha).toBe(1.75);
    expect(areaHa(f[0].geom)).toBeCloseTo(1.75, 2);
  });

  it('AgOpenGPS Field.kml: nur der Ordner Boundaries, nicht die bearbeiteten Streifen', () => {
    const f = kmlFields(`<kml><Document>
      <Folder><name>Field Stats</name><description>Total Hectares: 2</description></Folder>
      <Folder><name>Boundaries</name><Placemark><name>ALTER ACKER</name><Style><LineStyle><width>4</width></LineStyle></Style>${poly(ring(rect))}</Placemark></Folder>
      <Folder><name>AB_Lines</name><Placemark><name>AB 1</name><LineString><coordinates>16.5,48.2,0 16.6,48.3,0</coordinates></LineString></Placemark></Folder>
      <Folder><name>Sections</name><Placemark><name>Streifen</name>${poly(ring(hole))}</Placemark></Folder>
    </Document></kml>`, 'Field');
    expect(f.map(x => x.name)).toEqual(['ALTER ACKER']);
  });

  it('AgOpenGPS nach Umbenennen: Ordnername statt altem Namen im Placemark', () => {
    const k = `<kml><Folder><name>Boundaries</name><Placemark><name>ACKER_neu</name>${poly(ring(rect))}</Placemark></Folder></kml>`;
    expect(kmlFields(k, 'ACKER', true)[0].name).toBe('ACKER');
    expect(kmlFields(k, 'ACKER')[0].name).toBe('ACKER_neu');
  });

  it('ohne Name: Dateiname; mehrere Flächen: nummeriert; Linien und Punkte zählen nicht', () => {
    const f = kmlFields(`<kml><Placemark><MultiGeometry>${poly(ring(rect))}${poly(ring(hole))}</MultiGeometry></Placemark>
      <Placemark><name>Punkt</name><Point><coordinates>16.5,48.2,0</coordinates></Point></Placemark></kml>`, 'Feldstücke');
    expect(f.map(x => x.name)).toEqual(['Feldstücke 1', 'Feldstücke 2']);
  });

  it('Namensraum-Präfix (kml:) wird verstanden', () => {
    const f = kmlFields(`<kml:kml><kml:Placemark><kml:name>Präfix</kml:name><kml:Polygon><kml:outerBoundaryIs><kml:LinearRing><kml:coordinates>${ring(rect)}</kml:coordinates></kml:LinearRing></kml:outerBoundaryIs></kml:Polygon></kml:Placemark></kml:kml>`, 'x');
    expect(f[0]?.name).toBe('Präfix');
  });
});
