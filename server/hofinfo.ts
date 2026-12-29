// Kleine Bausteine des Hof-Servers, die ohne laufenden Server testbar sind (app/src/lib/hofinfo.test.ts)
import type { DatabaseSync } from 'node:sqlite';

/**
 * Angaben zum Hof in /api/info (O3). Fremde Geräte (nicht verbunden, kein Hof-Code) erfahren weder Hofnamen noch Anzahlen –
 * nur ob schon ein Betrieb da ist. fields/measures dann 1/0: Apps bis 0.1.31 kennen „daten“ nicht und schicken so nie eigene
 * Daten auf einen vollen Server. name:'' statt fehlend: ältere Apps speichern sonst den Text „undefined“ als Hofnamen.
 */
export function hofAngaben(voll: boolean, name: string, fields: number, measures: number) {
  const daten = fields > 0 || measures > 0 || !!name;
  return voll ? { name, fields, measures, daten } : { name:'', fields:daten ? 1 : 0, measures:daten ? 1 : 0, daten, verdeckt:true };
}

/**
 * Transaktion zum Schreiben. IMMEDIATE: holt die Schreibsperre gleich am Anfang – nur dann wartet SQLite (busy_timeout),
 * wenn ein anderer Prozess gerade schreibt. Mit einfachem BEGIN käme beim ersten Schreiben sofort „database is locked“.
 */
export const schreibTx = (db: DatabaseSync) => <T>(f: () => T): T => {
  db.exec('BEGIN IMMEDIATE');
  try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
};
