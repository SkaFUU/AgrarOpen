// Belege als Foto oder PDF an Einträgen mit Beleg-Nummer (Zukauf, Wirtschaftsdünger-Abgabe, Arbeit/Ernte) – ab Stufe 18.
// Bilder wie Feldfotos verkleinert (1600 px + Vorschau), PDF unverändert bis BELEG_PDF_MAX. In der Datenbank gespeichert:
// so in der Sicherung und im Abgleich. Löschen setzt deleted = 1 und leert die Bytes.
import { db, now, uid } from './db/client';
import { jpeg } from './photos';
import { nowLocal } from './fmt';
import { syncSoon } from './sync/sync.svelte';
import { pruefen, istPdf } from './core/beleg';
import { load } from './data.svelte';
import { isNative, openFile } from './native';

export type BelegTbl = 'zukauf' | 'wd_abgabe' | 'measure';
export type Anhang = { id: string; name: string; mime: string; at: string; url: string | null };
export const BELEG_SCHEMA = 18;
export { istPdf, pruefen, belegText } from './core/beleg';

/** Dateien an einen Eintrag hängen. Gibt die Meldungen zu abgelehnten Dateien zurück (leer = alles gespeichert). */
export async function addBelege(tbl: BelegTbl, refId: string, files: Iterable<File>): Promise<string[]> {
  const fehler: string[] = [];
  for (const f of files) {
    const m = pruefen(f); if (m) { fehler.push(m); continue; }
    const pdf = istPdf(f);
    const [data, thumb] = pdf ? [new Uint8Array(await f.arrayBuffer()), null] : await Promise.all([jpeg(f, 1600, .82), jpeg(f, 320, .7)]);
    const name = pdf ? f.name : f.name.replace(/\.[^.]+$/, '') + '.jpg';
    await db.run('INSERT INTO beleg_datei (id, tbl, ref_id, name, mime, data, thumb, at, updated) VALUES (?,?,?,?,?,?,?,?,?)',
      [uid('bd'), tbl, refId, name || (pdf ? 'Beleg.pdf' : 'Beleg.jpg'), pdf ? 'application/pdf' : 'image/jpeg', data, thumb, nowLocal(), now()]);
  }
  await load();
  syncSoon();
  return fehler;
}

/** Anhänge eines Eintrags mit Vorschau (Object-URLs: nach Gebrauch mit URL.revokeObjectURL freigeben) */
export async function anhaenge(tbl: BelegTbl, refId: string): Promise<Anhang[]> {
  const rows = await db.all('SELECT id, name, mime, at, thumb FROM beleg_datei WHERE tbl = ? AND ref_id = ? AND deleted = 0 ORDER BY at', [tbl, refId]);
  return rows.map(r => ({ id:r.id, name:r.name ?? '', mime:r.mime, at:r.at, url:r.thumb ? URL.createObjectURL(new Blob([r.thumb as BlobPart], { type:'image/jpeg' })) : null }));
}

/**
 * Groß ansehen. Bild und PDF als URL für die Anzeige in der App (PC: Browser bzw. WebView2 zeigen PDF selbst an);
 * am Handy öffnet ein PDF im PDF-Programm des Handys (der WebView kann keine PDF anzeigen) – dann null.
 */
export async function oeffnen(id: string): Promise<{ url: string; pdf: boolean; name: string } | null> {
  const r = await db.get('SELECT name, mime, data FROM beleg_datei WHERE id = ?', [id]);
  if (!r?.data) return null;
  const bytes = r.data as Uint8Array, pdf = r.mime === 'application/pdf', name = r.name || (pdf ? 'Beleg.pdf' : 'Beleg.jpg');
  if (pdf && isNative) { await openFile(name, r.mime, bytes); return null; }
  return { url:URL.createObjectURL(new Blob([bytes as BlobPart], { type:r.mime })), pdf, name };
}

/** Löschen gibt auch den Speicher frei (kommt als gelöscht auf alle Geräte) */
export async function loeschen(id: string) {
  await db.run('UPDATE beleg_datei SET deleted = 1, data = NULL, thumb = NULL, updated = ? WHERE id = ?', [now(), id]);
  await load();
  syncSoon();
}
