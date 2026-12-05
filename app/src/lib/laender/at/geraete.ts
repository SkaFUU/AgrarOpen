// Gerätetyp-Vorlagen Österreich – abgeleitet aus den ÖKL-Pauschalrichtwerten (../at.ts, OKL_PAUSCHAL), nicht doppelt gepflegt:
// hier steht nur, wie das Gerät heißt und ob es meist vom Lohnunternehmer kommt. Preis und Arbeitsart kommen aus dem ÖKL-Eintrag.
// Keine Arbeitsbreiten: die Pauschalrichtwerte nennen keine. ÖKL-Einzelrichtwerte (Maschinen, Traktoren) sind nicht öffentlich – nicht übernehmen.
import type { GeraeteVorlagen, GeraetVorlage } from '../types';
import { OKL_PAUSCHAL, OKL_LINK, TYPES } from '../at';

/** ÖKL-Eintrag → [Name des Geräts, meist Lohnunternehmer] */
export const GERAET_NAME: Record<string, [string, boolean]> = {
  'Pflug':['Pflug', false], 'Grubber':['Grubber', false], 'Feingrubber (Federzinkenegge)':['Feingrubber (Federzinkenegge)', false],
  'Scheibenegge':['Scheibenegge', false], 'Spatenrollegge':['Spatenrollegge', false], 'Saatbeetkombination':['Saatbeetkombination', false],
  'Kreiselegge':['Kreiselegge', false], 'Walze':['Walze', false], 'Tiefenlockerer':['Tiefenlockerer', false],
  'Hackgerät':['Hackgerät', false], 'Hackstriegel':['Hackstriegel', false],
  'Mineraldüngerstreuer':['Düngerstreuer', false],
  'Sämaschine':['Sämaschine', false], 'Mulchsaat (Minimalbodenbearb.)':['Mulchsämaschine', false], 'Einzelkornsämaschine':['Einzelkornsämaschine', false],
  'Kartoffellegemaschine':['Kartoffellegemaschine', false],
  'Feldspritze':['Feldspritze', false],
  'Mähdrusch Getreide, Soja':['Mähdrescher Getreide', true], 'Mähdrusch Raps':['Mähdrescher Raps', true],
  'Mähdrusch Sonnenblumen':['Mähdrescher Sonnenblumen', true], 'Mähdrusch Mais':['Mähdrescher Mais', true],
  'Maishäcksler Anbau':['Maishäcksler (Anbau)', true], 'Selbstfahrhäcksler':['Feldhäcksler (selbstfahrend)', true],
  'Mähen mit Mähwerk':['Mähwerk', false], 'Zetter oder Schwader':['Zetter / Schwader', false], 'Kartoffelernter (gezogen)':['Kartoffelroder', true],
};

const slug = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const VORLAGEN: GeraetVorlage[] = OKL_PAUSCHAL.filter(p => GERAET_NAME[p.n]).map(p => {
  const [name, lohn] = GERAET_NAME[p.n];
  return { id:slug(name), name, arten:[p.t], symbol:TYPES[p.t].i, richtwert:{ name:p.n, eurHa:p.v }, lohn };
});

export const GERAETE: GeraeteVorlagen = {
  quelle:{ titel:'ÖKL-Richtwerte 2026 – Pauschalrichtwerte (Traktor + Gerät, netto)', stand:'2026', url:OKL_LINK },
  vorlagen:VORLAGEN,
};
