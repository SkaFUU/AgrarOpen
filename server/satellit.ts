// Satellit am Hof-Server (A11): Aufnahmen suchen (STAC), über den Schlägen wolkenfreie auswerten, je Schlag eine Zeile sat_feld.
// Rechnen: app/src/lib/core/satellit.ts. Hier nur der Ablauf – Suche und Bildzugriff kommen von außen (Tests ohne Netz).
// Daten: Earth Search / AWS, ohne Konto (COG-Bereichsabfragen). Pro Aufnahme: zuerst nur SCL je Schlag, die Bänder B05/B8A
// nur für Schläge, die wolkenfrei sind. Andere Schläge derselben Aufnahme werden nicht gespeichert.
import { fromUrl } from '../app/node_modules/geotiff/dist-module/geotiff.js';
import { gebiet, stacAnfrage, szeneLesen, ueberlappt, ringeUtm, fenster, innen, gueltigAnteil, wolkenfrei, auswerten, MIN_PIXEL,
  satModulAn, satQuelle, type SatQuelle, type SatStand, type Szene } from '../app/src/lib/core/satellit.ts';
import type { LatLon } from '../app/src/lib/core/geo.ts';
import { applyRow, type Q, type Row } from '../app/src/lib/sync/core.ts';
import { logRow } from './abgleich.ts';

export type Fenster = [number, number, number, number];
/** ein Band einer Aufnahme: Ursprung (linke obere Ecke, UTM), Pixelgröße, Größe, Fenster lesen */
export type Bild = { ox: number; oy: number; res: number; breite: number; hoehe: number; lesen: (f: Fenster) => Promise<ArrayLike<number>> };
export type Leser = (href: string) => Promise<Bild>;
export type Schlag = { id: string; geom: LatLon[][] };

/** mit Zeitlimit (ein hängender Abruf darf den Lauf nicht festhalten) */
export function mitZeit<T>(p: Promise<T>, ms: number, was = 'Abruf'): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, nein) => { t = setTimeout(() => nein(new Error(`${was}: keine Antwort nach ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t));
}

/** Bilder über geotiff.js (HTTPS-Bereichsabfragen, Blöcke im Speicher – Schläge im selben Block holen ihn nur einmal) */
export const geotiffLeser = (ms = 30_000): Leser => async href => {
  const tiff = await mitZeit(fromUrl(href), ms, 'Bild öffnen');
  const img = await mitZeit(tiff.getImage(), ms, 'Bild lesen');
  const [ox, oy] = img.getOrigin(), [res] = img.getResolution();
  return { ox, oy, res, breite:img.getWidth(), hoehe:img.getHeight(),
    lesen:async f => ((await mitZeit(img.readRasters({ window:f, samples:[0] }), ms, 'Bildausschnitt')) as unknown as ArrayLike<number>[])[0] };
};

export type Lauf = {
  quelle: SatQuelle; schlaege: Schlag[];
  /** Aufnahmen neuer als dieser Zeitpunkt (ISO) bis `bis` */
  seit: string; bis: string;
  /** POST url mit JSON-Körper → JSON (Suche) */
  suchen: (url: string, body: unknown) => Promise<any>;
  leser: Leser;
  /** gibt es für diesen Schlag an diesem Tag schon eine Auswertung (z. B. aus der Nachbarkachel)? */
  vorhanden: (fieldId: string, datum: string) => boolean;
  /** höchstens so viele Aufnahmen je Lauf (der nächste Lauf macht weiter) */
  maxSzenen?: number;
  /** Wartezeit zwischen den Abrufen (ms) */
  pause?: number;
  jetzt: string;
  /** nach jeder fertigen Aufnahme: Zeilen speichern (dann geht bei einem Abbruch nichts verloren) */
  fertig?: (zeilen: Row[], szene: Szene) => void;
};
/** geprueft: Zeitpunkt der letzten vollständig geprüften Aufnahme (Start des nächsten Laufs); weitere: es gibt noch mehr */
export type LaufErgebnis = { zeilen: Row[]; szenen: number; geprueft: string | null; weitere: boolean; fehler?: string };

const warte = (ms: number) => ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export async function satLauf(o: Lauf): Promise<LaufErgebnis> {
  const mit = o.schlaege.filter(s => s.geom?.[0]?.length >= 3);
  const bbox = gebiet(mit.map(s => s.geom));
  const out: LaufErgebnis = { zeilen:[], szenen:0, geprueft:null, weitere:false };
  if (!bbox) return out;
  const max = o.maxSzenen ?? 10, pause = o.pause ?? 200;
  let items: any[];
  try {
    const j = await o.suchen(`${o.quelle.stac}/search`, stacAnfrage(o.quelle.sammlung, bbox, o.seit, o.bis, 50));
    if (!Array.isArray(j?.features)) throw new Error('Antwort der Suche ohne Aufnahmen-Liste');
    items = j.features;
  } catch (e: any) { return { ...out, fehler:`Suche: ${e?.message ?? e}` }; }
  // nur echte neuere Aufnahmen, älteste zuerst (falls der Dienst die Sortierung nicht kann)
  const szenen = items.map(szeneLesen).filter((s): s is Szene => !!s && s.zeit > o.seit).sort((a, b) => a.zeit.localeCompare(b.zeit));
  out.weitere = szenen.length > max || items.length >= 50;
  // gleiche Zeit in zwei Kacheln (Nachbarkacheln derselben Überfliegung): nur gemeinsam abschließen
  const bisZeit = szenen.length > max ? szenen[max - 1].zeit : null;
  const dran = bisZeit ? szenen.filter(s => s.zeit <= bisZeit) : szenen;
  const erledigt = new Set<string>();   // Schlag@Tag in diesem Lauf schon ausgewertet
  for (const sz of dran) {
    try {
      const zeilen: Row[] = [];
      const fb = (s: Schlag) => gebiet([s.geom])!;
      let scl: Bild | null = null, b05: Bild | null = null, b8a: Bild | null = null;
      for (const s of mit.filter(x => ueberlappt(fb(x), sz.bbox))) {
        if (o.vorhanden(s.id, sz.datum) || erledigt.has(`${s.id}@${sz.datum}`)) continue;
        scl ??= await o.leser(sz.scl);
        const ringe = ringeUtm(s.geom, sz.zone);
        const f = fenster(ringe, scl.ox, scl.oy, scl.res, scl.breite, scl.hoehe);
        const w = f[2] - f[0], h = f[3] - f[1];
        if (w <= 0 || h <= 0) continue;   // Schlag liegt nicht in dieser Kachel
        const x0 = scl.ox + f[0] * scl.res, y0 = scl.oy - f[1] * scl.res;
        const maske = innen(ringe, w, h, x0, y0, scl.res);
        const sv = await scl.lesen(f);
        await warte(pause);
        const g = gueltigAnteil(sv, maske);
        if (!g.innen || !wolkenfrei(g)) continue;   // Wolken, Schatten, Rand der Kachel: nicht speichern
        b05 ??= await o.leser(sz.b05); b8a ??= await o.leser(sz.b8a);
        if (b05.res !== scl.res || b8a.res !== scl.res || b05.ox !== scl.ox || b05.oy !== scl.oy || b8a.ox !== scl.ox || b8a.oy !== scl.oy) continue;
        const [v5, v8] = await Promise.all([b05.lesen(f), b8a.lesen(f)]);
        await warte(pause);
        const a = auswerten({ b05:v5, b8a:v8, scl:sv, maske, scale:sz.scale, offset:sz.offset });
        if (a.n < MIN_PIXEL) continue;
        erledigt.add(`${s.id}@${sz.datum}`);
        zeilen.push({ id:`${s.id}@${sz.id}`, field_id:s.id, datum:sz.datum, szene:sz.id, anteil:r3(g.anteil), n:a.n, mittel:a.mittel, median:a.median,
          p5:a.p5, p25:a.p25, p75:a.p75, p95:a.p95, zone:sz.zone, x0, y0, res:scl.res, w, h, raster:a.raster, updated:o.jetzt, deleted:0 });
      }
      o.fertig?.(zeilen, sz);
      out.zeilen.push(...zeilen); out.szenen++; out.geprueft = sz.zeit;
    } catch (e: any) {
      return { ...out, weitere:true, fehler:`Aufnahme ${sz.datum}: ${e?.message ?? e}` };
    }
  }
  return out;
}

// ---------- am Hof-Server: einmal am Tag (oder „Jetzt nachsehen“) ----------
export type { SatStand };
export const TAGLICH_H = 20;          // „einmal am Tag“: frühestens 20 h nach dem letzten Versuch
export const ERSTER_BLICK_TAGE = 30;  // beim ersten Lauf so weit zurück
const lesen = (q: Q, key: string): any => { try { const v = q('SELECT value FROM setting WHERE key = ?', [key])[0]?.value; return v == null ? undefined : JSON.parse(String(v)); } catch { return undefined; } };
let laeuft = false;
export const satLaeuft = () => laeuft;

/**
 * Ein Schritt am Hof-Server: Modul aus → nichts (keine Abfrage). Sonst, wenn fällig (oder `jetzt` gedrückt), neue Aufnahmen auswerten,
 * jede fertige Aufnahme gleich speichern (+ Änderungsprotokoll, damit die Geräte sie bekommen), dann satStand schreiben.
 * Wirft nie; Fehler stehen in satStand.fehler. Gibt den neuen Stand zurück oder null (nichts getan).
 */
export async function satPruefen(q: Q, tx: <T>(f: () => T) => T, o: { suchen: Lauf['suchen']; leser: Leser; zeit?: Date; erzwingen?: boolean; pause?: number; maxSzenen?: number }): Promise<SatStand | null> {
  // Musterhof: erfundene Schläge – keine echten Abfragen, auch wenn jemand das Modul einschaltet
  if (laeuft || !satModulAn(lesen(q, 'module')) || lesen(q, 'farm')?.demo === true) return null;
  const zeit = o.zeit ?? new Date(), jetzt = zeit.toISOString();
  const alt = lesen(q, 'satStand') as SatStand | undefined;
  // fällig: noch nie, „weitere“ offen (nächster Schritt in 30 min), sonst frühestens nach 20 h
  if (!o.erzwingen && alt?.lauf && !alt.weitere && zeit.getTime() - Date.parse(alt.lauf) < TAGLICH_H * 3600_000) return null;
  laeuft = true;
  let stand: SatStand;
  try {
    const schlaege: Schlag[] = [];
    for (const f of q('SELECT id, geom FROM field WHERE deleted = 0 AND hidden = 0 AND geom IS NOT NULL')) {
      try { const g = JSON.parse(String(f.geom)); if (Array.isArray(g?.[0]) && g[0].length >= 3) schlaege.push({ id:String(f.id), geom:g }); } catch { }
    }
    const seit = alt?.geprueft ?? new Date(zeit.getTime() - ERSTER_BLICK_TAGE * 864e5).toISOString();
    const r = await satLauf({ quelle:satQuelle(lesen(q, 'satQuelle')), schlaege, seit, bis:jetzt, suchen:o.suchen, leser:o.leser, jetzt,
      pause:o.pause, maxSzenen:o.maxSzenen,
      vorhanden:(f, d) => q('SELECT 1 FROM sat_feld WHERE field_id = ? AND datum = ? AND deleted = 0 LIMIT 1', [f, d]).length > 0,
      fertig:zeilen => tx(() => { for (const z of zeilen) { applyRow(q, 'sat_feld', z); logRow(q, 'sat_feld', String(z.id), 'srv'); } }) });
    stand = { lauf:jetzt, ok:!r.fehler, ...(r.fehler ? { fehler:r.fehler } : {}), zuletztOk:r.fehler ? alt?.zuletztOk : jetzt,
      geprueft:r.geprueft ?? alt?.geprueft ?? null, neu:r.zeilen.length, weitere:r.weitere && !r.fehler };
  } catch (e: any) {
    stand = { lauf:jetzt, ok:false, fehler:String(e?.message ?? e), zuletztOk:alt?.zuletztOk, geprueft:alt?.geprueft ?? null, neu:0, weitere:false };
  } finally { laeuft = false; }
  try {
    tx(() => { applyRow(q, 'setting', { key:'satStand', value:JSON.stringify(stand), updated:jetzt }); logRow(q, 'setting', 'satStand', 'srv'); });
  } catch { }
  return stand;
}
