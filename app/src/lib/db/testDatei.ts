// Nur für Tests: eine Datenbank-DATEI auf den neuesten Stand bringen – je Stufe eine Transaktion wie am Hof-Server
// (server/main.ts). Ohne Transaktion schreibt SQLite jede der ~200 Anweisungen einzeln auf die Platte;
// das dauerte ohne Last ~0,8 s und unter Last mehr als 5 s (wackliger Test in A14).
// Bewusst ohne WAL: Tests lesen die Bytes der Datei selbst (Sicherung nach dem Löschen).
import type { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './schema';

export function migriereDatei(db: DatabaseSync, stufen = MIGRATIONS.length) {
  for (let v = 0; v < stufen; v++) {
    db.exec('BEGIN'); db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT');
  }
}
