// Phosphor-Prüfung je Schlag und Zeitraum (Österreich: GLÖZ 10) – reine Rechnung.
// Schwelle und Probenalter kommen aus dem Länderpaket (LAND.phosphor).

export type PGabe = { datum: string; p2o5Ha: number };
export type PErgebnis = { summe: number; ueber: boolean; probe: string | null };

/**
 * Mineralische P-Gaben im Zeitraum zusammenzählen. Über der Schwelle: jüngste Bodenprobe suchen, die zum Zeitpunkt der
 * letzten Gabe höchstens `maxJahre` alt war (null = Bedarfsnachweis fehlt).
 */
export function pPruefung(gaben: PGabe[], proben: string[], schwelle: number, maxJahre: number): PErgebnis {
  const summe = Math.round(gaben.reduce((s, g) => s + g.p2o5Ha, 0) * 10) / 10;
  const ueber = summe > schwelle + 1e-9;
  if (!ueber) return { summe, ueber, probe:null };
  const letzte = gaben.map(g => g.datum.slice(0, 10)).sort().at(-1)!;
  const [y, m, d] = letzte.split('-').map(Number), ab = `${y - maxJahre}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const probe = proben.map(p => p.slice(0, 10)).filter(p => p >= ab && p <= letzte).sort().at(-1) ?? null;
  return { summe, ueber, probe };
}
