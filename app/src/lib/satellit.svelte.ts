// Satellit (A11) in der App: rechnet nur, was der Hof-Server geliefert hat (Tabelle sat_feld) – Farbe und Kulturvergleich am Gerät.
// Ohne Hof-Server gibt es keine Aufnahmen; das Modul sagt dann „braucht einen Hof-Server“.
import { data, isDemo } from './data.svelte';
import { modul } from './module';
import { sync, sperrText, satellitApi, syncNow } from './sync/sync.svelte';
import { go } from './nav.svelte';
import { kulturVergleich, farbe, dequant, ecken, type SatFeld, type KulturSkala, type SatStand } from './core/satellit';
import { kulturAm } from './core/zuordnung';

export const SAT_STUFE = 20;

/** Kann das Modul hier laufen? undefined = ja, sonst der Grund (Schalter gesperrt, Text darunter) */
export function satGesperrt(): string | undefined {
  if (isDemo()) return 'im Musterhof nicht verfügbar, im eigenen Betrieb mit Hof-Server';
  if (!sync.conf) return 'braucht einen Hof-Server – er holt die Bilder und rechnet, die Geräte zeigen nur an';
  return sperrText(SAT_STUFE);
}
/** Modul an und Hof-Server kann es */
export const satAn = () => modul('satellit') && !satGesperrt();

/** Stand des letzten Laufs am Hof-Server (Einstellung satStand, kommt über den Abgleich) */
export const satStand = (): SatStand | null => {
  const s = data.settings.satStand;
  return s && typeof s === 'object' && typeof s.lauf === 'string' ? s as SatStand : null;
};

/** Tage mit Aufnahmen (neueste zuerst) */
export const satTage = (): string[] => [...new Set(data.sat.map(z => z.datum))].sort().reverse();

/** Kultur eines Schlags am Aufnahmetag (wie beim Eintragen: Fruchtfolge, Ernte und Saat rund um das Datum) */
export function satKultur(fieldId: string, datum: string): string | null {
  const f = data.fields.find(x => x.id === fieldId);
  if (!f) return null;
  const auf = (type: string) => data.measures.filter(m => m.type === type).flatMap(m => m.fields.filter(x => x.fieldId === fieldId).map(x => ({ at:m.at, c:x.cropId })));
  return kulturAm(f, datum, auf('ernte'), auf('saat'), c => !!data.crops[c]?.winter).c;
}

export type SatTag = {
  datum: string; zeilen: SatFeld[];
  /** Schlag → Kultur am Aufnahmetag */ kultur: Map<string, string | null>;
  /** Bezug je Kultur (Mittel, P5, P25, P95 aller gültigen Pixel) */ skalen: Map<string, KulturSkala>;
  /** Schläge deutlich unter dem Mittel ihrer Kultur (Median < P25 der Kultur; Kultur mit 1 Schlag nicht verglichen) */ unter: string[];
};
// gemerkt je Tag, solange dieselben Listen geladen sind (load() ersetzt sie bei jeder Änderung, z. B. neue Kultur im Plan)
let merk: { datum: string; quellen: unknown[]; tag: SatTag | null } | null = null;
/** Auswertung eines Aufnahmetags (nur Schläge, die es noch gibt) */
export function satTag(datum: string): SatTag | null {
  const quellen = [data.sat, data.fields, data.measures, data.crops];
  if (merk && merk.datum === datum && merk.quellen.every((x, i) => x === quellen[i])) return merk.tag;
  const zeilen = data.sat.filter(z => z.datum === datum && data.fields.some(f => f.id === z.fieldId));
  let tag: SatTag | null = null;
  if (zeilen.length) {
    const kultur = new Map(zeilen.map(z => [z.fieldId, satKultur(z.fieldId, datum)]));
    const v = kulturVergleich(zeilen, id => kultur.get(id) ?? null);
    tag = { datum, zeilen, kultur, skalen:v.skalen, unter:v.unter };
  }
  merk = { datum, quellen, tag };
  return tag;
}
/** neuester Aufnahmetag */
export const satNeuester = (): SatTag | null => { const d = satTage()[0]; return d ? satTag(d) : null; };

/** „Jetzt nachsehen“ (Betriebsführer): Hof-Server startet, danach in Abständen abgleichen, bis er fertig ist */
export async function satJetzt(): Promise<void> {
  await satellitApi('jetzt');
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 3000));
    const r = await satellitApi().catch(() => null);
    if (r && !r.laeuft) break;
  }
  await syncNow();
}

const DF = new Intl.DateTimeFormat('de-AT', { day:'numeric', month:'numeric', year:'numeric' });
export const satDatum = (d: string) => DF.format(new Date(d + 'T12:00:00'));

// ---------- Karte, Ebene „Bestand“ ----------
/** gewählter Aufnahmetag (null = neuester); offen: beim nächsten Öffnen der Karte gleich die Ebene „Bestand“ (vom Cockpit) */
export const satKarte = $state({ datum:null as string | null, offen:false });
/** Karte mit Ebene „Bestand“ und diesem Aufnahmetag öffnen (optional mit gewähltem Schlag) */
export function zeigeBestand(datum: string, field: string | null = null) { satKarte.datum = datum; satKarte.offen = true; go('karte', field); }

// ---------- Cockpit (Kachel Felder) ----------
export type SatCockpit = { datum: string; text: string; kurz: string;
  unter: { fieldId: string; name: string; kultur: string; median: number; mittel: number }[] };
/** neueste Aufnahme: „Satellit <Datum> (wolkenfrei) · n Schläge deutlich unter dem Mittel ihrer Kultur“ und je betroffenem Schlag eine Zeile */
export function satCockpit(): SatCockpit | null {
  const t = satNeuester(); if (!t) return null;
  const unter = t.unter.map(id => {
    const k = t.kultur.get(id)!, z = t.zeilen.find(x => x.fieldId === id)!;
    return { fieldId:id, name:data.fields.find(f => f.id === id)?.name ?? '', kultur:data.crops[k]?.name ?? k, median:z.median, mittel:t.skalen.get(k)!.mittel };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const n = unter.length, d = satDatum(t.datum);
  return { datum:t.datum, unter,
    text:`Satellit ${d} (wolkenfrei) · ${n === 0 ? 'kein Schlag deutlich unter dem Mittel seiner Kultur' : n === 1 ? '1 Schlag deutlich unter dem Mittel seiner Kultur' : `${n} Schläge deutlich unter dem Mittel ihrer Kultur`}`,
    kurz:`Satellit ${d.replace(/\d{4}$/, '')}${n ? ` · ${n} unter Mittel` : ''}` };
}

export type SatBild = { fieldId: string; url: string; bounds: [[number, number], [number, number]] };
const bilder = new Map<string, string>();
/** Bild eines Schlags: jedes Rasterpixel in der Farbe relativ zu seiner Kultur, ungültige Pixel durchsichtig */
export function satBild(z: SatFeld, s: KulturSkala): SatBild | null {
  const key = `${z.id}|${s.p5}|${s.mittel}|${s.p95}`;
  let url = bilder.get(key);
  if (!url) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = z.w; c.height = z.h;
    const g = c.getContext('2d'); if (!g) return null;
    const img = g.createImageData(z.w, z.h);
    for (let i = 0; i < z.raster.length && i < z.w * z.h; i++) {
      const b = z.raster[i]; if (!b) continue;
      const [r, gr, bl] = farbe(dequant(b), s);
      img.data.set([r, gr, bl, 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    url = c.toDataURL('image/png');
    if (bilder.size > 600) bilder.clear();
    bilder.set(key, url);
  }
  // UTM-Raster als Rechteck in Länge/Breite: die Drehung (Meridiankonvergenz, in Österreich unter 2°) verschiebt die Ecken
  // eines Schlags von einigen Hundert Metern um weniger als ein Pixel (20 m)
  const e = ecken(z), la = e.map(p => p[0]), lo = e.map(p => p[1]);
  return { fieldId:z.fieldId, url, bounds:[[Math.min(...la), Math.min(...lo)], [Math.max(...la), Math.max(...lo)]] };
}
