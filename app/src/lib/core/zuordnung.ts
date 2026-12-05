// Zu welcher Kultur (und Ernte) zählt eine Arbeit auf einem Schlag? Aus Fruchtfolge und DATUM der Arbeit – nicht aus dem,
// was heute am Feld steht: sonst bekäme z. B. eine Maisdüngung vom Mai, im November nachgetragen, die Kultur des Folgejahres.
// (Wie ein Chargenprotokoll: es gilt, was am Tag der Arbeit galt.)

export type ZSchlag = { cur: string; rot: Record<number, string> };
/** c: Kultur (null = unbekannt), y: Erntejahr; quelle: woher die Zuordnung kommt (für die Anzeige) */
export type Zuordnung = { c: string | null; y: number; quelle: 'plan' | 'saat' | 'jetzt' | 'keine' };
/** Ernte bzw. Säen auf dem Schlag (andere Arbeiten): Zeitpunkt und Kultur der Arbeit */
export type ZArbeit = { at: string; c: string | null };

const OHNE = ['NA', 'ST'];

/**
 * 1. Ernte der Kultur des Kalenderjahres eingetragen: Arbeit davor → diese Kultur; danach → Kultur des Folgejahres
 *    (nach der Ernte der Vorfrucht gilt die neue Kultur nur, wenn die Arbeit nach dieser Ernte liegt)
 * 2. ab August: Säen im selben Herbst schon eingetragen (vor der Arbeit) → diese Kultur
 * 3. ab August ohne Ernte-Eintrag: Winterung der kommenden Ernte, wenn die Kultur des Jahres selbst eine Winterung ist
 *    (im Juli geerntet) oder fehlt – sonst steht die Kultur des Jahres noch (z. B. Mais bis Oktober)
 * 4. die Kultur des Kalenderjahres laut Fruchtfolge
 * 5. letzter Rückfall: was jetzt am Feld steht
 */
export function kulturAm(f: ZSchlag, at: string, ernten: ZArbeit[], saaten: ZArbeit[], winter: (c: string) => boolean): Zuordnung {
  const y = Number(at.slice(0, 4)), herbst = Number(at.slice(5, 7)) >= 8;
  const jetzt = f.rot[y] ?? null, next = f.rot[y + 1] ?? null;
  const rueckfall = (yy: number): Zuordnung => !OHNE.includes(f.cur) ? { c:f.cur, y:yy, quelle:'jetzt' } : { c:null, y:yy, quelle:'keine' };
  // Ernte dieses Kalenderjahres (Hauptfrucht ab Juni; Grünschnitte im Frühjahr zählen nicht)
  const ernte = ernten.filter(e => e.at.slice(0, 4) === String(y) && e.at.slice(5, 7) >= '06' && (!e.c || !jetzt || e.c === jetzt)).map(e => e.at).sort().at(-1);
  if (ernte && jetzt) {
    if (at <= ernte) return { c:jetzt, y, quelle:'plan' };
    if (next) return { c:next, y:y + 1, quelle:'plan' };
    const s = saaten.filter(x => x.c && x.at > ernte && x.at <= at).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    return s ? { c:s.c, y:y + 1, quelle:'saat' } : rueckfall(y + 1);
  }
  if (herbst) {
    const s = saaten.filter(x => x.c && x.at.slice(0, 4) === String(y) && x.at.slice(5, 7) >= '07' && x.at <= at).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    if (s) return { c:s.c, y:next === s.c || winter(s.c!) ? y + 1 : y, quelle:'saat' };
    if (next && winter(next) && (!jetzt || winter(jetzt))) return { c:next, y:y + 1, quelle:'plan' };
  }
  if (jetzt) return { c:jetzt, y, quelle:'plan' };
  return rueckfall(y);
}

/** Zur Auswahl „zählt zu …“: Kulturen der Fruchtfolge rund um das Datum (Vorjahr, Jahr, Folgejahr), ohne doppelte */
export function kulturKandidaten(f: ZSchlag, at: string): { c: string; y: number }[] {
  const y = Number(at.slice(0, 4)), out: { c: string; y: number }[] = [];
  for (const yy of [y - 1, y, y + 1]) { const c = f.rot[yy]; if (c && !out.some(o => o.c === c && o.y === yy)) out.push({ c, y:yy }); }
  if (!OHNE.includes(f.cur) && !out.some(o => o.c === f.cur)) out.push({ c:f.cur, y });
  return out;
}
