// Länderpaket Österreich: setzt die österreichischen Regeln zu den Bausteinen aus ../types.ts zusammen.
// Kulturen, Vorgabewerte und ÖKL-Daten liegen (noch) in ../at.ts.
import type { Land } from '../types';
import * as boden from './boden';
import * as begr from './begruenung';
import * as oepul from './oepul';
import { NAPV, PHOSPHOR } from './napv';
import { BIO } from './bio';
import { AUFLAGEN } from './auflagen';
import { TIERE } from './tiere';
import { GERAETE } from './geraete';
import { N_REGELN } from './dueng';

export const AT: Land = {
  code:'AT', name:'Österreich',
  boden:{
    quelle:{ titel:'Richtlinien für die sachgerechte Düngung im Ackerbau und Grünland, 8. Auflage (BMLUK)', stand:'aktualisierte Auflage 2025',
      url:'https://www.bmluk.gv.at/service/publikationen/landwirtschaft/richtlinien-fuer-die-sachgerechte--duengung-im-ackerbau-und--gruenland.html' },
    einheit:'mg/1.000 g',
    schwereAusTon:boden.schwereAusTon, stufeP:boden.stufeP, stufeK:boden.stufeK, stufeMg:boden.stufeMg, stufeHumus:boden.stufeHumus,
    humusZiel:boden.humusZiel, phText:boden.phText, phZiel:boden.phZiel, pkEmpfehlung:boden.pkEmpfehlung,
  },
  begruenung:{
    quelle:{ titel:'AMA-Informationsblatt ÖPUL 2023 – Begrünung von Ackerflächen – Zwischenfruchtanbau', stand:'Oktober 2026',
      url:'https://www.ama.at/media/yrljcxky/o6_6_begruenung_ackerflaechen_zwischenfruchtanbau_2026_10.pdf' },
    programm:'ÖPUL', varianten:begr.VARIANTEN, arten:begr.ARTEN, familien:begr.FAMILIEN, art:begr.art,
    zeitraum:begr.zeitraum, pruefeMischung:begr.pruefeMischung, pruefeArbeit:begr.pruefeArbeit, fristen:begr.fristen, mitLeguminosen:begr.mitLeguminosen,
  },
  foerderung:{
    quellen:[
      { titel:'AMA-Informationsblatt ÖPUL 2023 – UBB', stand:'Oktober 2026', url:'https://www.ama.at/media/ozhdubhv/o6_1a_ubb_2026_10.pdf' },
      { titel:'AMA-Merkblatt Konditionalität', stand:'Oktober 2026', url:'https://www.ama.at/media/3mzjooqn/konditionalitaet_merkblatt_2027_01.pdf' },
    ],
    titel:'ÖPUL / GLÖZ', art:oepul.art, artName:oepul.artName, pruefe:oepul.pruefe, anteile:oepul.anteile,
  },
  duengeRecht:NAPV,
  nRegeln:N_REGELN,
  bio:{ ...BIO, ubbHinweis:'UBB und „Biologische Wirtschaftsweise“ sind im selben Betrieb nicht kombinierbar (Ausnahme: Bio-Teilbetrieb mit Wein, Obst oder Hopfen).' },
  auflagen:AUFLAGEN,
  phosphor:PHOSPHOR,
  tierhaltung:TIERE,
  geraete:GERAETE,
};
