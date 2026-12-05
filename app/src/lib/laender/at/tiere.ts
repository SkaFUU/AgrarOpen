// Tierhaltung Österreich – Nitrat-Aktionsprogramm-Verordnung (NAPV), BGBl. II Nr. 495/2022 (Anlage 1, Anlage 4, §§ 6 und 7 in der
// Stammfassung; die Novellen BGBl. II Nr. 198/2024 und 277/2024 haben sie nicht geändert). Werte am RIS-Original abgelesen
// (NormDokumente NOR40249618 = Anlage 4, NOR40249615 = Anlage 1) und mit dem authentischen BGBl-PDF verglichen, 12.11.2026.
// RGVE: GAP-Strategieplan-Anwendungsverordnung (GSP-AV) § 21 Abs. 4, BGBl. II Nr. 403/2022 i. d. F. BGBl. II Nr. 1/2026.
//
// Anlage 4 „Stickstoffanfall nach Abzug der Stall- und Lagerverluste“, N-Anfall je Platz in kg pro Jahr, Spalten
//   Gülle | System Mist-Jauche: Mist Anteil, Jauche Anteil | Tiefstallmist. Mist-Jauche = Mist Anteil + Jauche Anteil.
// Anlage 1 „Wirtschaftsdüngeranfallsmengen für 6 Monate je Stallplatz in m³ bei verschiedenen Entmistungssystemen“, Spalten
//   Gülle | Mist | Jauche | Tiefstallmist (Geflügel: „pumpfähig“ statt Gülle, „Trockenkot“ statt Tiefstallmist).
// Weggelassen, weil die Tabelle unklar ist: Anlage 1 Ziegen erste Zeile („ab 1/2 Jahr“, vermutlich „bis“); Anlage 1 hat
// keine Zeile „Junghennenaufzucht“ (dort kein Lagerwert). RGVE nur, wo die Altersklasse eindeutig in eine GSP-AV-Klasse fällt.
import type { LagerBedarf, Quelle, TierArt, TierRegeln, WdLagerArt } from '../types';

export const QUELLE_A4: Quelle = { titel:'NAPV Anlage 4 – Stickstoffanfall nach Abzug der Stall- und Lagerverluste', stand:'BGBl. II Nr. 495/2022, in Kraft seit 01.01.2023 (geltende Fassung 12.11.2026)',
  url:'https://www.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40249618/NOR40249618.html' };
export const QUELLE_A1: Quelle = { titel:'NAPV Anlage 1 – Wirtschaftsdüngeranfallsmengen für 6 Monate je Stallplatz', stand:'BGBl. II Nr. 495/2022, in Kraft seit 01.01.2023 (geltende Fassung 12.11.2026)',
  url:'https://www.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40249615/NOR40249615.html' };
export const QUELLE_P6: Quelle = { titel:'NAPV § 6 Fassungsvermögen von Behältern zur Lagerung von Wirtschaftsdünger', stand:'BGBl. II Nr. 495/2022, in Kraft seit 01.01.2023',
  url:'https://www.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40249608/NOR40249608.html' };
export const QUELLE_P7: Quelle = { titel:'NAPV § 7 Abs. 1 – 170 kg N aus Wirtschaftsdünger', stand:'BGBl. II Nr. 495/2022 i. d. F. BGBl. II Nr. 198/2024 (Abs. 1 unverändert)',
  url:'https://www.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40263401/NOR40263401.html' };
export const QUELLE_RGVE: Quelle = { titel:'GSP-AV § 21 Abs. 4 – Umrechnung in RGVE (Rinder, Schafe, Ziegen)', stand:'BGBl. II Nr. 403/2022 i. d. F. BGBl. II Nr. 1/2026, in Kraft seit 03.01.2026',
  url:'https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=20012055' };

type N4 = [number | null, number | null, number | null, number | null];   // Gülle, Mist Anteil, Jauche Anteil, Tiefstallmist
type M1 = [number | null, number | null, number | null, number | null] | null;   // Gülle, Mist, Jauche, Tiefstallmist (m³/6 Monate)
/** [Schlüssel, Gruppe, Untergruppe, Bezeichnung (wörtlich), Anlage 4, Anlage 1, RGVE] */
type Z = [string, string, string | null, string, N4, M1, number | null];
const R = 'Rinder', S = 'Schweine', G = 'Geflügel', P = 'Pferde';
const JR = 'Jungrinder', R2 = 'Rinder ab 2 Jahre', MK = 'Milchkühe ohne Nachzucht', AK = 'Mutter- und Ammenkühe ohne Nachzucht';
const MS = 'Mastschweine und Jungsauen auf der Basis von 2,5 Zyklen pro Jahr', ZS = 'Zuchtschweine (ab Belegung) inkl. Ferkel bis 8 kg';
const P1 = 'Kleinpferde inkl. Ponys, Esel, Maultiere … Widerristhöhe bis 1,48 m Endgewicht < 300 kg';
const P2 = 'Kleinpferde – Haflinger, Reitponys, … Widerristhöhe bis 1,48 m – Endgewicht > 300 kg';
const P3 = 'Pferde (Widerristhöhe > 1,48 m) – Endgewicht > 500 kg';
// Reihenfolge wie in Anlage 4 (42 Wertezeilen)
const ZEILEN: Z[] = [
  ['kalb',          R, JR, 'Kälber und Jungrinder unter ½ Jahr', [12.7, 5.2, 5.2, 10.4], [1.3, 0.8, 0.7, 1.7], 0.4],
  ['jungvieh-05-1', R, JR, 'Jungvieh ½ bis 1 Jahr',              [34.4, 14.2, 14.2, 28.4], [3.4, 1.8, 1.7, 3.9], 0.6],
  ['jungvieh-1-2',  R, JR, 'Jungvieh 1 bis 2 Jahr',              [45.6, 18.8, 18.7, 37.5], [5.8, 3.0, 2.9, 6.2], 0.6],
  ['ochse-stier',   R, R2, 'Ochsen, Stiere',                     [54.7, 22.6, 22.5, 45.1], [7.1, 3.5, 3.5, 7.7], 1],
  ['kalbin',        R, R2, 'Kalbinnen',                          [58.9, 24.3, 24.2, 48.5], [7.7, 3.8, 3.8, 8.2], 1],
  ['milchkuh-5000', R, MK, 'Milchkühe (5 000 kg Milch)',         [74.4, 40.9, 20.4, 61.3], [11.5, 7.4, 3.8, 11.9], 1],
  ['milchkuh-6000', R, MK, 'Milchkühe (6 000 kg Milch)',         [82.8, 45.1, 22.5, 67.6], [11.8, 7.6, 3.9, 12.1], 1],
  ['milchkuh-7000', R, MK, 'Milchkühe (7 000 kg Milch)',         [89.7, 49.3, 24.6, 73.9], [11.7, 7.5, 3.9, 12.0], 1],
  ['milchkuh-8000', R, MK, 'Milchkühe (8 000 kg Milch)',         [97.3, 53.5, 26.7, 80.2], [12.0, 7.6, 4.0, 12.3], 1],
  ['milchkuh-9000', R, MK, 'Milchkühe (9 000 kg Milch)',         [105.0, 57.7, 28.8, 86.5], [12.3, 7.9, 4.1, 12.6], 1],
  ['milchkuh-10000', R, MK, 'Milchkühe (> 10 000 kg Milch)',     [112.6, 61.9, 30.9, 92.8], [12.7, 8.1, 4.2, 13.0], 1],
  // Anlage 1 kennt nur „Mutter- und Ammenkühe“ (gilt für beide Milchleistungen)
  ['mutterkuh-3000', R, AK, '3 000 kg Milch',                    [59.1, 32.5, 16.2, 48.7], [11.3, 7.2, 3.7, 11.6], 1],
  ['mutterkuh-4000', R, AK, '4 000 kg Milch',                    [66.7, 36.6, 18.4, 55.0], [11.3, 7.2, 3.7, 11.6], 1],
  ['ferkel',        S, 'Ferkel', 'Ferkel 8 bis 32 kg Lebendgewicht (LG) Standard-Fütterung', [2.5, 1.6, 0.8, 2.3], [0.30, 0.13, 0.05, 0.33], null],
  ['ferkel-nr',     S, 'Ferkel', 'Ferkel 8 bis 32 kg Lebendgewicht (LG) N-reduzierte-Fütterung', [2.4, 1.5, 0.7, 2.2], [0.30, 0.13, 0.05, 0.33], null],
  ['mastschwein',   S, MS, 'ab 32 kg LG bis Mastende/Belegung',  [7.5, 4.6, 2.3, 7.0], [0.70, 0.48, 0.23, 0.77], null],
  ['mastschwein-nr', S, MS, 'ab 32 kg LG bis Mastende/Belegung – N-reduzierte-Fütterung', [6.9, 4.2, 2.1, 6.4], [0.70, 0.48, 0.23, 0.77], null],
  ['mastschwein-snr', S, MS, 'ab 32 kg LG bis Mastende/Belegung – stark-N-reduzierte-Fütterung', [6.7, 4.1, 2.1, 6.2], [0.70, 0.48, 0.23, 0.77], null],
  ['zuchtsau',      S, ZS, 'Zuchtschweine – Standard-Fütterung', [14.4, 8.9, 4.5, 13.4], [2.55, 1.73, 0.84, 2.72], null],
  ['zuchtsau-nr',   S, ZS, 'Zuchtschweine – N-reduzierte Fütterung', [12.8, 7.9, 4.0, 11.9], [2.55, 1.73, 0.84, 2.72], null],
  ['eber',          S, 'Eber', 'Zuchteber – Standard-Fütterung',  [17.7, 11.0, 5.5, 16.4], [2.55, 1.73, 0.84, 2.72], null],
  ['eber-nr',       S, 'Eber', 'Zuchteber – N-reduzierte Fütterung', [16.7, 10.4, 5.2, 15.5], [2.55, 1.73, 0.84, 2.72], null],
  ['kueken-lege',   G, null, 'Küken u. Junghennen für Legezwecke bis ½ Jahr', [0.13, null, null, 0.11], [0.012, null, null, 0.009], null],
  ['legehenne',     G, null, 'Legehennen, Hähne',                 [0.51, null, null, 0.43], [0.033, null, null, 0.016], null],
  ['masthuhn',      G, null, 'Mastküken und Jungmasthühner',      [null, null, null, 0.17], [null, null, null, 0.006], null],
  ['zwerghuhn',     G, null, 'Zwerghühner, Wachteln; ausgewachsen', [null, null, null, 0.10], [null, null, null, 0.003], null],
  ['junghenne',     G, null, 'Junghennenaufzucht',                [null, null, null, 0.053], null, null],
  ['gans',          G, null, 'Gänse',                             [null, null, null, 0.29], [null, null, null, 0.029], null],
  ['ente',          G, null, 'Enten',                             [null, null, null, 0.29], [null, null, null, 0.014], null],
  ['pute',          G, null, 'Truthühner (Puten)',                [null, null, null, 0.65], [null, null, null, 0.030], null],
  ['pony-05-3',     P, P1, '½ bis 3 Jahre',                       [null, null, null, 8.9], [null, null, null, 2.0], null],
  ['pony-3',        P, P1, '> 3 Jahre incl. Fohlen bis ½ Jahr',   [null, null, null, 10.5], [null, null, null, 2.5], null],
  ['kleinpferd-05-3', P, P2, '½ bis 3 Jahre',                     [null, null, null, 17.4], [null, null, null, 3.0], null],
  ['kleinpferd-3',  P, P2, '> 3 Jahre incl. Fohlen bis ½ Jahr',   [null, null, null, 20.5], [null, null, null, 3.8], null],
  ['pferd-05-3',    P, P3, '½ bis 3 Jahre',                       [null, null, null, 31.2], [null, null, null, 6.0], null],
  ['pferd-3',       P, P3, '> 3 Jahre incl. Fohlen bis ½ Jahr',   [null, null, null, 36.8], [null, null, null, 6.7], null],
  // GSP-AV: Schafe/Ziegen bis 1 Jahr 0,07, ab 1 Jahr 0,15 – „½ bis 1,5 Jahre“ liegt in beiden Klassen → keine RGVE
  ['lamm',          'Schafe', null, 'Lämmer bis ½ Jahr',          [null, null, null, 5.4], [null, null, null, 0.22], 0.07],
  ['schaf-05-15',   'Schafe', null, 'ab ½ Jahr bis 1,5 Jahre',    [null, null, null, 7.3], [null, null, null, 0.52], null],
  ['mutterschaf',   'Schafe', null, 'Mutterschafe',               [null, null, null, 7.7], [null, null, null, 0.52], 0.15],
  ['kitz',          'Ziegen', null, 'bis ½ Jahr',                 [null, null, null, 5.0], null, 0.07],
  ['ziege-05-15',   'Ziegen', null, 'ab ½ Jahr bis 1,5 Jahre',    [null, null, null, 6.6], [null, null, null, 0.38], null],
  ['mutterziege',   'Ziegen', null, 'Mutterziegen',               [null, null, null, 7.2], [null, null, null, 0.38], 0.15],
];

/** Entmistungssysteme: Schlüssel-Endung, Anzeige, N aus Anlage 4, Lagermengen aus Anlage 1 je Lagerart */
const SYSTEME: { k: string; name: string; n: (a: N4) => number | null; lager: (m: NonNullable<M1>) => Partial<Record<WdLagerArt, number>> }[] = [
  { k:'guelle', name:'Gülle', n:a => a[0], lager:m => m[0] != null ? { guelle:m[0] } : {} },
  { k:'mistjauche', name:'Mist-Jauche', n:a => a[1] != null && a[2] != null ? Math.round((a[1] + a[2]) * 1000) / 1000 : null,
    lager:m => ({ ...(m[1] != null ? { festmist:m[1] } : {}), ...(m[2] != null ? { jauche:m[2] } : {}) }) },
  { k:'tiefstall', name:'Tiefstallmist', n:a => a[3], lager:m => m[3] != null ? { festmist:m[3] } : {} },
];
const GEFLUEGEL_NAME: Record<string, string> = { guelle:'Gülle (pumpfähig)', tiefstall:'Tiefstallmist (Trockenkot)' };

/** alle Tierarten × Entmistungssystem mit Wert in Anlage 4; Schlüssel „<art>:<system>“ */
export const ARTEN: TierArt[] = ZEILEN.flatMap(([id, gruppe, ug, name, a4, a1, rgve]) => SYSTEME.flatMap(s => {
  const n = s.n(a4); if (n == null) return [];
  const lager6 = a1 ? s.lager(a1) : undefined;
  const sys = gruppe === G ? (GEFLUEGEL_NAME[s.k] ?? s.name) : s.name;
  return [{ id:`${id}:${s.k}`, gruppe, name:ug && gruppe !== 'Schafe' && gruppe !== 'Ziegen' ? `${ug} – ${name}` : name, haltung:sys, nJahr:n,
    ...(lager6 && Object.keys(lager6).length ? { lager6 } : {}), ...(rgve != null ? { rgve } : {}),
    zeile:`NAPV Anlage 4, ${gruppe}${ug ? ' – ' + ug : ''} – ${name}, Spalte ${s.k === 'mistjauche' ? 'Mist Anteil + Jauche Anteil' : s.k === 'guelle' ? 'Gülle' : 'Tiefstallmist'}` }];
}));
export const art = (id: string) => ARTEN.find(a => a.id === id);

// ---------- § 6: Lagerraum ----------
/** § 6 Abs. 2: mindestens 6 Monate; mit Nachweis (Kooperation, Güllebank, Biogasanlage …) verringerbar, mindestens 2 Monate.
 *  § 6 Abs. 3: Stallmist auf Feldmieten, Betrieb bis 1 800 kg N/Jahr (Anlage 4): technisch dichte Mistlagerfläche mindestens 3 Monate. */
export const LAGER_MONATE = { regel:6, mitNachweis:2, festmistKlein:{ bisKgN:1800, monate:3 } };

/** N-Anfall des Betriebs in kg je Jahr (Anlage 4, durchschnittliche Tierplätze) */
export const nAnfall = (b: { art: TierArt; plaetze: number }[]) => b.reduce((s, x) => s + x.plaetze * x.art.nJahr, 0);

/**
 * Lagerbedarf je Lagerart für 6 Monate (Anlage 1) und vorhandene Monate.
 * § 6 Abs. 4: Zeiten, in denen das Vieh vom 1. Oktober bis 1. April nicht im Stall steht, aliquot abziehen –
 * Annahme der App: der Abschlag ist (Monate ohne Stallhaltung im Fenster) / 6, höchstens 6 Monate.
 * nachweis: ausreichender Lagerraum über Kooperation/Güllebank/Biogas nachgewiesen → mindestens 2 Monate eigen.
 * feldmiete: Stallmist wird auf Feldmieten nach § 6 Abs. 7 zwischengelagert → bei höchstens 1 800 kg N/Jahr mindestens 3 Monate Mistlager.
 */
export function lager(b: { art: TierArt; plaetze: number; weideMonate: number }[], vorhanden: Partial<Record<WdLagerArt, number>>,
  nachweis = false, feldmiete = false): LagerBedarf[] {
  const soll: Partial<Record<WdLagerArt, number>> = {};
  for (const x of b) {
    const abschlag = Math.min(6, Math.max(0, x.weideMonate || 0)) / 6;
    for (const [k, m3] of Object.entries(x.art.lager6 ?? {}) as [WdLagerArt, number][]) soll[k] = (soll[k] ?? 0) + x.plaetze * m3 * (1 - abschlag);
  }
  const klein = nAnfall(b) <= LAGER_MONATE.festmistKlein.bisKgN + 1e-9;
  const arten = (['guelle', 'jauche', 'festmist'] as WdLagerArt[]).filter(k => (soll[k] ?? 0) > 0 || (vorhanden[k] ?? 0) > 0);
  return arten.map(k => {
    const genau = soll[k] ?? 0, m3 = Math.round(genau * 10) / 10, da = vorhanden[k] ?? 0;
    let noetig = LAGER_MONATE.regel, warum = '§ 6 Abs. 2: mindestens 6 Monate';
    if (nachweis) { noetig = LAGER_MONATE.mitNachweis; warum = '§ 6 Abs. 2: mit Nachweis über Kooperation/Güllebank/Biogas mindestens 2 Monate eigener Lagerraum'; }
    if (k === 'festmist' && feldmiete && klein && LAGER_MONATE.festmistKlein.monate < noetig) {
      noetig = LAGER_MONATE.festmistKlein.monate; warum = '§ 6 Abs. 3: Stallmist auf Feldmieten, höchstens 1 800 kg N im Jahr – Mistlager mindestens 3 Monate';
    }
    // Ampel aus den ungerundeten Werten (300 m³ bei 300,4 m³ Bedarf sind 5,99 Monate – nicht „6,0 ausreichend“)
    // vorhandene Monate abgerundet anzeigen, damit „reicht nicht“ nie neben „6,0 Monate“ steht
    const monate = genau > 0 ? Math.floor(6 * da / genau * 10 + 1e-9) / 10 : null;
    const ok = genau > 0 ? da + 1e-9 >= genau * noetig / 6 : null;
    return { art:k, m3, vorhandenM3:Math.round(da * 10) / 10, monateNoetig:noetig, monateVorhanden:monate, ok,
      text:monate == null ? 'kein Bedarf aus dem Bestand' : `${warum}; vorhanden ${monate.toLocaleString('de-AT')} Monate` };
  });
}

/** § 7 Abs. 1: ausgebrachter Wirtschaftsdünger einschließlich Weidedung, bewertet nach Anlage 4, im Durchschnitt der
 *  landwirtschaftlich genutzten Fläche ≤ 170 kg N je ha und Jahr. Aus der Aufzeichnung (§ 8 Abs. 1 Z 2): Anfall − Abgabe + Übernahme. */
export const HOECHSTMENGE = {
  kgHa:170,
  text:'Wirtschaftsdünger einschließlich Weidedung, bewertet nach Anlage 4 (nach Stall- und Lagerverlust): Anfall am Betrieb − Abgabe + Übernahme, geteilt durch die landwirtschaftlich genutzte Fläche (NAPV § 7 Abs. 1)',
  rechne:(b: { anfall: number; abgabe: number; uebernahme: number; ausgebracht: number }) => Math.max(0, b.anfall - b.abgabe + b.uebernahme),
  // § 7 Abs. 1 begrenzt die ausgebrachte Menge; Anfall − Abgabe + Übernahme übergeht den Lagerstand an den Jahresenden
  naeherung:{ text:'Näherung nach NAPV § 7 (ausgebrachte Menge); Lagerstand über den Jahreswechsel nicht berücksichtigt', warum:'wd-170-naeherung' },
};

export const TIERE: TierRegeln = {
  quellen:[QUELLE_A4, QUELLE_A1, QUELLE_P6, QUELLE_P7, QUELLE_RGVE],
  arten:ARTEN, nAnfall, lager, lagerMonate:LAGER_MONATE, hoechstmenge:HOECHSTMENGE, rgveQuelle:QUELLE_RGVE,
};
