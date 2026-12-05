// Zukauf von Betriebsmitteln (Stufe 13): Buchung erhöht das Lager, Löschen bucht zurück (mit „Rückgängig“).
// Mit Hof-Server erst, wenn er Stufe 13 hat – sonst käme das Lager an, der Zukauf selbst aber nicht.
import { db, now, uid } from './db/client';
import type { Stmt } from './db/worker';
import { data, load, Pr } from './data.svelte';
import { sync } from './sync/sync.svelte';
import { say } from './nav.svelte';
import { fmt } from './fmt';

export const ZUKAUF_SCHEMA = 13;
export const zukaufMoeglich = () => data.info.schema >= ZUKAUF_SCHEMA && (!sync.conf || sync.schema >= ZUKAUF_SCHEMA);
export const zukaufServerAlt = () => !!sync.conf && sync.schema >= 0 && sync.schema < ZUKAUF_SCHEMA;

export type ZukaufNeu = { at: string; productId: string; lotId?: string | null; menge: number; lieferant?: string; beleg?: string; bioZert?: boolean | null; note?: string };

/** Lager: nur wenn das Betriebsmittel ein Lager führt (stock nicht leer) */
const lager = (productId: string, delta: number, t: string): Stmt =>
  ({ sql:'UPDATE product SET stock = round(stock + ?, 2), updated = ? WHERE id = ? AND stock IS NOT NULL', params:[delta, t, productId] });

export async function addZukauf(z: ZukaufNeu) {
  if (!(z.menge > 0)) throw new Error('Bitte eine Menge eintragen');
  const t = now(), id = uid('z');
  await db.batch([
    { sql:'INSERT INTO zukauf (id, at, product_id, lot_id, menge, lieferant, beleg, bio_zert, note, updated) VALUES (?,?,?,?,?,?,?,?,?,?)',
      params:[id, z.at, z.productId, z.lotId ?? null, z.menge, z.lieferant?.trim() || null, z.beleg?.trim() || null, z.bioZert == null ? null : z.bioZert ? 1 : 0, z.note?.trim() || null, t] },
    lager(z.productId, z.menge, t),
  ]);
  await load();
  const p = Pr(z.productId);
  say(`Zukauf gebucht: ${fmt(z.menge, z.menge % 1 ? 2 : 0)} ${p?.unit ?? ''} ${p?.name ?? ''}${p?.stock != null ? ` · Lager ${fmt(p.stock)} ${p.unit}` : ''}`);
  return id;
}

/** Löschen (deleted = 1, damit es auf allen Geräten ankommt) und das Lager zurückbuchen; 6 Sekunden „Rückgängig“ */
export async function deleteZukauf(id: string) {
  const z = data.zukauf.find(x => x.id === id); if (!z) return;
  const t = now();
  await db.batch([{ sql:'UPDATE zukauf SET deleted = 1, updated = ? WHERE id = ?', params:[t, id] }, lager(z.productId, -z.menge, t)]);
  await load();
  say(`Zukauf gelöscht: ${Pr(z.productId)?.name ?? ''}`, { label:'Rückgängig', run:async () => {
    const u = now();
    await db.batch([{ sql:'UPDATE zukauf SET deleted = 0, updated = ? WHERE id = ?', params:[u, id] }, lager(z.productId, z.menge, u)]);
    await load(); say('Zukauf wieder da');
  } });
}

/**
 * Lagerstand eines Betriebsmittels an einem Tag (Ende des Tages), zurückgerechnet vom heutigen Bestand:
 * Bestand(tag) = Bestand jetzt − Zukäufe nach dem Tag + Verbrauch (Arbeiten) nach dem Tag.
 * null = das Betriebsmittel führt kein Lager.
 */
export function lagerAm(productId: string, tag: string): number | null {
  const p = Pr(productId); if (!p || p.stock == null) return null;
  const nach = (at: string) => at.slice(0, 10) > tag;
  const zu = data.zukauf.filter(z => z.productId === productId && nach(z.at)).reduce((s, z) => s + z.menge, 0);
  const ab = data.measures.filter(m => m.productId === productId && m.rate && nach(m.at)).reduce((s, m) => s + m.rate! * m.fields.reduce((a, f) => a + f.ha, 0), 0);
  return Math.round((p.stock - zu + ab) * 100) / 100;
}
