// Abgleich am Hof-Server: geschickte Zeilen übernehmen (push) und Änderungen anderer Geräte ausliefern (pull).
// Eigene Datei, damit es ohne laufenden Server getestet werden kann (app/src/lib/sync/abgleich.test.ts).
import { applyRow, readRow, encodeRow, decodeRow, rowSize, pkOf, CHUNK, SYNC, NUR_CHEF, alteAppSchlaegeBehalten, type Q, type Row } from '../app/src/lib/sync/core.ts';
import { allowRow, type Device, type Role } from './users.ts';

const SYNC_TABLES = new Set(Object.keys(SYNC));
const CHEF_ONLY = new Set(NUR_CHEF);

/** Änderungsprotokoll des Servers: je Zeile die letzte Änderung (rev) und welches Gerät sie geschickt hat */
export function initLog(q: Q) {
  q('CREATE TABLE IF NOT EXISTS srv_log (rev INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, dev TEXT, UNIQUE (tbl, pk))');
}
export function logRow(q: Q, tbl: string, pk: string, dev: string) {
  q('DELETE FROM srv_log WHERE tbl = ? AND pk = ?', [tbl, pk]);
  q('INSERT INTO srv_log (tbl, pk, dev) VALUES (?, ?, ?)', [tbl, pk, dev]);
}

/**
 * Hat allowRow die Zeile verändert? Dateien (Uint8Array, z. B. ein 3-MB-PDF) nicht als JSON vergleichen – JSON.stringify
 * macht daraus ein Objekt mit einem Schlüssel je Byte (über 1 s und viel Speicher je Beleg). allowRow ändert Dateien nie,
 * sie müssen dasselbe Objekt sein; alles andere wie bisher über JSON.
 */
const ohneDatei = (_k: string, v: unknown) => v instanceof Uint8Array ? `[Datei ${v.length} B]` : v;
export const gleich = (a: Row, b: Row) => a === b || (JSON.stringify(a, ohneDatei) === JSON.stringify(b, ohneDatei)
  && Object.keys(a).every(k => !(a[k] instanceof Uint8Array) || a[k] === b[k]));

/**
 * Geschickte Zeilen übernehmen – nur, was die Rolle des Geräts darf (in einer Transaktion aufrufen).
 * back = abgelehnte Zeilen in der Fassung des Servers (gone = gibt es am Server nicht): das Gerät setzt sie damit zurück.
 * Hat der Server eine Zeile verändert (gekürzt, „eingetragen von“), bekommt sie auch das schickende Gerät wieder (dev = 'srv').
 * alle: Nachholen nach einer neuen Stufe – bei gleichem Zeitstempel leere Spalten ergänzen (siehe applyRow).
 * Aufträge (plan) nach den Arbeiten, Anhänge (beleg_datei) zuletzt: sie werden gegen Zeilen geprüft, die im selben Paket kommen können.
 */
export function pushRows(q: Q, dev: string, me: Device, rows: { tbl: string; row: Row }[], alle = false) {
  let n = 0;
  const back: { tbl: string; pk: string; row?: Row }[] = [];
  // Aufträge nach den Arbeiten: ob ein Mitarbeiter einen Auftrag schließen/zurückholen darf, hängt an den Arbeiten mit plan_id im selben Paket
  const spaet = (t: string) => t === 'plan' ? 1 : t === 'beleg_datei' ? 2 : 0;
  const order = [...rows].sort((a, b) => spaet(a.tbl) - spaet(b.tbl));   // stabil: sonst Reihenfolge wie geschickt
  for (const x of order) {
    if (!SYNC_TABLES.has(x.tbl)) continue;
    const sent = decodeRow(x.row);
    const pk = pkOf(x.tbl, sent), row0 = allowRow(q, me, x.tbl, sent);
    // ältere App: Kultur und Fläche der Schläge einer geänderten Arbeit nicht mit „heute“ überschreiben (sync/core.ts)
    const row = row0 ? alteAppSchlaegeBehalten(q, x.tbl, row0) : row0;
    if (!row) {
      // abgelehnt: Fassung des Servers zurück – Pacht aber nie an ein Gerät, das sie nicht sehen darf (es löscht seine Zeile dann nur)
      const cur = me.role === 'chef' || !CHEF_ONLY.has(x.tbl) ? readRow(q, x.tbl, pk) : null;
      back.push(cur ? { tbl:x.tbl, pk, row:encodeRow({ ...cur }) } : { tbl:x.tbl, pk });
      continue;
    }
    const changed = !gleich(row, sent);
    if (!applyRow(q, x.tbl, row, alle)) continue;
    logRow(q, x.tbl, pk, changed ? 'srv' : dev);
    if (changed) back.push({ tbl:x.tbl, pk, row:encodeRow({ ...readRow(q, x.tbl, pk)! }) });
    n++;
  }
  return { accepted:n, back };
}

/**
 * Änderungen seit `since` ausliefern.
 * alle: auch eigene Änderungen zurückschicken (Nachholen nach einem App-Update – die alte Fassung hat neue Spalten nicht gekannt).
 * role: Pacht (NUR_CHEF) nur an Betriebsführer – andere Geräte bekommen die Zeilen gar nicht (auch nicht in ihre Sicherung).
 * nur: nur diese Tabellen, auch eigene Änderungen (ein Gerät ist gerade Betriebsführer geworden und holt die Pacht nach).
 */
export function pullRows(q: Q, dev: string, since: number, alle = false, role: Role = 'chef', nur?: string[]) {
  const out: { tbl: string; row: Row }[] = [];
  let rev = since, size = 0, more = false;
  const nurSet = nur?.length ? new Set(nur) : null;
  for (const l of q('SELECT rev, tbl, pk, dev FROM srv_log WHERE rev > ? ORDER BY rev', [since]) as { rev: number; tbl: string; pk: string; dev: string }[]) {
    const darf = role === 'chef' || !CHEF_ONLY.has(l.tbl);
    if (darf && (nurSet ? nurSet.has(l.tbl) : alle || l.dev !== dev)) {   // eigene Änderungen bekommt ein Gerät sonst nicht zurück
      const row = readRow(q, l.tbl, l.pk);
      if (row) {
        const s = rowSize(row);
        if (out.length && size + s > CHUNK) { more = true; break; }
        out.push({ tbl:l.tbl, row:encodeRow({ ...row }) }); size += s;
      }
    }
    rev = l.rev;
  }
  return { rows:out, rev, more };
}
