// Gesamtbetriebliche Stickstoff-Aufzeichnung je Kalenderjahr (Österreich: NAPV § 8 Abs. 1) – reine Rechnung ohne Datenbank.
// Die App füllt die Eingaben in logic.ts (napvJahr); Tierhaltung füllt später die Wirtschaftsdünger-Bilanz (WdBilanz).

/** Stickstoff aus Wirtschaftsdünger nach Stall- und Lagerverlust, kg N im Jahr (§ 8 Abs. 1 Z 2) */
export type WdBilanz = { anfall: number; abgabe: number; uebernahme: number; ausgebracht: number };
/** Eine Düngung auf einem Schlag: N je ha gesamt und jahreswirksam; wd = Wirtschaftsdünger, org = sonstiger organischer, min = mineralisch */
export type NGabe = { feld: string; ha: number; nHa: number; wirksamHa: number; art: 'wd' | 'org' | 'min' };
/**
 * Schlag im Jahr: Kultur, N-Bedarf je ha (Ertragslage und Vorfrucht), über mittlerer Ertragslage gedüngt?, Ernte in t gesamt.
 * gruen = Dauergrünland oder Ackerfutter (zählt zu den 90 % der Befreiung, keine Beleg-Pflicht); gemuese = Gemüse-Kultur.
 */
export type NFeld = { id: string; name: string; ha: number; gruen: boolean; gemuese: boolean; kultur: string; bedarfHa: number | null; ueberMittel: boolean; ernteT: number | null;
  /** Plan: gewählte Ertragslage mit Ertragsbereich (von = Untergrenze t/ha, null = „unter …“) */
  plan?: { stufe: string; bereich: string; von: number | null } | null;
  /** Ist: Ertrag t/ha (flächengewichtet) und ob ein Wiegebeleg / Silo-Kubatur eingetragen ist */
  tHa?: number | null; beleg?: boolean;
  /** Beleg für die Mappe: Nummer und Zahl der Anhänge, z. B. „Wiegeschein 4711 (2 Anhänge)“ */
  belegText?: string;
  /** Bedarfswert nur vereinfacht (Grünland, nicht NAPV Abschnitt VI) */
  vereinfacht?: boolean;
  /** warum über mittel (Text für die Mappe), null = nicht */
  ueberMittelGrund?: string | null;
  /** Ernte eingetragen, aber ohne Menge („Menge folgt“) */
  mengeFehlt?: boolean };
/** Plan und Ist je Schlag. belegFehlt: über „mittel“ gedüngt, aber keine Erntemenge oder kein Beleg; unterPlan: Ernte unter dem Plan-Bereich (nur Info) */
export type ErtragZeile = { feld: string; kultur: string; ha: number; plan: string | null; bereich: string | null; ueberMittel: boolean;
  tHa: number | null; t: number | null; beleg: boolean; belegText?: string; belegFehlt: boolean; unterPlan: boolean;
  /** Grund der Beleg-Pflicht (z. B. „Plan über mittel“); mengeFehlt: Ernte eingetragen, Menge folgt noch */
  grund?: string | null; mengeFehlt?: boolean };

export type NapvBilanz = {
  ln: number; lnGeduengt: number;
  wd: WdBilanz;
  /** ausgebrachte N-Menge je Art und gesamt, kg; jahreswirksam kg */
  ausgebracht: { wd: number; org: number; min: number; gesamt: number }; jahreswirksam: number;
  /** N-Bedarf je Kultur mit Anbaufläche, kg */
  bedarf: { kultur: string; ha: number; kg: number; vereinfacht?: boolean }[]; bedarfSumme: number;
  /** Kulturen ohne Bedarfswert im Länderpaket (oder Kultur nicht eingetragen) – nicht in der Summe, in der Mappe zum Ergänzen */
  ohneWert: { kultur: string; ha: number }[];
  /** Erntemengen der Schläge, die über mittlerer Ertragslage gedüngt wurden (ohne Ackerfutter) */
  ernte: { feld: string; kultur: string; ha: number; t: number | null }[];
  /** Plan-Ertragslage und tatsächliche Ernte je Schlag (Acker mit Plan) */
  ertrag: ErtragZeile[];
  /** null = aufzeichnungspflichtig, sonst Grund der Befreiung */
  befreit: string | null;
};

const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Schläge, die im Kalenderjahr `year` bewirtschaftet wurden – Fläche für LN, 170 kg und Befreiung je Jahr (nicht „heute sichtbar“):
 * Fruchtfolge-Eintrag oder Arbeit im Jahr; ausgeblendete zählen in Jahren mit Eintrag mit.
 * Ab dem laufenden Jahr zählen sichtbare Schläge auch ohne Eintrag (sie gehören jetzt zum Betrieb, Kultur oft noch nicht eingetragen).
 */
export function schlaegeImJahr<F extends { id: string; hidden: boolean; rot: Record<number, string> }>(
  felder: F[], arbeiten: { at: string; fields: { fieldId: string }[] }[], year: number, jetzt = new Date().getFullYear()): F[] {
  const mitArbeit = new Set(arbeiten.filter(m => m.at.startsWith(String(year))).flatMap(m => m.fields.map(x => x.fieldId)));
  return felder.filter(f => f.rot[year] != null || mitArbeit.has(f.id) || (!f.hidden && year >= jetzt));
}

/** Zwischen 1. Jänner und der Frist (MM-TT): das Vorjahr, dessen Aufzeichnung jetzt abzuschließen ist; sonst null */
export function fristOffen(heute: string, frist: string): number | null {
  const md = heute.slice(5, 10);
  return md >= '01-01' && md <= frist ? Number(heute.slice(0, 4)) - 1 : null;
}

/** Ist die Aufzeichnung des Kalenderjahres schon abgegeben (Frist MM-TT im Folgejahr vorbei)? */
export const abgegeben = (jahr: number, heute: string, frist: string) => heute.slice(0, 10) > `${jahr + 1}-${frist}`;

export function napvBilanz(felder: NFeld[], gaben: NGabe[], wd: WdBilanz | null,
  befreit: (b: { ln: number; gemuese: number; gruenAckerfutter: number }) => string | null): NapvBilanz {
  const ln = felder.reduce((s, f) => s + f.ha, 0);
  const geduengt = new Set(gaben.filter(g => g.nHa > 0).map(g => g.feld));
  const kg = (art: NGabe['art']) => gaben.filter(g => g.art === art).reduce((s, g) => s + g.nHa * g.ha, 0);
  // Gesamt aus den ungerundeten Werten (gleich wie die Summenzeile der Dünge-Aufzeichnung)
  const aus = { wd:r1(kg('wd')), org:r1(kg('org')), min:r1(kg('min')), gesamt:r1(kg('wd') + kg('org') + kg('min')) };
  // ohne Tierhaltung: Anfall und Abgabe 0, Übernahme = ausgebrachter Wirtschaftsdünger
  const w = wd ?? { anfall:0, abgabe:0, uebernahme:aus.wd, ausgebracht:aus.wd };
  const je = new Map<string, { ha: number; kg: number; vereinfacht?: boolean }>();
  for (const f of felder) if (f.bedarfHa != null) { const x = je.get(f.kultur) ?? { ha:0, kg:0 }; x.ha += f.ha; x.kg += f.bedarfHa * f.ha; if (f.vereinfacht) x.vereinfacht = true; je.set(f.kultur, x); }
  const bedarf = [...je].map(([kultur, x]) => ({ kultur, ha:Math.round(x.ha * 100) / 100, kg:Math.round(x.kg), ...(x.vereinfacht ? { vereinfacht:true } : {}) }))
    .sort((a, b) => a.kultur.localeCompare(b.kultur, 'de'));
  const ohne = new Map<string, number>();
  for (const f of felder) if (f.bedarfHa == null) ohne.set(f.kultur, (ohne.get(f.kultur) ?? 0) + f.ha);
  const ohneWert = [...ohne].map(([kultur, ha]) => ({ kultur, ha:Math.round(ha * 100) / 100 })).sort((a, b) => a.kultur.localeCompare(b.kultur, 'de'));
  return {
    ln:Math.round(ln * 100) / 100,
    lnGeduengt:Math.round(felder.filter(f => geduengt.has(f.id)).reduce((s, f) => s + f.ha, 0) * 100) / 100,
    wd:{ anfall:r1(w.anfall), abgabe:r1(w.abgabe), uebernahme:r1(w.uebernahme), ausgebracht:r1(w.ausgebracht) },
    ausgebracht:aus,
    jahreswirksam:r1(gaben.reduce((s, g) => s + g.wirksamHa * g.ha, 0)),
    bedarf, bedarfSumme:bedarf.reduce((s, b) => s + b.kg, 0), ohneWert,
    ernte:felder.filter(f => f.ueberMittel && !f.gruen).map(f => ({ feld:f.name, kultur:f.kultur, ha:f.ha, t:f.ernteT })),
    ertrag:felder.filter(f => f.plan && !f.gruen).map(f => {
      const um = f.ueberMittel, tHa = f.tHa ?? null;
      return { feld:f.name, kultur:f.kultur, ha:f.ha, plan:f.plan!.stufe, bereich:f.plan!.bereich, ueberMittel:um, tHa, t:f.ernteT, beleg:!!f.beleg, belegText:f.belegText ?? '',
        belegFehlt:um && (f.ernteT == null || !f.beleg), unterPlan:tHa != null && f.plan!.von != null && tHa < f.plan!.von,
        ...(um && f.ueberMittelGrund ? { grund:f.ueberMittelGrund } : {}), ...(f.mengeFehlt ? { mengeFehlt:true } : {}) };
    }),
    befreit:befreit({ ln, gemuese:felder.filter(f => f.gemuese).reduce((s, f) => s + f.ha, 0), gruenAckerfutter:felder.filter(f => f.gruen).reduce((s, f) => s + f.ha, 0) }),
  };
}
