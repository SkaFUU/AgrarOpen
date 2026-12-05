// Abgleich mit dem Hof-Server – der Teil, den App und Server gemeinsam verwenden.
// Regel: Jede Zeile hat `updated` (UTC-Zeitpunkt der letzten Änderung). Bei zwei Fassungen gilt die jüngere.
// Gelöscht wird nie wirklich, nur `deleted = 1` – so kommt auch das Löschen auf allen Geräten an.
// Hier nur reines TypeScript ohne Browser- oder Node-Zeug, damit beide Seiten es laden können.
import { werteSql } from '../core/werte.ts';

/** Abgeglichene Tabellen und ihr Schlüssel. measure_field reist als Teil der Arbeit (`_fields`) mit. */
export const SYNC: Record<string, string[]> = {
  setting:['key'], crop:['id'], field:['id'], rotation:['field_id', 'year'], machine:['id'], tool:['id'], product:['id'],
  seed_lot:['id'], template:['id'], plan:['id'], measure:['id'], photo:['id'],
  fuel_price:['st', 'fuel', 't'],   // ab Stufe 6
  cover:['id'],                     // ab Stufe 9: Begrünungen
  soil:['id'],                      // ab Stufe 10: Bodenproben
  ww:['field_id', 'year'],          // ab Stufe 12: Wirtschaftsweise je Schlag (Bio)
  zukauf:['id'],                    // ab Stufe 13: Zukauf von Betriebsmitteln
  tier_bestand:['id'], wd_lager:['id'], wd_abgabe:['id'],  // ab Stufe 14: Tierhaltung
  beleg_datei:['id'],                                      // ab Stufe 18: Belege als Foto/PDF
  pacht:['id'], pacht_feld:['pacht_id', 'field_id'], pacht_zahlung:['pacht_id', 'jahr'],  // ab Stufe 18: Pacht (nur Betriebsführer)
  sat_feld:['id']                   // ab Stufe 20: Satellit – Auswertung je Schlag und Aufnahme (schreibt nur der Hof-Server)
};
/**
 * Tabellen, die erst ab einer Stufe existieren: an einen älteren Hof-Server NICHT schicken – er würde sie still verwerfen
 * (main.ts: unbekannte Tabelle) und das Gerät hakte sie trotzdem ab. Sie bleiben in der Merkliste, bis der Server aktualisiert ist.
 */
export const TABLE_STAGE: Record<string, number> = { beleg_datei:18, pacht:18, pacht_feld:18, pacht_zahlung:18, sat_feld:20 };
/** Nur für Betriebsführer: der Hof-Server schickt sie keinem anderen Gerät und nimmt sie von keinem anderen an */
export const NUR_CHEF = ['pacht', 'pacht_feld', 'pacht_zahlung'];
/**
 * Schreibt nur der Hof-Server (Satellit): Geräte haben dafür keine Merkliste (keine Trigger), schicken sie nie
 * (auch nicht beim vollständigen Nachholen, markAllSql) und der Hof-Server nimmt sie von keinem Gerät an (users.ts allowRow).
 * Ältere Apps kennen die Tabelle nicht und übergehen sie beim Holen (applyRow: unbekannte Tabelle → nichts).
 */
export const NUR_SERVER = ['sat_feld'];
/** Einstellungen, die nur der Hof-Server schreibt (Stand des Satelliten-Abrufs) */
export const NUR_SERVER_SETTING = ['satStand'];
/**
 * Größte PDF-Datei eines Belegs (Bytes). Ein Paket beim Abgleich ist etwa 4 MB (CHUNK); Base64 macht Dateien um ein Drittel
 * größer – 3 MB passen so in ein Paket und halten Sicherung und Handy-Speicher klein. Ein gescannter Lieferschein hat meist unter 1 MB.
 */
export const BELEG_PDF_MAX = 3 * 1024 * 1024;
const STAGE5 = ['setting', 'crop', 'field', 'rotation', 'machine', 'tool', 'product', 'seed_lot', 'template', 'plan', 'measure', 'photo'];
const NUM_KEYS = new Set(['year', 'st', 'jahr']);
export type Row = Record<string, unknown>;
export type Q = (sql: string, params?: unknown[]) => Row[];

export const pkOf = (tbl: string, row: Row) => SYNC[tbl].map(k => String(row[k])).join('|');
export const pkWhere = (tbl: string) => SYNC[tbl].map(k => `${k} = ?`).join(' AND ');
export const pkParams = (tbl: string, pk: string) => { const p = pk.split('|'); return SYNC[tbl].map((k, i) => NUM_KEYS.has(k) ? Number(p[i]) : p[i]); };
/** SQL-Ausdruck für den Schlüssel einer Zeile, z. B. in Triggern: NEW.field_id || '|' || NEW.year */
export const pkExpr = (tbl: string, pre = '') => SYNC[tbl].map(k => pre + k).join(` || '|' || `);

const TS = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`, OFF = `(SELECT applying FROM sync_flag) = 0`;
/** Trigger einer abgeglichenen Tabelle: Zeitstempel setzen und in die Merkliste eintragen */
export function syncTriggers(t: string) {
  const where = SYNC[t].map(k => `${k} = NEW.${k}`).join(' AND ');
  return `
  CREATE TRIGGER ${t}_sync_i AFTER INSERT ON ${t} WHEN ${OFF} BEGIN
    UPDATE ${t} SET updated = ${TS} WHERE ${where} AND NEW.updated IS NULL;
    INSERT OR IGNORE INTO sync_out VALUES ('${t}', ${pkExpr(t, 'NEW.')}); END;
  CREATE TRIGGER ${t}_sync_u AFTER UPDATE ON ${t} WHEN ${OFF} BEGIN
    UPDATE ${t} SET updated = ${TS} WHERE ${where} AND NEW.updated IS OLD.updated;
    INSERT OR IGNORE INTO sync_out VALUES ('${t}', ${pkExpr(t, 'NEW.')}); END;`;
}

/** Stufe der Datenbank für den Abgleich: Merkliste geänderter Zeilen, Zeitstempel automatisch, Zustand */
export function syncMigration() {
  const off = OFF;
  let s = `
  ALTER TABLE setting ADD COLUMN updated TEXT;
  CREATE TABLE sync_out (tbl TEXT NOT NULL, pk TEXT NOT NULL, PRIMARY KEY (tbl, pk));   -- noch zu schicken
  CREATE TABLE sync_flag (applying INTEGER NOT NULL);                                  -- 1 = Daten vom Server werden eingespielt
  INSERT INTO sync_flag VALUES (0);
  CREATE TABLE sync_state (k TEXT PRIMARY KEY, v TEXT);                                 -- Server, Code, Stand – nur auf diesem Gerät
  CREATE TRIGGER measure_field_sync AFTER INSERT ON measure_field WHEN ${off} BEGIN
    INSERT OR IGNORE INTO sync_out VALUES ('measure', NEW.measure_id); END;
  `;
  for (const t of STAGE5) s += syncTriggers(t);   // feste Liste: diese Stufe darf sich nie ändern
  return s;
}

/** Alle Zeilen als „zu schicken“ vormerken (erster Abgleich mit einem leeren Server) */
export const markAllSql = () => Object.keys(SYNC).filter(t => !NUR_SERVER.includes(t))
  .map(t => `INSERT OR IGNORE INTO sync_out SELECT '${t}', ${pkExpr(t)} FROM ${t}${t === 'setting' ? ` WHERE key NOT IN (${NUR_SERVER_SETTING.map(k => `'${k}'`).join(', ')})` : ''};`).join('\n');

/** Spalten je Tabelle, gemerkt je Datenbank (q) */
const cols = new WeakMap<Q, Map<string, Set<string>>>();
function columns(q: Q, tbl: string) {
  let m = cols.get(q); if (!m) cols.set(q, m = new Map());
  if (!m.has(tbl)) m.set(tbl, new Set(q(`PRAGMA table_info(${tbl})`).map(c => String(c.name))));
  return m.get(tbl)!;
}

/** Eine Zeile lesen, wie sie verschickt wird (Arbeit mit ihren Schlägen) */
export function readRow(q: Q, tbl: string, pk: string): Row | null {
  if (!SYNC[tbl]) return null;
  const r = q(`SELECT * FROM ${tbl} WHERE ${pkWhere(tbl)}`, pkParams(tbl, pk))[0];
  if (!r) return null;
  if (tbl === 'measure') r._fields = q('SELECT field_id, crop_id, ha FROM measure_field WHERE measure_id = ?', [r.id]);
  return r;
}

/**
 * Nachholen nach einer neuen Stufe: erst, wenn der Hof-Server mindestens die Stufe dieses Geräts hat.
 * Ist er älter, bleibt es vorgemerkt („merken“) – auch über einen Neustart, egal ob Gerät oder Server zuerst aktualisiert wird.
 */
export function nachholen(offen: boolean, serverStufe: number, appStufe: number): 'jetzt' | 'merken' | 'nichts' {
  if (serverStufe < appStufe) return 'merken';
  return offen ? 'jetzt' : 'nichts';
}
/**
 * Stufe des Hof-Servers (/api/info) neu fragen? Einmal je Start – und solange er älter ist als dieses Gerät bei jedem Abgleich,
 * damit ein Server-Update ohne Neustart der App erkannt wird (Nachholen, Bio/Zukauf/Tiere freigeben).
 */
export const stufeFragen = (gefragt: boolean, serverStufe: number, appStufe: number) => !gefragt || serverStufe < appStufe;

/**
 * Fassung des Hof-Servers übernehmen (abgelehnt oder vom Server ergänzt, „back“): Spalten, die der Server nicht mitschickt, bleiben
 * wie auf dem Gerät. Ein älterer Hof-Server kennt neue Spalten nicht (z. B. Wiegeschein, gespeicherte Werte, Ertragslage) – sonst
 * gingen sie auf dem neueren Gerät verloren, sobald der Server eine Zeile ergänzt (z. B. „eingetragen von“).
 */
export function serverFassung(cur: Row | null, row: Row): Row {
  if (!cur) return row;
  const out: Row = { ...row };
  for (const k of Object.keys(cur)) if (k !== '_fields' && !(k in row)) out[k] = cur[k];
  return out;
}

/**
 * Arbeit von einer älteren App (bis Stufe 15: schickt keine gespeicherten Werte `werte`): Diese Apps schreiben beim Ändern einer
 * Arbeit alle Schläge neu – mit der Kultur von heute („Kultur jetzt“/Fruchtfolge) und der Fläche von heute, auch wenn nur die Notiz
 * geändert wurde. Eine Wahl der Kultur gibt es dort nicht, also ist das nie gewollt. Für Schläge, die die Arbeit schon hatte,
 * bleiben Kultur und Fläche vom Tag der Arbeit (Hof-Server, vor applyRow). Neue Schläge kommen wie geschickt.
 */
export function alteAppSchlaegeBehalten(q: Q, tbl: string, row: Row): Row {
  if (tbl !== 'measure' || 'werte' in row || !Array.isArray(row._fields) || !columns(q, 'measure').has('werte')) return row;
  const alt = new Map(q('SELECT field_id, crop_id, ha FROM measure_field WHERE measure_id = ?', [row.id]).map(f => [String(f.field_id), f]));
  if (!alt.size) return row;
  return { ...row, _fields:(row._fields as Row[]).map(f => { const a = alt.get(String(f.field_id)); return a ? { ...f, crop_id:a.crop_id, ha:a.ha } : f; }) };
}

/**
 * Eine Zeile übernehmen, wenn sie jünger ist als die vorhandene. true = übernommen.
 * gleich: bei gleichem Zeitstempel ergänzen – nur Spalten, die hier leer sind (Nachholen nach einer neuen Stufe: eine alte
 * Fassung hat neue Spalten übergangen; wer sie bewusst setzt, ändert den Zeitstempel). In beide Richtungen sicher.
 */
export function applyRow(q: Q, tbl: string, row: Row, gleich = false): boolean {
  if (!SYNC[tbl] || SYNC[tbl].some(k => row[k] == null)) return false;
  const pk = pkOf(tbl, row), have = columns(q, tbl);
  if (!have.size) return false;   // Tabelle gibt es in dieser Datenbank (noch) nicht
  const cur = q(`SELECT * FROM ${tbl} WHERE ${pkWhere(tbl)}`, pkParams(tbl, pk))[0];
  if (gleich && cur && cur.updated && row.updated && String(cur.updated) === String(row.updated)) {
    const fill = Object.keys(row).filter(k => have.has(k) && cur[k] == null && row[k] != null);
    if (!fill.length) return false;
    q(`UPDATE ${tbl} SET ${fill.map(k => `${k} = ?`).join(', ')} WHERE ${pkWhere(tbl)}`, [...fill.map(k => row[k]), ...pkParams(tbl, pk)]);
    return true;
  }
  if (cur && cur.updated && (!row.updated || String(cur.updated) >= String(row.updated))) return false;
  const c = Object.keys(row).filter(k => have.has(k));   // nur Spalten, die es hier gibt (neuere Fassung schickt evtl. mehr)
  q(`INSERT INTO ${tbl} (${c.join(', ')}) VALUES (${c.map(() => '?').join(', ')})
     ON CONFLICT (${SYNC[tbl].join(', ')}) DO UPDATE SET ${c.map(k => `${k} = excluded.${k}`).join(', ')}`, c.map(k => row[k] ?? null));
  if (tbl === 'measure' && Array.isArray(row._fields)) {
    q('DELETE FROM measure_field WHERE measure_id = ?', [row.id]);
    for (const f of row._fields as Row[]) q('INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES (?, ?, ?, ?)', [row.id, f.field_id, f.crop_id ?? null, f.ha ?? 0]);
  }
  // Arbeit einer älteren App (ohne gespeicherte Werte, oder Mittel/Gerät dort geändert): hier einfrieren (core/werte.ts, ab Stufe 16)
  if (tbl === 'measure' && have.has('werte')) q(werteSql('id = ?'), [row.id]);
  return true;
}

export type Taken = { rows: { tbl: string; row: Row }[]; sent: { tbl: string; pk: string; updated: unknown }[]; more: boolean };
/**
 * Geänderte Zeilen zum Schicken holen, höchstens etwa `limit` Bytes.
 * serverStufe: Tabellen neuerer Stufen bleiben vorgemerkt (TABLE_STAGE). Anhänge (beleg_datei) zuletzt: der Hof-Server prüft
 * einen Anhang gegen seinen Eintrag – der muss vorher ankommen (auch über mehrere Pakete).
 */
export function takeRows(q: Q, limit: number, serverStufe = Infinity): Taken {
  const out: Taken = { rows:[], sent:[], more:false };
  let size = 0;
  for (const o of q("SELECT tbl, pk FROM sync_out ORDER BY tbl = 'beleg_datei'") as { tbl: string; pk: string }[]) {
    if ((TABLE_STAGE[o.tbl] ?? 0) > serverStufe) continue;
    const row = readRow(q, o.tbl, o.pk);
    if (!row) { q('DELETE FROM sync_out WHERE tbl = ? AND pk = ?', [o.tbl, o.pk]); continue; }
    const s = rowSize(row);
    if (out.rows.length && size + s > limit) { out.more = true; break; }
    out.rows.push({ tbl:o.tbl, row }); out.sent.push({ tbl:o.tbl, pk:o.pk, updated:row.updated }); size += s;
  }
  return out;
}

/**
 * Gerät ist (nicht mehr) Betriebsführer: Pacht-Zeilen hier löschen – ohne Merkliste (DELETE löst keinen Abgleich aus),
 * auch Vorgemerktes. Danach enthält auch die Sicherung dieses Geräts keine Pacht.
 */
/** Anzahl Pacht-Zeilen am Gerät (Spalte n) – 0 = nichts zu löschen */
export const nurChefZahlSql = () => 'SELECT ' + NUR_CHEF.map(t => `(SELECT count(*) FROM ${t})`).join(' + ') + ' AS n';
export const nurChefWegSql = () => 'PRAGMA secure_delete = 1;\n' + NUR_CHEF.map(t => `DELETE FROM ${t};`).join('\n')
  + `\nDELETE FROM sync_out WHERE tbl IN (${NUR_CHEF.map(t => `'${t}'`).join(', ')});\nPRAGMA secure_delete = 0;`;
/** danach (außerhalb einer Transaktion): Datei neu schreiben – sonst stünden gelöschte Texte noch im freien Speicher der Sicherung */
export const NUR_CHEF_VACUUM = 'VACUUM';

// Fotos sind Binärdaten – im JSON als Base64 ({ $b: "…" })
function b64(u: Uint8Array) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
export const encodeRow = (r: Row): Row => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Uint8Array ? { $b:b64(v) } : v]));
export const decodeRow = (r: Row): Row => Object.fromEntries(Object.entries(r).map(([k, v]) =>
  [k, v && typeof v === 'object' && !Array.isArray(v) && typeof (v as any).$b === 'string' ? unb64((v as any).$b) : v]));
/** ungefähre Größe einer Zeile in Bytes (für Pakete von wenigen MB) */
export const rowSize = (r: Row) => Object.values(r).reduce<number>((s, v) =>
  s + (v instanceof Uint8Array ? v.length * 1.34 : v && typeof v === 'object' ? JSON.stringify(v).length : String(v ?? '').length), 50);
export const CHUNK = 4_000_000;
