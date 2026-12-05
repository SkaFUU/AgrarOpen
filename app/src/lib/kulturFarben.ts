// Neue Standard-Farben der Kulturen (A13) in bestehenden Betrieben – keine neue Stufe.
// Nur Katalog-Kulturen, deren Farbe noch genau die alte Standard-Farbe ist – selbst gewählte Farben und eigene Kulturen bleiben.
//
// A13-M1: JEDES Gerät (auch Mitarbeiter, auch der Browser) stellt selbst um – ohne neuen Zeitstempel und ohne Merkliste
// (applying + 2 wie Stufe 16, db/schema.ts). Darum:
// - eine echte Wahl (neueres `updated`) gewinnt immer, egal welches Gerät wann aktualisiert wird und abgleicht –
//   die Umstellung wird nie geschickt und ist nie „neuer“;
// - Mitarbeiter-Geräte brauchen dafür keinen Abgleich (der Hof-Server nimmt Kultur-Änderungen von ihnen ohnehin nicht an);
// - kommt beim Abgleich wieder eine alte Standard-Farbe herein (z. B. von einer älteren App), stellt der nächste Lauf sie um.
// Verworfen: „alte Zeit + 1 ms“ – dann gewinnt die Umstellung am Server gegen jede Änderung derselben Zeile mit älterem
// Stand dazwischen nur zufällig richtig, und Mitarbeiter hängen am Betriebsführer.
import type { Stmt } from './db/worker';
import { CROPS, ALTE_FARBEN } from './laender/at';
import { farbeOk } from './core/farbe';

export type KulturFarbe = { id: string; color: string; own: boolean };

/** Welche Kulturen bekommen die neue Standard-Farbe? */
export function farbUmstellung(crops: KulturFarbe[]): { id: string; von: string; nach: string }[] {
  return crops.filter(c => !c.own && CROPS[c.id] && ALTE_FARBEN[c.id] && String(c.color).toLowerCase() === ALTE_FARBEN[c.id] && CROPS[c.id].color !== ALTE_FARBEN[c.id])
    .map(c => ({ id:c.id, von:ALTE_FARBEN[c.id], nach:CROPS[c.id].color }));
}
/** Standard-Farbe einer Katalog-Kultur (eigene Kulturen: keine) */
export const standardFarbe = (id: string, own: boolean): string | null => own ? null : CROPS[id]?.color ?? null;
/** „Farbe auf der Karte“ unter Vorgaben je Kultur: Änderung für update('crop', …) oder null (ungültig/unverändert) */
export function farbAenderung(alt: string | null | undefined, neu: string): { color: string } | null {
  const f = farbeOk(neu);
  return f && f !== String(alt ?? '').toLowerCase() ? { color:f } : null;
}
/** Befehle dazu (in einer Transaktion: db.batch): ohne Merkliste, `updated` bleibt. Die Bedingung steht auch im SQL. */
export const farbUmstellungStmts = (u: { id: string; von: string; nach: string }[]): Stmt[] => [
  { sql:'UPDATE sync_flag SET applying = applying + 2' },
  ...u.map(x => ({ sql:'UPDATE crop SET color = ? WHERE id = ? AND own = 0 AND lower(color) = ?', params:[x.nach, x.id, x.von] })),
  { sql:'UPDATE sync_flag SET applying = applying - 2' },
];
