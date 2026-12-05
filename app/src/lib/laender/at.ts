// Länderpaket Österreich – Kataloge und Vorgabewerte.
// Stickstoff Acker (Obergrenzen, Vorfrucht, jahreswirksam) steht nach NAPV in at/dueng.ts.
// ACHTUNG: Saatwerte und der Stickstoff für Grünland (GL_VEREINFACHT) sind BEISPIELWERTE aus dem Prototyp –
// Grünland kommt später nach NAPV Anlage 3 Abschnitt VI. Ein anderes Land bekommt eine eigene Datei mit derselben Form.

export type TypeKey = 'dueng' | 'psm' | 'saat' | 'boden' | 'ernte' | 'sonst';
export const TYPES: Record<TypeKey, { n: string; c: string; i: string }> = {
  // Farben je Arbeit klar unterscheidbar (früher Säen und Ernte beide gelb)
  dueng:{ n:'Düngen', c:'#4a9eff', i:'spreader' },
  psm:  { n:'Pflanzenschutz', c:'#b07cf0', i:'sprayer' },
  saat: { n:'Säen', c:'#4cbb6c', i:'seed' },
  boden:{ n:'Bodenbearbeitung', c:'#c98a55', i:'plough' },
  ernte:{ n:'Ernte', c:'#f5c400', i:'harvest' },
  sonst:{ n:'Sonstiges', c:'#9aa0a6', i:'wrench' }
};

// Unverbindliche ÖKL-Pauschalrichtwerte 2026 für flächenbezogene Arbeiten, Gespann (Traktor + Gerät), netto €/ha.
// Öffentlich auf oekl.at → Richtwerte-Online → Pauschalrichtwerte. Dienen als Vergleich „Lohnunternehmer / Nachbar“.
export const OKL_PAUSCHAL: { n: string; v: number; t: TypeKey }[] = [
  { n:'Pflug', v:162, t:'boden' }, { n:'Grubber', v:56, t:'boden' }, { n:'Feingrubber (Federzinkenegge)', v:52, t:'boden' },
  { n:'Scheibenegge', v:53, t:'boden' }, { n:'Spatenrollegge', v:49, t:'boden' }, { n:'Saatbeetkombination', v:39, t:'boden' },
  { n:'Kreiselegge', v:86, t:'boden' }, { n:'Walze', v:33, t:'boden' }, { n:'Tiefenlockerer', v:107, t:'boden' },
  { n:'Hackgerät', v:69, t:'boden' }, { n:'Hackstriegel', v:36, t:'boden' },
  { n:'Mineraldüngerstreuer', v:31, t:'dueng' },
  { n:'Sämaschine', v:60, t:'saat' }, { n:'Mulchsaat (Minimalbodenbearb.)', v:101, t:'saat' }, { n:'Einzelkornsämaschine', v:60, t:'saat' },
  { n:'Kartoffellegemaschine', v:134, t:'saat' },
  { n:'Feldspritze', v:47, t:'psm' },
  { n:'Mähdrusch Getreide, Soja', v:176, t:'ernte' }, { n:'Mähdrusch Raps', v:183, t:'ernte' }, { n:'Mähdrusch Sonnenblumen', v:186, t:'ernte' },
  { n:'Mähdrusch Mais', v:211, t:'ernte' }, { n:'Maishäcksler Anbau', v:213, t:'ernte' }, { n:'Selbstfahrhäcksler', v:337, t:'ernte' },
  { n:'Mähen mit Mähwerk', v:54, t:'ernte' }, { n:'Zetter oder Schwader', v:32, t:'ernte' }, { n:'Kartoffelernter (gezogen)', v:820, t:'ernte' }
];
export const OKL_LINK = 'https://oekl.at/richtwerte-online/';

export type Group ='getr' | 'mais' | 'leg' | 'hack' | 'raps' | 'sobl' | 'kuerb' | 'gl' | 'zw' | '-';
export type CropDef = { name: string; short: string; color: string; grp: Group; winter?: boolean; price?: number };
export const CROPS: Record<string, CropDef> = {
  WW:{ name:'Winterweizen', short:'W-Weizen', color:'#fdd28a', grp:'getr', winter:true, price:200 },
  // Hartweizen: NAPV-Zeile „Durum-Weizen“ (Winter und Sommer), für ÖPUL eigene Art „Durum“ (laender/at/oepul.ts). Ohne Preis und
  // Saat-Vorgaben (keine belegte Quelle) – Werte selbst eintragen
  WDU:{ name:'Winterhartweizen (Durum)', short:'W-Durum', color:'#a52c1b', grp:'getr', winter:true },
  SDU:{ name:'Sommerhartweizen (Durum)', short:'S-Durum', color:'#d26c75', grp:'getr' },
  // Futter- und Braugerste getrennt: die NAPV hat eigene Obergrenzen, und die Nutzung steht bei der Saat fest.
  // Für ÖPUL und Fruchtfolge zählen alle als Gerste (laender/at/oepul.ts). Preise der Braugerste wie Futtergerste (Beispiel zum Rechnen).
  WG:{ name:'Winterfuttergerste', short:'W-Gerste', color:'#e3d61c', grp:'getr', winter:true, price:180 },
  WBG:{ name:'Winterbraugerste', short:'W-Braug.', color:'#feb9b8', grp:'getr', winter:true, price:180 },
  SG:{ name:'Sommerfuttergerste', short:'S-Gerste', color:'#a6b050', grp:'getr', price:190 },
  SBG:{ name:'Sommerbraugerste', short:'S-Braug.', color:'#f98a88', grp:'getr', price:190 },
  TR:{ name:'Triticale', short:'Triticale', color:'#a88a09', grp:'getr', winter:true, price:170 },
  RO:{ name:'Winterroggen', short:'Roggen', color:'#77503e', grp:'getr', winter:true, price:170 },
  DI:{ name:'Dinkel', short:'Dinkel', color:'#c39675', grp:'getr', winter:true, price:300 },
  HA:{ name:'Hafer', short:'Hafer', color:'#f6f6e7', grp:'getr', price:200 },
  KM:{ name:'Körnermais', short:'K-Mais', color:'#fc8300', grp:'mais', price:190 },
  SM:{ name:'Silomais', short:'S-Mais', color:'#ba5b05', grp:'mais', price:40 },
  SO:{ name:'Sojabohne', short:'Soja', color:'#7cd868', grp:'leg', price:420 },
  EB:{ name:'Körnererbse', short:'Erbse', color:'#c9f8b0', grp:'leg', price:300 },
  // Ackerbohne: NAPV „Soja, Erbse, Bohne“, als Vorfrucht 20 kg N (Abschnitt III). Ohne Preis und Saat-Vorgaben – Werte selbst eintragen
  AB:{ name:'Ackerbohne', short:'A-Bohne', color:'#178669', grp:'leg' },
  ZR:{ name:'Zuckerrübe', short:'Z-Rübe', color:'#bb6ece', grp:'hack', price:45 },
  WR:{ name:'Winterraps', short:'W-Raps', color:'#fffa50', grp:'raps', winter:true, price:430 },
  SB:{ name:'Sonnenblume', short:'S-Blume', color:'#f0ae17', grp:'sobl', price:450 },
  KU:{ name:'Ölkürbis', short:'Kürbis', color:'#677712', grp:'kuerb', price:3000 },
  GL:{ name:'Grünland', short:'Grünland', color:'#36572b', grp:'gl' },
  ZW:{ name:'Zwischenfrucht', short:'Zw-Frucht', color:'#41b6bb', grp:'zw' },
  BR:{ name:'Brache', short:'Brache', color:'#bbc1a9', grp:'-' }
};
/**
 * Standard-Farben bis 0.1.26 (A13: Getreide lagen alle bei Beige/Gelb, Abstand teils unter 2). Fest hier, nie ändern:
 * Eine Kultur des Katalogs bekommt die neue Farbe nur, wenn ihre Farbe noch genau diese alte ist (lib/kulturFarben.ts).
 */
export const ALTE_FARBEN: Record<string, string> = {
  WW:'#e9d27a', WDU:'#d0905a', SDU:'#c27d4e', WG:'#d9b44a', WBG:'#cdb35e', SG:'#c9b458', SBG:'#bda65a', TR:'#cfa94a', RO:'#b8a060',
  DI:'#d8c48a', HA:'#e3d9a6', KM:'#f0a030', SM:'#e08a2c', SO:'#7cc36b', EB:'#8fd17e', AB:'#3f9a8a', ZR:'#b884cc', WR:'#f2e14c',
  SB:'#f5c518', KU:'#e07b39', GL:'#4f9d5d', ZW:'#6fb8a0', BR:'#9a9a7a',
};
// Zustände, die keine Kultur sind
export const STATES: Record<string, CropDef> = {
  ST:{ name:'Stoppel / unbestellt', short:'Stoppel', color:'#8a7a5c', grp:'-' },
  NA:{ name:'Kultur nicht gesetzt', short:'–', color:'#8b939c', grp:'-' }
};
export const DEFAULT_CROPS = ['WW', 'WG', 'KM', 'SO', 'ZR', 'WR', 'GL'];

/**
 * Mindestkeimfähigkeit für zertifiziertes Saatgut in % (EU-Saatgutrichtlinien 66/402 Getreide, 2002/57 Öl- und Faserpflanzen,
 * 2002/54 Rüben, 66/401 Futterpflanzen). Für Nachbau ohne Keimprobe als vorsichtige Annahme – eine Keimprobe ist besser.
 */
export const MIN_KEIM: Record<string, number> = {
  WW:85, WG:85, WBG:85, SG:85, SBG:85, TR:85, RO:85, DI:85, HA:85, KM:90, SM:90, SO:80, EB:80, ZR:80, WR:85, SB:85,
  WDU:85, SDU:85, AB:80,   // Triticum durum (66/402), Vicia faba (66/401)
};

// Saat-Vorgaben: k = keimfähige Körner/m², kpm = Vorschläge, tkg g, kf Keimfähigkeit %, rw Reihenweite cm,
// td Ablagetiefe cm, eks Einzelkornsaat, ein Körner je Einheit, yld Ertragsvorschläge t/ha
export type SeedCfg = { k?: number; kpm?: number[]; tkg?: number; kf?: number; rw?: number; td?: number; eks?: boolean; ein?: number; yld?: number[];
  /** eigene Kultur: Stickstoff nach NAPV wie Zeile … (laender/at/dueng.ts ZUORDNUNGEN, „keine“ = Fachliteratur); ältere Apps übergehen den Schlüssel */
  napv?: string;
  /** eigene Kultur ist Gemüse (Befreiung von der Aufzeichnung nur bei weniger als 2 ha Gemüse, NAPV § 8 Abs. 2 Z 1); ältere Apps übergehen den Schlüssel */
  gemuese?: boolean };
export const SAAT: Record<string, SeedCfg> = {
  WW:{ k:350, kpm:[300, 350, 400], tkg:45, kf:95, rw:12.5, td:3, yld:[6, 7, 8, 9, 10] },
  WG:{ k:320, kpm:[280, 320, 360], tkg:48, kf:95, rw:12.5, td:3, yld:[6, 7, 8, 9] },
  SG:{ k:330, kpm:[300, 330, 360], tkg:46, kf:95, rw:12.5, td:3, yld:[4, 5, 6, 7] },
  // Braugerste: Saat-Vorgaben wie Futtergerste
  WBG:{ k:320, kpm:[280, 320, 360], tkg:48, kf:95, rw:12.5, td:3, yld:[6, 7, 8, 9] },
  SBG:{ k:330, kpm:[300, 330, 360], tkg:46, kf:95, rw:12.5, td:3, yld:[4, 5, 6, 7] },
  TR:{ k:300, kpm:[260, 300, 340], tkg:45, kf:92, rw:12.5, td:3, yld:[5, 6, 7, 8] },
  RO:{ k:250, kpm:[200, 250, 300], tkg:35, kf:92, rw:12.5, td:2.5, yld:[4, 5, 6, 7] },
  DI:{ k:200, kpm:[160, 200, 240], tkg:110, kf:90, rw:12.5, td:3, yld:[3, 4, 5, 6] },
  HA:{ k:330, kpm:[300, 330, 380], tkg:35, kf:95, rw:12.5, td:3, yld:[3, 4, 5, 6] },
  KM:{ k:8.5, kpm:[7.5, 8, 8.5, 9, 9.5], tkg:330, kf:95, rw:75, td:5, eks:true, ein:50000, yld:[9, 10, 11, 12, 13] },
  SM:{ k:9.5, kpm:[8.5, 9, 9.5, 10], tkg:320, kf:95, rw:75, td:5, eks:true, ein:50000, yld:[40, 45, 50, 55] },
  SB:{ k:6.5, kpm:[6, 6.5, 7], tkg:60, kf:92, rw:75, td:4.5, eks:true, ein:150000, yld:[2.5, 3, 3.5, 4] },
  KU:{ k:2.5, kpm:[2, 2.5, 3], tkg:250, kf:90, rw:75, td:3, eks:true, ein:10000, yld:[.6, .8, 1, 1.2] },
  ZR:{ k:11, kpm:[10, 11, 12], tkg:20, kf:95, rw:45, td:2.5, eks:true, ein:100000, yld:[60, 70, 80, 90] },
  SO:{ k:65, kpm:[55, 60, 65, 70], tkg:190, kf:90, rw:12.5, td:4, yld:[2.5, 3, 3.5, 4] },
  EB:{ k:80, kpm:[70, 80, 90], tkg:250, kf:90, rw:12.5, td:5, yld:[3, 3.5, 4, 4.5] },
  WR:{ k:40, kpm:[30, 40, 50], tkg:5.5, kf:92, rw:25, td:2, yld:[3, 3.5, 4, 4.5] },
  GL:{ yld:[6, 8, 10, 12] }
};

// Grünland: Stickstoff je Nutzung [Bezeichnung, Bereich, kg N/ha] – BEISPIELWERTE, vereinfacht (nicht NAPV Anlage 3 Abschnitt VI)
export const GL_VEREINFACHT: [string, string, number][] = [['2 Schnitte', '', 80], ['3 Schnitte', '', 130], ['4 Schnitte', '', 170], ['5 Schnitte', '', 210]];
// Mindest-Anbaupause in Jahren je Gruppe (Fruchtfolge-Warnung)
export const PAUSE: Partial<Record<Group, number>> = { hack:3, raps:3, leg:3 };
// Anrechenbarer Stickstoff bei Wirtschaftsdünger, wenn beim Mittel nichts eingetragen ist
export const N_EFF_ORGANIC = .7;
