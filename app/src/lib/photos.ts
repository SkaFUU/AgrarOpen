// Fotos vom Feld: am Gerät verkleinern und direkt in der Datenbank speichern (kommen so auch in die Sicherung)
import { db, now, uid } from './db/client';
import { gps } from './gps.svelte';
import { nowLocal } from './fmt';
import { syncSoon } from './sync/sync.svelte';

export type Thumb = { id: string; at: string; note: string | null; url: string };

/** Bild auf längste Seite `max` verkleinern und als JPEG liefern */
export async function jpeg(file: Blob, max: number, quality: number): Promise<Uint8Array> {
  const bmp = await createImageBitmap(file, { imageOrientation:'from-image' } as ImageBitmapOptions);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const blob = await new Promise<Blob>((ok, err) => c.toBlob(b => b ? ok(b) : err(new Error('Bild konnte nicht umgewandelt werden')), 'image/jpeg', quality));
  return new Uint8Array(await blob.arrayBuffer());
}
const url = (bytes: Uint8Array) => URL.createObjectURL(new Blob([bytes as BlobPart], { type:'image/jpeg' }));

export async function addPhotos(fieldId: string, files: FileList | File[], note = '') {
  for (const f of files) {
    const [img, thumb] = await Promise.all([jpeg(f, 1600, .82), jpeg(f, 320, .7)]);
    await db.run('INSERT INTO photo (id, field_id, at, lat, lon, note, img, thumb, updated) VALUES (?,?,?,?,?,?,?,?,?)',
      [uid('ph'), fieldId, nowLocal(), gps.pos?.[0] ?? null, gps.pos?.[1] ?? null, note || null, img, thumb, now()]);
  }
  syncSoon();
}
/** Vorschaubilder eines Schlags (Object-URLs: nach Gebrauch mit URL.revokeObjectURL freigeben) */
export async function thumbs(fieldId: string): Promise<Thumb[]> {
  const rows = await db.all('SELECT id, at, note, thumb FROM photo WHERE field_id = ? AND deleted = 0 ORDER BY at DESC', [fieldId]);
  return rows.map(r => ({ id:r.id, at:r.at, note:r.note, url:url(r.thumb) }));
}
export async function image(id: string) {
  const r = await db.get('SELECT img FROM photo WHERE id = ?', [id]);
  return r?.img ? url(r.img) : null;
}
/** Löschen gibt auch den Speicher frei */
export async function deletePhoto(id: string) { await db.run('UPDATE photo SET deleted = 1, img = NULL, thumb = NULL, updated = ? WHERE id = ?', [now(), id]); syncSoon(); }
export async function setNote(id: string, note: string) { await db.run('UPDATE photo SET note = ?, updated = ? WHERE id = ?', [note || null, now(), id]); syncSoon(); }
