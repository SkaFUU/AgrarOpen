// Rand eines Schlags auf der Karte (ui/FieldMap.svelte).
// A13 Nacharbeit: Auf dem Luftbild wirken helle Kulturfarben bei 35 % Füllung fast gleich (Gelbtöne) – darum dort der Rand
// kräftig in der Kulturfarbe (die Füllung bleibt). Einfache Ansicht: schwarzer Rand wie bisher (Fläche ist kräftig gefüllt).
export type Rand = { color: string; weight: number; opacity: number };

export function randStil(o: { gewaehlt: boolean; hell: boolean; einfach: boolean; farbe: string }): Rand {
  if (o.gewaehlt) return { color:'#ffd400', weight:4, opacity:1 };
  if (o.einfach) return { color:'#000', weight:o.hell ? 2 : 1.5, opacity:.85 };
  return { color:o.farbe, weight:3, opacity:1 };
}
