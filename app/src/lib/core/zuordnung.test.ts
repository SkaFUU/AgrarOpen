import { describe, expect, it } from 'vitest';
import { kulturAm, kulturKandidaten } from './zuordnung';

const WINTER = new Set(['WW', 'WG', 'WR', 'TR', 'RO']);
const w = (c: string) => WINTER.has(c);

describe('Kultur einer Arbeit nach Datum', () => {
  // Körnermais 2026, im Oktober geerntet, Fruchtfolge 2027 Soja; heute steht Stoppel bzw. schon die nächste Kultur
  const mais = { cur:'ST', rot:{ 2025:'WW', 2026:'KM', 2027:'SO' } };
  const ernteOkt = [{ at:'2026-10-12T10:00', c:'KM' }];

  it('Maisdüngung vom 10.05.2026, im November nachgetragen → Körnermais 2026 (nicht die Kultur von heute)', () => {
    expect(kulturAm(mais, '2026-05-10T08:00', ernteOkt, [], w)).toEqual({ c:'KM', y:2026, quelle:'plan' });
    expect(kulturAm({ ...mais, cur:'SO' }, '2026-05-10T08:00', ernteOkt, [], w).c).toBe('KM');
  });
  it('nach der eingetragenen Ernte der Vorfrucht → Kultur des Folgejahres; davor die alte', () => {
    expect(kulturAm(mais, '2026-11-05T08:00', ernteOkt, [], w)).toEqual({ c:'SO', y:2027, quelle:'plan' });
    expect(kulturAm(mais, '2026-10-01T08:00', ernteOkt, [], w)).toEqual({ c:'KM', y:2026, quelle:'plan' });
  });
  it('ohne Ernte-Eintrag ab August: Mais steht noch (Sommerung) – die Winterung danach zählt erst nach der Ernte', () => {
    const f = { cur:'KM', rot:{ 2026:'KM', 2027:'WW' } };
    expect(kulturAm(f, '2026-09-01T08:00', [], [], w).c).toBe('KM');
  });
  it('Weizen im Juli geerntet (ohne Eintrag), Raps 2027: Düngung im September → Raps 2027 (Winterung ab August)', () => {
    const f = { cur:'ST', rot:{ 2026:'WW', 2027:'WR' } };
    expect(kulturAm(f, '2026-09-01T08:00', [], [], w)).toEqual({ c:'WR', y:2027, quelle:'plan' });
    expect(kulturAm(f, '2026-04-01T08:00', [], [], w)).toEqual({ c:'WW', y:2026, quelle:'plan' });
  });
  it('Säen im Herbst eingetragen → diese Kultur', () => {
    const f = { cur:'TR', rot:{ 2026:'KM' } };
    expect(kulturAm(f, '2026-10-20T08:00', [], [{ at:'2026-10-15T08:00', c:'TR' }], w)).toEqual({ c:'TR', y:2027, quelle:'saat' });
  });
  it('ohne Fruchtfolge: was jetzt am Feld steht (letzter Rückfall), Stoppel/NA = keine Kultur', () => {
    expect(kulturAm({ cur:'DI', rot:{} }, '2026-05-01T08:00', [], [], w)).toEqual({ c:'DI', y:2026, quelle:'jetzt' });
    expect(kulturAm({ cur:'NA', rot:{} }, '2026-05-01T08:00', [], [], w)).toEqual({ c:null, y:2026, quelle:'keine' });
  });
  it('Grünschnitt im Mai ist keine Ernte der Hauptfrucht', () => {
    expect(kulturAm(mais, '2026-05-20T08:00', [{ at:'2026-05-10T08:00', c:'KM' }], [], w).c).toBe('KM');
  });
  it('Auswahl „zählt zu“: Vorjahr, Jahr, Folgejahr aus der Fruchtfolge', () => {
    expect(kulturKandidaten(mais, '2026-05-10T08:00')).toEqual([{ c:'WW', y:2025 }, { c:'KM', y:2026 }, { c:'SO', y:2027 }]);
  });
});
