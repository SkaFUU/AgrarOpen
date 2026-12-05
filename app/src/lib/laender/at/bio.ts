// Biologische Landwirtschaft in Österreich – Grundlage EU-Bio-Verordnung (EU) 2018/848 (gilt unmittelbar).
// Nur was die App rechnen kann; maßgeblich sind Verordnung, Kontrollstelle und ÖPUL-Merkblatt (Nachschlagewerk „Auflagen“).
import type { BioRegeln, BioStand, Flaechenart } from '../types';

/** Umstellungszeit (VO 2018/848 Anhang II Teil I, Pflanzenproduktion): Acker- und Grünland 2 Jahre, mehrjährige Kulturen (außer Futter) 3 Jahre */
export const umstellungJahre = (f: Flaechenart) => f === 'dauer' ? 3 : 2;

const plusJahre = (tag: string, n: number) => { const [y, m, d] = tag.split('-').map(Number); return `${y + n}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };

/**
 * Stand am Tag `tag`. Umstellung: Jahr 1, 2 (bzw. 3 bei Dauerkulturen) ab dem Beginn, danach Bio.
 * Vereinfacht: bei einjährigen Kulturen zählt laut Verordnung die Aussaat nach Ablauf der Umstellungszeit.
 */
export function stand(art: 'konv' | 'umst' | 'bio', beginn: string | null, f: Flaechenart, tag: string): { stand: BioStand; bioAb: string | null } {
  if (art === 'konv') return { stand:'konv', bioAb:null };
  if (art === 'bio') return { stand:'bio', bioAb:null };
  if (!beginn) return { stand:'umst1', bioAb:null };
  const n = umstellungJahre(f), bioAb = plusJahre(beginn, n);
  if (tag >= bioAb) return { stand:'bio', bioAb };
  if (tag < beginn) return { stand:'konv', bioAb };
  const jahr = tag >= plusJahre(beginn, 2) ? 3 : tag >= plusJahre(beginn, 1) ? 2 : 1;
  return { stand:(`umst${jahr}`) as BioStand, bioAb };
}

export const standName = (s: BioStand) => ({ konv:'konventionell', umst1:'Umstellung 1. Jahr', umst2:'Umstellung 2. Jahr', umst3:'Umstellung 3. Jahr', bio:'Bio' })[s];

/**
 * Leguminosen (VO 2018/848 Anhang II Teil I, Bodenbewirtschaftung): mehrjährige Fruchtfolge mit Leguminosen als Haupt- oder Zwischenfrucht.
 * Die Verordnung nennt keine Jahreszahl – 5 Jahre ist ein fachlicher Richtwert dieser App (quittierbarer Hinweis, keine Pflicht-Prüfung).
 */
export const LEG_JAHRE = 5;
export function pruefeLeguminosen(hatLeguminose: (jahr: number) => boolean, bisJahr: number): string | null {
  for (let y = bisJahr - LEG_JAHRE + 1; y <= bisJahr; y++) if (hatLeguminose(y)) return null;
  return `${bisJahr}: in den Erntejahren ${bisJahr - LEG_JAHRE + 1}–${bisJahr} keine Leguminose (Haupt- oder Zwischenfrucht) – Bio verlangt Leguminosen in der Fruchtfolge`;
}

export const BIO: BioRegeln = {
  quellen:[{ titel:'Verordnung (EU) 2018/848 über die ökologische/biologische Produktion', stand:'konsolidierte Fassung', url:'https://eur-lex.europa.eu/eli/reg/2018/848/oj?locale=de' }],
  umstellungJahre, stand, standName,
  mineralNVerboten:true,
  leguminosen:{ jahre:LEG_JAHRE, pruefe:pruefeLeguminosen },
  ubbHinweis:null,   // gesetzt in index.ts, sobald die Quelle geprüft ist
};
