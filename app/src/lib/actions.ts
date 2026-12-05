// Änderungen an den Betriebsdaten: in die Datenbank schreiben, dann neu laden
import { db, now, uid } from './db/client';
import type { Stmt } from './db/worker';
import { data, load, crop } from './data.svelte';
import { upsert } from './db/upsert';   // statt INSERT … ON CONFLICT DO UPDATE (Fehler mit den Abgleich-Triggern, siehe dort)
import { markSplit, type ImportedField } from './core/geo';
import type { MCalc } from './core/maschinen';
import { lvlSchreiben } from './core/ertragslage';
import type { SeedCfg } from './laender/at';
import { summary, toUnit, type RegData } from './register';
import { modulGesetzt, type Modul } from './module';

type Table = 'crop' | 'field' | 'machine' | 'tool' | 'product' | 'seed_lot' | 'template' | 'plan';
// Listen und Objekte werden als JSON gespeichert
const val = (v: unknown) => v !== null && typeof v === 'object' ? JSON.stringify(v) : v;

/** Spalten einer Zeile ändern */
export function updateStmt(table: Table, id: string, patch: Record<string, unknown>): Stmt {
  const k = Object.keys(patch);
  return { sql:`UPDATE ${table} SET ${k.map(c => c + ' = ?').join(', ')}, updated = ? WHERE id = ?`, params:[...k.map(c => val(patch[c])), now(), id] };
}
export function insertStmt(table: Table, row: Record<string, unknown>): Stmt {
  const k = Object.keys(row);
  return { sql:`INSERT INTO ${table} (${k.join(', ')}, updated) VALUES (${k.map(() => '?').join(', ')}, ?)`, params:[...k.map(c => val(row[c])), now()] };
}
export async function apply(...st: Stmt[]) { await db.batch(st); await load(); }
export const update = (table: Table, id: string, patch: Record<string, unknown>) => apply(updateStmt(table, id, patch));
export const insert = (table: Table, row: Record<string, unknown>) => apply(insertStmt(table, row));
/** Löschen = als gelöscht markieren (für den späteren Abgleich) */
export const remove = (table: Table, id: string) => update(table, id, { deleted:1 });

/** Kultur eines Schlags für ein Erntejahr setzen (null = löschen) */
export async function setRotation(fieldId: string, year: number, cropId: string | null) {
  if (cropId) await db.batch(upsert('rotation', { field_id:fieldId, year }, { crop_id:cropId, deleted:0, updated:now() }));
  else await db.run('UPDATE rotation SET deleted = 1, updated = ? WHERE field_id = ? AND year = ?', [now(), fieldId, year]);
  await load();
}
/** Befehle für Fruchtfolge-Änderungen mehrerer Schläge eines Erntejahrs (neu = null: leeren). Nur rotation, nie field.cur_crop */
export function rotationStmts(year: number, a: { fieldId: string; neu: string | null }[], t = now()): Stmt[] {
  return a.flatMap(x => x.neu ? upsert('rotation', { field_id:x.fieldId, year }, { crop_id:x.neu, deleted:0, updated:t })
    : [{ sql:'UPDATE rotation SET deleted = 1, updated = ? WHERE field_id = ? AND year = ?', params:[t, x.fieldId, year] }]);
}
/** Kultur für mehrere Schläge auf einmal: ein Paket (db.batch), einmal neu laden. Rückgängig: dieselbe Funktion mit umkehren() (core/karte) */
export async function setRotationMany(year: number, a: { fieldId: string; neu: string | null }[]) {
  if (!a.length) return;
  await db.batch(rotationStmts(year, a));
  await load();
}
/**
 * Eigene Kultur mit einer Katalog-Kultur zusammenführen (nur nach Bestätigung): Fruchtfolge, Kultur der Arbeiten (measure_field),
 * „Kultur jetzt“ und Saatgut zeigen danach die Katalog-Kultur; die eigene wird ausgeblendet (nicht gelöscht).
 * Eingefrorene Werte der Arbeiten (measure.werte, Stufe 16) bleiben unberührt – nur der Zeitstempel ändert sich, damit der Abgleich die Arbeit mitnimmt.
 */
export function zusammenfuehrenStmts(von: string, nach: string, t = now()): Stmt[] {
  return [
    { sql:'UPDATE rotation SET crop_id = ?, updated = ? WHERE crop_id = ?', params:[nach, t, von] },
    { sql:'UPDATE measure SET updated = ? WHERE id IN (SELECT measure_id FROM measure_field WHERE crop_id = ?)', params:[t, von] },
    { sql:'UPDATE measure_field SET crop_id = ? WHERE crop_id = ?', params:[nach, von] },
    { sql:'UPDATE field SET cur_crop = ?, updated = ? WHERE cur_crop = ?', params:[nach, t, von] },
    { sql:'UPDATE product SET crop_id = ?, updated = ? WHERE crop_id = ?', params:[nach, t, von] },
    { sql:'UPDATE crop SET active = 1, updated = ? WHERE id = ?', params:[t, nach] },
    { sql:'UPDATE crop SET active = 0, updated = ? WHERE id = ?', params:[t, von] },
  ];
}
export const zusammenfuehren = (von: string, nach: string) => apply(...zusammenfuehrenStmts(von, nach));
/**
 * Ertragslage für den Düngebedarf (legt die Fruchtfolge-Zeile an, falls es sie noch nicht gibt).
 * yield_level höchstens 3 (ältere Apps), die Ertragslage 0–4 in `ertragslage` (ab Stufe 15) – core/ertragslage.ts
 */
export async function setYieldLevel(fieldId: string, year: number, cropId: string, lvl: number) {
  const w = lvlSchreiben(lvl);
  await db.batch(upsert('rotation', { field_id:fieldId, year }, { yield_level:w.yield_level, ...(data.info.schema >= 15 ? { ertragslage:w.ertragslage } : {}), deleted:0, updated:now() }, { crop_id:cropId }));
  await load();
}
/** Was gerade am Feld steht */
export const setCurrentCrop = (fieldId: string, cropId: string) => update('field', fieldId, { cur_crop:cropId });

export async function setFarmName(name: string) { await setFarmField('name', name); }
/** Ein Feld in settings.farm ändern (name, nr = Betriebsnummer LFBIS, adresse) – leer = entfernen */
export async function setFarmField(k: 'name' | 'nr' | 'adresse', v: string) {
  await db.run(v ? `UPDATE setting SET value = json_set(value, '$.${k}', ?) WHERE key = 'farm'` : `UPDATE setting SET value = json_remove(value, '$.${k}') WHERE key = 'farm'`, v ? [v] : []);
  await load();
}
export async function setSetting(key: string, value: unknown) {
  await db.batch(upsert('setting', { key }, { value:JSON.stringify(value) }));
  await load();
}
/**
 * Modul ein-/ausschalten (Einrichten → Betrieb → Module). Nacheinander: jeder Schritt liest den Stand erst, wenn der vorige
 * gespeichert ist – sonst ginge bei schnellem Tippen auf mehrere Schalter alles außer dem letzten verloren.
 */
let modulKette: Promise<void> = Promise.resolve();
export function setModul(name: Modul, an: boolean) {
  const schritt = modulKette.then(() => setSetting('module', modulGesetzt(name, an)));
  modulKette = schritt.catch(() => {});   // ein Fehler hält die folgenden nicht auf; der Aufrufer bekommt ihn
  return schritt;
}
/** Wirtschaftsweise für Schläge ab einem Erntejahr setzen (bei Umstellung mit Beginn). Spätere Einträge derselben Schläge bleiben. */
export async function setWw(fieldIds: string[], year: number, art: 'konv' | 'umst' | 'bio', beginn: string | null) {
  const t = now();
  await db.batch(fieldIds.flatMap(id => upsert('ww', { field_id:id, year }, { art, beginn:art === 'umst' ? beginn : null, deleted:0, updated:t })));
  await load();
}
/** Eintrag der Wirtschaftsweise entfernen (dann gilt wieder der vorige) */
export async function delWw(fieldId: string, year: number) {
  await db.run('UPDATE ww SET deleted = 1, updated = ? WHERE field_id = ? AND year = ?', [now(), fieldId, year]);
  await load();
}
/** Fruchtfolge-Hinweis „bewusst so“ quittieren bzw. zurücknehmen (Setting „ffOk“, gleicht ab; alte Geräte ignorieren es).
 *  Schlüssel für Jahre, die mehr als ein Jahr vorbei sind, fallen dabei weg. */
export async function setFfOk(key: string, on: boolean) {
  const cur: string[] = Array.isArray(data.settings.ffOk) ? data.settings.ffOk : [], alt = new Date().getFullYear() - 1;
  const keep = cur.filter(k => k !== key && Number(k.split('|')[1]) >= alt);
  await setSetting('ffOk', on ? [...keep, key] : keep);
}
/** Vorgaben einer Kultur ändern (Saatstärke, TKG, Vorschläge …) */
export const setCropCfg = (id: string, patch: Partial<SeedCfg>) => update('crop', id, { cfg:{ ...crop(id).cfg, ...patch } });

export const saveCalc = (kind: 'machine' | 'tool', id: string, calc: MCalc) => update(kind, id, { calc });

// ---------- Saatgut-Partien ----------
export async function addLot(productId: string, l: { name: string; year: number; tkg: number; germ: number; source: string;
  cat?: string | null; variety?: string | null; clean?: number | null; fee?: number | null }) {
  const id = uid('l');
  await apply(insertStmt('seed_lot', { id, product_id:productId, name:l.name, year:l.year, tkg:l.tkg, germ:l.germ, source:l.source,
    cat:l.cat ?? null, variety:l.variety ?? null, clean:l.clean ?? null, fee:l.fee ?? null }), updateStmt('product', productId, { active_lot:id }));
}
/** Bodenprobe anlegen oder ändern (id = null → neu) */
export async function saveSoil(s: Omit<import('./data.svelte').Soil, 'id'> & { id: string | null }) {
  const v = [s.at, JSON.stringify(s.fields), s.lab, s.ph, s.p, s.k, s.mg, s.humus, s.ton, s.schwere, s.kalk, s.pw, s.note, now()];
  if (s.id) await db.run('UPDATE soil SET at = ?, fields = ?, lab = ?, ph = ?, p = ?, k = ?, mg = ?, humus = ?, ton = ?, schwere = ?, kalk = ?, pw = ?, note = ?, updated = ? WHERE id = ?', [...v, s.id]);
  else await db.run('INSERT INTO soil (at, fields, lab, ph, p, k, mg, humus, ton, schwere, kalk, pw, note, updated, id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [...v, uid('b')]);
  await load();
}
export async function deleteSoil(id: string) { await db.run('UPDATE soil SET deleted = 1, updated = ? WHERE id = ?', [now(), id]); await load(); }

/** Begrünung anlegen oder ändern (id = null → neu) */
/**
 * Zwischenfrucht als Vorfrucht (NAPV Anlage 3 Abschnitt III): Leguminosenanteil über 60 %? genutzt (Futter/Ernte)? null = noch offen.
 * Ohne neue Spalte: Einstellung „zfVf“ = { [Begrünungs-ID]: { leg, genutzt } } (gleicht ab; ältere Apps übergehen sie).
 */
export type ZfAngaben = { leg: boolean | null; genutzt: boolean | null };
export const zfAngaben = (coverId: string): ZfAngaben => {
  const a = ((data.settings.zfVf ?? {}) as Record<string, Partial<ZfAngaben>>)[coverId];
  return { leg:a?.leg ?? null, genutzt:a?.genutzt ?? null };
};
export const zfStmts = (coverId: string, a: ZfAngaben): Stmt[] =>
  upsert('setting', { key:'zfVf' }, { value:JSON.stringify({ ...(data.settings.zfVf ?? {}), [coverId]:{ leg:a.leg, genutzt:a.genutzt } }) });

export async function saveCover(c: { id: string | null; fieldId: string; year: number; variant: number | null; sown: string | null; ended: string | null; productId?: string | null; note?: string | null },
  zf?: ZfAngaben) {
  const id = c.id ?? uid('c'), st: Stmt[] = [];
  if (c.id) st.push({ sql:'UPDATE cover SET year = ?, variant = ?, sown = ?, ended = ?, note = ?, updated = ? WHERE id = ?',
    params:[c.year, c.variant, c.sown || null, c.ended || null, c.note ?? null, now(), c.id] });
  else st.push({ sql:'INSERT INTO cover (id, field_id, year, variant, product_id, sown, ended, note, updated) VALUES (?,?,?,?,?,?,?,?,?)',
    params:[id, c.fieldId, c.year, c.variant, c.productId ?? null, c.sown || null, c.ended || null, c.note ?? null, now()] });
  if (zf) st.push(...zfStmts(id, zf));
  await db.batch(st);
  await load();
  return id;
}
export async function deleteCover(id: string) { await db.run('UPDATE cover SET deleted = 1, updated = ? WHERE id = ?', [now(), id]); await load(); }

/** Biodiversitätsfläche (Code DIV) für ein Erntejahr an/aus – sonst kommt der Code mit dem eAMA-Import */
export async function setDiv(fieldId: string, year: number, on: boolean) {
  const f = data.fields.find(x => x.id === fieldId), list = (f?.codes[year] ?? '').split(/[\s,]+/).filter(c => c && c !== 'DIV');
  if (on) list.unshift('DIV');
  await db.run('UPDATE rotation SET codes = ?, updated = ? WHERE field_id = ? AND year = ?', [list.join(' ') || null, now(), fieldId, year]);
  await load();
}
/** Sorte und Saatgut-Kategorie für ein Erntejahr von Hand (Jahre ohne Säen-Arbeit in der App) */
export async function setRotationSeed(fieldId: string, year: number, variety: string | null, cat: string | null) {
  await db.run('UPDATE rotation SET variety = ?, seed_cat = ?, updated = ? WHERE field_id = ? AND year = ?', [variety || null, cat || null, now(), fieldId, year]);
  await load();
}
export async function deleteLot(productId: string, lotId: string) {
  const p = data.products.find(x => x.id === productId), rest = p?.lots.filter(l => l.id !== lotId) ?? [];
  const st = [updateStmt('seed_lot', lotId, { deleted:1 })];
  if (p?.activeLot === lotId) st.push(updateStmt('product', productId, { active_lot:rest.length ? rest[rest.length - 1].id : null }));
  await apply(...st);
}

// ---------- Pflanzenschutzmittel aus dem Register ----------
/** Reg.-Nr. gespeichert → Markierung „kein Pflanzenschutzmittel“ (psmFrei) aufheben. Wird die Nummer später gelöscht,
 *  ist das Mittel wieder ein normales PSM (Ampel fragt neu) – keine stille Rückkehr der alten Markierung (A6.2) */
export async function psmFreiAufheben(id: string) {
  const l = data.settings.psmFrei;
  if (Array.isArray(l) && l.includes(id)) await setSetting('psmFrei', l.filter((x: string) => x !== id));
}
/** Neues Mittel anlegen oder ein vorhandenes mit den Registerdaten auffrischen; gibt die id zurück */
export async function saveFromRegister(r: RegData, id?: string) {
  const s = summary(r);
  const amounts = r.ind.filter(i => i.active).map(i => toUnit(i.rate, i.unit)).filter(x => x != null);
  const unit = amounts.filter(a => a.u === 'kg').length > amounts.length / 2 ? 'kg' : 'l';
  const presets = [...new Set(amounts.filter(a => a.u === unit).map(a => Math.round(a.v * 1000) / 1000))].sort((a, b) => a - b).slice(0, 5);
  const patch = { name:r.name, reg_nr:r.nr, waiting:s.waiting, conditions:s.conditions, reg:r };
  if (id) { await update('product', id, patch); if (r.nr?.trim()) await psmFreiAufheben(id); return id; }
  id = uid('p');
  await insert('product', { id, kind:'psm', unit, price:0, presets, ...patch });
  return id;
}

// ---------- Aufträge und Vorlagen ----------
export const addPlan = (p: { templateId: string; fields: string[]; date: string; note: string; productId?: string | null; rate?: number | null }) =>
  insert('plan', { id:uid('a'), template_id:p.templateId, fields:p.fields, date:p.date, note:p.note, product_id:p.productId ?? null, rate:p.rate ?? null });
export async function deleteTemplate(id: string) {
  await apply(updateStmt('template', id, { deleted:1 }), ...data.plans.filter(a => a.templateId === id).map(a => updateStmt('plan', a.id, { deleted:1 })));
}

// ---------- Schläge importieren ----------
/** Gleicher Name: Grenze und Fläche werden ersetzt. Neue Schläge kommen dazu; ganze Felder, die es auch geteilt gibt, sind ausgeblendet. */
export async function importFields(list: ImportedField[], source: string) {
  markSplit(list);
  const st: Stmt[] = []; let neu = 0, upd = 0;
  for (const x of list) {
    const f = data.fields.find(y => y.name.toLowerCase() === x.name.toLowerCase());
    if (f) { st.push(updateStmt('field', f.id, { geom:x.geom, ha:x.ha })); upd++; }
    else { st.push(insertStmt('field', { id:uid('f'), name:x.name, ha:x.ha, nr:source, geom:x.geom, cur_crop:'NA', hidden:x.split ? 1 : 0 })); neu++; }
  }
  await apply(...st);
  return { neu, upd, split:list.filter(x => x.split).length };
}
