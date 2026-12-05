// Stickstoff Acker nach NAPV (BGBl. II Nr. 495/2022 i.d.g.F.; die Novelle BGBl. II Nr. 198/2024 ändert Anlage 3 nur bei Gemüse):
// Anlage 3 Abschnitt I Tabelle 1 (Obergrenzen je Kultur und Ertragslage), Abschnitt III Tabelle 1 (Vorfrucht), § 1 Abs. 2 Z 12 (jahreswirksam).
// Alle Zahlen 1:1 aus der Verordnung – was dort nicht steht, bleibt leer. Nicht hier: Grünland (Abschnitt VI), Gemüse,
// Tabelle 2 (Gebiete nach Anlage 5), Bewässerung, schlagbezogene Bilanz (Abschnitt V).
import type { ErtragsStufe, NObergrenze, NRegeln, WdArtN } from '../types';

type Z = [number | null, number | null, number] | null;
const st = (...z: Z[]): (ErtragsStufe | null)[] => z.map(x => x && { von:x[0], bis:x[1], kgN:x[2] });

/** Anlage 3 Abschnitt I Tabelle 1 „Obergrenzen Acker je Kultur in kg jahreswirksamer N/ha“: niedrig, mittel, hoch 1, hoch 2, hoch 3 */
export const TAB1: Record<string, { zeile: string; stufen: (ErtragsStufe | null)[]; fm?: boolean }> = {
  // Getreide
  weizen14:{ zeile:'Weizen >= 14% RP', stufen:st([null, 4, 105], [4, 5.5, 145], [5.5, 6.75, 170], [6.75, 8, 180], [8, null, 195]) },
  weizen:{ zeile:'Weizen < 14% RP', stufen:st([null, 5, 105], [5, 6, 145], [6, 7.5, 170], [7.5, 9, 180], [9, null, 195]) },
  durum:{ zeile:'Durum-Weizen', stufen:st([null, 4, 105], [4, 5.25, 145], [5.25, 6.5, 170], [6.5, 7.75, 180], [7.75, null, 195]) },
  roggen:{ zeile:'Roggen', stufen:st([null, 4, 80], [4, 5.5, 110], [5.5, 7, 130], [7, 8.5, 140], [8.5, null, 150]) },
  dinkel:{ zeile:'Dinkel (mit Spelzen)', stufen:st([null, 3.5, 80], [3.5, 5.5, 110], [5.5, 6.5, 130], [6.5, 7.5, 140], [7.5, null, 150]) },
  wfg:{ zeile:'Winterfuttergerste', stufen:st([null, 5, 95], [5, 6, 130], [6, 7.5, 155], [7.5, 9, 170], [9, null, 180]) },
  wbg:{ zeile:'Winterbraugerste', stufen:st([null, 4.5, 70], [4.5, 5.5, 100], [5.5, 7, 115], [7, 8.5, 125], [8.5, null, 135]) },
  triticale:{ zeile:'Triticale', stufen:st([null, 5, 90], [5, 6, 120], [6, 7.5, 145], [7.5, 9, 155], [9, null, 165]) },
  sfg:{ zeile:'Sommerfuttergerste', stufen:st([null, 4, 80], [4, 5.5, 110], [5.5, 7, 130], [7, 8.5, 140], [8.5, null, 150]) },
  sbg:{ zeile:'Sommerbraugerste', stufen:st([null, 3.5, 65], [3.5, 5, 80], [5, 6.5, 95], [6.5, 8, 105], [8, null, 110]) },
  hafer:{ zeile:'Hafer', stufen:st([null, 3.5, 70], [3.5, 5, 100], [5, 6.5, 115], [6.5, 8, 125], [8, null, 135]) },
  // Hackfrüchte
  koernermais:{ zeile:'Körnermais (incl. CCM)', stufen:st([null, 8.5, 110], [8.5, 10.5, 155], [10.5, 12, 180], [12, 13.5, 195], [13.5, null, 210]) },
  silomais:{ zeile:'Silomais (FM)', fm:true, stufen:st([null, 40, 130], [40, 50, 175], [50, 57.5, 210], [57.5, 65, 225], [65, null, 240]) },
  zuckerruebe:{ zeile:'Zuckerrübe', stufen:st([null, 55, 110], [55, 75, 155], [75, 85, 180], [85, 95, 195], [95, null, 210]) },
  futterruebe:{ zeile:'Futterrübe', stufen:st([null, 60, 110], [60, 100, 155], [100, null, 180], null, null) },
  kartoffel:{ zeile:'Speise/Industriekartoffel', stufen:st([null, 33, 120], [33, 45, 165], [45, 55, 195], [55, 65, 210], [65, null, 225]) },
  fruehkartoffel:{ zeile:'Früh-, Pflanzkartoffel', stufen:st([null, 15, 90], [15, 20, 120], [20, null, 145], null, null) },
  koernerhirse:{ zeile:'Körnerhirse/-sorghum', stufen:st([null, 6.5, 110], [6.5, 8, 155], [8, 9.5, 180], [9.5, 10.5, 195], [10.5, null, 210]) },
  silohirse:{ zeile:'Silohirse/-sorghum (FM)', fm:true, stufen:st([null, 55, 130], [55, 68, 175], [68, 77, 210], [77, 86, 225], [86, null, 240]) },
  // Öl- und Eiweißpflanzen
  koernerraps:{ zeile:'Körnerraps', stufen:st([null, 3, 110], [3, 3.5, 155], [3.5, 4.25, 180], [4.25, 5, 195], [5, null, 210]) },
  sonnenblume:{ zeile:'Sonnenblume', stufen:st([null, 2, 50], [2, 3, 65], [3, 4, 80], [4, 5, 85], [5, null, 90]) },
  oelkuerbis:{ zeile:'Ölkürbis', stufen:st([null, .6, 65], [.6, .8, 90], [.8, null, 105], null, null) },
};
/** Tabelle 1, Zeilen ohne Ertragslage */
export const TAB1_FEST = {
  leguminosen:{ zeile:'Soja, Erbse, Bohne', varianten:[{ name:'beimpftes Saatgut, Knöllchenbesatz in Ordnung', kgN:0 },
    { name:'nicht beimpftes Saatgut, mangelhafter Knöllchenbesatz oder erstmaliger Anbau', kgN:60 }] },
  zfMit:{ zeile:'Zwischenfrucht(futter)bau mit Leguminosen', kgN:40 },
  zfOhne:{ zeile:'Zwischenfrucht(futter)bau ohne Leguminosen', kgN:80 },
  stilllegung:{ zeile:'Stilllegungen/Grünbrachen', kgN:0 },
} as const;

/** Kultur der App → Zeile der Tabelle 1. Weizen: < 14 % RP, dazu der Bereich ≥ 14 % RP (gleiche kg N je Stufe; Rohprotein erst nach der Ernte bekannt) */
const KULTUR: Record<string, string> = { WW:'weizen', WDU:'durum', SDU:'durum', WG:'wfg', WBG:'wbg', SG:'sfg', SBG:'sbg', TR:'triticale', RO:'roggen', DI:'dinkel', HA:'hafer',
  KM:'koernermais', SM:'silomais', ZR:'zuckerruebe', WR:'koernerraps', SB:'sonnenblume', KU:'oelkuerbis',
  SO:'fest:leguminosen', EB:'fest:leguminosen', AB:'fest:leguminosen', ZW:'fest:zf', BR:'fest:stilllegung' };

/** Zeile der Tabelle 1 als Obergrenze (Schlüssel: TAB1-Zeile oder „fest:…“) */
function zeileAls(k: string): NObergrenze | null {
  if (TAB1[k]) {
    const t = TAB1[k];
    return { art:'stufen', zeile:t.zeile, stufen:t.stufen, fm:t.fm, ...(k === 'weizen' ? { zweit:{ zeile:TAB1.weizen14.zeile, kurz:'≥ 14 % RP', stufen:TAB1.weizen14.stufen } } : {}) };
  }
  if (k === 'fest:leguminosen') return { art:'fest', zeile:TAB1_FEST.leguminosen.zeile, varianten:[...TAB1_FEST.leguminosen.varianten] };
  if (k === 'fest:zf') return { art:'fest', zeile:'Zwischenfrucht(futter)bau', varianten:[{ name:'mit Leguminosen', kgN:TAB1_FEST.zfMit.kgN }, { name:'ohne Leguminosen', kgN:TAB1_FEST.zfOhne.kgN }] };
  if (k === 'fest:zfMit') return { art:'fest', zeile:TAB1_FEST.zfMit.zeile, varianten:[{ name:'mit Leguminosen', kgN:TAB1_FEST.zfMit.kgN }] };
  if (k === 'fest:zfOhne') return { art:'fest', zeile:TAB1_FEST.zfOhne.zeile, varianten:[{ name:'ohne Leguminosen', kgN:TAB1_FEST.zfOhne.kgN }] };
  if (k === 'fest:stilllegung') return { art:'fest', zeile:TAB1_FEST.stilllegung.zeile, varianten:[{ name:'Stilllegung / Grünbrache', kgN:TAB1_FEST.stilllegung.kgN }] };
  return null;
}
/**
 * Obergrenze einer Kultur. Katalog-Kultur: feste Zuordnung; eigene Kultur: `zuordnung` (vom Betriebsführer in Einrichten → Kulturen
 * gewählt, crop.cfg.napv) – ohne Zuordnung bzw. „keine“ → null (aus der Fachliteratur ableiten)
 */
export function obergrenze(cropId: string, zuordnung?: string | null): NObergrenze | null {
  const k = KULTUR[cropId] ?? (zuordnung && zuordnung !== 'keine' ? zuordnung : null);
  return k ? zeileAls(k) : null;
}
/** Auswahl „Stickstoff nach NAPV wie …“ für eigene Kulturen: alle Zeilen der Tabelle 1 und „keine (Fachliteratur)“ */
export const ZUORDNUNGEN: { id: string; zeile: string }[] = [
  ...Object.entries(TAB1).map(([id, t]) => ({ id, zeile:t.zeile })),
  { id:'fest:leguminosen', zeile:TAB1_FEST.leguminosen.zeile }, { id:'fest:zfMit', zeile:TAB1_FEST.zfMit.zeile },
  { id:'fest:zfOhne', zeile:TAB1_FEST.zfOhne.zeile }, { id:'fest:stilllegung', zeile:TAB1_FEST.stilllegung.zeile },
  { id:'keine', zeile:'keine – aus der Fachliteratur ableiten' },
];

/**
 * Vorschlag einer Zeile nach dem Namen einer eigenen Kultur (z. B. aus dem eAMA: „Winterhartweizen (Durum)“ → Durum-Weizen).
 * Nur ein Vorschlag – der Betriebsführer bestätigt ihn in Einrichten → Kulturen.
 */
export function vorschlagZuordnung(name: string, winter: boolean): string | null {
  const n = name.toLowerCase();
  const T: [RegExp, string | ((w: boolean) => string)][] = [
    [/durum|hartweizen/, 'durum'], [/dinkel/, 'dinkel'], [/weizen/, 'weizen'], [/triticale/, 'triticale'], [/roggen/, 'roggen'],
    [/braugerste/, w => w || /winter/.test(n) ? 'wbg' : 'sbg'], [/gerste/, w => w || /winter/.test(n) ? 'wfg' : 'sfg'], [/hafer/, 'hafer'],
    [/silomais|grünmais/, 'silomais'], [/mais|ccm/, 'koernermais'], [/silohirse|silosorghum/, 'silohirse'], [/hirse|sorghum/, 'koernerhirse'],
    [/zuckerrübe/, 'zuckerruebe'], [/futterrübe/, 'futterruebe'], [/frühkartoffel|pflanzkartoffel|früherdäpfel/, 'fruehkartoffel'], [/kartoffel|erdäpfel/, 'kartoffel'],
    [/raps/, 'koernerraps'], [/sonnenblume/, 'sonnenblume'], [/kürbis/, 'oelkuerbis'],
    [/soja|erbse|bohne/, 'fest:leguminosen'], [/brache|stilllegung/, 'fest:stilllegung'],
  ];
  const t = T.find(([r]) => r.test(n));
  return t ? (typeof t[1] === 'string' ? t[1] : t[1](winter)) : null;
}

/** Anlage 3 Abschnitt III Tabelle 1: Stickstoffnachlieferung aus Vorfrucht oder Ernterückständen, kg N/ha (Zeilen mit Kultur in der App) */
export const VORFRUCHT_TAB: Record<string, { zeile: string; kgN: number }> = {
  ruebenblatt:{ zeile:'Ernterückstände Rübenblatt', kgN:0 },
  rapsstroh:{ zeile:'Ernterückstände Rapsstroh', kgN:0 },
  oelkuerbis:{ zeile:'Ernterückstände Ölkürbis', kgN:10 },
  ackerbohne:{ zeile:'Vorfruchtwirkung Ackerbohne', kgN:20 },
  koernererbse:{ zeile:'Vorfruchtwirkung Körnererbse', kgN:20 },
  sojabohne:{ zeile:'Vorfruchtwirkung Sojabohne', kgN:0 },
  zfGenutzt:{ zeile:'Genutzte Zwischenfrucht > 60 % Leguminosenanteil', kgN:10 },
  zfUngenutzt:{ zeile:'Ungenutzte Zwischenfrucht > 60 % Leguminosenanteil', kgN:20 },
};
/** Vorfrucht (Kultur der App) → Zeile. Zwischenfrucht: siehe zwischenfrucht() (Leguminosenanteil und Nutzung aus der Begrünung) */
const VF: Record<string, string> = { ZR:'ruebenblatt', WR:'rapsstroh', KU:'oelkuerbis', EB:'koernererbse', SO:'sojabohne', AB:'ackerbohne' };
/** eigene Kultur mit Zuordnung zu einer Zeile der Tabelle 1 → eindeutige Vorfrucht-Zeile (bei „Soja, Erbse, Bohne“ nicht eindeutig: keine) */
const VF_ZEILE: Record<string, string> = { zuckerruebe:'ruebenblatt', koernerraps:'rapsstroh', oelkuerbis:'oelkuerbis' };
export function vorfrucht(cropId: string, zuordnung?: string | null) {
  const k = VF[cropId] ?? (zuordnung ? VF_ZEILE[zuordnung] : undefined);
  return k ? { ...VORFRUCHT_TAB[k] } : null;
}

/**
 * Abschnitt III: Zwischenfrucht vor der Kultur. leg: Leguminosenanteil über 60 %? genutzt: Futter/Ernte? (null = noch offen).
 * Nur über 60 % Leguminosen gibt es eine Zeile (genutzt 10, ungenutzt 20); sonst kein Abzug. Nutzung offen: der größere Abzug (20) –
 * weniger erlaubter Dünger, die vorsichtige Seite – mit Hinweis. Leguminosenanteil nicht angegeben: kein Abzug, mit Hinweis.
 */
export function zwischenfrucht(leg: boolean | null, genutzt: boolean | null): { kgN: number; zeile: string; offen?: 'leg' | 'nutzung' } {
  if (leg == null) return { kgN:0, zeile:'Zwischenfrucht: Leguminosenanteil nicht angegeben', offen:'leg' };
  if (!leg) return { kgN:0, zeile:'Zwischenfrucht mit höchstens 60 % Leguminosen (keine Zeile in der Tabelle)' };
  if (genutzt === true) return { ...VORFRUCHT_TAB.zfGenutzt };
  if (genutzt === false) return { ...VORFRUCHT_TAB.zfUngenutzt };
  return { ...VORFRUCHT_TAB.zfUngenutzt, offen:'nutzung' };
}

/** Tabelle 1: Obergrenze der Zwischenfrucht selbst – mit Leguminosen 40, ohne 80; unbekannt: die strengere (40) mit Hinweis */
export function zwischenfruchtMax(leg: boolean | null): { kgN: number; zeile: string; offen?: boolean } {
  if (leg === false) return { kgN:TAB1_FEST.zfOhne.kgN, zeile:TAB1_FEST.zfOhne.zeile };
  return { kgN:TAB1_FEST.zfMit.kgN, zeile:TAB1_FEST.zfMit.zeile, ...(leg == null ? { offen:true } : {}) };
}
/** Tabelle 1 Fußnote 3 */
export const ZF_DUENGER = 'NAPV Anlage 3 Tabelle 1 Fußnote 3: Stickstoffdüngergaben auf nicht genutzte Zwischenfrüchte sind in voller Höhe der Folgekultur anzurechnen.';

/**
 * § 1 Abs. 2 Z 12: Ausbringungsverlust (Gülle, Biogasgülle, Jauche 13 %; Stallmist, Kompost 9 %) und Faktor der Jahreswirksamkeit.
 * Wirtschaftsdünger (Begriffsbestimmung): tierische Ausscheidungen (Stallmist, Jauche, Gülle) oder Mischung mit Einstreu, auch verarbeitet –
 * Kompost aus Bio-/Grünschnitt, Klärschlamm und organische Handelsdünger sind KEIN Wirtschaftsdünger (zählen nicht zu den 170 kg).
 */
export const WD_ARTEN: WdArtN[] = [
  { id:'rinderguelle', name:'Rindergülle', verlust:.13, faktor:.7, wirtschaftsduenger:true },
  { id:'schweineguelle', name:'Schweinegülle', verlust:.13, faktor:.8, wirtschaftsduenger:true },
  { id:'huehnerguelle', name:'Hühnergülle', verlust:.13, faktor:.85, wirtschaftsduenger:true },
  { id:'jauche', name:'Jauche', verlust:.13, faktor:1, wirtschaftsduenger:true },
  { id:'stallmist', name:'Stallmist', verlust:.09, faktor:.5, wirtschaftsduenger:true },
  // ANNAHME: § 1 Abs. 2 Z 12 nennt für Rottemist keinen Ausbringungsverlust – gerechnet wie Stallmist (9 %)
  { id:'rottemist', name:'Rottemist', verlust:.09, faktor:.3, wirtschaftsduenger:true, annahme:'Ausbringungsverlust für Rottemist nennt die NAPV nicht – wie Stallmist mit 9 % gerechnet.' },
  // Stallmistkompost: Mist „in verarbeiteter Form“ = Wirtschaftsdünger; Verlust und Faktor wie Kompost
  { id:'stallmistkompost', name:'Stallmistkompost', verlust:.09, faktor:.1, wirtschaftsduenger:true },
  { id:'biokompost', name:'Kompost (Bio-/Grünschnitt)', verlust:.09, faktor:.1, wirtschaftsduenger:false },
  // früher nur „Kompost“: ob Stallmist- oder Bio-Kompost, ist nicht bekannt → vorsichtig Wirtschaftsdünger, bis die Art festgelegt ist
  { id:'kompost', name:'Kompost (Art festlegen)', verlust:.09, faktor:.1, wirtschaftsduenger:true, alt:true },
  // ANNAHME: Biogasgülle aus überwiegend tierischen Ausscheidungen = Wirtschaftsdünger „in verarbeiteter Form“ (Frage an die LK offen)
  { id:'biogas', name:'Biogasgülle', verlust:.13, faktor:null, wirtschaftsduenger:true,
    annahme:'Biogasgülle mit überwiegend tierischem Anteil zählt als Wirtschaftsdünger „in verarbeiteter Form“ – Annahme, nicht ausdrücklich in der NAPV.' },
  // Klärschlamm: nur der Faktor nach § 1 Abs. 2 Z 12 (nicht entwässert wie Rindergülle 0,7, entwässert wie Stallmist 0,5).
  // Ausbringungsverluste nennt die Bestimmung nur für Wirtschaftsdünger – wörtlich und vorsichtig: ohne Abzug (Frage an die LK offen)
  { id:'klaerschlamm-nass', name:'Klärschlamm, nicht entwässert (TM unter 15 %)', verlust:0, faktor:.7, wirtschaftsduenger:false,
    annahme:'Ausbringungsverlust nennt die NAPV für Klärschlamm nicht – ohne Abzug gerechnet.' },
  { id:'klaerschlamm-fest', name:'Klärschlamm, entwässert (TM über 15 %)', verlust:0, faktor:.5, wirtschaftsduenger:false,
    annahme:'Ausbringungsverlust nennt die NAPV für Klärschlamm nicht – ohne Abzug gerechnet.' },
  // Anlage 2: für andere Dünger ist der Gehalt aus der Fachliteratur abzuleiten → jahreswirksamer Anteil selbst eintragen
  { id:'sonstig', name:'sonstiger organischer Dünger (Handelsdünger u. a.)', verlust:0, faktor:null, wirtschaftsduenger:false, selbst:true },
];
/** Biogasgülle: Faktor der überwiegenden tierischen Ausscheidung */
export const TIER_FAKTOR = [
  { id:'rind', name:'überwiegend Rind', wie:'rinderguelle' }, { id:'schwein', name:'überwiegend Schwein', wie:'schweineguelle' },
  { id:'huhn', name:'überwiegend Huhn', wie:'huehnerguelle' },
];
/** jahreswirksamer Anteil (nach Stall- und Lagerverlust): (1 − Ausbringungsverlust) × Faktor; nur Gleitkomma-Reste entfernt, nicht gerundet */
export function jahreswirksam(art: string, tier?: string | null): number | null {
  const a = WD_ARTEN.find(x => x.id === art); if (!a) return null;
  const f = a.faktor ?? WD_ARTEN.find(x => x.id === TIER_FAKTOR.find(t => t.id === tier)?.wie)?.faktor ?? null;
  return f == null ? null : Math.round((1 - a.verlust) * f * 1e9) / 1e9;
}

export const N_REGELN: NRegeln = {
  quelle:{ titel:'Nitrat-Aktionsprogramm-Verordnung (NAPV), BGBl. II Nr. 495/2022 i.d.g.F., Anlage 3 Abschnitt I Tabelle 1, Abschnitt III, § 1 Abs. 2 Z 12',
    stand:'Novelle BGBl. II Nr. 198/2024 (ändert Anlage 3 nur bei Gemüse)', url:'https://www.noe.gv.at/noe/Wasser/BGBLA_2022_II_495_-_Gesamtfassung_der_NAPV__.pdf' },
  stufen:['niedrig', 'mittel', 'hoch 1', 'hoch 2', 'hoch 3'],
  ueberMittelAb:2,
  ernteBeleg:'Erntemenge mit Wiegebeleg nötig (NAPV § 8 Abs. 1 Z 6)',
  einstufung:'Die Ertragslage ist nach den tatsächlichen Erträgen im Durchschnitt der letzten Jahre einzustufen. Gibt es Aufzeichnungen über die Erträge '
    + 'dieses oder eines unmittelbar vergleichbaren Schlags, muss danach eingestuft werden. Ist bei der letzten Stickstoffgabe das Ertragsniveau abschätzbar, '
    + 'wird nach dem korrigierten Niveau bemessen. Bei einer Ackerzahl unter 30 ist „hoch“ nicht zulässig (NAPV Anlage 3 Abschnitt I).',
  obergrenze, vorfrucht, zuordnungen:ZUORDNUNGEN, vorschlagZuordnung, zwischenfrucht, zwischenfruchtMax, zfDuengerAnrechnen:ZF_DUENGER, wd:WD_ARTEN, tierFaktor:TIER_FAKTOR, jahreswirksam,
};
