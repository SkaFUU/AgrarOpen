// Feld-Modus: ein Auftrag am Handy – offene Schläge, Rest-ha, Füllungen, „Erledigt“ je Schlag, Rückgängig.
// Offene Schläge kommen aus den Arbeiten mit plan_id (Stufe 19, core/feldmodus.ts auftragStand), nie aus einem umgeschriebenen plan.fields.
import { db, now } from './db/client';
import type { Stmt } from './db/worker';
import { data, load, F, G, Pr, T, type Plan } from './data.svelte';
import { auftragStand, feldRechnung } from './core/feldmodus';
import { go, say } from './nav.svelte';
import { can } from './sync/sync.svelte';

/** zuletzt geöffneter Auftrag: bleibt sichtbar, wenn er fertig ist (dann nicht mehr in data.plans) – für „Rückgängig“ */
let zuletzt: Plan | null = null;

export function feldOeffnen(planId: string) {
  const a = data.plans.find(x => x.id === planId); if (!a) return;
  zuletzt = a;
  go('feld', planId);
}

/** Auftrag mit aktuellem Stand (offen = fields); fertig: aus dem zuletzt geöffneten, alle Schläge erledigt */
export function feldAuftrag(planId: string | null): (Plan & { fertig: boolean }) | null {
  if (!planId) return null;
  const a = data.plans.find(x => x.id === planId);
  if (a) { zuletzt = a; return { ...a, fertig:false }; }   // merken (kein $state – nur für den fertigen Auftrag)
  if (zuletzt?.id !== planId) return null;
  const s = auftragStand(planId, zuletzt.alle, data.measures);
  return { ...zuletzt, fields:s.offen, erledigt:s.erledigt, fertig:!s.offen.length };
}

/** Zahlen oben im Feld-Modus: Werte aus Auftrag und Vorlage (Mittel, Menge, Wasser), Gerät (Behälter, ha/Std.), Rest-ha der offenen Schläge */
export function feldZahlen(a: Plan) {
  const t = T(a.templateId), p = Pr(a.productId ?? t?.productId ?? null), rate = a.rate ?? t?.rate ?? null, psm = t?.type === 'psm', g = G(t?.toolId ?? null);
  const ha = (ids: string[]) => ids.reduce((s, id) => s + (F(id)?.ha ?? 0), 0);
  const restHa = ha(a.fields), gesamtHa = ha(a.alle);
  const r = feldRechnung({ restHa, rate:p ? rate : null, einheit:p?.unit ?? null, wasser:psm ? t?.water ?? null : null, psm, behaelter:g?.behaelter ?? null, haH:g?.haH ?? null });
  return { t, p, rate, psm, g, restHa, gesamtHa, r };
}

/**
 * Erledigten Schlag zurücknehmen: die Arbeit wird gelöscht (Lager zurückgebucht), der Schlag ist wieder offen.
 * War der Auftrag schon fertig (gelöscht), kommt er zurück. Darf nur, wer die Arbeit ändern darf (Mitarbeiter: eigene).
 */
export async function zuruecknehmen(measureId: string) {
  const m = data.measures.find(x => x.id === measureId);
  if (!m || !m.planId || !can.editMeasure(m)) return;
  const t = now(), st: Stmt[] = [{ sql:'UPDATE measure SET deleted = 1, updated = ? WHERE id = ?', params:[t, m.id] }];
  const p = Pr(m.productId), menge = m.rate ? m.rate * m.fields.reduce((s, f) => s + f.ha, 0) : 0;
  if (p && p.stock != null && menge) st.push({ sql:'UPDATE product SET stock = round(stock + ?, 2), updated = ? WHERE id = ?', params:[menge, t, p.id] });
  st.push({ sql:'UPDATE plan SET deleted = 0, updated = ? WHERE id = ? AND deleted = 1', params:[t, m.planId] });
  await db.batch(st);
  await load();
  const namen = m.fields.map(f => F(f.fieldId)?.name).filter(Boolean).join(', ');
  say(`Zurückgenommen: ${namen} ist wieder offen`);
}
