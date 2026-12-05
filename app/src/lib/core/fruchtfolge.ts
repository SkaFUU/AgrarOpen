// Fruchtfolge-Warnungen: Selbstfolge, Getreide nach Getreide, zu kurze Anbaupause

export type CropInfo = { name: string; grp: string };

/** leguminosen: Bio-Fachhinweis aus dem Länderpaket (kommt aus logic.ts dazu) */
export type FfArt = 'selbstfolge' | 'getreide' | 'pause' | 'leguminosen';
/** Ein Fruchtfolge-Hinweis. `bezugJahr`/`bezug`: das Jahr und die Kultur, mit der verglichen wird (Vorfrucht bzw. letzter Anbau). */
export type FfHinweis = { jahr: number; art: FfArt; kultur: string; bezugJahr: number; bezug: string; text: string };

/**
 * rot: Kultur je Erntejahr, z. B. { 2025: 'WW', 2026: 'WG' }.
 * Geprüft werden nur Jahre ab `abJahr` (vergangene Fehler lassen sich nicht mehr ändern).
 * Das sind Empfehlungen, keine Rechtsvorschriften (GLÖZ 7 prüft das Länderpaket getrennt).
 */
export function fruchtfolgeHinweise(
  rot: Record<number, string>, crops: Record<string, CropInfo>, pause: Record<string, number | undefined>, abJahr: number
): FfHinweis[] {
  const out: FfHinweis[] = [];
  const jahre = Object.keys(rot).map(Number).sort((a, b) => a - b);
  for (const y of jahre) {
    if (y < abJahr) continue;
    const b = crops[rot[y]], a = crops[rot[y - 1]];
    if (!b || b.grp === 'gl' || b.grp === '-') continue;
    const h = (art: FfArt, bj: number, text: string) => out.push({ jahr:y, art, kultur:rot[y], bezugJahr:bj, bezug:rot[bj], text:`${y}: ${text}` });
    if (a) {
      if (rot[y] === rot[y - 1]) h('selbstfolge', y - 1, `${b.name} nach ${a.name} (Selbstfolge)`);
      else if (a.grp === 'getr' && b.grp === 'getr') h('getreide', y - 1, `${b.name} nach ${a.name} – Getreide nach Getreide`);
    }
    const p = pause[b.grp];
    if (p) for (let k = 1; k <= p; k++) if (crops[rot[y - k]]?.grp === b.grp) { h('pause', y - k, `${b.name} schon ${y - k} – Anbaupause unter ${p + 1} Jahren`); break; }
  }
  return out;
}
/** wie fruchtfolgeHinweise, nur der Text */
export const fruchtfolgeWarnungen = (...a: Parameters<typeof fruchtfolgeHinweise>) => fruchtfolgeHinweise(...a).map(h => h.text);

/**
 * Quittung „bewusst so“: Schlag, Jahr, Art und beide Kulturen. Wird eine der Kulturen später geändert,
 * passt der Schlüssel nicht mehr und der Hinweis kommt wieder.
 */
export const ffKey = (feld: string, h: FfHinweis) => [feld, h.jahr, h.art, h.kultur, h.bezugJahr, h.bezug].join('|');

/**
 * Für „Heute“: Jahre ab der Planung (ab August das Folgejahr). Das laufende Jahr nur, solange auf dem Schlag
 * dafür noch nichts gesät ist – danach ist es nicht mehr zu ändern. Ältere Jahre nie.
 */
export function ffFuerHeute(h: FfHinweis, planJahr: number, jetztJahr: number, gesaet: (jahr: number) => boolean) {
  if (h.jahr === jetztJahr) return !gesaet(h.jahr);
  return h.jahr >= planJahr;
}
