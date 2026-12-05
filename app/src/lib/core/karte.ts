// Karte: wonach die Schläge gefärbt werden, und Kulturen für einen oder mehrere Schläge eintragen.
// Plan = Fruchtfolge je Erntejahr (rotation), Ist = „Kultur jetzt“ (field.cur_crop, entsteht aus Säen/Ernte).
// Hier wird nur der Plan geschrieben – aus einem Plan wird nie ein Ist.

/** 'plan' = Fruchtfolge im Planungsjahr, 'vorjahr' = Fruchtfolge im Jahr davor, 'ist' = was jetzt am Feld steht */
export type Ansicht = 'plan' | 'vorjahr' | 'ist';
export const ANSICHTEN: Ansicht[] = ['plan', 'vorjahr', 'ist'];
/** Ist fehlt: nichts erfasst bzw. Stoppel/unbestellt */
export const OHNE_IST = ['NA', 'ST'];
export type KSchlag = { id: string; cur: string; rot: Record<number, string> };

/** Erntejahr einer Ansicht (für „Jetzt am Feld“ das Planungsjahr, z. B. für die Schnellwahl) */
export const ansichtJahr = (a: Ansicht, plan: number) => a === 'vorjahr' ? plan - 1 : plan;
export const ansichtName = (a: Ansicht, plan: number) => a === 'plan' ? `Ernte ${plan} · Plan` : a === 'vorjahr' ? `Ernte ${plan - 1}` : 'Jetzt am Feld';

/**
 * Kultur, nach der ein Schlag in der Ansicht gefärbt wird.
 * c: Kultur (null = grau, nicht eingeplant); hell: Plan ohne Ist (noch nichts gesät); abw: Ist weicht vom Plan ab
 */
export function kartenKultur(f: KSchlag, a: Ansicht, plan: number): { c: string | null; hell: boolean; abw: string | null } {
  if (a === 'ist') return { c:f.cur, hell:false, abw:null };
  const c = f.rot[ansichtJahr(a, plan)] ?? null;
  if (a === 'vorjahr') return { c, hell:false, abw:null };   // das Ist von damals kennt die App nicht
  const ist = OHNE_IST.includes(f.cur) ? null : f.cur;
  return { c, hell:!!c && !ist, abw:ist && ist !== c ? ist : null };
}

/**
 * Kopfzeile eines Schlags: Ist und Plan getrennt, ohne etwas zu behaupten, das nicht erfasst ist.
 * ist: „nichts erfasst“ bzw. Kultur; plan: „Plan Ernte 2027: Durum“ (nur wenn er vom Ist abweicht) bzw. „Ernte 2027 nicht eingeplant“
 */
export function istPlanText(f: KSchlag, jahr: number, name: (c: string) => string): { ist: string; plan: string | null } {
  const p = f.rot[jahr];
  return { ist:f.cur === 'NA' ? 'nichts erfasst' : name(f.cur), plan:!p ? `Ernte ${jahr} nicht eingeplant` : p !== f.cur ? `Plan Ernte ${jahr}: ${name(p)}` : null };
}

/**
 * Nächster Schlag ohne Kultur für das Erntejahr, in der Reihenfolge der Liste, nach `ab` weiter (am Ende wieder von vorn,
 * `ab` selbst zuletzt). null = alle haben eine Kultur.
 */
export function naechsterOhneKultur(liste: KSchlag[], jahr: number, ab: string | null): string | null {
  const i = liste.findIndex(f => f.id === ab);
  for (let k = 1; k <= liste.length; k++) {
    const f = liste[(i + k + liste.length) % liste.length];
    if (!f.rot[jahr]) return f.id;
  }
  return null;
}

/** Eine Änderung der Fruchtfolge: alt = was vorher eingetragen war (zum Rückgängigmachen) */
export type RotAenderung = { fieldId: string; alt: string | null; neu: string | null };

/** Was sich ändert, wenn mehrere Schläge für ein Jahr dieselbe Kultur bekommen (null = leeren); unveränderte fallen weg */
export function rotationAenderung(felder: KSchlag[], jahr: number, c: string | null): RotAenderung[] {
  return felder.map(f => ({ fieldId:f.id, alt:f.rot[jahr] ?? null, neu:c })).filter(x => x.alt !== x.neu);
}
/** Schläge, bei denen schon eine andere Kultur steht (vorher fragen) */
export const ueberschreibt = (a: RotAenderung[]) => a.filter(x => x.alt !== null).length;
/** Gegenstück zum Rückgängigmachen */
export const umkehren = (a: RotAenderung[]): RotAenderung[] => a.map(x => ({ fieldId:x.fieldId, alt:x.neu, neu:x.alt }));
