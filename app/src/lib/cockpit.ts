// Cockpit „Heute“ (A6): vier Kacheln (Arbeiten, Wetter, Doku-Ampel, Felder) und die Liste „Heute zu tun“.
// Keine neuen Fachregeln: alles hier bündelt bestehende Prüfungen (logic.ts, Länderpaket). Fristen nur aus laender/* (LAND).
import { data, F, T, crop, visibleFields, anhangZahl, type Measure } from './data.svelte';
import { belegText } from './belege';
import { LAND } from './laender/index';
import { hints, coverTasks, ernteOhneMenge, napvJahr, nStatus, wirtschaftsduengerN, tierBestandFehlt, bestandFehltText, type Hint } from './logic';
import { fmt } from './fmt';

/** Wohin ein Punkt springt: eine Ansicht (go) oder eine Arbeit zum Ändern */
export type Ziel = { view: string; field?: string | null } | { measure: string; field?: string | null };
/** Punkt der Doku-Ampel: rot = Pflicht fehlt, gelb = Erinnerung */
export type Punkt = { id: string; stufe: 'rot' | 'gelb'; icon: string; text: string; sub?: string; ziel: Ziel; why?: string };
/** Frist (nächste 14 Tage bzw. Begrünung wie bisher): Datum, Tage bis dahin, Text, Quelle */
export type Frist = { id: string; date: string; tage: number; icon: string; text: string; sub?: string; ziel: Ziel; why?: string; warn?: boolean };

export const FRIST_TAGE = 14;
const iso = (d: Date) => d.toLocaleDateString('sv-SE');
export const heuteIso = () => iso(new Date());
const tageBis = (von: string, bis: string) => Math.round((Date.parse(bis + 'T12:00Z') - Date.parse(von + 'T12:00Z')) / 864e5);
const dmy = (s: string) => s.split('-').reverse().join('.');
const namen = (ids: string[]) => ids.map(id => F(id)?.name).filter(Boolean).join(', ');
const ohneHtml = (s: string) => s.replace(/<br>/g, ' · ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** Hinweise aus logic.ts, die als Pflicht-Punkt (rot) bzw. als Frist erscheinen – nicht doppelt unter „Hinweise“ */
const ALS_PFLICHT = new Set(['beleg', 'bestand', 'wdUeber']);
const ALS_FRIST = new Set(['aufzeichnung', 'pacht', 'pachtAus']);

// ---------- Fristen ----------
/** Verbotszeiträume aus dem Länderpaket (LAND.duengeRecht.verbote), die in den nächsten `tage` Tagen beginnen oder enden */
export function verbotFristen(heute = heuteIso(), tage = FRIST_TAGE): Frist[] {
  const V = LAND.duengeRecht?.verbote ?? [], y = Number(heute.slice(0, 4));
  return V.flatMap(v => {
    const date = [`${y}-${v.tag}`, `${y + 1}-${v.tag}`].find(d => d >= heute)!, t = tageBis(heute, date);
    return t <= tage ? [{ id:'verbot:' + v.id, date, tage:t, icon:v.art === 'beginn' ? 'warn' : 'check', warn:v.art === 'beginn',
      text:`${v.art === 'beginn' ? 'Verbotszeitraum beginnt' : 'Verbotszeitraum endet'} am ${dmy(date)}`, sub:`${v.text} (${v.par})`, ziel:{ view:'setup', field:'auflagen:napv' }, why:'napv' }] : [];
  });
}
/** Begrünungs-Termine (ÖPUL, Länderpaket) – Zeitfenster wie bisher auf „Heute“ (coverTasks) */
export function begruenungFristen(heute = heuteIso()): Frist[] {
  return coverTasks(heute).map(t => ({ id:`begr:${t.kind}:${t.field}:${t.date}`, date:t.date, tage:t.tage, icon:'seed', warn:t.tage < 0 || (t.kind !== 'umbruch' && t.tage <= 3),
    text:t.kind === 'anbau' ? 'Begrünung anbauen' : t.kind === 'antrag' ? 'Begrünung im Mehrfachantrag beantragen' : 'Begrünung darf umgebrochen werden',
    sub:`${F(t.field)?.name} · ${LAND.begruenung?.programm} Var. ${t.variant} · ${t.kind === 'umbruch' ? 'ab' : 'bis'} ${dmy(t.date)}`,
    ziel:t.kind === 'anbau' ? { view:'wizard', field:t.field } : { view:'kartei', field:t.field }, why:'oepul-begruenung' }));
}
/** Alle Fristen: Verbotszeiträume, Begrünung, NAPV-Aufzeichnung (Jänner) und Pacht (Modul Pacht, nur Betriebsführer), nach Datum */
export function fristen(heute = heuteIso(), h: Hint[] = hints()): Frist[] {
  const aus = h.filter(x => x.art && ALS_FRIST.has(x.art)).map((x, i) => ({ id:`hint:${x.art}:${i}`, date:'', tage:Infinity, icon:x.icon, warn:x.warn,
    text:ohneHtml(x.html), ziel:x.go ?? { view:'heute' }, why:x.why }));
  return [...verbotFristen(heute), ...begruenungFristen(heute)].sort((a, b) => a.tage - b.tage).concat(aus);
}

// ---------- Doku-Ampel ----------
/** PSM-Arbeiten des Jahres ohne Mittel oder Menge: fehlen in der Pflanzenschutz-Aufzeichnung (Berichte zeigt nur Zeilen mit beidem) */
export const psmOhneMenge = (jahr: number) => data.measures.filter(m => m.type === 'psm' && m.at.startsWith(String(jahr)) && (!m.productId || !m.rate));
/**
 * Mittel unter „Pflanzenschutz“, die kein zulassungspflichtiges Pflanzenschutzmittel sind (Netzmittel, Zusatzstoff,
 * Pflanzenstärkungsmittel): vom Betriebsführer markiert, Einstellung „psmFrei“ (Liste von Mittel-IDs, gleicht ab wie alle Einstellungen).
 * Für sie verlangt die Ampel keine Registernummer.
 */
// Mittel mit Registernummer (BAES-Register) sind zugelassene Pflanzenschutzmittel: nie „kein PSM“, auch wenn früher markiert (Planung A6.1)
export const keinPsm = (id: string) => Array.isArray(data.settings.psmFrei) && data.settings.psmFrei.includes(id) && !data.products.find(p => p.id === id)?.regNr?.trim();
/** darf als „kein Pflanzenschutzmittel“ markiert werden: nur ohne Registernummer */
export const keinPsmMoeglich = (id: string) => !data.products.find(p => p.id === id)?.regNr?.trim();
/** Pflanzenschutzmittel, die im Jahr verwendet wurden, ohne Registernummer (Spalte „Reg.-Nr.“ der Aufzeichnung) */
export const psmOhneRegNr = (jahr: number) => data.products.filter(p => p.kind === 'psm' && !p.regNr?.trim() && !keinPsm(p.id)
  && data.measures.some(m => m.type === 'psm' && m.productId === p.id && m.at.startsWith(String(jahr))));

/** Rot: eine Pflicht fehlt (Menge, Beleg, NAPV-Grenze, PSM-Pflichtfeld). Gelb: Erinnerung (Pacht, Lagerraum, Frist naht). */
export function dokuPunkte(heute = heuteIso(), h: Hint[] = hints(), fr: Frist[] = fristen(heute, h)): Punkt[] {
  const jahr = Number(heute.slice(0, 4)), out: Punkt[] = [];
  // Erntemenge fehlt („Menge folgt“) – Ertrag nachtragen
  for (const m of ernteOhneMenge())
    out.push({ id:'menge:' + m.id, stufe:'rot', icon:'harvest', text:`Erntemenge fehlt: ${namen(m.fields.map(x => x.fieldId))}${m.fields[0]?.cropId ? ', ' + crop(m.fields[0].cropId).name : ''}`,
      sub:`geerntet am ${dmy(m.at.slice(0, 10))} · Menge folgt${(b => b ? ' · Beleg ' + b : '')(belegText(m.beleg, anhangZahl('measure', m.id)))}`, ziel:{ measure:m.id, field:m.fields[0]?.fieldId ?? null } });
  // Ernte-Beleg (NAPV § 8 Abs. 1 Z 6): über „mittel“ gedüngt, Menge oder Beleg fehlt
  const R = LAND.nRegeln;
  if (R) for (const x of napvJahr(jahr).ertrag.filter(e => e.belegFehlt && !e.mengeFehlt))
    out.push({ id:'beleg:' + x.feld, stufe:'rot', icon:'doc', text:`${R.ernteBeleg}: ${x.feld}`, sub:`${jahr} · ${x.grund ?? 'Plan ' + x.plan}`, ziel:{ view:'ausw', field:'napv8:' + jahr }, why:'napv-ertragslage' });
  // NAPV-Grenze je Schlag: mehr gedüngt als erlaubt (Düngebedarf der kommenden Ernte)
  for (const f of visibleFields()) {
    const n = nStatus(f);
    if (n.c && !n.none && (n.ueber ?? 0) > 0)
      out.push({ id:'nueber:' + f.id, stufe:'rot', icon:'spreader', text:`N-Grenze überschritten: ${f.name}`, sub:`${crop(n.c).name} ${n.Y} · ${fmt(n.ueber!)} kg N/ha über dem erlaubten Wert`, ziel:{ view:'kartei', field:f.id }, why:'napv' });
  }
  // 170 kg Wirtschaftsdünger überschritten; Tierbestand fehlt (Anfall unbekannt)
  const wd = wirtschaftsduengerN(jahr);
  if (wd.max != null && wd.ha > wd.max)
    out.push({ id:'wd', stufe:'rot', icon:'warn', text:`Wirtschaftsdünger über ${wd.max} kg N je ha`, sub:`${jahr}: ${fmt(wd.ha)} kg N je ha`, ziel:{ view:'ausw' }, why:LAND.tierhaltung ? 'wd-170' : 'napv' });
  if (tierBestandFehlt(jahr))
    out.push({ id:'bestand', stufe:'rot', icon:'cow', text:bestandFehltText(jahr), sub:'Wirtschaftsdünger-Stickstoff und 170 kg lassen sich nicht prüfen', ziel:{ view:'setup', field:'tiere' }, why:'wd-170' });
  // Pflanzenschutz-Aufzeichnung: Mittel und Menge, Registernummer
  for (const m of psmOhneMenge(jahr))
    out.push({ id:'psm:' + m.id, stufe:'rot', icon:'sprayer', text:`Pflanzenschutz ohne ${m.productId ? 'Menge' : 'Mittel'}: ${namen(m.fields.map(x => x.fieldId))}`,
      sub:`${m.name} · ${dmy(m.at.slice(0, 10))}`, ziel:{ measure:m.id, field:m.fields[0]?.fieldId ?? null } });
  for (const p of psmOhneRegNr(jahr))
    out.push({ id:'regnr:' + p.id, stufe:'rot', icon:'sprayer', text:`Registernummer fehlt: ${p.name}`,
      sub:'Antippen: Reg.-Nr. eintragen – oder markieren, dass es kein Pflanzenschutzmittel ist (Netzmittel, Zusatzstoff, Pflanzenstärkungsmittel)',
      ziel:{ view:'setup', field:'prod:' + p.id } });
  // Gelb: Pacht läuft aus, Lagerraum knapp, Frist naht (Verbotszeitraum, Begrünung)
  for (const x of h) if (x.art === 'pacht' || x.art === 'lagerraum')
    out.push({ id:'hint:' + x.art + ':' + out.length, stufe:'gelb', icon:x.icon, text:ohneHtml(x.html), ziel:x.go ?? { view:'heute' }, why:x.why });
  for (const f of fr) if (f.date && f.tage <= FRIST_TAGE)
    out.push({ id:'frist:' + f.id, stufe:'gelb', icon:f.icon, text:f.text, sub:f.sub, ziel:f.ziel, why:f.why });
  return out;
}
export type Ampel = { farbe: 'rot' | 'gelb' | 'gruen'; rot: number; gelb: number; text: string };
export function ampel(p: Punkt[]): Ampel {
  const rot = p.filter(x => x.stufe === 'rot').length, gelb = p.length - rot;
  return { farbe:rot ? 'rot' : gelb ? 'gelb' : 'gruen', rot, gelb,
    text:rot ? `${rot} ${rot === 1 ? 'fehlt' : 'fehlen'}` : gelb ? `${gelb} ${gelb === 1 ? 'Erinnerung' : 'Erinnerungen'}` : 'alles da' };
}

// ---------- Arbeiten ----------
/** Offene Aufträge (fällig zuerst) und fehlende Einträge; das Dringendste als Text */
export function arbeiten(heute = heuteIso(), p?: Punkt[]) {
  const plaene = [...data.plans].sort((a, b) => a.date.localeCompare(b.date));
  const fehlend = (p ?? dokuPunkte(heute)).filter(x => 'measure' in x.ziel);
  const faellig = plaene.filter(a => a.date <= heute);
  const plan = (a: (typeof plaene)[number]) => `${T(a.templateId)?.name ?? 'Auftrag'} · ${namen(a.fields)}`;
  let dringend: string | null = null;
  if (faellig.length) dringend = `${plan(faellig[0])} · ${faellig[0].date < heute ? 'überfällig' : 'heute'}`;
  else if (fehlend.length) dringend = fehlend[0].text;
  else if (plaene.length) dringend = `${plan(plaene[0])} · ${dmy(plaene[0].date)}`;
  return { auftraege:plaene.length, faellig:faellig.length, fehlend:fehlend.length, zahl:plaene.length + fehlend.length, dringend };
}

// ---------- Felder ----------
export type FeldZeile = { id: string; name: string; ha: number; kultur: string; letzte: { name: string; tage: number } | null;
  /** noch erlaubter N (kg/ha) für die kommende Ernte; ueber = mehr als erlaubt; null = keine Obergrenze (Kultur fehlt oder nicht in der Tabelle) */
  nRest: number | null; nUeber: number; nJahr: number | null;
  /** Kultur, für die nRest gilt (Planungsjahr, z. B. nach „Stoppel / unbestellt“ die nächste Kultur) – Anzeige „für <Kultur> <Jahr>“ */
  nKultur: string | null };
export function felder(heute = heuteIso()): FeldZeile[] {
  return visibleFields().map(f => {
    const m: Measure | undefined = data.measures.find(x => x.fields.some(y => y.fieldId === f.id));   // neueste zuerst (data.measures ist absteigend)
    const n = nStatus(f), mitN = !!n.c && !n.none;
    return { id:f.id, name:f.name, ha:f.ha, kultur:crop(f.cur).name, letzte:m ? { name:m.name, tage:Math.max(0, tageBis(m.at.slice(0, 10), heute)) } : null,
      nRest:mitN ? Math.max(0, n.offen ?? 0) : null, nUeber:mitN ? n.ueber ?? 0 : 0, nJahr:mitN ? n.Y : null, nKultur:mitN ? crop(n.c!).name : null };
  });
}
/** Hinweise zu den Feldern (Zahl auf der Kachel): Schläge ohne Kultur, N-Grenze überschritten */
export const feldHinweise = (z: FeldZeile[]) => z.filter(x => x.nUeber > 0).length + (visibleFields().filter(f => f.cur === 'NA').length);

// ---------- Hinweise ----------
/** Hinweise unter „Heute zu tun“ (6): alles aus hints(), was nicht schon als Pflicht oder Frist steht; Warnungen zuerst */
export const restHinweise = (h: Hint[]) => h.filter(x => !(x.art && (ALS_PFLICHT.has(x.art) || ALS_FRIST.has(x.art))))
  .sort((a, b) => Number(!!b.warn) - Number(!!a.warn));
