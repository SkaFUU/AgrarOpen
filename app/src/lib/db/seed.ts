// Grundausstattung einer neuen Datenbank: Kulturkatalog + Einstellungen,
// optional der Musterhof mit Beispieldaten (zum Ausprobieren, kein echter Betrieb).
import type { Stmt } from './worker';
import { CROPS, DEFAULT_CROPS, SAAT, TYPES } from '../laender/at';
import { now } from './client';
import { toLatLon } from '../core/geo';
import { jahreswirksam } from '../laender/at/dueng';
import { lvlSchreiben } from '../core/ertragslage';
import { werteSql } from '../core/werte';
import { BELEG_BILD, BELEG_VORSCHAU } from './seed-beleg';

const J = (v: unknown) => JSON.stringify(v);
/** Wirtschaftsdünger: jahreswirksamer Anteil aus der Art (NAPV § 1 Abs. 2 Z 12), ohne Art die bisherige Annahme 0,7 */
const nEff = (p: { org?: boolean; wa?: string }) => p.org ? (p.wa ? jahreswirksam(p.wa) : null) ?? .7 : null;
/** Art der Wirtschaftsdünger in der Einstellung „wdArt“ (wie das Betriebsmittel-Formular) */
const wdArten = (q: (sql: string, ...params: unknown[]) => void, ps: { id: string; wa?: string }[]) =>
  q("INSERT INTO setting (key, value) VALUES ('wdArt', ?)", J(Object.fromEntries(ps.filter(p => p.wa).map(p => [p.id, { art:p.wa }]))));

export function baseStmts(): Stmt[] {
  const t = now(), s: Stmt[] = [];
  for (const [id, c] of Object.entries(CROPS))
    s.push({ sql:'INSERT OR IGNORE INTO crop (id, name, short, color, grp, winter, price, own, active, cfg, updated) VALUES (?,?,?,?,?,?,?,0,?,?,?)',
      params:[id, c.name, c.short, c.color, c.grp, c.winter ? 1 : 0, c.price ?? null, DEFAULT_CROPS.includes(id) ? 1 : 0, SAAT[id] ? J(SAAT[id]) : null, t] });
  const set = (k: string, v: unknown) => s.push({ sql:'INSERT OR IGNORE INTO setting (key, value) VALUES (?,?)', params:[k, J(v)] });
  set('types', Object.keys(TYPES));
  set('water', [200, 250, 300, 400]);
  set('bbch', ['10', '11', '12', '13', '14', '21', '25', '30', '32', '39']);
  set('persons', ['Betriebsführer']);
  set('farm', { name:'Mein Betrieb', country:'AT' });
  return s;
}

/** „Leer beginnen“: neuer Betrieb = reiner Ackerbau, alle Module aus (module.ts MODULE_NEU). Musterhöfe: Module aus ihren Daten. */
export function neuStmts(): Stmt[] {
  const s = baseStmts();
  s.push({ sql:'INSERT OR IGNORE INTO setting (key, value) VALUES (?,?)', params:['module', J({ bio:false, tiere:false, pacht:false, wetter:false })] });
  return s;
}

// ---------- Musterhof ----------
type F = { id: string; n: string; ha: number; nr: string; cur: string; rot: Record<number, string>; pts: [number, number][] };
const FIELDS: F[] = [
  { id:'f1', n:'Hausacker', ha:4.82, nr:'Feldstück 12 · Schlag 1', cur:'WG', rot:{ 2022:'ZR', 2023:'WW', 2024:'KM', 2025:'SO', 2026:'WW', 2027:'WG' }, pts:[[150,250],[332,236],[350,404],[168,424]] },
  // Lange Lüss: Mais 2026 im Oktober gedroschen (Stoppel), Soja 2027 geplant
  { id:'f2', n:'Lange Lüss', ha:6.15, nr:'Feldstück 14 · Schlag 1', cur:'ST', rot:{ 2022:'WW', 2023:'KM', 2024:'SO', 2025:'WW', 2026:'KM', 2027:'SO' }, pts:[[385,95],[905,72],[915,190],[392,212]] },
  { id:'f3', n:'Kirchfeld', ha:3.40, nr:'Feldstück 15 · Schlag 1', cur:'WW', rot:{ 2022:'SO', 2023:'WW', 2024:'ZR', 2025:'WG', 2026:'WR', 2027:'WW' }, pts:[[575,262],[770,254],[786,420],[590,432]] },
  // Bründlfeld: Weizen 2024 und 2025 mit Ernte (→ Vorschlag der Ertragslage für den Weizen 2027)
  { id:'f4', n:'Bründlfeld', ha:5.72, nr:'Feldstück 15 · Schlag 2', cur:'ST', rot:{ 2022:'WR', 2023:'KM', 2024:'WW', 2025:'WW', 2026:'SO', 2027:'WW' }, pts:[[385,262],[550,256],[562,478],[372,486]] },
  // Point: Plan Körnermais 2027, nach der Rübe noch nichts erfasst (Ist fehlt → auf der Karte heller)
  { id:'f5', n:'Point', ha:2.95, nr:'Feldstück 18 · Schlag 1', cur:'NA', rot:{ 2022:'WW', 2023:'ZR', 2024:'WW', 2025:'KM', 2026:'ZR', 2027:'KM' }, pts:[[805,256],[945,248],[962,452],[818,436]] },
  { id:'f6', n:'Hofwiese', ha:1.80, nr:'Feldstück 3 · Schlag 1', cur:'GL', rot:{ 2022:'GL', 2023:'GL', 2024:'GL', 2025:'GL', 2026:'GL', 2027:'GL' }, pts:[[140,462],[330,450],[340,566],[150,584]] },
  // Bio (erfunden): Leitn mit Leguminose in der Fruchtfolge, Breite ohne (→ Hinweis), Au in Umstellung seit 1.9.2025
  { id:'f7', n:'Leitn (Bio)', ha:2.40, nr:'Feldstück 21 · Schlag 1', cur:'DI', rot:{ 2022:'EB', 2023:'WW', 2024:'KM', 2025:'SO', 2026:'DI', 2027:'HA' }, pts:[[380,510],[560,502],[570,640],[390,650]] },
  { id:'f8', n:'Breite (Bio)', ha:3.10, nr:'Feldstück 22 · Schlag 1', cur:'KU', rot:{ 2022:'SO', 2023:'WW', 2024:'KM', 2025:'DI', 2026:'KU', 2027:'WR' }, pts:[[590,470],[790,460],[800,610],[600,622]] },
  // Au: für 2027 noch nichts eingeplant (→ Karte grau, „Nächster Schlag ohne Kultur“)
  { id:'f9', n:'Au (Umstellung)', ha:1.95, nr:'Feldstück 23 · Schlag 1', cur:'SO', rot:{ 2023:'WW', 2024:'WG', 2025:'KM', 2026:'SO' }, pts:[[825,470],[965,462],[975,610],[835,620]] },
  // Pachtfläche bis Ende 2025, danach ausgeblendet (HIDDEN): bleibt in Berichten/Mappe 2025
  { id:'f10', n:'Pachtacker (bis 2025)', ha:2.10, nr:'Feldstück 9 · Schlag 1', cur:'ST', rot:{ 2024:'WW', 2025:'SO' }, pts:[[606,640],[800,630],[806,708],[612,716]] },
  // Hinterfeld: Durum 2024 als eigene Kultur aus dem eAMA-Import (→ Zusammenführen), Ackerbohne 2026 (Vorfrucht −20), Winterhartweizen 2027 mittel
  { id:'f11', n:'Hinterfeld', ha:3.20, nr:'Feldstück 24 · Schlag 1', cur:'ST', rot:{ 2024:'Xdur', 2025:'WW', 2026:'AB', 2027:'WDU' }, pts:[[825,640],[970,632],[978,712],[832,720]] }
];
/** eigene Kultur wie aus dem eAMA-Import (Name der Schlagnutzungsart, Kurzname aus der Klammer), ohne NAPV-Zuordnung */
const EIGENE: [string, string, string, number][] = [['Xdur', 'Winterhartweizen (Durum)', 'Durum', 1]];
/** Zwischenfrucht als Vorfrucht: Begrünung Kirchfeld (c1) über 60 % Leguminosen, ungenutzt → Weizen 2027 −20 kg N */
const ZF_VF = { c1:{ leg:true, genutzt:false } };
const HIDDEN = ['f10'];
/** Wirtschaftsweise im Musterhof: Feld, ab Erntejahr, Art, Umstellungsbeginn */
const WW: [string, number, 'bio' | 'umst', string | null][] = [['f6', 2020, 'bio', null], ['f7', 2019, 'bio', null], ['f8', 2021, 'bio', null], ['f9', 2025, 'umst', '2025-09-01']];
// Grenzen aus der Skizze des Prototyps (1 Bildpunkt = 1,25 m) an einem erfundenen Ort im Marchfeld
const geom = (pts: [number, number][]) => [pts.map(([x, y]) => toLatLon(48.262, 16.585, x * 1.25, -y * 1.25).map(v => Math.round(v * 1e7) / 1e7))];
const MACHINES = [
  ['m1', 'Traktor 130 PS', 'Allrad, Fronthydraulik', 48], ['m2', 'Traktor 90 PS', 'Pflegetraktor', 34], ['m3', 'Lohnunternehmer', 'Preis je ha beim Gerät', 0]
] as const;
const TOOLS: [string, string, string[], number, number, number, number | null, unknown][] = [
  ['g1', 'Grubber 3 m', ['boden'], 1.8, 14, 0, null, null],
  ['g6', 'Pflug 4-Schar', ['boden'], 1, 25, 0, null, null],
  // Behälter (Feld-Modus) erfunden, aber plausibel; Einzelkornsämaschine misst in Einheiten → kein Behälter
  ['g2', 'Kreiselegge + Sämaschine 3 m', ['saat'], 1.3, 28, 0, .025, { WW:{ dos:'Särad grob, Getriebe 42', rw:12.5, td:3 }, WG:{ dos:'Särad grob, Getriebe 40', rw:12.5, td:3 }, behaelter:{ menge:600, einheit:'kg' } }],
  ['g10', 'Einzelkornsämaschine 6-reihig', ['saat'], 2, 24, 0, null, { KM:{ dos:'Lochscheibe Mais, 30 Löcher', rw:75, td:5 } }],
  ['g3', 'Feldspritze 24 m', ['psm'], 6, 6, 0, null, { behaelter:{ menge:3000, einheit:'l' } }],
  ['g4', 'Düngerstreuer 24 m', ['dueng'], 8, 3.5, 0, null, { behaelter:{ menge:1500, einheit:'kg' } }],
  ['g5', 'Güllefass 12 m³ Schleppschuh', ['dueng'], 1.5, 22, 0, null, { behaelter:{ menge:12, einheit:'m³' } }],
  ['g8', 'Kalkstreuer (Lohn)', ['dueng'], 5, 18, 1, null, null],
  ['g7', 'Mähdrescher (Lohn)', ['ernte'], 2.5, 165, 1, null, null],
  ['g9', 'Rübenroder (Lohn)', ['ernte'], 1.2, 290, 1, null, null],
  ['g11', 'Mulcher 2,8 m', ['sonst'], 1.5, 18, 0, null, null]
];
type P = { id: string; kind: 'dueng' | 'saat' | 'psm'; n: string; u: string; pr: number; stock?: number | null; low?: number; N?: number; P?: number; K?: number;
  org?: boolean; wa?: string; crop?: string; reg?: string; wz?: string; auf?: string; pre: number[]; mix?: { art: string; share: number }[]; lots?: [string, string, number, number, number, string, string?, string?, number?, number?][] };   // id, Name, Jahr, TKG, Keimf., Quelle, Kategorie, Sorte, Reinigen, Nachbaugebühr
const PRODUCTS: P[] = [
  { id:'p1', kind:'dueng', n:'NAC 27 %', u:'kg', pr:.42, N:.27, stock:1200, low:500, pre:[100, 150, 200, 250, 300] },
  { id:'p2', kind:'dueng', n:'Harnstoff 46 %', u:'kg', pr:.55, N:.46, stock:800, low:300, pre:[80, 100, 150, 200] },
  { id:'p3', kind:'dueng', n:'DAP 18/46', u:'kg', pr:.78, N:.18, P:.46, stock:600, low:200, pre:[100, 150, 200] },
  { id:'p4', kind:'dueng', n:'Rindergülle', u:'m³', pr:0, N:4, P:1.6, K:5, org:true, wa:'rinderguelle', stock:null, pre:[15, 20, 25, 30] },
  { id:'p5', kind:'dueng', n:'Kohlensaurer Kalk', u:'kg', pr:.06, stock:null, pre:[1000, 1500, 2000, 3000] },
  { id:'p6', kind:'saat', n:'Winterweizen Z-Saatgut', u:'kg', pr:.78, crop:'WW', stock:1400, low:500, pre:[150, 170, 180, 200], lots:[['l6a', 'Lieferung Herbst 2026', 2026, 46.2, 96, 'Etikett', 'z2', 'Arnold']] },
  { id:'p7', kind:'saat', n:'Wintergerste Z-Saatgut', u:'kg', pr:.72, crop:'WG', stock:0, low:300, pre:[130, 150, 170],
    lots:[['l7a', 'Nachbau Ernte 2025', 2025, 47.5, 94, 'gewogen', 'nachbau', 'Joker', .08, .05], ['l7b', 'Nachbau Ernte 2026', 2026, 51.8, 93, 'gewogen', 'nachbau', 'Joker', .08, .05]] },
  { id:'p12', kind:'saat', n:'Begrünung Mischung (Beispiel)', u:'kg', pr:3.2, stock:120, low:50, pre:[20, 25, 30], lots:[['l12a', 'Lieferung Sommer 2026', 2026, 4, 90, 'Etikett', 'handel']],
    mix:[{ art:'Phacelia', share:30 }, { art:'Gelbsenf', share:20 }, { art:'Alexandrinerklee', share:30 }, { art:'Sommerwicke', share:20 }] },
  { id:'p11', kind:'saat', n:'Körnermais Saatgut (Beispiel)', u:'Einh.', pr:120, crop:'KM', stock:20, low:5, pre:[1.5, 1.6, 1.7, 1.8], lots:[['l11a', 'Lieferung Frühjahr 2026', 2026, 330, 95, 'Etikett', 'z1', 'DKC 4590']] },
  { id:'p8', kind:'psm', n:'Getreide-Herbizid (Beispiel)', u:'l', pr:38, reg:'Bsp-3011', wz:'F (Wartezeit durch Vegetation abgedeckt)', auf:'Abstand 5 m zu Gewässern', stock:14, low:5, pre:[.5, .75, 1, 1.25] },
  { id:'p9', kind:'psm', n:'Mais-Herbizid (Beispiel)', u:'l', pr:29, reg:'Bsp-2874', wz:'F', auf:'Abdriftmindernde Düsen 90 %', stock:6, low:5, pre:[1, 1.25, 1.5, 2] },
  { id:'p10', kind:'psm', n:'Rüben-Fungizid (Beispiel)', u:'l', pr:44, reg:'Bsp-3320', wz:'28 Tage', auf:'Abstand 10 m zu Gewässern', stock:3, low:5, pre:[.6, .8, 1, 1.2] },
  // Bio (erfunden): organischer Dünger als zugelassen markiert, Bio-Saatgut mit Herkunft.
  // Hühnermist pelletiert ohne Art (nicht in § 1 Abs. 2 Z 12) → Hinweis „Art fehlt – Annahme“ auf Heute und in der Mappe
  { id:'p13', kind:'dueng', n:'Hühnermist pelletiert (Beispiel)', u:'kg', pr:.32, N:.04, P:.03, K:.03, org:true, stock:2000, low:500, pre:[500, 800, 1000, 1500] },
  { id:'p14', kind:'saat', n:'Dinkel Bio-Saatgut (Beispiel)', u:'kg', pr:1.1, crop:'DI', stock:300, low:100, pre:[160, 180, 200], lots:[['l14a', 'Lieferung Herbst 2025', 2025, 42, 92, 'Etikett', 'z1', 'Ostro']] },
  // NAPV: Kompost aus Bio-/Grünschnitt ist kein Wirtschaftsdünger (zählt nicht zu den 170 kg), Stallmistkompost schon
  { id:'p15', kind:'dueng', n:'Kompost Bio-/Grünschnitt (Beispiel)', u:'t', pr:8, N:6, P:3, K:6, org:true, wa:'biokompost', stock:null, pre:[10, 15, 20] },
  { id:'p16', kind:'dueng', n:'Stallmistkompost (Beispiel)', u:'t', pr:0, N:5, P:3, K:7, org:true, wa:'stallmistkompost', stock:null, pre:[10, 15, 20] }
];
/** Bio-Angaben im Musterhof: Produkt → [für Bio zugelassen, Quelle, Herkunft]; Partie → [Herkunft, Ausnahme] */
const BIO_P: Record<string, [number, string | null, string | null]> = { p13:[1, 'Beispiel – im Betriebsmittelkatalog prüfen', 'konv'], p12:[0, null, null] };
const BIO_L: Record<string, [string, unknown]> = { l14a:['bio', null], l12a:['konv', { nr:'BSP-2026-017', datum:'2026-07-20' }] };
const TEMPLATES: [string, string, string, string, string, string | null, number | null, number | null, string | null, number | null][] = [
  ['t1', 'Herbst-Herbizid Getreide', 'psm', 'm2', 'g3', 'p8', 1, 250, '12', null],
  ['t2', 'Winterweizen säen', 'saat', 'm1', 'g2', 'p6', 180, null, null, null],
  ['t4', 'NAC streuen', 'dueng', 'm2', 'g4', 'p1', 200, null, null, null],
  ['t5', 'Gülle Schleppschuh', 'dueng', 'm1', 'g5', 'p4', 25, null, null, null],
  ['t3', 'Grubbern', 'boden', 'm1', 'g1', null, null, null, null, null],
  ['t11', 'Mais anbauen', 'saat', 'm2', 'g10', 'p11', 1.7, null, null, null],
  ['t7', 'Pflügen', 'boden', 'm1', 'g6', null, null, null, null, null],
  ['t6', 'Kalken (Lohn)', 'dueng', 'm3', 'g8', 'p5', 2000, null, null, null],
  ['t8', 'Mais dreschen', 'ernte', 'm3', 'g7', null, null, null, null, 11],
  ['t9', 'Rüben roden', 'ernte', 'm3', 'g9', null, null, null, null, 75],
  ['t10', 'Fungizid Rübe', 'psm', 'm2', 'g3', 'p10', 1, 300, '39', null],
  // Nutzung von Biodiversitätsflächen als normale Arbeit (Kontrollmappe: 1. und 2. Nutzung)
  ['t12', 'Biodiversitätsfläche mähen/häckseln', 'sonst', 'm2', 'g11', null, null, null, null, null]
];
const PLANS: [string, string, string[], string, string][] = [
  ['a1', 't2', ['f4'], '2026-10-17', 'nach dem Pflügen'],
  // a3: offener Spritz-Auftrag über 3 Schläge (Feld-Modus): 13,94 ha × 250 l = 3485 l → 3000 l mit 12 l Mittel + letzte 485 l mit 1,94 l
  ['a4', 't9', ['f5'], '2026-10-22', ''], ['a3', 't1', ['f3', 'f1', 'f4'], '2026-10-24', 'ab BBCH 11, Bründlfeld nach der Saat']
];
// [id, Zeit, Art, Name, Vorlage, Schlag, Kultur, Traktor, Gerät, Mittel, Menge, Wasser, BBCH, Ertrag, Person]
type E = [string, string, string, string, string | null, string, string | null, string, string, string | null, number | null, number | null, string | null, number | null, string];
const B = 'Betriebsführer', MA = 'Mitarbeiter';
const ENTRIES: E[] = [
  ['e0', '2025-10-12T09:00', 'saat', 'Winterweizen säen', 't2', 'f1', 'WW', 'm1', 'g2', 'p6', 180, null, null, null, B],
  ['e1', '2026-03-06T08:00', 'dueng', 'NAC streuen', 't4', 'f3', 'WR', 'm2', 'g4', 'p1', 250, null, null, null, B],
  ['e1b', '2026-03-18T08:30', 'dueng', 'NAC streuen', 't4', 'f1', 'WW', 'm2', 'g4', 'p1', 200, null, null, null, B],
  ['e2', '2026-03-24T09:00', 'dueng', 'DAP streuen', null, 'f5', 'ZR', 'm2', 'g4', 'p3', 150, null, null, null, MA],
  ['e3', '2026-04-14T07:30', 'dueng', 'Gülle Schleppschuh', 't5', 'f2', 'KM', 'm1', 'g5', 'p4', 25, null, null, null, MA],
  ['e4', '2026-04-18T08:00', 'boden', 'Grubbern', 't3', 'f2', 'KM', 'm1', 'g1', null, null, null, null, null, B],
  ['e4b', '2026-04-24T17:30', 'dueng', 'Harnstoff streuen', null, 'f1', 'WW', 'm2', 'g4', 'p2', 120, null, null, null, B],
  ['e5', '2026-05-14T18:30', 'psm', 'Mais-Herbizid', null, 'f2', 'KM', 'm2', 'g3', 'p9', 1.5, 250, '14', null, B],
  ['e6', '2026-05-20T09:00', 'dueng', 'Harnstoff streuen', null, 'f2', 'KM', 'm2', 'g4', 'p2', 150, null, null, null, MA],
  ['e7', '2026-06-10T19:00', 'psm', 'Fungizid Rübe', 't10', 'f5', 'ZR', 'm2', 'g3', 'p10', 1, 300, '39', null, B],
  ['e8', '2026-07-08T10:00', 'ernte', 'Raps dreschen', null, 'f3', 'WR', 'm3', 'g7', null, null, null, null, 3.6, B],
  ['e9', '2026-07-15T11:00', 'ernte', 'Weizen dreschen', null, 'f1', 'WW', 'm3', 'g7', null, null, null, null, 7.8, B],
  ['e10', '2026-09-22T08:00', 'boden', 'Grubbern', 't3', 'f1', 'WG', 'm1', 'g1', null, null, null, null, null, MA],
  ['e11', '2026-09-25T09:00', 'saat', 'Wintergerste säen', null, 'f1', 'WG', 'm1', 'g2', 'p7', 150, null, null, null, B],
  ['e12', '2026-09-29T11:00', 'ernte', 'Soja dreschen', null, 'f4', 'SO', 'm3', 'g7', null, null, null, null, 3.2, B],
  ['e13', '2026-10-05T09:30', 'psm', 'Herbst-Herbizid Getreide', 't1', 'f1', 'WG', 'm2', 'g3', 'p8', 1, 250, '12', null, B],
  ['e14', '2026-10-08T10:00', 'dueng', 'Kalken (Lohn)', 't6', 'f3', 'WW', 'm3', 'g8', 'p5', 2000, null, null, null, B],
  ['e15', '2026-10-10T14:00', 'saat', 'Winterweizen säen', 't2', 'f3', 'WW', 'm1', 'g2', 'p6', 180, null, null, null, B],
  ['e16', '2026-10-13T08:00', 'boden', 'Pflügen', 't7', 'f4', 'WW', 'm1', 'g6', null, null, null, null, null, MA],
  // Bio-Schläge (erfunden)
  ['e17', '2025-10-15T09:00', 'saat', 'Dinkel säen', null, 'f7', 'DI', 'm1', 'g2', 'p14', 180, null, null, null, B],
  ['e18', '2026-03-20T09:00', 'dueng', 'Hühnermist streuen', null, 'f7', 'DI', 'm2', 'g4', 'p13', 800, null, null, null, B],
  ['e19', '2026-04-10T08:00', 'boden', 'Striegeln', null, 'f8', 'KU', 'm2', 'g1', null, null, null, null, null, MA],
  ['e20', '2026-08-20T10:00', 'dueng', 'Kalken (Lohn)', 't6', 'f9', 'SO', 'm3', 'g8', 'p5', 1500, null, null, null, B],
  // Kontrollmappe (erfunden): Phosphor über 100 kg P₂O₅/ha – Point ohne aktuelle Bodenprobe, Kirchfeld mit Probe 2024
  ['e21', '2026-04-05T08:00', 'dueng', 'DAP streuen', null, 'f5', 'ZR', 'm2', 'g4', 'p3', 100, null, null, null, MA],
  ['e22', '2026-03-01T08:30', 'dueng', 'DAP streuen', null, 'f3', 'WR', 'm2', 'g4', 'p3', 250, null, null, null, B],
  // Biodiversitätsfläche Hofwiese: 1. und 2. Nutzung
  ['e23', '2026-06-20T09:00', 'sonst', 'Biodiversitätsfläche mähen/häckseln', 't12', 'f6', 'GL', 'm2', 'g11', null, null, null, null, null, MA],
  ['e24', '2026-09-05T09:00', 'sonst', 'Biodiversitätsfläche mähen/häckseln', 't12', 'f6', 'GL', 'm2', 'g11', null, null, null, null, null, MA],
  // frühere Weizenernten Bründlfeld (für den Vorschlag der Ertragslage): Ø 7,35 t = hoch 1
  ['e25', '2024-07-18T10:00', 'ernte', 'Weizen dreschen', null, 'f4', 'WW', 'm3', 'g7', null, null, null, null, 7.8, B],
  ['e26', '2025-07-16T11:00', 'ernte', 'Weizen dreschen', null, 'f4', 'WW', 'm3', 'g7', null, null, null, null, 6.9, B],
  // Lange Lüss: Körnermais 2026 im Oktober gedroschen, Soja 2027 geplant (Nachtrag einer Maisdüngung vom Mai zählt zum Mais 2026)
  ['e27', '2026-10-20T10:00', 'ernte', 'Mais dreschen', 't8', 'f2', 'KM', 'm3', 'g7', null, null, null, null, 11.2, B],
  // Pachtfläche bis 2025 (ausgeblendet): steht in der Kontrollmappe 2025, nicht mehr auf Heute und Karte
  ['e28', '2025-04-22T08:00', 'saat', 'Soja anbauen', null, 'f10', 'SO', 'm2', 'g10', null, null, null, null, null, B],
  ['e29', '2025-09-24T10:00', 'ernte', 'Soja dreschen', null, 'f10', 'SO', 'm3', 'g7', null, null, null, null, 3.1, B],
  // Güllegabe 2025 (Aufzeichnung 2025 ist abgegeben): N-Gehalt der Gülle ändern → Korrektur mit Warnung
  ['e30', '2025-03-28T08:00', 'dueng', 'Gülle Schleppschuh', 't5', 'f4', 'WW', 'm1', 'g5', 'p4', 20, null, null, null, MA],
  ['e31', '2024-07-20T10:00', 'ernte', 'Durum dreschen', null, 'f11', 'Xdur', 'm3', 'g7', null, null, null, null, 5.4, B],
  ['e32', '2026-07-28T10:00', 'ernte', 'Ackerbohne dreschen', null, 'f11', 'AB', 'm3', 'g7', null, null, null, null, 3.8, B],
  // NAPV-Bilanz (Paket 2): Kompost Bio (organischer Dünger, nicht 170 kg) und Stallmistkompost (Wirtschaftsdünger)
  ['e33', '2026-03-12T09:00', 'dueng', 'Kompost streuen', null, 'f4', 'SO', 'm2', 'g4', 'p15', 15, null, null, null, B],
  ['e34', '2026-03-14T09:00', 'dueng', 'Stallmistkompost streuen', null, 'f11', 'AB', 'm2', 'g4', 'p16', 10, null, null, null, B],
  // Gülle auf die ungenutzte Begrünung Kirchfeld (vor Winterweizen 2027) – zählt beim Weizen als gedüngt (NAPV Anlage 3 Fußnote 3)
  ['e35', '2026-08-05T08:00', 'dueng', 'Gülle auf Begrünung', 't5', 'f3', null, 'm1', 'g5', 'p4', 15, null, null, null, MA],
  // Ölkürbis Breite (Bio): geerntet, Menge folgt (Wiegeschein kommt noch) → Aufgabe „Ertrag eintragen“ auf Heute
  ['e36', '2026-09-20T10:00', 'ernte', 'Kürbis ernten', null, 'f8', 'KU', 'm3', 'g7', null, null, null, null, null, B]
];
/** Wiegebelege zu Ernten (NAPV § 8 Abs. 1 Z 6) – Hausacker 2026 absichtlich ohne (Plan hoch 2 → Hinweis) */
const BELEG: Record<string, string> = { e8:'Wiegeschein LH 2026-0311', e25:'Wiegeschein LH 2024-0712', e26:'Wiegeschein LH 2025-0698', e27:'Wiegeschein LH 2026-1188' };
/** Ertragslage (Plan) je Schlag und Erntejahr: 0 niedrig … 4 hoch 3 */
const LVL: [string, number, number][] = [['f1', 2026, 3], ['f3', 2026, 2], ['f2', 2026, 1], ['f5', 2026, 1], ['f1', 2027, 1], ['f11', 2027, 1]];
/** Zukäufe (erfunden): id, Datum, Mittel, Partie, Menge, Lieferant, Beleg, Bio-Zertifikat */
const ZUKAUF: [string, string, string, string | null, number, string, string, number | null][] = [
  ['z1', '2026-02-15', 'p1', null, 1000, 'Lagerhaus (Beispiel)', 'LS-4711', null],
  ['z2', '2026-03-05', 'p13', null, 2000, 'Geflügelhof (Beispiel)', 'R-2026-031', 0],
  ['z3', '2026-09-12', 'p14', 'l14a', 200, 'Bio-Saatgut Handel (Beispiel)', 'LS-8802', 1],
];
/** Begrünung (erfunden): Kirchfeld nach Raps, vor Winterweizen */
const COVERS: [string, string, number, number, string, number, string, string][] = [['c1', 'f3', 2026, 2, 'p12', 25, '2026-07-25', '2026-09-28']];
/** bestätigte Bio-Warnung mit Begründung (Beispiel) */
const BIO_OK: Record<string, { text: string; grund: string }[]> = {
  e18:[{ text:'Hühnermist pelletiert (Beispiel) stammt aus konventioneller Tierhaltung – auf Bio-Flächen nur in den erlaubten Fällen und Mengen.', grund:'Beispiel: keine Bio-Ware verfügbar, mit Kontrollstelle abgeklärt' }],
  e20:[{ text:'Kohlensaurer Kalk ist nicht als „für Bio zugelassen“ markiert (Au (Umstellung)). Zulassung prüfen (Betriebsmittelkatalog für Bio, Kontrollstelle) und beim Betriebsmittel eintragen.', grund:'Beispiel: kohlensaurer Kalk ist in Bio erlaubt, Eintrag folgt' }]
};

// ---------- Musterhof mit Tieren (erfunden): Milchvieh, Jungvieh, Kälber, Mastschweine; Grünland und Acker ----------
// Zahlen so gewählt, dass jede Ampel einmal grün und einmal rot ist: 2025 Gülle-Lager zu klein und über 170 kg N/ha,
// 2026 Gülle passt und unter 170 kg, dafür Mistplatte und Jauchegrube zu klein (mehr Jungvieh im Mist-Jauche-Stall).
const TF: F[] = [
  { id:'t1', n:'Hauswiese', ha:6.5, nr:'Feldstück 1 · Schlag 1', cur:'GL', rot:{ 2024:'GL', 2025:'GL', 2026:'GL', 2027:'GL' }, pts:[[150,250],[332,236],[350,404],[168,424]] },
  { id:'t2', n:'Leiten', ha:5.0, nr:'Feldstück 2 · Schlag 1', cur:'GL', rot:{ 2024:'GL', 2025:'GL', 2026:'GL', 2027:'GL' }, pts:[[385,95],[905,72],[915,190],[392,212]] },
  { id:'t3', n:'Bergwiese', ha:4.5, nr:'Feldstück 3 · Schlag 1', cur:'GL', rot:{ 2024:'GL', 2025:'GL', 2026:'GL', 2027:'GL' }, pts:[[575,262],[770,254],[786,420],[590,432]] },
  { id:'t4', n:'Maisacker', ha:5.0, nr:'Feldstück 4 · Schlag 1', cur:'SM', rot:{ 2024:'WG', 2025:'SM', 2026:'SM', 2027:'WG' }, pts:[[385,262],[550,256],[562,478],[372,486]] },
  { id:'t5', n:'Breitacker', ha:4.0, nr:'Feldstück 5 · Schlag 1', cur:'WG', rot:{ 2024:'SM', 2025:'SM', 2026:'WG', 2027:'SM' }, pts:[[805,256],[945,248],[962,452],[818,436]] },
];
const TP: P[] = [
  { id:'p1', kind:'dueng', n:'NAC 27 %', u:'kg', pr:.42, N:.27, stock:800, low:300, pre:[100, 150, 200] },
  { id:'tp1', kind:'dueng', n:'Rindergülle (eigen)', u:'m³', pr:0, N:3.5, P:1.6, K:5, org:true, wa:'rinderguelle', stock:null, pre:[15, 20, 25] },
  { id:'tp2', kind:'dueng', n:'Schweinegülle (eigen)', u:'m³', pr:0, N:4.0, P:2.5, K:3, org:true, wa:'schweineguelle', stock:null, pre:[15, 20, 25] },
  { id:'tp3', kind:'dueng', n:'Rindermist (eigen)', u:'t', pr:0, N:4.0, P:2.3, K:6, org:true, wa:'stallmist', stock:null, pre:[15, 20, 30] },
  { id:'tp4', kind:'dueng', n:'Hühnertrockenkot vom Nachbarn (Beispiel)', u:'t', pr:20, N:25, P:20, K:15, org:true, stock:0, pre:[2, 3, 4] },
  { id:'tp5', kind:'saat', n:'Silomais Saatgut (Beispiel)', u:'Einh.', pr:115, crop:'SM', stock:5, low:2, pre:[1.8, 2, 2.2] },
];
/** Bestand: Jahr, Tierart:Entmistung (Länderpaket), durchschnittliche Tierplätze, Monate ohne Stall 1.10.–1.4. */
const TB: [string, number, string, number, number | null][] = [
  ['b25a', 2025, 'milchkuh-7000:guelle', 45, null], ['b25b', 2025, 'jungvieh-1-2:mistjauche', 8, null],
  ['b25c', 2025, 'kalb:guelle', 8, null], ['b25d', 2025, 'mastschwein:guelle', 150, null],
  ['b26a', 2026, 'milchkuh-7000:guelle', 30, null], ['b26b', 2026, 'jungvieh-1-2:mistjauche', 12, null],
  ['b26c', 2026, 'kalb:guelle', 8, null], ['b26d', 2026, 'mastschwein:guelle', 80, null],
];
const TL: [string, string, string, number | null, number | null, number | null][] = [
  ['w1', 'Güllegrube Hof', 'guelle', 600, null, null], ['w2', 'Jauchegrube', 'jauche', 30, null, null], ['w3', 'Mistplatte', 'festmist', null, 20, 1.5],
];
const TE: E[] = [
  ['te1', '2026-03-10T08:00', 'dueng', 'NAC streuen', null, 't5', 'WG', 'm2', 'g4', 'p1', 150, null, null, null, B],
  ['te2', '2026-03-20T09:00', 'dueng', 'Gülle Schleppschuh', null, 't1', 'GL', 'm1', 'g5', 'tp1', 20, null, null, null, B],
  ['te3', '2026-04-02T09:00', 'dueng', 'Gülle Schleppschuh', null, 't2', 'GL', 'm1', 'g5', 'tp1', 20, null, null, null, MA],
  ['te4', '2026-04-25T08:00', 'dueng', 'Schweinegülle vor Mais', null, 't4', 'SM', 'm1', 'g5', 'tp2', 25, null, null, null, B],
  ['te5', '2026-03-25T10:00', 'dueng', 'Hühnertrockenkot streuen', null, 't3', 'GL', 'm2', 'g4', 'tp4', .9, null, null, null, B],
  ['te6', '2026-09-15T09:00', 'ernte', 'Silomais häckseln', null, 't4', 'SM', 'm3', 'g7', null, null, null, null, 48, B],
];

export function demoTiereStmts(): Stmt[] {
  const t = now(), s: Stmt[] = baseStmts();
  const q = (sql: string, ...params: unknown[]) => s.push({ sql, params });
  q("UPDATE setting SET value = ? WHERE key = 'farm'", J({ name:'Musterhof mit Tieren', country:'AT', demo:true, nr:'9999998', adresse:'Almweg 2, 9999 Musterberg (erfunden)' }));
  q("UPDATE setting SET value = ? WHERE key = 'persons'", J([B, MA]));
  q("INSERT INTO setting (key, value) VALUES ('tierhaltung', 'true')");
  for (const f of TF) {
    q('INSERT INTO field (id, name, ha, nr, geom, cur_crop, updated) VALUES (?,?,?,?,?,?,?)', f.id, f.n, f.ha, f.nr, J(geom(f.pts)), f.cur, t);
    for (const [y, c] of Object.entries(f.rot)) q('INSERT INTO rotation (field_id, year, crop_id, updated) VALUES (?,?,?,?)', f.id, +y, c, t);
  }
  for (const [id, n, d, c] of MACHINES) q('INSERT INTO machine (id, name, note, cost_h, updated) VALUES (?,?,?,?,?)', id, n, d, c, t);
  for (const [id, n, ty, hah, eha, lohn, abd, set] of TOOLS.filter(x => ['g1', 'g4', 'g5', 'g7', 'g10'].includes(x[0])))
    q('INSERT INTO tool (id, name, types, ha_h, cost_ha, contractor, sample_ha, settings, updated) VALUES (?,?,?,?,?,?,?,?,?)', id, n, J(ty), hah, eha, lohn, abd, set ? J(set) : null, t);
  for (const p of TP)
    q(`INSERT INTO product (id, kind, name, unit, price, stock, low, n, p, k, organic, n_eff, crop_id, presets, wd_fremd, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      p.id, p.kind, p.n, p.u, p.pr, p.stock ?? null, p.low ?? null, p.N ?? null, p.P ?? null, p.K ?? null, p.org ? 1 : 0, nEff(p), p.crop ?? null, J(p.pre), p.id === 'tp4' ? 1 : null, t);
  wdArten(q, TP);
  const ha = Object.fromEntries(TF.map(f => [f.id, f.ha]));
  for (const [id, at, type, n, tpl, f, c, tr, tool, p, rate, water, bbch, yld, who] of TE) {
    q(`INSERT INTO measure (id, at, type, name, template_id, machine_id, tool_id, product_id, rate, water, bbch, yield, person, updated)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, at, type, n, tpl, tr, tool, p, rate, water, bbch, yld, who, t);
    q('INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES (?,?,?,?)', id, f, c, ha[f]);
  }
  q('INSERT INTO soil (id, at, fields, lab, ph, p, k, mg, humus, ton, schwere, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', 'tb1', '2024-05-10', J(['t4', 't5']), 'Beispiel-Labor', 6.3, 70, 190, 120, 3.2, 20, 'mittel', t);
  for (const [id, y, art, pl, wm] of TB) q('INSERT INTO tier_bestand (id, year, art, plaetze, weide_monate, updated) VALUES (?,?,?,?,?,?)', id, y, art, pl, wm, t);
  for (const [id, n, art, v, fl, h] of TL) q('INSERT INTO wd_lager (id, name, art, volumen, flaeche, hoehe, updated) VALUES (?,?,?,?,?,?,?)', id, n, art, v, fl, h, t);
  q('INSERT INTO wd_abgabe (id, at, an, art, menge, einheit, n_kg, beleg, updated) VALUES (?,?,?,?,?,?,?,?,?)', 'ab1', '2026-04-10', 'Nachbar Huber (erfunden)', 'guelle', 100, 'm³', 400, 'AB-2026-01', t);
  // Übernahme = Zukauf eines Wirtschaftsdüngers „von anderem Betrieb“: 4 t × 25 kg N = 100 kg N (Lager danach 4 − 0,9 × 4,5 ha ≈ 0)
  q('INSERT INTO zukauf (id, at, product_id, menge, lieferant, beleg, updated) VALUES (?,?,?,?,?,?,?)', 'tz1', '2026-03-15', 'tp4', 4, 'Geflügelhof Berger (erfunden)', 'LS-77', t);
  q(werteSql('1'));   // Werte der Arbeiten einfrieren wie beim Speichern (Stufe 16)
  return s;
}

export function demoStmts(): Stmt[] {
  const t = now(), s: Stmt[] = baseStmts();
  const q = (sql: string, ...params: unknown[]) => s.push({ sql, params });
  q("UPDATE setting SET value = ? WHERE key = 'farm'", J({ name:'Musterhof', country:'AT', demo:true, nr:'9999999', adresse:'Musterweg 1, 2299 Musterdorf (erfunden)' }));
  q("UPDATE setting SET value = ? WHERE key = 'persons'", J([B, MA]));
  for (const [id, n, sh, w] of EIGENE)
    q('INSERT INTO crop (id, name, short, color, grp, winter, own, active, updated) VALUES (?,?,?,?,?,?,1,1,?)', id, n, sh, '#a0a890', 'getr', w, t);
  q("UPDATE crop SET active = 1 WHERE id IN ('WDU', 'AB')");
  q("INSERT INTO setting (key, value) VALUES ('zfVf', ?)", J(ZF_VF));
  for (const f of FIELDS) {
    q('INSERT INTO field (id, name, ha, nr, geom, cur_crop, hidden, updated) VALUES (?,?,?,?,?,?,?,?)', f.id, f.n, f.ha, f.nr, J(geom(f.pts)), f.cur, HIDDEN.includes(f.id) ? 1 : 0, t);
    for (const [y, c] of Object.entries(f.rot)) q('INSERT INTO rotation (field_id, year, crop_id, updated) VALUES (?,?,?,?)', f.id, +y, c, t);
  }
  for (const [id, n, d, c] of MACHINES) q('INSERT INTO machine (id, name, note, cost_h, updated) VALUES (?,?,?,?,?)', id, n, d, c, t);
  for (const [id, n, ty, hah, eha, lohn, abd, set] of TOOLS)
    q('INSERT INTO tool (id, name, types, ha_h, cost_ha, contractor, sample_ha, settings, updated) VALUES (?,?,?,?,?,?,?,?,?)', id, n, J(ty), hah, eha, lohn, abd, set ? J(set) : null, t);
  for (const p of PRODUCTS) {
    q(`INSERT INTO product (id, kind, name, unit, price, stock, low, n, p, k, organic, n_eff, crop_id, reg_nr, waiting, conditions, presets, active_lot, updated)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      p.id, p.kind, p.n, p.u, p.pr, p.stock ?? null, p.low ?? null, p.N ?? null, p.P ?? null, p.K ?? null, p.org ? 1 : 0, nEff(p),
      p.crop ?? null, p.reg ?? null, p.wz ?? null, p.auf ?? null, J(p.pre), p.lots ? p.lots[p.lots.length - 1][0] : null, t);
    if (p.mix) q('UPDATE product SET mix = ? WHERE id = ?', J(p.mix), p.id);
    for (const [id, n, y, tkg, kf, src, cat, variety, clean, fee] of p.lots ?? [])
      q('INSERT INTO seed_lot (id, product_id, name, year, tkg, germ, source, cat, variety, clean, fee, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        id, p.id, n, y, tkg, kf, src, cat ?? null, variety ?? null, clean ?? null, fee ?? null, t);
  }
  // Beispiel-Bodenproben (verschiedene Gehaltsklassen; eine Mischprobe über zwei Schläge, eine alte)
  const SOILS: [string, string, string[], number, number, number, number, number, number | null, string][] = [
    ['b1', '2023-09-12', ['f1', 'f2'], 6.8, 58, 165, 95, 2.6, 22, 'mittel'],
    ['b2', '2024-08-30', ['f3'], 5.7, 21, 98, 48, 1.8, 14, 'leicht'],
    ['b3', '2025-03-20', ['f4'], 7.1, 128, 260, 140, 3.4, 28, 'schwer'],
    ['b4', '2019-10-02', ['f5'], 6.4, 190, 320, 160, 2.9, null, 'mittel'],
  ];
  for (const [id, at, fs, ph, P, K, Mg, hum, ton, sw] of SOILS)
    q('INSERT INTO soil (id, at, fields, lab, ph, p, k, mg, humus, ton, schwere, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', id, at, J(fs), 'Beispiel-Labor', ph, P, K, Mg, hum, ton, sw, t);
  for (const r of TEMPLATES) q('INSERT INTO template (id, name, type, machine_id, tool_id, product_id, rate, water, bbch, yield, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?)', ...r, t);
  for (const [id, tpl, f, d, note] of PLANS) q('INSERT INTO plan (id, template_id, date, note, fields, updated) VALUES (?,?,?,?,?,?)', id, tpl, d, note, J(f), t);
  const ha = Object.fromEntries(FIELDS.map(f => [f.id, f.ha]));
  for (const [id, at, type, n, tpl, f, c, tr, tool, p, rate, water, bbch, yld, who] of ENTRIES) {
    q(`INSERT INTO measure (id, at, type, name, template_id, machine_id, tool_id, product_id, rate, water, bbch, yield, person, updated)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, at, type, n, tpl, tr, tool, p, rate, water, bbch, yld, who, t);
    q('INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES (?,?,?,?)', id, f, c, ha[f]);
    if (BIO_OK[id]) q('UPDATE measure SET bio_ok = ? WHERE id = ?', J(BIO_OK[id]), id);
    if (id === 'e17') q('UPDATE measure SET seed = ? WHERE id = ?', J({ lot:'l14a' }), id);
    if (BELEG[id]) q('UPDATE measure SET beleg = ? WHERE id = ?', BELEG[id], id);
  }
  // Ertragslage (Plan) wie in setYieldLevel: yield_level höchstens 3, die Stufe 0–4 in ertragslage
  for (const [f, y, lvl] of LVL) { const w = lvlSchreiben(lvl); q('UPDATE rotation SET yield_level = ?, ertragslage = ? WHERE field_id = ? AND year = ?', w.yield_level, w.ertragslage, f, y); }
  wdArten(q, PRODUCTS);
  // Bio: Wirtschaftsweise je Schlag, Bio-Angaben bei Betriebsmitteln und Partien
  for (const [f, y, art, beginn] of WW) q('INSERT INTO ww (field_id, year, art, beginn, updated) VALUES (?,?,?,?,?)', f, y, art, beginn, t);
  for (const [id, [bio, src, herk]] of Object.entries(BIO_P)) q('UPDATE product SET bio = ?, bio_src = ?, herkunft = ? WHERE id = ?', bio, src, herk, id);
  for (const [id, [herk, aus]] of Object.entries(BIO_L)) q('UPDATE seed_lot SET herkunft = ?, ausnahme = ? WHERE id = ?', herk, aus ? J(aus) : null, id);
  // Kontrollmappe: Biodiversitätsfläche (Code DIV), Zukäufe (Lager ist oben schon der heutige Stand), Begrünung, Bodenprobe Bio-Schlag
  q("UPDATE rotation SET codes = 'DIV' WHERE field_id = 'f6' AND year = 2026");
  for (const [id, at, p, lot, menge, lief, beleg, zert] of ZUKAUF)
    q('INSERT INTO zukauf (id, at, product_id, lot_id, menge, lieferant, beleg, bio_zert, updated) VALUES (?,?,?,?,?,?,?,?,?)', id, at, p, lot, menge, lief, beleg, zert, t);
  for (const [id, f, y, v, p, rate, sown, ended] of COVERS)
    q('INSERT INTO cover (id, field_id, year, variant, product_id, rate, sown, ended, note, updated) VALUES (?,?,?,?,?,?,?,?,?,?)', id, f, y, v, p, rate, sown, ended, 'Beispiel', t);
  q('INSERT INTO soil (id, at, fields, lab, ph, p, k, mg, humus, ton, schwere, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', 'b5', '2024-04-15', J(['f7']), 'Beispiel-Labor', 6.9, 64, 180, 110, 3.1, 24, 'mittel', t);
  q("INSERT INTO setting (key, value) VALUES ('kontrolle', ?)", J({ name:'Beispiel-Kontrollstelle', nr:'AT-BIO-000 (erfunden)' }));
  // Beleg-Foto zum Zukauf z1 (selbst gezeichneter Lieferschein „BEISPIEL“, seed-beleg.ts)
  q('INSERT INTO beleg_datei (id, tbl, ref_id, name, mime, data, thumb, at, updated) VALUES (?,?,?,?,?,?,?,?,?)',
    'bd1', 'zukauf', 'z1', 'Lieferschein LS-4711 (Beispiel).jpg', 'image/jpeg', b64bytes(BELEG_BILD), b64bytes(BELEG_VORSCHAU), '2026-02-15T10:00', t);
  // Pacht (erfundene Verpächter): Pachtacker bis Oktober 2025 (danach ausgeblendet), Point läuft Oktober 2027 aus (Frist 12 Monate →
  // Erinnerung auf „Heute“ ab 30.9.2026; Vertragsfläche 3,00 ha ≠ Schlag 2,95 ha → Hinweis), Hofwiese unbefristet und pauschal
  for (const [id, v, k, g, ha, b, e, kf, art, zins, fl, fs] of PACHT) {
    q(`INSERT INTO pacht (id, verpaechter, kontakt, grundstuecke, flaeche_ha, beginn, ende, kuendigung_monate, zins_art, zins, faellig, updated)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, id, v, k, g, ha, b, e, kf, art, zins, fl, t);
    for (const f of fs) { q('INSERT INTO pacht_feld (pacht_id, field_id, updated) VALUES (?,?,?)', id, f, t); q('UPDATE field SET pacht_bis = ? WHERE id = ?', e ?? 'unbefristet', f); }
  }
  q('INSERT INTO pacht_zahlung (pacht_id, jahr, betrag, bezahlt_am, updated) VALUES (?,?,?,?,?)', 'pa2', 2026, 1440, '2026-11-03', t);
  q(werteSql('1'));   // Werte der Arbeiten einfrieren wie beim Speichern (Stufe 16)
  return s;
}
/** Pacht im Musterhof (erfunden): id, Verpächter, Kontakt, Grundstücke, Vertragsfläche, Beginn, Ende, Kündigungsfrist, Zinsart, Zins, fällig, Schläge */
const PACHT: [string, string, string | null, string | null, number | null, string, string | null, number | null, 'ha' | 'pauschal', number, string, string[]][] = [
  ['pa1', 'Gruber Anna (erfunden)', null, 'KG 99999 Musterdorf, Gst. 455 (erfunden)', 2.10, '2016-11-01', '2025-10-31', 6, 'ha', 420, '1. November', ['f10']],
  ['pa2', 'Berger Franz (erfunden)', 'Tel. 0000 000000 (erfunden)', 'KG 99999 Musterdorf, Gst. 812/1 (erfunden)', 3.00, '2017-11-01', '2027-10-31', 12, 'ha', 480, '1. November', ['f5']],
  ['pa3', 'Pfarre Musterdorf (erfunden)', null, null, null, '2010-01-01', null, 3, 'pauschal', 300, '31. Dezember', ['f6']],
];
const b64bytes = (s: string) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
