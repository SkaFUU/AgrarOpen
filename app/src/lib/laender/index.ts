// Gewähltes Länderpaket. Bisher gibt es nur Österreich; ein weiteres Land kommt als eigener Ordner (z. B. laender/de/)
// mit einem Objekt vom Typ Land dazu und wird hier eingetragen. Gewählt wird später über die Einstellung farm.country.
import type { Land } from './types';
import { AT } from './at/index';   // Ordner at/ (at.ts daneben hält Kulturen und Vorgabewerte)

export const LAENDER: Record<string, Land> = { AT };
/** Regeln des Landes, in dem der Betrieb liegt */
export const LAND: Land = AT;
export type { Land } from './types';
