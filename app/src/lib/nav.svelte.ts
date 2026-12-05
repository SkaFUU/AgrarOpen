// Wo man gerade in der App ist, und kurze Meldungen unten am Bildschirm
/** feld: Feld-Modus eines Auftrags (nav.field = ID des Auftrags) */
export type View = 'heute' | 'karte' | 'kartei' | 'ausw' | 'setup' | 'wetter' | 'feld';
export type Ort = { view: View; field: string | null };
// from: woher man kam (für „Zurück“ in der Schlagkartei: zur Karte mit demselben Schlag, sonst zur Liste)
export const nav = $state({ view:'heute' as View, field:null as string | null, from:null as Ort | null });

export function go(view: View, field: string | null = null) {
  nav.from = { view:nav.view, field:nav.field };
  nav.view = view; nav.field = field;
  globalThis.document?.getElementById('main')?.scrollTo(0, 0);
}

/** Wohin „Zurück“ aus der Schlagkartei eines Schlags führt: zur Karte (derselbe Schlag gewählt), zu Heute, sonst zur Liste aller Schläge */
export function zurueck(from: Ort | null, field: string): Ort & { label: string } {
  if (from?.view === 'karte') return { view:'karte', field, label:'Zur Karte' };
  if (from?.view === 'heute') return { view:'heute', field:null, label:'Zu Heute' };
  return { view:'kartei', field:null, label:'Alle Schläge' };
}

export type ToastAction = { label: string; run: () => void };
export const toast = $state({ text:'', n:0, action:null as ToastAction | null, warn:false });
let timer: ReturnType<typeof setTimeout>;
/** Kurze Meldung; mit `action` ein Knopf daneben (z. B. „Rückgängig“), dann länger sichtbar */
export function say(text: string, action: ToastAction | null = null, ms = action ? 6000 : 2800) {
  toast.text = text; toast.action = action; toast.warn = false; toast.n++;
  clearTimeout(timer); timer = setTimeout(() => { toast.text = ''; toast.action = null; toast.warn = false; }, ms);
}
/** Warnung (gelb statt grün, länger sichtbar) – z. B. „Standort nicht verfügbar – …“ mit Ausweg im Text */
export function warne(text: string, ms = 6000) { say(text, null, ms); toast.warn = true; }
export function runToastAction() {
  const a = toast.action; toast.text = ''; toast.action = null; clearTimeout(timer);
  a?.run();
}
