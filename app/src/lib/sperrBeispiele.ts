// Beispiele im Hinweis „Hof-Server ist älter“: nur Funktionen, die bei der Stufe dieses Hof-Servers wirklich gesperrt sind
import { sync } from './sync/sync.svelte';
import { ERTRAGSLAGE_SCHEMA } from './logic';
import { WERTE_SCHEMA } from './core/werte';
import { BELEG_SCHEMA } from './belege';
import { PACHT_SCHEMA } from './pacht';
import { PLAN_ID_SCHEMA } from './core/feldmodus';
import { SAT_STUFE } from './satellit.svelte';

/** Funktion → Mindest-Stufe des Hof-Servers, neueste zuerst (Planung 2026-12-03) */
export const SPERR_BEISPIELE: { name: string; stufe: number }[] = [
  { name:'Satellit', stufe:SAT_STUFE },
  { name:'Feld-Modus mit Schlägen einzeln', stufe:PLAN_ID_SCHEMA },
  { name:'Belege und Pacht', stufe:Math.max(BELEG_SCHEMA, PACHT_SCHEMA) },
  { name:'Korrektur alter Einträge', stufe:WERTE_SCHEMA },
  { name:'Ertragslage hoch 3 und Wiegeschein', stufe:ERTRAGSLAGE_SCHEMA },
];

/** Bis zu 3 der neuesten Funktionen über der Stufe des Hof-Servers; Stufe unbekannt (oder nichts darüber) → '' = kein Beispiel */
export function sperrBeispiele(schema = sync.schema): string {
  if (schema < 0) return '';
  return SPERR_BEISPIELE.filter(b => b.stufe > schema).slice(0, 3).map(b => b.name).join(', ');
}
/** Klammer für den Hinweis samt führendem Leerzeichen („ (z. B. Satellit)“) oder '' – das Leerzeichen hier, weil Svelte es am Anfang eines {#if} abschneidet */
export function sperrKlammer(schema = sync.schema): string {
  const b = sperrBeispiele(schema);
  return b ? ` (z. B. ${b})` : '';
}
