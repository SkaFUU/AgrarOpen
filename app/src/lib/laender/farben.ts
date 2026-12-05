// Anzeige der Gehaltsklassen – gleich für alle Länder (die Grenzen legt das Länderpaket fest)
import type { Stufe } from './types';

export const STUFEN: Record<Stufe, string> = { A:'sehr niedrig', B:'niedrig', C:'ausreichend', D:'hoch', E:'sehr hoch' };
/** knapp = rot/orange, passt = grün, viel = blau */
export const STUFE_FARBE: Record<Stufe, string> = { A:'#d64545', B:'#e8913a', C:'#3fa45b', D:'#4a8fd6', E:'#6c5bd4' };
