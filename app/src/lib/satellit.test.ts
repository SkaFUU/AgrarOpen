// A11/5 Cockpit-Regel von Hand nachgerechnet: „deutlich unter“ = Median des Schlags < P25 aller gültigen Pixel derselben Kultur
// auf derselben Aufnahme; Kulturen nie gemischt; Kultur mit nur einem Schlag nicht verglichen; nur die neueste Aufnahme.
import { describe, expect, it, vi } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { data } from './data.svelte';
import { satCockpit, satTag, satTage } from './satellit.svelte';
import { quant, dequant, type SatFeld } from './core/satellit';

const q = (v: number) => dequant(quant(v));   // so steht der Wert im 8-Bit-Raster
const zeile = (fieldId: string, datum: string, werte: number[]): SatFeld => {
  const s = [...werte].sort((a, b) => a - b), m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return { id:`${fieldId}@S_${datum}`, fieldId, datum, szene:`S_${datum}`, anteil:1, n:werte.length, mittel:0, median:q(m), p5:0, p25:0, p75:0, p95:0,
    zone:33, x0:600000, y0:5400000, res:20, w:werte.length, h:1, raster:Uint8Array.from(werte.map(quant)) };
};
const feld = (id: string, name: string, c: string) => ({ id, name, ha:1, cur:c, rot:{ 2026:c }, hidden:false, geom:null, ww:[], lvl:{}, rinfo:{}, codes:{} }) as any;

describe('Cockpit Satellit: Regel von Hand', () => {
  it('Weizen: a unter P25; Mais: e unter P25; Sonnenblume allein: nicht verglichen; nur neueste Aufnahme', () => {
    data.crops = { WW:{ id:'WW', name:'Winterweizen' }, KM:{ id:'KM', name:'Körnermais' }, SO:{ id:'SO', name:'Sonnenblume' } } as any;
    data.fields = [feld('a', 'Acker A', 'WW'), feld('b', 'Acker B', 'WW'), feld('c', 'Acker C', 'WW'), feld('d', 'Acker D', 'KM'), feld('e', 'Acker E', 'KM'), feld('f', 'Acker F', 'SO')];
    data.measures = [];
    data.sat = [
      // Weizen, alle Pixel zusammen (10): 0,1 0,1 | 0,3 ×4 | 0,4 ×4 → P25 an Stelle 0,25·9 = 2,25 → 0,3 (zwischen zwei 0,3)
      zeile('a', '2026-06-15', [0.1, 0.1]), zeile('b', '2026-06-15', [0.3, 0.3, 0.3, 0.3]), zeile('c', '2026-06-15', [0.4, 0.4, 0.4, 0.4]),
      // Mais (6): 0,2 0,2 | 0,5 ×4 → P25 an Stelle 1,25 → 0,2 + 0,25·(0,5 − 0,2) = 0,275
      zeile('d', '2026-06-15', [0.5, 0.5, 0.5, 0.5]), zeile('e', '2026-06-15', [0.2, 0.2]),
      // Sonnenblume: niedrigster Wert, aber einziger Schlag seiner Kultur
      zeile('f', '2026-06-15', [0.05, 0.05, 0.05]),
      // ältere Aufnahme: zählt fürs Cockpit nicht
      zeile('b', '2026-06-10', [0.01, 0.01, 0.01]), zeile('c', '2026-06-10', [0.6, 0.6, 0.6]),
    ];
    expect(satTage()).toEqual(['2026-06-15', '2026-06-10']);
    const t = satTag('2026-06-15')!;
    expect(t.skalen.get('WW')!.p25).toBeCloseTo(q(0.3), 3);
    expect(t.skalen.get('KM')!.p25).toBeCloseTo(q(0.2) + 0.25 * (q(0.5) - q(0.2)), 3);
    // Mittel Weizen (0,1·2 + 0,3·4 + 0,4·4) / 10 = 0,30; Mais (0,2·2 + 0,5·4) / 6 = 0,40
    expect(t.skalen.get('WW')!.mittel).toBeCloseTo(0.3, 2);
    expect(t.skalen.get('KM')!.mittel).toBeCloseTo(0.4, 2);
    expect(t.skalen.get('SO')!.schlaege).toBe(1);
    const c = satCockpit()!;
    expect(c.datum).toBe('2026-06-15');
    expect(c.unter.map(u => u.fieldId)).toEqual(['a', 'e']);   // b liegt genau auf P25 → nicht „unter“
    expect(c.text).toBe('Satellit 15.6.2026 (wolkenfrei) · 2 Schläge deutlich unter dem Mittel ihrer Kultur');
    expect(c.kurz).toBe('Satellit 15.6. · 2 unter Mittel');
    expect(c.unter[1]).toMatchObject({ name:'Acker E', kultur:'Körnermais' });
    expect(c.unter[1].mittel).toBeCloseTo(0.4, 2);
  });

  it('Kulturen nie mischen: derselbe Schlag in einer anderen Kultur ändert den Vergleich', () => {
    // e als Weizen gerechnet wäre unter P25 des Weizens, d (0,5) nicht – Mais hat dann nur noch d (1 Schlag) und wird nicht verglichen
    data.fields = data.fields.map(f => f.id === 'e' ? feld('e', 'Acker E', 'WW') : f);
    const c = satCockpit()!;
    expect(c.unter.map(u => u.fieldId)).toEqual(['a', 'e']);
    expect(satTag('2026-06-15')!.skalen.get('KM')!.schlaege).toBe(1);
    expect(c.unter.find(u => u.fieldId === 'e')!.kultur).toBe('Winterweizen');
  });

  it('kein Schlag unter dem Mittel / keine Aufnahme', () => {
    data.sat = [zeile('b', '2026-07-01', [0.3, 0.3]), zeile('c', '2026-07-01', [0.3, 0.3])];
    expect(satCockpit()!.text).toBe('Satellit 1.7.2026 (wolkenfrei) · kein Schlag deutlich unter dem Mittel seiner Kultur');
    expect(satCockpit()!.kurz).toBe('Satellit 1.7.');
    data.sat = [];
    expect(satCockpit()).toBeNull();
  });
});
