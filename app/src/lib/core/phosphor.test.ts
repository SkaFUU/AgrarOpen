import { describe, expect, it } from 'vitest';
import { pPruefung } from './phosphor';

describe('Phosphor über der Schwelle (GLÖZ 10)', () => {
  const g = [{ datum:'2026-03-24T09:00', p2o5Ha:69 }, { datum:'2026-04-10', p2o5Ha:46 }];   // zusammen 115 kg P₂O₅/ha
  it('bis zur Schwelle: keine Prüfung', () => {
    expect(pPruefung([g[0]], [], 100, 5)).toEqual({ summe:69, ueber:false, probe:null });
  });
  it('über der Schwelle ohne Bodenprobe → probe null (Warnzeile)', () => {
    expect(pPruefung(g, [], 100, 5)).toEqual({ summe:115, ueber:true, probe:null });
  });
  it('mit Bodenprobe höchstens 5 Jahre alt → die Probe wird genannt', () => {
    expect(pPruefung(g, ['2019-10-02', '2023-09-12'], 100, 5).probe).toBe('2023-09-12');
  });
  it('zu alte Probe zählt nicht', () => {
    expect(pPruefung(g, ['2019-10-02'], 100, 5).probe).toBeNull();
    expect(pPruefung(g, ['2021-04-10'], 100, 5).probe).toBe('2021-04-10');   // genau 5 Jahre
  });
});
