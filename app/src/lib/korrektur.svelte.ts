// Stammdaten ändern (N-Gehalt, n_eff/Art, Preis eines Mittels; Kostensatz eines Geräts oder Traktors): gilt ab jetzt.
// Alte Arbeiten haben ihre Werte eingefroren (Stufe 16, core/werte.ts) und ändern sich nicht – außer der Betriebsführer korrigiert
// ausdrücklich einen Fehler (Tippfehler, Laborwert nachgereicht): Dialog „Gilt ab heute. Waren frühere Einträge falsch?“ mit Liste.
import { data, Pr, G, M, load, type Measure } from './data.svelte';
import { db } from './db/client';
import { update } from './actions';
import { LAND } from './laender/index';
import { abgegeben } from './core/napvbilanz';
import { can } from './sync/sync.svelte';
import { say, toast } from './nav.svelte';

export type KArt = 'p' | 'g' | 'm';
const TAB = { p:'product', g:'tool', m:'machine' } as const;
type Stand = Record<string, number | null>;
export type KFeld = { k: string; alt: number | null; neu: number | null };

/** Werte, die eine Arbeit einfriert, aus den Stammdaten von jetzt */
function stand(art: KArt, id: string): Stand | null {
  if (art === 'p') { const p = Pr(id); return p ? { n:p.n, p:p.p, k:p.k, n_eff:p.organic ? p.nEff : null, price:p.price } : null; }
  if (art === 'g') { const g = G(id); return g ? { cost_ha:g.costHa, ha_h:g.haH } : null; }
  const m = M(id); return m ? { cost_h:m.costH } : null;
}
const gleich = (a: number | null | undefined, b: number | null | undefined) => (a == null) === (b == null) && Math.abs((a ?? 0) - (b ?? 0)) < 1e-9;
export const vorAenderung = (art: KArt, id: string) => stand(art, id);

export const K = $state({ open:false, art:'p' as KArt, id:'', name:'', unit:'', felder:[] as KFeld[], liste:false, wahl:[] as string[] });

/**
 * Nach dem Speichern von Stammdaten: haben sich eingefrorene Werte geändert und gibt es Arbeiten damit → Dialog (nur wer einrichten darf).
 * `vorher` = vorAenderung(…) vor dem Speichern
 */
export function nachAenderung(art: KArt, id: string, vorher: Stand | null) {
  const nach = stand(art, id);
  if (!vorher || !nach || !can.setup()) return;
  const felder = Object.keys(nach).filter(k => !gleich(vorher[k], nach[k])).map(k => ({ k, alt:vorher[k], neu:nach[k] }));
  if (!felder.length) return;
  const name = art === 'p' ? Pr(id)!.name : art === 'g' ? G(id)!.name : M(id)!.name;
  Object.assign(K, { art, id, name, unit:art === 'p' ? Pr(id)!.unit : '', felder, liste:false, wahl:[] });
  // Dialog statt Meldung „gespeichert“ (die läge am Handy über den Knöpfen; der Dialog sagt selbst, dass es ab heute gilt)
  if (betroffen().length) { K.open = true; toast.text = ''; toast.action = null; }
}
/** Stammdaten ändern und danach fragen (für Preis/Kostensatz außerhalb der Formulare) */
export async function stammAendern(art: KArt, id: string, patch: Record<string, unknown>) {
  const vorher = stand(art, id);
  await update(TAB[art], id, patch);
  nachAenderung(art, id, vorher);
}

/** Nachbau-Saatgut: Preis kommt aus der Partie, nicht aus dem Preis des Mittels */
const nachbau = (m: Measure) => { const p = Pr(m.productId); return !!p && p.unit === 'kg' && p.lots.some(l => l.id === m.lot && l.cat === 'nachbau'); };
/** Felder, die bei dieser Arbeit anders sind als der neue Wert (nur diese würde die Korrektur ändern) */
export function abweichend(m: Measure): KFeld[] {
  const w = m.werte?.[K.art] as Record<string, unknown> | null | undefined;
  if (!w || w.id !== K.id) return [];
  return K.felder.filter(f => !(f.k === 'price' && nachbau(m)) && !gleich(w[f.k] as number | null, f.neu)).map(f => ({ ...f, alt:w[f.k] as number | null }));
}
/** Arbeiten mit diesem Mittel/Gerät/Traktor, deren gespeicherte Werte vom neuen abweichen (neueste zuerst) */
export const betroffen = () => data.measures.filter(m => abweichend(m).length).sort((a, b) => b.at.localeCompare(a.at));
/** Aufzeichnung des Jahres schon abgegeben (Frist des Länderpakets, Österreich: NAPV 31.01. des Folgejahres) */
export function schonAbgegeben(m: Measure, heute = new Date().toLocaleDateString('sv-SE')) {
  const frist = LAND.duengeRecht?.aufzeichnung?.frist;
  return !!frist && abgegeben(Number(m.at.slice(0, 4)), heute, frist);
}

/** Gewählte Arbeiten auf die neuen Werte korrigieren (nur geänderte Felder; nur dieses Mittel/Gerät/Traktor) */
export async function korrigieren(ids: string[]) {
  if (!ids.length || !can.setup()) return;
  const set = K.felder.map(f => `'$.${K.art}.${f.k}', ?`).join(', ');
  // Nachbau-Saatgut: Preis bleibt (kommt aus der Partie)
  const ohnePreis = ids.filter(id => { const m = data.measures.find(x => x.id === id); return m && nachbau(m); });
  const felderOhne = K.felder.filter(f => f.k !== 'price');
  const st = [
    { sql:`UPDATE measure SET werte = json_set(werte, ${set}) WHERE json_extract(werte, '$.${K.art}.id') = ? AND id IN (${ids.filter(i => !ohnePreis.includes(i)).map(() => '?').join(', ') || "''"})`,
      params:[...K.felder.map(f => f.neu), K.id, ...ids.filter(i => !ohnePreis.includes(i))] },
  ];
  if (ohnePreis.length && felderOhne.length)
    st.push({ sql:`UPDATE measure SET werte = json_set(werte, ${felderOhne.map(f => `'$.${K.art}.${f.k}', ?`).join(', ')}) WHERE json_extract(werte, '$.${K.art}.id') = ? AND id IN (${ohnePreis.map(() => '?').join(', ')})`,
      params:[...felderOhne.map(f => f.neu), K.id, ...ohnePreis] });
  await db.batch(st);
  K.open = false;
  await load();
  say(`${ids.length} ${ids.length === 1 ? 'Eintrag' : 'Einträge'} korrigiert`);
}
export const schliessen = () => { K.open = false; };
