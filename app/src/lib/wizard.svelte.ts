// Erfassungs-Assistent: Was → Wo → Womit → Menge → Prüfen → Speichern
import { db, now, uid } from './db/client';
import type { Stmt } from './db/worker';
import { upsert } from './db/upsert';
import { data, load, crop, F, G, M, Pr, T, type Product } from './data.svelte';
import { traktorBehalten } from './core/maschinen';
import { seedCalc } from './core/saat';
import { erntejahr } from './core/duengung';
import { kulturAm, kulturKandidaten, type Zuordnung } from './core/zuordnung';
import { werteSql, WERTE_SCHEMA } from './core/werte';
import { zfAngaben, insertStmt, type ZfAngaben } from './actions';
import { TYPES, type TypeKey } from './laender/at';
import { fha, nowLocal, isoDate } from './fmt';
import { go, say, nav } from './nav.svelte';
import { PLAN_ID_SCHEMA } from './core/feldmodus';
import { fieldAtGps } from './gps.svelte';
import { weatherAt, SOURCE } from './wetter.svelte';
import { enteredBy, can, fertigeAuftraegeSchliessen } from './sync/sync.svelte';
import { LAND } from './laender/index';
import { bioPruefung } from './bio.svelte';
import { addBelege } from './belege';

export type Seed = { crop: string; k: number; tkg: number; kf: number; lot: string | null; rw: number; td: number; dos: string };
type State = {
  step: number; type: TypeKey | null; name: string; tpl: string | null; plan: string | null;
  /** aus dem Feld-Modus: ein Schlag des Auftrags „erledigt“ (nach dem Speichern zurück in den Feld-Modus) */
  feld: boolean;
  /** „Arbeit starten“ am Handy: am Ende „Starten“ – legt einen Auftrag an (statt einer Arbeit) und öffnet den Feld-Modus */
  start: boolean;
  fields: string[]; machine: string | null; tool: string | null; product: string | null; rate: number | null;
  water: number | null; bbch: string | null; yield: number | null; hours: number | null; person: string; at: string; note: string;
  /** Ernte: Wiegeschein-/Lieferschein-Nr. oder Silo-Kubatur */
  beleg: string;
  /** Ernte ohne Menge speichern („Menge folgt“, Wiegeschein kommt noch): yield = null, Aufgabe auf Heute */
  mengeFolgt: boolean;
  /** neue Arbeit: Belege (Foto/PDF), die mit der Arbeit gespeichert werden (beim Ändern hängen sie gleich an) */
  anhaenge: File[];
  seed: Seed | null;
  /** Arbeit, die geändert wird (null = neue Arbeit) */
  edit: string | null;
  /** Säen einer Zwischenfrucht-Mischung: ÖPUL-Begrünungsvariante (0 = ohne ÖPUL, null = noch nicht gewählt) */
  cover: number | null;
  /** Bio: Begründung je Warnung (Text der Warnung → Begründung), wird mit der Arbeit gespeichert */
  bioGrund: Record<string, string>;
  /** „zählt zu“ von Hand geändert: Kultur und Erntejahr je Schlag (sonst nach Datum, siehe zaehltZu) */
  kultur: Record<string, { c: string; y: number }>;
  /** beim Ändern: wie die Schläge in der Arbeit gespeichert sind (Kultur, Fläche am Tag der Arbeit) – bleibt, wenn nicht ausdrücklich geändert */
  alt: Record<string, { c: string | null; ha: number }>;
  /** Schläge, bei denen die Fläche von heute übernommen werden soll (nur von Hand) */
  haNeu: string[];
  /** Säen einer Zwischenfrucht: Leguminosenanteil über 60 %? genutzt? (Vorfrucht der nächsten Kultur, NAPV) */
  zf: ZfAngaben;
};
/** Bio-Warnungen der aktuellen Eingabe (leer ohne Bio-Schläge) */
export const bioMeldungen = () => bioPruefung({ type:W.type, productId:needsP(W.type) ? W.product : null, lotId:W.seed?.lot ?? null, fields:W.fields, at:W.at || nowLocal() });
/** fehlen noch Begründungen für Bio-Warnungen? */
export const bioOffen = () => bioMeldungen().filter(m => m.grund && !(W.bioGrund[m.text] ?? '').trim());
/** Ist das Mittel eine Zwischenfrucht/Begrünung (Saatgut ohne Hauptkultur)? */
export const isCover = (p: Product | undefined) => !!p && p.kind === 'saat' && !p.cropId;
/** Begrünungen auf den gewählten Schlägen, die eine Arbeit zum Zeitpunkt stören würden (ÖPUL-Auflagen) */
export function coverWarnings(type: string | null, productId: string | null, at: string, fieldIds: string[]) {
  if (!type) return [];
  const p = Pr(productId), mineralN = type === 'dueng' && !!p && p.n > 0 && !p.organic;
  const out: { field: string; text: string }[] = [];
  for (const c of data.covers.filter(c => fieldIds.includes(c.fieldId)))
    for (const text of LAND.begruenung?.pruefeArbeit(c, { at, type, mineralN }) ?? []) out.push({ field:F(c.fieldId)?.name ?? '', text });
  return out;
}
/** Beim Ändern: wie die Arbeit vorher war (fürs Lager und das Wetter) */
let before: { productId: string | null; amount: number; at: string; weather: string | null } | null = null;

export const W = $state({ open:false, gps:false } as { open: boolean; gps: boolean } & State);

export const needsP = (t: string | null) => t === 'dueng' || t === 'psm' || t === 'saat';
/** Fläche eines Schlags in dieser Arbeit: beim Ändern die gespeicherte (Tag der Arbeit), sonst die heutige des Schlags */
export const haOf = (id: string) => W.alt[id] && !W.haNeu.includes(id) ? W.alt[id].ha : F(id)?.ha ?? 0;
export const sumHa = (ids: string[]) => ids.reduce((s, id) => s + haOf(id), 0);
/** Schläge, deren gespeicherte Fläche von der heutigen abweicht (Hinweis mit „Fläche von heute übernehmen“) */
export const haAnders = () => W.fields.filter(id => W.alt[id] && Math.abs(W.alt[id].ha - (F(id)?.ha ?? 0)) > .0001);
export function setHaNeu(id: string, on: boolean) { W.haNeu = on ? [...new Set([...W.haNeu, id])] : W.haNeu.filter(x => x !== id); }
export const stepNames = () => ['Was', 'Wo', 'Womit', needsP(W.type) ? 'Menge' : W.type === 'ernte' ? 'Ertrag' : 'Details', 'Prüfen'];

export function valid(s: number) {
  if (s === 0) return W.start ? !!T(W.tpl) : !!W.type;   // Starten: nur mit Vorlage (der Auftrag braucht eine)
  if (s === 1) return W.fields.length > 0;
  if (s === 2) return !!(W.machine || W.tool);
  if (s === 3) return needsP(W.type) ? !!(W.product && W.rate && W.rate > 0) : W.type === 'ernte' ? (W.yield ?? 0) > 0 || W.mengeFolgt : true;
  return true;
}
export function firstInvalid() { for (let s = 0; s < 4; s++) if (!valid(s)) return s; return 4; }

const blank = (): State => ({ step:0, type:null, name:'', tpl:null, plan:null, feld:false, start:false, fields:[], machine:null, tool:null, product:null, rate:null,
  water:null, bbch:null, yield:null, hours:null, person:(data.settings.persons ?? ['Betriebsführer'])[0], at:nowLocal(), note:'', beleg:'', mengeFolgt:false, anhaenge:[], seed:null, edit:null, cover:null, bioGrund:{}, kultur:{}, alt:{}, haNeu:[], zf:{ leg:null, genutzt:null } });

export function openWizard(o: { field?: string; plan?: string } = {}) {
  if (!can.enter()) return;   // „Nur ansehen“
  Object.assign(W, blank(), { open:true, gps:false });
  if (o.field) W.fields = [o.field];
  else { const f = fieldAtGps(); if (f) { W.fields = [f.id]; W.gps = true; } }
  if (o.plan) fromPlan(o.plan);
}
/** Feld-Modus: „Arbeit starten“ – Vorlage wählen, Schläge antippen, Mittel und Menge wie gewohnt, dann „Starten“ (startArbeit) */
export function openStart() {
  openWizard();
  if (W.open) W.start = true;
}
/**
 * Auftrag aus dem Assistenten anlegen (heute, abgeglichen – auch am PC sichtbar) und den Feld-Modus öffnen.
 * Gespeichert wird wie bei einem geplanten Auftrag: Vorlage, Schläge, Mittel und Menge (nur wenn anders als in der Vorlage).
 * Gerät, Wasser und BBCH kommen beim „Erledigt“ je Schlag wieder aus der Vorlage (dort änderbar) – plan hat dafür keine Spalten.
 */
export async function startArbeit(): Promise<string | null> {
  const t = T(W.tpl);
  if (!W.start || !t || !W.fields.length || !can.enter()) return null;
  const id = uid('a'), name = t.name, n = W.fields.length;
  await db.batch([insertStmt('plan', { id, template_id:t.id, date:isoDate(0), note:W.note.trim(), fields:[...W.fields],
    product_id:needsP(W.type) && W.product !== t.productId ? W.product : null, rate:needsP(W.type) && W.rate !== t.rate ? W.rate : null })]);
  W.open = false;
  await load();
  go('feld', id);
  say(`Gestartet: ${name} auf ${n} ${n === 1 ? 'Schlag' : 'Schlägen'}`);
  return id;
}
/**
 * Feld-Modus „Erledigt“: Arbeit für genau einen Schlag des Auftrags, Zeit jetzt, Werte aus dem Auftrag – gleich auf „Prüfen“
 * (alle Pflichtprüfungen des Assistenten gelten). Wetter holt das Speichern wie immer.
 */
export function schlagErledigen(planId: string, fieldId: string) {
  if (!can.enter() || !data.plans.find(a => a.id === planId)?.fields.includes(fieldId)) return;
  Object.assign(W, blank(), { open:true, gps:false });
  fromPlan(planId);
  W.fields = [fieldId]; W.feld = true; W.at = nowLocal();
  W.step = firstInvalid();
}
export const closeWizard = () => { W.open = false; };

/** Vorhandene Arbeit im Assistenten öffnen – gleich auf „Prüfen“, von dort jeden Schritt ändern */
export async function editMeasure(id: string) {
  const m = data.measures.find(x => x.id === id);
  if (!m || !can.editMeasure(m)) return;
  const row = await db.get('SELECT seed, weather FROM measure WHERE id = ?', [id]);
  let seed: Seed | null = null; try { seed = row?.seed ? JSON.parse(String(row.seed)) : null; } catch { }
  Object.assign(W, blank(), {
    open:true, gps:false, edit:id, type:m.type as TypeKey, name:m.name, tpl:m.templateId, machine:m.machineId, tool:m.toolId, product:m.productId,
    rate:m.rate, water:m.water, bbch:m.bbch, yield:m.yield, hours:m.hours, person:m.person ?? '', at:m.at, note:m.note ?? '', beleg:m.beleg ?? '', seed,
    mengeFolgt:m.type === 'ernte' && !m.yield,
    fields:m.fields.map(f => f.fieldId),
    alt:Object.fromEntries(m.fields.map(f => [f.fieldId, { c:f.cropId, ha:f.ha }])),
    bioGrund:Object.fromEntries((m.bioOk ?? []).map(x => [x.text, x.grund])),
  });
  const ha = m.fields.reduce((s, f) => s + f.ha, 0);
  before = { productId:m.productId, amount:m.rate && m.productId ? m.rate * ha : 0, at:m.at, weather:(row?.weather as string) ?? null };
  W.step = firstInvalid() < 4 ? firstInvalid() : 4;
}

/** Lager eines Mittels für „Lager danach“: beim Ändern ohne das, was diese Arbeit schon abgebucht hat */
export const stockFor = (p: { id: string; stock: number | null }) =>
  p.stock == null ? null : p.stock + (W.edit && before?.productId === p.id ? before.amount : 0);

/** Lager: was die Arbeit vorher abgebucht hat, wieder dazugeben */
function giveBack(q: (sql: string, ...p: unknown[]) => void, t: string) {
  if (!before?.productId || !before.amount) return;
  const p = Pr(before.productId);
  if (p && p.stock != null) q('UPDATE product SET stock = round(stock + ?, 2), updated = ? WHERE id = ?', before.amount, t, p.id);
}

/** Arbeit löschen (als gelöscht markiert, damit es auf allen Geräten ankommt); Lager wird zurückgebucht.
 *  Statt einer Rückfrage: 6 Sekunden „Rückgängig“ – holt die Arbeit zurück und bucht das Lager wieder ab. */
export async function deleteMeasure() {
  const id = W.edit; if (!id) return;
  const st: Stmt[] = [], t = now(), q = (sql: string, ...params: unknown[]) => st.push({ sql, params });
  q('UPDATE measure SET deleted = 1, updated = ? WHERE id = ?', t, id);
  giveBack(q, t);
  // Feld-Modus: Arbeit eines Auftrags gelöscht → der Schlag ist wieder offen; war der Auftrag schon fertig (gelöscht), kommt er zurück
  // (wie „Rückgängig“ im Feld-Modus; der Hof-Server erlaubt das einem Mitarbeiter nur, weil wieder ein Schlag offen ist)
  const planId = data.measures.find(m => m.id === id)?.planId;
  if (planId) q('UPDATE plan SET deleted = 0, updated = ? WHERE id = ? AND deleted = 1', t, planId);
  await db.batch(st);
  // was zurückgebucht wurde (nur wenn das Mittel ein Lager führt), fürs Rückgängig merken
  const p = before?.productId ? Pr(before.productId) : undefined;
  const back = p && p.stock != null && before?.amount ? { id:p.id, amount:before.amount } : null;
  const name = W.name; W.open = false; before = null;
  await load();
  say(`Gelöscht: ${name}`, { label:'Rückgängig', run:() => undeleteMeasure(id, name, back) });
}
async function undeleteMeasure(id: string, name: string, back: { id: string; amount: number } | null) {
  const st: Stmt[] = [], t = now();
  st.push({ sql:'UPDATE measure SET deleted = 0, updated = ? WHERE id = ?', params:[t, id] });
  if (back) st.push({ sql:'UPDATE product SET stock = round(stock - ?, 2), updated = ? WHERE id = ?', params:[back.amount, t, back.id] });
  await db.batch(st);
  await load();
  await fertigeAuftraegeSchliessen();   // Auftrag war durch das Löschen zurückgekommen und ist jetzt wieder fertig
  say(`Wieder da: ${name}`);
}

export function fromTemplate(id: string) {
  const t = T(id); if (!t) return;
  Object.assign(W, { tpl:t.id, plan:null, type:t.type as TypeKey, name:t.name, machine:t.machineId, tool:t.toolId, product:t.productId,
    rate:t.rate, water:t.water, bbch:t.bbch, yield:t.yield, seed:null });
  lohnOhneTraktor();
  ensureSeed();
  W.step = 1;
}
export function fromPlan(id: string) {
  const a = data.plans.find(x => x.id === id); if (!a) return;
  fromTemplate(a.templateId);
  if (a.productId) W.product = a.productId;
  if (a.rate) W.rate = a.rate;
  W.fields = [...a.fields]; W.plan = a.id; W.seed = null; ensureSeed();
  W.step = firstInvalid();
}
export function withoutTemplate(t: TypeKey) {
  Object.assign(W, { type:t, tpl:null, plan:null, name:TYPES[t].n, machine:null, tool:null, product:null, rate:null, water:null, bbch:null, yield:null, seed:null });
  W.step = 1;
}
export function chooseProduct(id: string) {
  const p = Pr(id); if (!p) return;
  if (W.product !== id) { W.product = id; W.rate = p.presets[Math.min(2, p.presets.length - 1)] ?? null; W.seed = null; W.cover = null; }
  // Begrünung: Variante aus einer schon eingetragenen Begrünung (z. B. aus dem eAMA-Mehrfachantrag) vorschlagen
  if (isCover(p) && W.cover == null) {
    const y = new Date(W.at || Date.now()).getFullYear();
    W.cover = data.covers.find(c => W.fields.includes(c.fieldId) && c.year === y && c.variant)?.variant ?? null;
    // Angaben zur Zwischenfrucht einer schon eingetragenen Begrünung übernehmen
    const c = data.covers.find(x => W.fields.includes(x.fieldId) && x.year === y);
    if (c && W.zf.leg == null) W.zf = zfAngaben(c.id);
  }
  if (p.kind === 'psm') W.water ??= 250;
  ensureSeed();
}
export function chooseTool(id: string) { W.tool = W.tool === id ? null : id; W.seed = null; lohnOhneTraktor(); ensureSeed(); }
/** Lohn-Gerät: kein Traktor mit eigenem Kostensatz dazu (steckt im Preis je ha, sonst doppelt) */
function lohnOhneTraktor() { if (W.machine && !traktorBehalten(!!G(W.tool)?.contractor, M(W.machine)?.costH)) W.machine = null; }

// ---------- Saatstärke ----------
export const lotOf = (p: Product) => p.lots.find(l => l.id === p.activeLot) ?? null;
export const cropCfg = (c: string) => ({ kpm:[] as number[], yld:[5, 6, 7, 8], ...crop(c).cfg });

/** Beim Säen: Saatstärke aus Kultur, Partie und Sämaschine vorbelegen */
export function ensureSeed() {
  const p = Pr(W.product);
  if (W.type !== 'saat' || !p?.cropId || !cropCfg(p.cropId).k) { W.seed = null; return; }
  if (W.seed && W.seed.crop === p.cropId) return;
  const cc = cropCfg(p.cropId), ts = G(W.tool)?.settings[p.cropId] ?? {}, lot = lotOf(p);
  W.seed = { crop:p.cropId, k:cc.k!, tkg:lot?.tkg ?? cc.tkg ?? 0, kf:lot?.germ ?? cc.kf ?? 95, lot:lot?.id ?? null,
    rw:ts.rw ?? cc.rw ?? 12.5, td:ts.td ?? cc.td ?? 3, dos:ts.dos ?? '' };
  seedRate();
}
export const seedResult = (s: Seed) => seedCalc(s, cropCfg(s.crop).ein);
export function seedRate() {
  const p = Pr(W.product); if (!W.seed || !p) return;
  const r = seedResult(W.seed);
  W.rate = p.unit === 'Einh.' ? Math.round((r.ein ?? 0) * 100) / 100 : Math.round(r.kgha);
}
export function chooseLot(id: string) {
  const l = Pr(W.product)?.lots.find(x => x.id === id); if (!l || !W.seed) return;
  Object.assign(W.seed, { lot:l.id, tkg:l.tkg, kf:l.germ }); seedRate();
}
export const seedStep = (k: keyof Seed, s: Seed) => ({ k:cropCfg(s.crop).eks ? .5 : 10, tkg:s.tkg < 10 ? .1 : 1, kf:1, rw:2.5, td:.5 } as Record<string, number>)[k];
export function seedSet(k: 'k' | 'tkg' | 'kf' | 'rw' | 'td', v: number) {
  if (!W.seed || !(v > 0)) return;
  W.seed[k] = Math.round((k === 'kf' ? Math.min(100, v) : v) * 100) / 100; seedRate();
}

/** Reihenweite, Tiefe, Dosierung als Standard der Sämaschine; Körner/m² als Vorschlag der Kultur */
export async function rememberSeed() {
  const s = W.seed; if (!s) return;
  const g = G(W.tool), st: Stmt[] = [{ sql:`UPDATE crop SET cfg = json_set(coalesce(cfg, '{}'), '$.k', ?), updated = ? WHERE id = ?`, params:[s.k, now(), s.crop] }];
  if (g) st.push({ sql:'UPDATE tool SET settings = ?, updated = ? WHERE id = ?', params:[JSON.stringify({ ...g.settings, [s.crop]:{ dos:s.dos, rw:s.rw, td:s.td } }), now(), g.id] });
  await db.batch(st); await load();
  say(`Gemerkt: ${s.k} Körner/m² für ${crop(s.crop).name}${g ? ', Einstellung für ' + g.name : ''}`);
}

// ---------- Zu welcher Kultur zählt die Arbeit? ----------
/**
 * Kultur und Erntejahr der Arbeit auf einem Schlag – nach dem Datum der Arbeit und der Fruchtfolge (core/zuordnung.ts),
 * nicht nach dem, was heute am Feld steht. Säen: die Kultur des Saatguts. Von Hand geändert: W.kultur.
 */
export function zaehltZu(fieldId: string): Zuordnung & { hand?: boolean; gespeichert?: boolean } {
  const at = W.at || nowLocal(), f = F(fieldId);
  const p = needsP(W.type) ? Pr(W.product) : undefined;
  if (W.type === 'saat' && p?.cropId) return { c:p.cropId, y:erntejahr(at, crop(p.cropId).winter), quelle:'saat' };
  const h = W.kultur[fieldId]; if (h) return { c:h.c, y:h.y, quelle:'plan', hand:true };
  // beim Ändern: gespeicherte Kultur bleibt (auch wenn sich Fruchtfolge oder „Kultur jetzt“ inzwischen geändert haben)
  const a = W.alt[fieldId];
  if (a) {
    const y = (f ? kulturKandidaten(f, at).find(k => k.c === a.c)?.y : undefined) ?? erntejahr(at, crop(a.c).winter);
    return { c:a.c, y, quelle:a.c ? 'plan' : 'keine', gespeichert:true };
  }
  if (!f) return { c:null, y:Number(at.slice(0, 4)), quelle:'keine' };
  // andere Ernten und Saaten auf dem Schlag (ohne die Arbeit, die gerade geändert wird)
  const ms = data.measures.filter(m => m.id !== W.edit && (m.type === 'ernte' || m.type === 'saat'));
  const auf = (type: string) => ms.filter(m => m.type === type).flatMap(m => m.fields.filter(x => x.fieldId === fieldId).map(x => ({ at:m.at, c:x.cropId })));
  return kulturAm(f, at, auf('ernte'), auf('saat'), c => crop(c).winter);
}
/** Auswahl für „zählt zu“ (Fruchtfolge rund um das Datum) */
export const zaehltWahl = (fieldId: string) => { const f = F(fieldId); return f ? kulturKandidaten(f, W.at || nowLocal()) : []; };
/** „zählt zu“ von Hand setzen (null = wieder nach Datum) */
export function setZaehlt(fieldId: string, k: { c: string; y: number } | null) {
  const n = { ...W.kultur }; if (k) n[fieldId] = k; else delete n[fieldId];
  W.kultur = n;
}

/** Gibt es auf dem Schlag eine spätere Saat (Hauptkultur) oder Ernte als `at`? (ohne die Arbeit `ohne`) */
export const spaetereSaatErnte = (fieldId: string, at: string, ohne: string | null) => data.measures.some(m => m.id !== ohne && m.at > at
  && (m.type === 'ernte' || (m.type === 'saat' && !!Pr(m.productId)?.cropId)) && m.fields.some(x => x.fieldId === fieldId));
/** Säen: Schläge, auf denen für das Erntejahr eine andere Kultur geplant war („Plan war Silomais, gesät Körnermais“) */
export function planAbweichung(): { fieldId: string; name: string; plan: string; gesaet: string; y: number }[] {
  const p = W.type === 'saat' ? Pr(W.product) : undefined;
  if (!p?.cropId) return [];
  const y = erntejahr(W.at || nowLocal(), crop(p.cropId).winter);
  return W.fields.flatMap(id => { const f = F(id), plan = f?.rot[y]; return f && plan && plan !== p.cropId ? [{ fieldId:id, name:f.name, plan, gesaet:p.cropId!, y }] : []; });
}
export const abweichungText = (a: { plan: string; gesaet: string }) => `Plan war ${crop(a.plan).name}, gesät ${crop(a.gesaet).name}`;

// ---------- Speichern ----------
/** Kultur, zu der die Arbeit auf diesem Schlag zählt (gespeichert in measure_field.crop_id) */
const cropFor = (fieldId: string) => zaehltZu(fieldId).c;

export async function saveWizard() {
  if (firstInvalid() < 4 || !W.type || bioOffen().length) return;
  const edit = W.edit;
  const t = now(), id = edit ?? uid('m'), p = needsP(W.type) ? Pr(W.product) : undefined, a = sumHa(W.fields), at = W.at || nowLocal();
  const abw = planAbweichung();   // vor dem Speichern merken (danach steht die gesäte Kultur in der Fruchtfolge)
  const st: Stmt[] = [];
  const q = (sql: string, ...params: unknown[]) => st.push({ sql, params });
  const seed = W.type === 'saat' && W.seed ? JSON.stringify(W.seed) : null;
  // Wetter zur Zeit der Arbeit mitschreiben, wenn sie in der Vorhersage liegt (wichtig für die Pflanzenschutz-Aufzeichnung).
  // Beim Ändern bleibt das gespeicherte Wetter, solange die Zeit gleich ist (für vergangene Tage gibt es keine Vorhersage mehr)
  const w = weatherAt(at);
  const weather = w ? JSON.stringify({ src:SOURCE, t:w.t, temp:w.temp, rh:w.rh, wind:w.wind, gust:w.gust, rain:w.rain, level:w.r.level })
    : edit && before?.at === at ? before.weather : null;
  const vals = [at, W.type, W.name || TYPES[W.type].n, W.tpl, W.machine, W.tool, p?.id ?? null, p ? W.rate : null,
    W.type === 'psm' ? W.water : null, W.type === 'psm' ? W.bbch : null, W.type === 'ernte' && !W.mengeFolgt ? W.yield : null, W.tool ? null : W.hours,
    W.person, W.note.trim() || null, seed, weather];
  if (edit) {
    // „eingetragen von“ bleibt, wer es ursprünglich eingetragen hat
    q(`UPDATE measure SET at = ?, type = ?, name = ?, template_id = ?, machine_id = ?, tool_id = ?, product_id = ?, rate = ?, water = ?, bbch = ?, yield = ?, hours = ?,
       person = ?, note = ?, seed = ?, weather = ?, updated = ? WHERE id = ?`, ...vals, t, id);
    // Schläge der Arbeit NICHT neu schreiben: Kultur und Fläche vom Tag der Arbeit bleiben (nur herausgenommene Schläge fallen weg)
    q(`DELETE FROM measure_field WHERE measure_id = ? AND field_id NOT IN (${W.fields.map(() => '?').join(', ') || "''"})`, id, ...W.fields);
    giveBack(q, t);   // altes Lager zurück, unten neu abbuchen
  } else {
    const by = enteredBy();   // wer eingetragen hat (mit Hof-Server; der Server prüft es)
    q(`INSERT INTO measure (at, type, name, template_id, machine_id, tool_id, product_id, rate, water, bbch, yield, hours, person, note, seed, weather, id, entered_by, entered_dev, updated)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...vals, id, by?.by ?? null, by?.dev ?? null, t);
  }
  for (const fid of W.fields) {
    // bestehender Schlag: gespeicherte Kultur/Fläche (außer von Hand geändert); neu dazu: Kultur nach Datum, Fläche von heute
    const c = cropFor(fid), h = haOf(fid);
    if (edit && W.alt[fid]) q('UPDATE measure_field SET crop_id = ?, ha = ? WHERE measure_id = ? AND field_id = ?', c, h, id, fid);
    else q('INSERT INTO measure_field (measure_id, field_id, crop_id, ha) VALUES (?,?,?,?)', id, fid, c, h);
    // Feldzustand („Kultur jetzt“) nur durch die neueste Saat bzw. Ernte: ein Nachtrag ändert ihn nicht, wenn danach schon gesät/geerntet wurde
    const neueste = !spaetereSaatErnte(fid, at, id);
    if (W.type === 'saat' && p?.cropId) {
      if (neueste) q('UPDATE field SET cur_crop = ?, updated = ? WHERE id = ?', p.cropId, t, fid);
      // Ist ist Ist: gesät ist gesät – die Fruchtfolge des Erntejahres bekommt die gesäte Kultur (Abweichung vom Plan: Hinweis, planAbweichung)
      st.push(...upsert('rotation', { field_id:fid, year:erntejahr(at, crop(p.cropId).winter) }, { crop_id:p.cropId, deleted:0, updated:t }));
    }
    if (W.type === 'ernte' && neueste) q("UPDATE field SET cur_crop = 'ST', updated = ? WHERE id = ?", t, fid);
  }
  // Zwischenfrucht gesät: Begrünung beim Schlag eintragen (vorhandene aus dem Mehrfachantrag ergänzen, sonst neu)
  if (W.type === 'saat' && isCover(p)) {
    const y = Number(at.slice(0, 4)), day = at.slice(0, 10), variant = W.cover || null;
    // Zwischenfrucht als Vorfrucht (Leguminosenanteil, Nutzung): Einstellung zfVf je Begrünung (actions.ts) – ein Eintrag für alle Schläge
    const zf: Record<string, ZfAngaben> = { ...(data.settings.zfVf ?? {}) };
    for (const fid of W.fields) {
      const c = data.covers.find(x => x.fieldId === fid && x.year === y), cid = c?.id ?? uid('c');
      if (c) q('UPDATE cover SET variant = coalesce(?, variant), product_id = ?, rate = ?, sown = ?, updated = ? WHERE id = ?', variant, p!.id, W.rate, day, t, cid);
      else q('INSERT INTO cover (id, field_id, year, variant, product_id, rate, sown, updated) VALUES (?,?,?,?,?,?,?,?)', cid, fid, y, variant, p!.id, W.rate, day, t);
      if (W.zf.leg != null) zf[cid] = { leg:W.zf.leg, genutzt:W.zf.genutzt };
    }
    if (W.zf.leg != null) st.push(...upsert('setting', { key:'zfVf' }, { value:JSON.stringify(zf) }));
  }
  // Werte einfrieren (Stufe 16): Mittel, Gerät, Traktor wie jetzt; beim Ändern bleiben sie, solange Mittel/Gerät/Traktor gleich bleiben
  if (data.info.schema >= WERTE_SCHEMA) q(werteSql('id = ?'), id);
  if (p && p.stock != null && W.rate) q('UPDATE product SET stock = round(stock - ?, 2), updated = ? WHERE id = ?', W.rate * a, t, p.id);
  // Auftrag: die Arbeit verweist darauf (Stufe 19); erledigt ist er erst, wenn kein Schlag mehr offen ist (offene = ohne Arbeit mit plan_id).
  // Ohne Stufe 19 (kein Verweis möglich) wie bisher: der Auftrag gilt als erledigt.
  if (W.plan) {
    const mitVerweis = data.info.schema >= PLAN_ID_SCHEMA, rest = data.plans.find(a => a.id === W.plan)?.fields.filter(f => !W.fields.includes(f)) ?? [];
    if (mitVerweis) q('UPDATE measure SET plan_id = ?, updated = ? WHERE id = ?', W.plan, t, id);
    if (!mitVerweis || !rest.length) q('UPDATE plan SET deleted = 1, updated = ? WHERE id = ?', t, W.plan);
  }
  // Bio: bestätigte Warnungen mit Begründung (für die Bio-Aufzeichnung); ohne Warnungen leer
  const ok = bioMeldungen().filter(m => m.grund).map(m => ({ text:m.text, grund:(W.bioGrund[m.text] ?? '').trim() }));
  if (data.info.schema >= 12) q('UPDATE measure SET bio_ok = ?, updated = ? WHERE id = ?', ok.length ? JSON.stringify(ok) : null, t, id);
  // Ernte: Beleg zur Erntemenge (NAPV § 8 Abs. 1 Z 6), ab Stufe 15
  if (data.info.schema >= 15) q('UPDATE measure SET beleg = ?, updated = ? WHERE id = ?', W.type === 'ernte' && W.beleg.trim() ? W.beleg.trim() : null, t, id);
  await db.batch(st);
  const n = W.fields.length, name = W.name || TYPES[W.type].n, dateien = [...W.anhaenge], feld = W.feld ? W.plan : null, schlag = F(W.fields[0])?.name ?? 'Schlag';
  W.open = false; before = null; W.anhaenge = [];
  // vorgemerkte Belege (Foto/PDF) an die neue Arbeit hängen (lädt danach selbst neu)
  const fehler = dateien.length ? await addBelege('measure', id, dateien) : [];
  if (fehler.length) say(fehler.join(' '));
  await load();
  if (feld) { if (nav.view !== 'feld' || nav.field !== feld) go('feld', feld); say(`Erledigt: ${schlag} – ${name}`); return; }
  if (!edit) go('heute');   // beim Ändern bleibt man, wo man war
  const ff = [...new Set(abw.map(abweichungText))];
  say(`${edit ? 'Geändert' : 'Gespeichert'}: ${name} auf ${n} ${n === 1 ? 'Schlag' : 'Schlägen'} (${fha(a)})${ff.length ? ` · ${ff.join('; ')} – Fruchtfolge angepasst` : ''}`, null, ff.length ? 6000 : undefined);
}
