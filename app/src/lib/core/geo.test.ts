import { describe, expect, it } from 'vitest';
import { markSplit, ringArea, simplifyRing, toLatLon, toLocal, type XY } from './geo';

// Quadrat 200 × 100 m mit Zwischenpunkten auf den Kanten (die beim Ausdünnen wegfallen sollen)
const rect: XY[] = [];
for (let x = 0; x < 200; x += 10) rect.push([x, 0]);
for (let y = 0; y < 100; y += 10) rect.push([200, y]);
for (let x = 200; x > 0; x -= 10) rect.push([x, 100]);
for (let y = 100; y > 0; y -= 10) rect.push([0, y]);

describe('Geodaten', () => {
  it('Fläche eines Rechtecks', () => expect(ringArea(rect)).toBeCloseTo(20000, 6));

  it('Ausdünnen lässt die vier Ecken übrig und die Fläche gleich', () => {
    const s = simplifyRing(rect);
    expect(s.length).toBe(4);
    expect(ringArea(s)).toBeCloseTo(20000, 6);
  });

  it('Projektion hin und zurück', () => {
    const [la, lo] = toLatLon(48.2, 16.5, 150, -80);
    const [e, n] = toLocal(48.2, 16.5, [la, lo]);
    expect(e).toBeCloseTo(150, 1); expect(n).toBeCloseTo(-80, 1);
  });

  it('Ganzes Feld ausblenden, wenn es geteilt vorliegt', () => {
    const l = markSplit([{ name:'Acker', ha:4, geom:[] }, { name:'Acker 1', ha:2.5, geom:[] }, { name:'Acker 2', ha:1.5, geom:[] }, { name:'Wiese', ha:1, geom:[] }]);
    expect(l.map(x => !!x.split)).toEqual([true, false, false, false]);
  });
});
