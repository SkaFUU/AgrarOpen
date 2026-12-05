// Nachschlagewerk „Auflagen“: Einträge aus dem Länderpaket, Sprung von einem Hinweis („Warum?“) zum passenden Eintrag
import { LAND } from './laender/index';
import { go } from './nav.svelte';
import { isNative, openExternal, openUrlDesktop, isDesktop } from './native';
import type { Auflage } from './laender/types';

export const auflagen = (): Auflage[] => LAND.auflagen ?? [];
export const auflage = (id: string) => auflagen().find(a => a.id === id);
/** ⓘ „Warum?“: Einrichten → Auflagen und Links, beim Eintrag `id` */
export const warum = (id: string) => go('setup', 'auflagen:' + id);
/** Link außerhalb der App öffnen: Handy-App und Desktop-Programm über das System, im Browser als neuer Tab (normaler Link).
 *  App.svelte fängt damit alle Links mit target="_blank" ab. */
export function extern(url: string, e?: Event) {
  if (!/^https:\/\//.test(url)) return;
  if (isNative) { e?.preventDefault(); openExternal(url); }
  else if (isDesktop) { e?.preventDefault(); openUrlDesktop(url).catch(() => {}); }
}
