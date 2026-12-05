// Pacht speichern (Stufe 18). Rechenregeln: core/pacht.ts. Sehen und ändern darf, wer einrichten darf – mit Hof-Server der
// Betriebsführer (der Server schickt Pacht nur an ihn). Am Schlag steht für alle nur field.pacht_bis (von hier gesetzt).
import { db, now, uid } from './db/client';
import type { Stmt } from './db/worker';
import { upsert } from './db/upsert';
import { data, load } from './data.svelte';
import { pachtBis, type Pacht } from './core/pacht';
import { can } from './sync/sync.svelte';
import { modul } from './module';

export const PACHT_SCHEMA = 18;
/** Pacht sehen (Betriebsführer bzw. ohne Hof-Server jeder, der einrichten darf) und Modul „Pacht“ ein */
export const pachtSicht = () => can.setup() && data.info.schema >= PACHT_SCHEMA && modul('pacht');

export type PachtNeu = Omit<Pacht, 'id'> & { id?: string | null };

/** „Pacht bis“ an allen Schlägen nachziehen – nur wo es sich ändert (sonst unnötiger Abgleich) */
async function pachtBisSetzen() {
  const t = now(), st: Stmt[] = [];
  for (const f of data.fields) {
    const soll = pachtBis(f.id, data.pacht);
    if ((f.pachtBis ?? null) !== soll) st.push({ sql:'UPDATE field SET pacht_bis = ?, updated = ? WHERE id = ?', params:[soll, t, f.id] });
  }
  if (st.length) { await db.batch(st); await load(); }
}

export async function savePacht(p: PachtNeu) {
  if (!p.verpaechter.trim()) throw new Error('Bitte den Verpächter eintragen');
  const t = now(), id = p.id || uid('pa'), st: Stmt[] = [];
  // ohne „ON CONFLICT DO UPDATE“ (Abgleich-Trigger, siehe db/upsert.ts)
  st.push(...upsert('pacht', { id }, { verpaechter:p.verpaechter.trim(), kontakt:p.kontakt?.trim() || null, grundstuecke:p.grundstuecke?.trim() || null,
    flaeche_ha:p.flaecheHa, beginn:p.beginn || null, ende:p.ende || null, kuendigung_monate:p.kuendigungMonate, zins_art:p.zinsArt, zins:p.zins,
    faellig:p.faellig?.trim() || null, notiz:p.notiz?.trim() || null, deleted:0, updated:t }));
  // Schläge: neue dazu (oder wieder dazu), herausgenommene als gelöscht – kommt so auf jedem Betriebsführer-Gerät an
  const vorher = (await db.all('SELECT field_id, deleted FROM pacht_feld WHERE pacht_id = ?', [id])) as { field_id: string; deleted: number }[];
  for (const f of p.fields) {
    const v = vorher.find(x => x.field_id === f);
    if (!v) st.push({ sql:'INSERT INTO pacht_feld (pacht_id, field_id, updated) VALUES (?,?,?)', params:[id, f, t] });
    else if (v.deleted) st.push({ sql:'UPDATE pacht_feld SET deleted = 0, updated = ? WHERE pacht_id = ? AND field_id = ?', params:[t, id, f] });
  }
  for (const v of vorher) if (!v.deleted && !p.fields.includes(v.field_id))
    st.push({ sql:'UPDATE pacht_feld SET deleted = 1, updated = ? WHERE pacht_id = ? AND field_id = ?', params:[t, id, v.field_id] });
  await db.batch(st);
  await load();
  await pachtBisSetzen();
  return id;
}

export async function deletePacht(id: string) {
  const t = now();
  await db.batch([{ sql:'UPDATE pacht SET deleted = 1, updated = ? WHERE id = ?', params:[t, id] },
    { sql:'UPDATE pacht_feld SET deleted = 1, updated = ? WHERE pacht_id = ? AND deleted = 0', params:[t, id] }]);
  await load();
  await pachtBisSetzen();
}

/** Pachtabrechnung: „bezahlt“ je Vertrag und Jahr (mit Betrag und Datum) bzw. wieder offen */
export async function setBezahlt(pachtId: string, jahr: number, betrag: number, am: string | null) {
  const t = now();
  await db.batch(am ? upsert('pacht_zahlung', { pacht_id:pachtId, jahr }, { betrag, bezahlt_am:am, deleted:0, updated:t })
    : [{ sql:'UPDATE pacht_zahlung SET deleted = 1, updated = ? WHERE pacht_id = ? AND jahr = ?', params:[t, pachtId, jahr] }]);
  await load();
}
