// Nitrat-Aktionsprogramm-Verordnung (NAPV), BGBl. II Nr. 495/2022 i. d. F. BGBl. II Nr. 198/2024 (Nr. 277/2024: nur 2024, ausgelaufen).
// § 2 Verbotszeiträume, § 3 Gabenteilung über 100 kg N, § 7 Abs. 1 170 kg N aus Wirtschaftsdünger, § 7 Abs. 3 60 kg N im Herbstfenster.
// Nicht prüfbar ohne Messung vor Ort: § 4 gefrorene/schneebedeckte/wassergesättigte Böden, § 5 Gewässerabstände. Ohne Gewähr.
import type { DuengeRecht, Duengung, Verbot } from '../types';

const FRUEH = new Set(['durum', 'raps', 'gerste']);            // § 2 Abs. 1 Z 3: ab 1. Februar wieder zulässig
const HERBST = new Set(['raps', 'gerste', 'zwischenfrucht']);  // § 2 Abs. 1 Z 1 lit. a: bis 31. Oktober bei Anbau bis 15. Oktober
const HACK = new Set(['mais', 'zuckerruebe', 'kartoffel']);    // § 3 Abs. 1: Hackfrüchte

export function pruefe(d: Duengung): string[] {
  if (d.form === 'ohne' || !(d.nHa > 0)) return [];
  const md = d.at.slice(5, 10), y = d.at.slice(0, 4), out: string[] = [];
  const frueh = FRUEH.has(d.kulturArt), ende = frueh ? '02-01' : '02-16';   // erster erlaubter Tag nach dem Verbot
  const bisText = frueh ? '31. Jänner (Durum, Raps, Gerste)' : '15. Februar';
  const winter = (ab: string) => md >= ab || md < ende;
  const N = Math.round(d.nHa);

  if (d.flaeche !== 'acker') {
    if (winter('11-30')) out.push(`NAPV § 2 Abs. 2: Auf ${d.flaeche === 'gruenland' ? 'Grünland' : 'Ackerfutterflächen'} ist Stickstoffdüngung vom 30. November bis 15. Februar verboten.`);
    else if (d.form === 'leicht' && md >= '10-01' && N > 60) out.push(`NAPV § 7 Abs. 3: Vom 1. Oktober bis 29. November höchstens 60 kg leichtlöslichen N je ha (geplant ${N} kg).`);
  } else if (d.form === 'langsam') {
    if (winter('11-30')) out.push(`NAPV § 2 Abs. 1 Z 2: Langsam lösliche N-Dünger (Mist, Kompost) sind vom 30. November bis ${bisText} verboten.`);
  } else {
    const ausnahme = HERBST.has(d.kulturArt) && (!d.angebaut || d.angebaut.slice(0, 10) <= `${y}-10-15`);
    const fenster = `nur auf Raps, Gerste oder Zwischenfrucht mit Anbau bis 15. Oktober, bis 31. Oktober und höchstens 60 kg N je ha`;
    if (md < ende) out.push(`NAPV § 2 Abs. 1 Z 3: Leichtlösliche N-Dünger (Mineraldünger, Gülle, Jauche) sind bis ${bisText} verboten.`);
    else if (md >= '11-01') out.push('NAPV § 2 Abs. 1: Leichtlösliche N-Dünger sind von November bis 15. Februar verboten.');
    else if (md >= '10-16' || d.geerntet) {
      if (!ausnahme) out.push(`NAPV § 2 Abs. 1 Z 1: Nach der Ernte der letzten Hauptfrucht, spätestens ab 16. Oktober, sind leichtlösliche N-Dünger verboten – ausgenommen ${fenster}.`);
      else if (N > 60) out.push(`NAPV § 7 Abs. 3: Im Herbst höchstens 60 kg leichtlöslichen N je ha (geplant ${N} kg).`);
    }
    if (!out.length && N > 100 && !d.stabilisiert && !(HACK.has(d.kulturArt) && d.tonUeber15))
      out.push(`NAPV § 3 Abs. 1: Gaben über 100 kg leichtlöslichen N je ha (geplant ${N} kg) sind zu teilen – außer stabilisierte Dünger oder Hackfrüchte auf Böden mit mehr als 15 % Ton.`);
  }
  return out;
}

/** § 1 Abs. 2 Z 8/9: leichtlöslich = Mineraldünger, Gülle, Jauche, Gärreste; langsam löslich = Festmist, Kompost, Carbokalk … */
export function form(p: { organic: boolean; n: number; name: string; unit: string }): Duengung['form'] {
  if (!(p.n > 0)) return 'ohne';
  if (!p.organic) return 'leicht';
  const n = p.name.toLowerCase();
  if (/mist|kompost|carbokalk|trockenkot/.test(n)) return 'langsam';
  if (/gülle|guelle|jauche|gärrest|gaerrest|biogas|frischkot/.test(n)) return 'leicht';
  return p.unit === 'm³' ? 'leicht' : 'langsam';
}

/**
 * § 8 Abs. 2 (seit 01.01.2023 unverändert, geprüft am RIS-Original 12.11.2026): Abs. 1 gilt nicht für Betriebe,
 * Z 1 deren gesamte LN (ohne Almen und Gemeinschaftsweiden) höchstens fünfzehn Hektar beträgt, sofern auf weniger als
 *     zwei Hektar Gemüse angebaut wird, oder
 * Z 2 bei denen mehr als 90 % der gesamten LN als Dauergrünland oder Ackerfutterfläche genutzt wird.
 */
export function befreit(b: { ln: number; gemuese: number; gruenAckerfutter: number }): string | null {
  if (b.ln <= 15 + 1e-9 && b.gemuese < 2) return `höchstens 15 ha landwirtschaftliche Nutzfläche (${b.ln.toLocaleString('de-AT', { maximumFractionDigits:2 })} ha) und weniger als 2 ha Gemüse (NAPV § 8 Abs. 2 Z 1)`;
  if (b.ln > 0 && b.gruenAckerfutter > .9 * b.ln + 1e-9) return `mehr als 90 % Dauergrünland oder Ackerfutter (${Math.round(b.gruenAckerfutter / b.ln * 100)} %, NAPV § 8 Abs. 2 Z 2)`;
  return null;
}

/**
 * § 2 Verbotszeiträume als Termine (dieselben Tage wie in `pruefe`; napv.test.ts prüft beides gegeneinander).
 * Acker leichtlöslich: nach der Ernte, spätestens ab 16. Oktober (Ausnahme Raps, Gerste, Zwischenfrucht bis 31. Oktober), ab 1. November
 * ohne Ausnahme; Mist/Kompost auf Acker sowie Grünland/Ackerfutter ab 30. November; wieder erlaubt ab 1. Februar (Durum, Raps, Gerste)
 * bzw. ab 16. Februar.
 */
export const VERBOTE: Verbot[] = [
  { id:'acker-leicht', tag:'10-16', art:'beginn', par:'NAPV § 2 Abs. 1 Z 1',
    text:'Leichtlösliche N-Dünger (Mineraldünger, Gülle, Jauche) auf Acker verboten – nach der Ernte, spätestens ab 16. Oktober. Ausgenommen Raps, Gerste oder Zwischenfrucht mit Anbau bis 15. Oktober: bis 31. Oktober höchstens 60 kg N je ha.' },
  { id:'acker-leicht-alle', tag:'11-01', art:'beginn', par:'NAPV § 2 Abs. 1',
    text:'Leichtlösliche N-Dünger auf Acker ohne Ausnahme verboten (von November bis 15. Februar).' },
  { id:'langsam-gruenland', tag:'11-30', art:'beginn', par:'NAPV § 2 Abs. 1 Z 2, Abs. 2',
    text:'Langsam lösliche N-Dünger (Mist, Kompost) auf Acker und jede Stickstoffdüngung auf Grünland und Ackerfutter verboten (30. November bis 15. Februar).' },
  { id:'frueh-ende', tag:'02-01', art:'ende', par:'NAPV § 2 Abs. 1 Z 3',
    text:'Durum, Raps, Gerste: Stickstoffdüngung auf Acker wieder erlaubt (Verbot bis 31. Jänner).' },
  { id:'ende', tag:'02-16', art:'ende', par:'NAPV § 2',
    text:'Stickstoffdüngung auf Acker, Grünland und Ackerfutter wieder erlaubt (Verbot bis 15. Februar).' },
];

export const NAPV: DuengeRecht = {
  verbote:VERBOTE,
  quelle:{ titel:'Nitrat-Aktionsprogramm-Verordnung (NAPV), BGBl. II Nr. 495/2022 i. d. F. BGBl. II Nr. 277/2024', stand:'geltende Fassung, abgerufen 12.11.2026',
    url:'https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=20012132' },
  titel:'NAPV', pruefe, form, wirtschaftsduengerMax:170,
  // § 8 Abs. 3: bis spätestens 31. Jänner für das vorangegangene Kalenderjahr; sieben Jahre ab Ablauf des Kalenderjahres aufbewahren
  aufzeichnung:{
    quelle:{ titel:'NAPV § 8 Betriebsbezogene Aufzeichnungsverpflichtungen', stand:'Fassung BGBl. II Nr. 495/2022, in Kraft seit 01.01.2023',
      url:'https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=20012132&Paragraf=8' },
    frist:'01-31', aufbewahrungJahre:7, befreit,
  },
};

/**
 * Konditionalität GLÖZ 10 „Kontrolle diffuser Quellen auf Phosphate“ (AMA-Merkblatt Konditionalität, Stand Oktober 2026, Abschnitt 4.1.10):
 * Zusätzliche P-Mineraldüngergaben zu Wirtschaftsdüngern über 100 kg P₂O₅/ha → P-Bedarf mit Bodenuntersuchung (höchstens 5 Jahre alt)
 * belegen und die Anwendung dokumentieren; je Fläche (Feldstück). Acker: von der Ernte der Vorfrucht bis zur Ernte der aktuellen
 * Hauptkultur; Ackerfutter und Grünland: Kalenderjahr. Die App rechnet je Schlag (Feldstück-Zuordnung fehlt oft).
 */
export const PHOSPHOR = {
  quelle:{ titel:'AMA-Merkblatt Konditionalität, GLÖZ 10', stand:'Oktober 2026', url:'https://www.ama.at/media/3mzjooqn/konditionalitaet_merkblatt_2027_01.pdf' },
  schwelle:100, einheit:'kg P₂O₅/ha', probeMaxJahre:5,
  zeitraum:'Acker: Ernte der Vorfrucht bis Ernte der Hauptkultur · Grünland/Ackerfutter: Kalenderjahr',
  text:'Mineralischer Phosphor über 100 kg P₂O₅/ha zusätzlich zu Wirtschaftsdünger braucht eine Bodenuntersuchung (höchstens 5 Jahre alt) als Bedarfsnachweis.',
};

/** P-Mineraldünger über der Schwelle? (Summe je ha im Zeitraum) */
export const pUeberSchwelle = (mineralP2O5Ha: number) => mineralP2O5Ha > PHOSPHOR.schwelle + 1e-9;
