// ÖPUL UBB und GLÖZ prüfen – nach AMA-Informationsblatt „ÖPUL 2023 – UBB“ (Stand Oktober 2026) und
// AMA-Merkblatt „Konditionalität“ (Stand April 2026). Reines TypeScript (Tests). Ohne Gewähr – maßgeblich sind die Merkblätter.

/** Kultur im Sinne der Merkblätter = botanische Art (Körner- und Silomais eine Kultur, Winter- und Sommergerste eine, Weizen und Durum zwei) */
export function art(cropId: string, name: string): string {
  const M: Record<string, string> = { WW:'weizen', WDU:'durum', SDU:'durum', AB:'ackerbohne', WG:'gerste', WBG:'gerste', SG:'gerste', SBG:'gerste', TR:'triticale', RO:'roggen', DI:'dinkel', HA:'hafer', KM:'mais', SM:'mais',
    SO:'soja', EB:'erbse', ZR:'zuckerruebe', WR:'raps', SB:'sonnenblume', KU:'oelkuerbis', GL:'gruenland', BR:'brache', ZW:'zwischenfrucht' };
  if (M[cropId]) return M[cropId];
  const n = name.toLowerCase();
  if (/durum|hartweizen/.test(n)) return 'durum';
  if (/grünschnittroggen|roggen/.test(n)) return 'roggen';
  if (/brache/.test(n)) return 'brache';
  if (/kleegras|luzerne|klee|wechselwiese|futtergr|feldfutter|ackerweide/.test(n)) return 'ackerfutter';
  if (/kartoffel|erdäpfel/.test(n)) return 'kartoffel';
  if (/hirse/.test(n)) return 'hirse';
  if (/mais/.test(n)) return 'mais';
  return n.trim();
}
const NAMEN: Record<string, string> = { weizen:'Weizen', durum:'Durum', gerste:'Gerste', mais:'Mais', roggen:'Roggen', triticale:'Triticale', dinkel:'Dinkel',
  hafer:'Hafer', soja:'Soja', erbse:'Erbse', ackerbohne:'Ackerbohne', zuckerruebe:'Zuckerrübe', raps:'Raps', sonnenblume:'Sonnenblume', oelkuerbis:'Ölkürbis', brache:'Brache',
  ackerfutter:'Ackerfutter', hirse:'Hirse', kartoffel:'Erdäpfel', zwischenfrucht:'Zwischenfrucht', gruenland:'Grünland' };
/** Anzeigename einer Kultur (Art) */
export const artName = (k: string) => NAMEN[k] ?? k.charAt(0).toUpperCase() + k.slice(1);
/** UBB 5.2: als Getreide zählen Dinkel, Durum, Einkorn, Emmer, Gerste, Grünschnittroggen, Hafer, Reis, Roggen, Triticale, Weizen */
export const GETREIDE = new Set(['weizen', 'durum', 'gerste', 'roggen', 'triticale', 'dinkel', 'hafer', 'einkorn', 'emmer', 'reis']);
/** von der 55-%-Grenze ausgenommen: Ackerfutter, Grünbrache, Spargel */
const FREI55 = new Set(['ackerfutter', 'brache', 'spargel']);
/** GLÖZ 7 Fruchtwechsel: ausgenommen Brache, Ackerfutter, mehrjährige Kulturen/Leguminosen */
const FREI_WECHSEL = new Set(['ackerfutter', 'brache', 'spargel']);
/** GLÖZ 6: vom Mindestausmaß ausgenommen (Auszug): Erdäpfel, Ölkürbis, Zuckerrüben */
const FREI_BEDECKUNG = new Set(['kartoffel', 'oelkuerbis', 'zuckerruebe']);

export type Jahr = { art: string; winter: boolean; div: boolean; bio?: boolean };
export type Schlag = { id: string; name: string; ha: number; fs: string | null; jahre: Record<number, Jahr>; begr: Set<number> };
export type Ergebnis = { id: string; titel: string; ok: boolean | null; text: string; schlaege?: string[] };

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString('de-AT')} %`;
const ha = (x: number) => `${x.toLocaleString('de-AT', { minimumFractionDigits:2, maximumFractionDigits:2 })} ha`;

/** Flächen je Kultur im Jahr (nur Ackerland, ohne Grünland) */
export function anteile(sl: Schlag[], y: number) {
  const acker = sl.filter(s => s.jahre[y] && s.jahre[y].art !== 'gruenland');
  const A = acker.reduce((a, s) => a + s.ha, 0);
  const je = new Map<string, number>();
  for (const s of acker) je.set(s.jahre[y].art, (je.get(s.jahre[y].art) ?? 0) + s.ha);
  const sorted = [...je].sort((a, b) => b[1] - a[1]);
  return { acker, A, je, sorted, fehlt:sl.filter(s => !s.jahre[y]) };
}

/** Alle Prüfungen für das Antragsjahr (= Erntejahr) y. lnHa = gesamte landwirtschaftliche Fläche (für die 30-ha-Ausnahme bei GLÖZ 7) */
export function pruefe(sl: Schlag[], y: number, lnHa?: number): Ergebnis[] {
  const { acker, A, je, sorted, fehlt } = anteile(sl, y);
  const out: Ergebnis[] = [];
  if (fehlt.length) out.push({ id:'fehlt', titel:'Kultur fehlt', ok:null, text:fehlt.length === 1 ? `1 Schlag ohne Kultur für ${y} – er fehlt in der Rechnung.` : `${fehlt.length} Schläge ohne Kultur für ${y} – sie fehlen in der Rechnung.`, schlaege:fehlt.map(s => s.id) });
  // Bio: eigene ÖPUL-Maßnahme statt UBB (nur Hinweis, die Abgrenzung macht der Antrag)
  const bio = sl.filter(s => s.jahre[y]?.bio);
  if (bio.length) out.push({ id:'bio-ubb', titel:'Bio und UBB nicht gleichzeitig', ok:null,
    text:`${ha(bio.reduce((a, s) => a + s.ha, 0))} Bio bzw. in Umstellung. UBB und „Biologische Wirtschaftsweise“ sind im selben Betrieb nicht kombinierbar (Ausnahme: Bio-Teilbetrieb mit Wein, Obst oder Hopfen) – die UBB-Prüfungen hier gelten nur, wenn der Betrieb UBB beantragt.`,
    schlaege:bio.map(s => s.id) });
  if (!A) return out;

  // UBB 5.2 Anbaudiversifizierung (Acker > 5 ha)
  if (A > 5) {
    const gm = sorted.filter(([k]) => GETREIDE.has(k) || k === 'mais').reduce((a, [, v]) => a + v, 0);
    out.push({ id:'ubb75', titel:'UBB: Getreide und Mais höchstens 75 %', ok:gm <= .75 * A + 1e-9, text:`Getreide und Mais ${ha(gm)} = ${pct(gm / A)} der Ackerfläche (${ha(A)}).` });
    const top = sorted.find(([k]) => !FREI55.has(k));
    if (top) out.push({ id:'ubb55', titel:'UBB: keine Kultur über 55 %', ok:top[1] <= .55 * A + 1e-9, text:`Größte Kultur: ${artName(top[0])} ${ha(top[1])} = ${pct(top[1] / A)}.` });
  } else out.push({ id:'ubb75', titel:'UBB: Anbaudiversifizierung', ok:true, text:'Nicht nötig – Ackerfläche bis 5 ha.' });

  // UBB 6.1 Biodiversitätsflächen (Acker > 2 ha): 7 %, ab 10 ha je Feldstück über 5 ha mindestens 0,15 ha
  if (A > 2) {
    const known = acker.some(s => s.jahre[y].div);
    const div = acker.filter(s => s.jahre[y].div).reduce((a, s) => a + s.ha, 0);
    out.push(known
      ? { id:'div7', titel:'UBB: Biodiversitätsflächen mindestens 7 %', ok:div >= .07 * A - 1e-9, text:`Biodiversitätsflächen (Code DIV) ${ha(div)} = ${pct(div / A)}, nötig ${ha(.07 * A)}.` }
      : { id:'div7', titel:'UBB: Biodiversitätsflächen mindestens 7 %', ok:null, text:`Nötig ${ha(.07 * A)}. Welche Flächen Biodiversitätsflächen sind, kommt mit dem eAMA-Import (Code DIV).` });
    if (A >= 10 && known) {
      const fs = new Map<string, Schlag[]>();
      for (const s of acker) if (s.fs) (fs.get(s.fs) ?? fs.set(s.fs, []).get(s.fs)!).push(s);
      const zuWenig = [...fs].filter(([, l]) => l.reduce((a, s) => a + s.ha, 0) > 5 && l.filter(s => s.jahre[y].div).reduce((a, s) => a + s.ha, 0) < .15 - 1e-9);
      if (fs.size) out.push({ id:'div015', titel:'UBB: je Feldstück über 5 ha mindestens 0,15 ha Biodiversitätsfläche', ok:!zuWenig.length,
        text:zuWenig.length ? `Zu wenig auf Feldstück ${zuWenig.map(([k]) => k).join(', ')}.` : 'Alle Feldstücke über 5 ha haben genug.',
        schlaege:zuWenig.flatMap(([, l]) => l.map(s => s.id)) });
    }
  }

  // GLÖZ 7 (Acker > 10 ha; seit 2026 ausgenommen: höchstens 30 ha landwirtschaftliche Fläche)
  if (A <= 10 || (lnHa ?? A) <= 30) out.push({ id:'gloez7', titel:'GLÖZ 7: Anbaudiversifizierung oder Fruchtwechsel', ok:true, text:A <= 10 ? 'Nicht nötig – Ackerfläche bis 10 ha.' : 'Nicht nötig – höchstens 30 ha landwirtschaftliche Fläche (seit 2026).' });
  else {
    const main = sorted[0], two = (sorted[0]?.[1] ?? 0) + (sorted[1]?.[1] ?? 0);
    const div = A > 30 ? sorted.length >= 3 && main[1] <= .75 * A && two <= .95 * A : sorted.length >= 2 && main[1] <= .75 * A;
    // Fruchtwechsel: ≥ 30 % (ohne Ausnahmekulturen) jährlich Wechsel, alle spätestens nach 3 Jahren
    const zaehlt = acker.filter(s => !FREI_WECHSEL.has(s.jahre[y].art));
    const basis = zaehlt.reduce((a, s) => a + s.ha, 0);
    const gewechselt = zaehlt.filter(s => s.jahre[y - 1] && s.jahre[y - 1].art !== s.jahre[y].art).reduce((a, s) => a + s.ha, 0);
    const vierMal = zaehlt.filter(s => [1, 2, 3].every(d => s.jahre[y - d]?.art === s.jahre[y].art));
    const unbekannt = zaehlt.some(s => !s.jahre[y - 1]);
    const fw = main[1] <= .75 * A && gewechselt >= .3 * basis - 1e-9 && !vierMal.length;
    out.push({ id:'gloez7', titel:'GLÖZ 7: Anbaudiversifizierung oder Fruchtwechsel', ok:div || fw ? true : unbekannt ? null : false,
      text:`Anbaudiversifizierung ${div ? 'erfüllt' : 'nicht erfüllt'} (${sorted.length} Kulturen, Hauptkultur ${pct(main[1] / A)}${A > 30 ? `, zwei größte ${pct(two / A)}` : ''}). `
        + `Fruchtwechsel ${fw ? 'erfüllt' : 'nicht erfüllt'} (${basis ? pct(gewechselt / basis) : '–'} mit Kulturwechsel zum Vorjahr${vierMal.length ? `, ${vierMal.length} ${vierMal.length === 1 ? 'Schlag' : 'Schläge'} 4 Jahre dieselbe Kultur` : ''}${unbekannt ? ', Vorjahr nicht überall bekannt' : ''}). Eines von beiden reicht.`,
      schlaege:vierMal.map(s => s.id) });
  }

  // GLÖZ 6: 80 % der Ackerfläche 01.11.(y−1)–15.02.(y) bedeckt (Winterung, Zwischenfrucht); Ernterückstände/Mulch sieht die App nicht
  const frei = acker.filter(s => FREI_BEDECKUNG.has(s.jahre[y].art)).reduce((a, s) => a + s.ha, 0);
  const noetig = Math.max(.8 * A - frei, .55 * A);
  // sicher bedeckt: Winterung, Begrünung im Herbst davor, Grünbrache und Ackerfutter (über Winter bewachsen)
  const sicher = acker.filter(s => s.jahre[y].winter || s.begr.has(y - 1) || ['brache', 'ackerfutter'].includes(s.jahre[y].art));
  const shA = sicher.reduce((a, s) => a + s.ha, 0);
  const offen = acker.filter(s => !sicher.includes(s) && !FREI_BEDECKUNG.has(s.jahre[y].art));
  out.push({ id:'gloez6', titel:`GLÖZ 6: Bodenbedeckung 01.11.${y - 1}–15.02.${y}`, ok:shA >= noetig - 1e-9 ? true : null,
    text:`Nötig ${ha(noetig)}. Sicher bedeckt durch Winterung oder Begrünung: ${ha(shA)}.${shA >= noetig - 1e-9 ? '' : ` Auf ${offen.length} weiteren Schlägen zählt es auch, wenn Ernterückstände bleiben oder nur mulchend (Grubber, Scheibenegge) bearbeitet wird – nicht pflügen.`}`,
    schlaege:shA >= noetig - 1e-9 ? [] : offen.map(s => s.id) });
  // Fehlt für mehr als 10 % der Fläche die Kultur (z. B. neues Antragsjahr), ist „passt“ nicht verlässlich
  const fehltHa = fehlt.reduce((a, s) => a + s.ha, 0);
  if (fehltHa > .1 * (A + fehltHa))
    for (const e of out) if (e.id !== 'fehlt' && e.ok === true) { e.ok = null; e.text += ` Unvollständig: auf ${ha(fehltHa)} fehlt noch die Kultur.`; }
  return out;
}
