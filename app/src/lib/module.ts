// Module (A6): Bio, Tiere, Pacht, Wetter, Satellit (A11) je Betrieb ein- oder ausschalten.
// Spritpreise gab es bis 0.1.28 als Modul; seit 0.1.29 gestrichen, kein Ersatz geplant. Ein „sprit“ in settings.module (alte Datenbank, altes Gerät)
// wird nicht gelesen und bleibt beim Umschalten anderer Module unverändert stehen (ein altes Gerät liest es weiter).
// Gespeichert als Einstellung „module“ (Tabelle setting, wird abgeglichen → gilt auf allen Geräten des Betriebs), keine Schema-Stufe.
// Ohne Eintrag gilt der Standard aus den vorhandenen Daten: Nach dem Update verschwindet nichts, was Daten hat.
// Ausschalten blendet nur aus (Menüs, Einrichten-Reiter, Kacheln, Hinweise, Berichte) und löscht nichts.
// Pflicht bleibt im Kern: NAPV-Bilanz inkl. Wirtschaftsdünger-Übernahme, 170 kg, Pflanzenschutz.
import { data } from './data.svelte';
import { satModulAn } from './core/satellit';

export const MODULE = ['bio', 'tiere', 'pacht', 'wetter', 'satellit'] as const;
export type Modul = (typeof MODULE)[number];
export type ModulStand = Record<Modul, boolean>;

/** Name und ein Satz, was dazukommt (Einrichten → Betrieb → Module) */
export const MODUL_TEXT: Record<Modul, { name: string; icon: string; text: string }> = {
  bio:{ name:'Bio', icon:'seed', text:'Wirtschaftsweise je Schlag, Umstellung, Bio-Prüfungen beim Eintragen und Bio-Angaben bei Mitteln und Saatgut.' },
  tiere:{ name:'Tiere', icon:'cow', text:'Tierbestand, Wirtschaftsdünger-Anfall, Lager und Abgabe. Übernahme von Wirtschaftsdünger geht auch ohne.' },
  pacht:{ name:'Pacht', icon:'contract', text:'Pachtverträge, Pachtzins und Erinnerung, wenn ein Vertrag ausläuft (nur Betriebsführer).' },
  wetter:{ name:'Wetter', icon:'radar', text:'Wetter und Spritz-Ampel auf „Heute“, 9-Tage-Vorschau und Regenradar.' },
  satellit:{ name:'Satellit', icon:'sat', text:'Der Hof-Server holt einmal am Tag wolkenfreie Satellitenbilder (Sentinel-2) deiner Schläge. Die Karte zeigt, wo der Bestand im Vergleich zu Schlägen derselben Kultur schwächer oder stärker steht.' },
};

/** Neuer Betrieb (leer beginnen): reiner Ackerbau, alle Module aus */
export const MODULE_NEU: ModulStand = { bio:false, tiere:false, pacht:false, wetter:false, satellit:false };

type Daten = Pick<typeof data, 'settings' | 'fields' | 'tiere' | 'wdLager' | 'wdAbgabe' | 'pacht'>;

/** Standard ohne Eintrag: aus den vorhandenen Daten (bestehende Betriebe nach dem Update) */
export function modulStandard(name: Modul, d: Daten = data): boolean {
  switch (name) {
    // Tiere: früherer Schalter „Tierhaltung am Betrieb“ oder Bestand/Lager/Abgabe eingetragen
    case 'tiere': return d.settings.tierhaltung === true || d.tiere.length > 0 || d.wdLager.length > 0 || d.wdAbgabe.length > 0;
    // Bio: irgendein Schlag mit Wirtschaftsweise ≠ konventionell
    case 'bio': return d.fields.some(f => f.ww.some(e => e.art !== 'konv'));
    // Pacht: Verträge (nur am Betriebsführer-Gerät) oder „Pacht bis“ an einem Schlag (alle Geräte)
    case 'pacht': return d.pacht.length > 0 || d.fields.some(f => !!f.pachtBis);
    // Wetter war bisher immer da
    case 'wetter': return true;
    // Satellit: neu, fragt fremde Dienste – immer erst auf Wunsch (auch Musterhof)
    case 'satellit': return false;
  }
}

/** Ist das Modul eingeschaltet? Eintrag in settings.module, sonst Standard aus den Daten */
export function modul(name: Modul, d: Daten = data): boolean {
  if (name === 'satellit') return satModulAn(d.settings.module);                          // gleiche Regel wie am Hof-Server
  const m = d.settings.module;
  return m && typeof m === 'object' && typeof m[name] === 'boolean' ? m[name] : modulStandard(name, d);
}

/** Stand aller Module (für die Schalter) */
export const modulStand = (d: Daten = data): ModulStand => Object.fromEntries(MODULE.map(n => [n, modul(n, d)])) as ModulStand;

/** Neuer Wert für settings.module nach dem Umschalten eines Moduls (andere Einträge bleiben, fehlende gelten weiter aus den Daten) */
export function modulGesetzt(name: Modul, an: boolean, d: Daten = data): Partial<ModulStand> {
  const m = d.settings.module && typeof d.settings.module === 'object' ? d.settings.module : {};
  return { ...m, [name]:an };
}
