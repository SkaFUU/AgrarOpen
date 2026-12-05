// ÖPUL 2023 – Begrünung von Ackerflächen – Zwischenfruchtanbau (AMA-Informationsblatt, Stand Oktober 2025)
// Varianten, Begrünungszeitraum, Prüfung von Mischungen und von Arbeiten im Begrünungszeitraum. Reines TypeScript (Tests).
// Rechtlich unverbindlich – maßgeblich sind das Merkblatt und die Sonderrichtlinie.

export type Fam = 'kreuz' | 'leg' | 'korb' | 'raub' | 'knoe' | 'dold' | 'lein' | 'malv' | 'gras' | 'sonst';
export const FAMILIEN: Record<Fam, string> = {
  kreuz:'Kreuzblütler', leg:'Leguminosen', korb:'Korbblütler', raub:'Raublattgewächse', knoe:'Knöterichgewächse',
  dold:'Doldenblütler', lein:'Leingewächse', malv:'Malvengewächse', gras:'Süßgräser', sonst:'andere',
};
/** Begrünungsarten. ins = insektenblütig (Variante 1), wh = winterhart, v6 = für Variante 6 zulässig, getr = zählt als Getreide (max. 50 %) */
export type Art = { name: string; fam: Fam; ins: boolean; wh: boolean; v6?: boolean; getr?: boolean; tkg?: number };
export const ARTEN: Art[] = [
  { name:'Phacelia', fam:'raub', ins:true, wh:false, tkg:2 },
  { name:'Gelbsenf', fam:'kreuz', ins:true, wh:false, tkg:6 },
  { name:'Ölrettich', fam:'kreuz', ins:true, wh:false, tkg:11 },
  { name:'Kresse', fam:'kreuz', ins:true, wh:false, tkg:2 },
  { name:'Leindotter', fam:'kreuz', ins:true, wh:false, tkg:1 },
  { name:'Winterrübsen', fam:'kreuz', ins:true, wh:true, v6:true, tkg:3 },
  { name:'Buchweizen', fam:'knoe', ins:true, wh:false, tkg:25 },
  { name:'Sonnenblume', fam:'korb', ins:true, wh:false, tkg:60 },
  { name:'Ramtillkraut (Mungo)', fam:'korb', ins:true, wh:false, tkg:3 },
  { name:'Ringelblume', fam:'korb', ins:true, wh:false, tkg:10 },
  { name:'Koriander', fam:'dold', ins:true, wh:false, tkg:10 },
  { name:'Dille', fam:'dold', ins:true, wh:false, tkg:2 },
  { name:'Öllein', fam:'lein', ins:true, wh:false, tkg:7 },
  { name:'Malve', fam:'malv', ins:true, wh:false, tkg:4 },
  { name:'Alexandrinerklee', fam:'leg', ins:true, wh:false, tkg:3 },
  { name:'Perserklee', fam:'leg', ins:true, wh:false, tkg:1.5 },
  { name:'Inkarnatklee', fam:'leg', ins:true, wh:true, tkg:4 },
  { name:'Sommerwicke', fam:'leg', ins:true, wh:false, tkg:55 },
  { name:'Zottelwicke', fam:'leg', ins:true, wh:true, v6:true, tkg:30 },
  { name:'Pannonische Wicke', fam:'leg', ins:true, wh:true, v6:true, tkg:40 },
  { name:'Futtererbse', fam:'leg', ins:true, wh:false, tkg:180 },
  { name:'Wintererbse', fam:'leg', ins:true, wh:true, v6:true, tkg:120 },
  { name:'Ackerbohne', fam:'leg', ins:true, wh:false, tkg:450 },
  { name:'Winterackerbohne', fam:'leg', ins:true, wh:true, v6:true, tkg:400 },
  { name:'Lupine', fam:'leg', ins:true, wh:false, tkg:150 },
  { name:'Serradella', fam:'leg', ins:true, wh:false, tkg:3 },
  { name:'Esparsette', fam:'leg', ins:true, wh:true, tkg:20 },
  { name:'Luzerne', fam:'leg', ins:true, wh:true, tkg:2 },
  { name:'Rauhafer', fam:'gras', ins:false, wh:false, getr:true, tkg:15 },
  { name:'Grünschnittroggen', fam:'gras', ins:false, wh:true, v6:true, getr:true, tkg:30 },
  { name:'Weidelgras', fam:'gras', ins:false, wh:true, tkg:3 },
];
export const art = (name: string) => ARTEN.find(a => a.name.toLowerCase() === name.toLowerCase());

/** Mischung: Komponenten mit Anteil in Gewichts-% */
export type Komp = { art: string; share: number };
/** Mischung mit Leguminosen (mindestens eine Art der Familie Leguminosen mit Anteil)? null = leer oder keine Art bekannt */
export function mitLeguminosen(k: Komp[]): boolean | null {
  const bekannt = k.filter(x => x.share > 0).map(x => art(x.art)).filter(a => !!a);
  return bekannt.length ? bekannt.some(a => a!.fam === 'leg') : null;
}

export type Variante = { v: number; sow: string; end: string; partners: number; families: number; ins?: boolean; text: string };
/** Varianten ab Antragsjahr 2025 (Variante 1: 10.08. und frühestens 70 Tage, nicht vor 15.09.); Datum als MM-TT */
export const VARIANTEN: Variante[] = [
  { v:1, sow:'08-10', end:'09-15', partners:5, families:2, ins:true, text:'mind. 5 insektenblütige Mischungspartner aus 2 Familien, Befahrungsverbot bis 14.09., danach Hauptkultur im Herbst' },
  { v:2, sow:'08-05', end:'02-15', partners:7, families:3, text:'mind. 7 Mischungspartner aus 3 Familien' },
  { v:3, sow:'08-20', end:'11-15', partners:3, families:2, text:'mind. 3 Mischungspartner aus 2 Familien' },
  { v:4, sow:'08-31', end:'02-15', partners:3, families:2, text:'mind. 3 Mischungspartner aus 2 Familien' },
  { v:5, sow:'09-20', end:'03-01', partners:3, families:2, text:'mind. 3 Mischungspartner aus 2 Familien' },
  { v:6, sow:'10-15', end:'03-21', partners:1, families:1, text:'nur Grünschnittroggen, Pannonische Wicke, Zottelwicke, Winterackerbohne, Wintererbse, Winterrübsen' },
  { v:7, sow:'09-15', end:'01-31', partners:3, families:2, text:'Begleitsaat im Winterraps, mind. 3 Mischungspartner aus 2 Familien, kein Herbizid nach dem 4-Blatt-Stadium' },
];
export const variante = (v: number | null | undefined) => VARIANTEN.find(x => x.v === v);
/** Frist im Mehrfachantrag: Varianten 1–3 bis 31.08., 4–7 bis 30.09. */
export const antragsfrist = (v: number, jahr: number) => `${jahr}-${v <= 3 ? '08-31' : '09-30'}`;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s: string) => new Date(s.slice(0, 10) + 'T12:00');
/**
 * Begrünungszeitraum einer Variante im Antragsjahr `jahr`: Anbau spätestens, Umbruch frühestens (= Ende, dieser Tag zählt nicht mehr).
 * Ende im Folgejahr, wenn das Datum vor dem Anbau liegt. Variante 1: 70 Tage ab Anbau (Anbautag zählt), aber nicht vor 15.09.
 */
export function zeitraum(v: number, jahr: number, angebaut?: string | null) {
  const x = variante(v); if (!x) return null;
  const sowBy = `${jahr}-${x.sow}`;
  let end = `${x.end < x.sow ? jahr + 1 : jahr}-${x.end}`;
  if (v === 1 && angebaut) {
    const d = day(angebaut); d.setDate(d.getDate() + 70);
    if (iso(d) > end) end = iso(d);
  }
  return { sowBy, end };
}

/** Was erfüllt eine Mischung? Partner, Familien, insektenblütig, Getreideanteil, welche Varianten passen */
export function pruefeMischung(k: Komp[]) {
  const arts = k.filter(x => x.share > 0).map(x => ({ ...x, a:art(x.art) }));
  const fams = new Set(arts.map(x => x.a?.fam ?? 'sonst'));
  const ins = arts.filter(x => x.a?.ins);
  const insFams = new Set(ins.map(x => x.a!.fam));
  const getr = arts.filter(x => x.a?.getr).reduce((s, x) => s + x.share, 0);
  const nichtIns = arts.filter(x => !x.a?.ins).reduce((s, x) => s + x.share, 0);
  const ok: number[] = [], why: Record<number, string> = {};
  for (const x of VARIANTEN) {
    let w = '';
    if (getr > 50) w = 'mehr als 50 % Getreide – zählt nicht als Zwischenfrucht';
    else if (x.v === 6) { if (!arts.length || arts.some(y => !y.a?.v6)) w = 'nur die winterharten Arten der Variante 6'; }
    else if (x.v === 1) {
      if (ins.length < 5) w = `nur ${ins.length} insektenblütige Partner (mind. 5)`;
      else if (insFams.size < 2) w = 'insektenblütige aus nur 1 Familie (mind. 2)';
      else if (nichtIns >= 10) w = 'nicht insektenblütige Arten über 10 %';
    }
    else if (arts.length < x.partners) w = `nur ${arts.length} Mischungspartner (mind. ${x.partners})`;
    else if (fams.size < x.families) w = `nur ${fams.size} Pflanzenfamilien (mind. ${x.families})`;
    if (w) why[x.v] = w; else ok.push(x.v);
  }
  return { partners:arts.length, families:fams.size, ins:ins.length, getr, ok, why };
}

export type Arbeit = { at: string; type: string; mineralN?: boolean };
export type Begruenung = { variant: number | null; year: number; sown: string | null; ended?: string | null };
/**
 * Verträgt sich eine Arbeit mit einer Begrünung? Im Begrünungszeitraum (ab Anbau bis zum frühesten Umbruch) gilt:
 * kein Pflanzenschutz (außer Var. 7, dort kein Herbizid nach 4-Blatt), kein mineralischer N, keine Bodenbearbeitung,
 * die die Pflanzen absterben lässt (Umbruch erst ab dem Ende). Gibt Warnungen zurück (leer = passt).
 */
export function pruefeArbeit(b: Begruenung, a: Arbeit): string[] {
  if (!b.variant || !b.sown) return [];
  const z = zeitraum(b.variant, b.year, b.sown); if (!z) return [];
  const d = a.at.slice(0, 10);
  if (d < b.sown.slice(0, 10) || d >= z.end) return [];
  const bis = z.end.split('-').reverse().join('.');
  const out: string[] = [];
  if (a.type === 'psm' && b.variant !== 7) out.push(`Pflanzenschutz ist im Begrünungszeitraum (Var. ${b.variant}, bis ${bis}) nicht erlaubt`);
  if (a.type === 'psm' && b.variant === 7) out.push('Variante 7: kein Herbizid nach dem 4-Blatt-Stadium des Rapses (andere Mittel erlaubt)');
  if (a.mineralN) out.push(`Mineralischer Stickstoff ist im Begrünungszeitraum (Var. ${b.variant}, bis ${bis}) nicht erlaubt`);
  if (a.type === 'boden') out.push(`Umbruch bzw. Bodenbearbeitung erst ab ${bis} (Var. ${b.variant}) – Häckseln/Walzen ${b.variant === 1 ? 'ab 15.09.' : 'ab 01.11.'} möglich`);
  return out;
}

/** Fristen für den Hinweis-Bereich: noch nicht angebaut (Anbau spätestens) und Antragsfrist, je mit Tagen bis dahin */
export function fristen(b: Begruenung & { field: string }, heute: string) {
  if (!b.variant) return [];
  const z = zeitraum(b.variant, b.year, b.sown); if (!z) return [];
  const tage = (s: string) => Math.round((day(s).getTime() - day(heute).getTime()) / 864e5);
  const out: { kind: 'anbau' | 'antrag' | 'umbruch'; date: string; tage: number; field: string; variant: number }[] = [];
  if (!b.sown) out.push({ kind:'anbau', date:z.sowBy, tage:tage(z.sowBy), field:b.field, variant:b.variant });
  const af = antragsfrist(b.variant, b.year);
  if (af >= heute) out.push({ kind:'antrag', date:af, tage:tage(af), field:b.field, variant:b.variant });
  if (b.sown && !b.ended && z.end >= heute) out.push({ kind:'umbruch', date:z.end, tage:tage(z.end), field:b.field, variant:b.variant });
  return out;
}
