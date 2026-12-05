// Wetter für den Hof. Quellen (alle frei, auch beruflich nutzbar, Namensnennung CC BY 4.0):
//  - GeoSphere Austria (staatlicher Wetterdienst): Vorhersage stündlich auf 1 km für gut 2 Tage,
//    Regen-Kurzfrist aus dem Radar alle 15 Minuten für 3 Stunden, gefallener Regen (INCA-Analyse aus Radar und Messstationen)
//  - MET Norway (norwegischer Wetterdienst, Modell von ECMWF): Tage 3 bis 9
// Die letzte Abfrage wird auf dem Gerät gemerkt, damit am Feld auch ohne Netz etwas da ist.
import { untrack } from 'svelte';
import { center, type LatLon } from './core/geo';
import { LIMITS, rateHour as rate, speed, type Hour, type Limits } from './core/spritzen';
import { days as mkDays, rateSpread, sunAlt, symbolMet, symbolOf, SPREAD, dayKey, type Day, type MetStep, type SpreadLimits, type Sym } from './core/wetter';
import { F, data, visibleFields } from './data.svelte';

/** Spritzgrenzen: Vorgabe, überschrieben durch die eigenen auf der Wetter-Seite (Zahnrad „Ampel“) */
export const limits = (): Limits => ({ ...LIMITS, ...(data.settings.spray ?? {}) });
export const spreadLimits = (): SpreadLimits => ({ ...SPREAD, ...(data.settings.spread ?? {}) });
export type Mode = 'spritzen' | 'streuen';
export const rateFor = (mode: Mode, h: WHour, next: WHour[]) => mode === 'streuen' ? rateSpread(h, next, spreadLimits()) : rate(h, next, limits());

export const SOURCE = 'GeoSphere Austria, Modell 1 km';
const GEO = 'https://dataset.api.hub.geosphere.at/v1/timeseries';
const MET = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
const KEY = 'agraropenWetter2';
const MIN = 60_000, FRESH = 30 * MIN;

export type WHour = Hour & { snow: number; cloud: number; sun: number; cape: number; sym: Sym; day: boolean };
export type Now15 = { t: string; rain: number };   // mm in 15 Minuten
export type Past = { date: string; rain: number };
type Store = { pos: LatLon | null; at: number; hours: WHour[]; met: MetStep[]; metAt: number; now: Now15[]; nowAt: number; past: Past[]; pastAt: number };
const empty = (): Store => ({ pos:null, at:0, hours:[], met:[], metAt:0, now:[], nowAt:0, past:[], pastAt:0 });

export const wetter = $state({ ...empty(), loading:false, error:'' });

/** Wo das Wetter abgefragt wird: ausgewählte Schläge, sonst alle */
export function placeOf(fieldIds?: string[]): LatLon | null {
  const fs = (fieldIds?.length ? fieldIds.map(id => F(id)!).filter(Boolean) : visibleFields()).filter(f => f.geom);
  return center(fs.map(f => f.geom![0]));
}
const near = (a: LatLon | null, b: LatLon) => !!a && Math.abs(a[0] - b[0]) < .01 && Math.abs(a[1] - b[1]) < .015;   // ~1 km

function readCache(): Store | null { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } }
function save() {
  const { loading, error, ...s } = wetter;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { }
}
async function get(url: string) {
  const r = await fetch(url, { signal:AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error('Wetterdienst antwortet nicht (' + r.status + ')');
  return r.json();
}

/** Vorhersage stündlich (GeoSphere, 1 km) */
async function geoHours(pos: LatLon): Promise<WHour[]> {
  const ps = ['2t', '2r', '10u', '10v', '10fg', 'tp', 'sf', 'tcc', 'sund', 'cape'];
  const j = await get(`${GEO}/forecast/nwp-v2-1h-1km?${ps.map(p => 'parameters=' + p).join('&')}&lat_lon=${pos[0].toFixed(4)},${pos[1].toFixed(4)}`);
  const p = j.features[0].properties.parameters, d = (k: string, i: number) => Number(p[k]?.data?.[i] ?? 0);
  return (j.timestamps as string[]).map((t, i) => {
    const ms = Date.parse(t) - 30 * MIN, day = sunAlt(ms, pos[0], pos[1]) > -3;   // Mitte der Stunde
    const h = { t, temp:d('2t', i), rh:d('2r', i), wind:speed(d('10u', i), d('10v', i)), gust:d('10fg', i), rain:Math.max(0, d('tp', i)),
      snow:Math.max(0, d('sf', i)), cloud:d('tcc', i), sun:d('sund', i), cape:d('cape', i), day };
    return { ...h, sym:symbolOf(h, day) };
  });
}
/** Tage 3–9 (MET Norway). Erst stündlich, dann in 6-Stunden-Schritten. */
async function metSteps(pos: LatLon): Promise<MetStep[]> {
  const j = await get(`${MET}?lat=${pos[0].toFixed(3)}&lon=${pos[1].toFixed(3)}`);
  const ts = j.properties.timeseries as any[], out: MetStep[] = [];
  let until = 0;   // bis wann schon abgedeckt (nichts doppelt zählen)
  for (const x of ts) {
    const d = x.data, inst = d.instant.details, ms = Date.parse(x.time);
    const step = d.next_1_hours ? 1 : d.next_6_hours ? 6 : 0;
    if (!step || ms < until) continue;
    until = ms + step * 3600_000;
    const n = step === 1 ? d.next_1_hours : d.next_6_hours;
    out.push({ t:x.time, hours:step, temp:inst.air_temperature, tmin:n.details?.air_temperature_min, tmax:n.details?.air_temperature_max,
      rain:n.details?.precipitation_amount ?? 0, prob:n.details?.probability_of_precipitation ?? null,
      wind:inst.wind_speed ?? 0, gust:inst.wind_speed_of_gust ?? inst.wind_speed ?? 0, sym:symbolMet(n.summary?.symbol_code) });
  }
  return out;
}
/** Regen der nächsten 3 Stunden aus dem Radar (GeoSphere Nowcast, 15 Minuten) */
async function nowcast(pos: LatLon): Promise<Now15[]> {
  const j = await get(`${GEO}/forecast/nowcast-v1-15min-1km?parameters=rr&lat_lon=${pos[0].toFixed(4)},${pos[1].toFixed(4)}`);
  const rr = j.features[0].properties.parameters.rr.data as number[];
  return (j.timestamps as string[]).map((t, i) => ({ t, rain:Math.max(0, rr[i] ?? 0) }));
}
/** Gefallener Regen der letzten `n` Tage je Tag (INCA: Radar + Messstationen) */
async function pastRain(pos: LatLon, n = 60): Promise<Past[]> {
  const end = new Date(), start = new Date(end.getTime() - n * 86400_000);
  start.setHours(0, 0, 0, 0);
  const iso = (d: Date) => d.toISOString().slice(0, 13) + ':00';
  const j = await get(`${GEO}/historical/inca-v2-1h-1km?parameters=tp&lat_lon=${pos[0].toFixed(4)},${pos[1].toFixed(4)}&start=${iso(start)}&end=${iso(end)}`);
  const tp = j.features[0].properties.parameters.tp.data as (number | null)[], sums = new Map<string, number>();
  (j.timestamps as string[]).forEach((t, i) => {
    const k = dayKey(Date.parse(t) - 30 * MIN);   // Wert gilt für die Stunde davor
    sums.set(k, (sums.get(k) ?? 0) + Math.max(0, tp[i] ?? 0));
  });
  return [...sums].map(([date, rain]) => ({ date, rain }));
}

let busy: Promise<void> | null = null;
/**
 * Alles laden, was veraltet ist. `force` = alles neu.
 * Läuft ohne Abhängigkeiten (untrack): wird es aus einem $effect aufgerufen, darf das Lesen und Schreiben von `wetter`
 * den Effekt nicht neu auslösen. Sonst schaukeln sich zwei Anzeigen mit verschiedenem Ort auf (Heute-Karte hinter dem
 * Erfassungs-Assistenten): jede stellt den Ort um, die andere zurück – endlos, jeder Schritt dauerte Sekunden.
 */
export function loadWetter(pos: LatLon | null = placeOf(), force = false) {
  return untrack(() => loadNow(pos, force));
}
function loadNow(pos: LatLon | null, force: boolean) {
  if (!pos) return Promise.resolve();
  const c = readCache();
  if (!near(wetter.pos, pos)) Object.assign(wetter, c && near(c.pos, pos) ? c : { ...empty(), pos });
  return busy ??= (async () => {
    const now = Date.now(), old = (at: number, f: number) => force || now - at > f;
    const jobs: Promise<unknown>[] = [];
    let err = '';
    const run = (f: () => Promise<void>) => jobs.push(f().catch(e => { err ||= String(e?.message ?? e); }));
    if (old(wetter.at, FRESH)) run(async () => { wetter.hours = await geoHours(pos); wetter.at = Date.now(); });
    if (old(wetter.metAt, 2 * FRESH)) run(async () => { wetter.met = await metSteps(pos); wetter.metAt = Date.now(); });
    if (old(wetter.nowAt, 10 * MIN)) run(async () => { wetter.now = await nowcast(pos); wetter.nowAt = Date.now(); });
    if (old(wetter.pastAt, 3 * 60 * MIN)) run(async () => { wetter.past = await pastRain(pos); wetter.pastAt = Date.now(); });
    if (!jobs.length) return;
    wetter.loading = true; wetter.error = ''; wetter.pos = pos;
    await Promise.all(jobs);
    wetter.error = err && !navigator.onLine ? 'Kein Netz' : err;
    wetter.loading = false;
    save();
  })().finally(() => { busy = null; });
}

/** Stunden ab jetzt mit Ampel */
export function upcoming(n = 24, mode: Mode = 'spritzen') {
  const now = Date.now() - 3600_000, hs = wetter.hours;
  const i0 = hs.findIndex(h => Date.parse(h.t) > now);
  if (i0 < 0) return [];
  return hs.slice(i0, i0 + n).map((h, k) => ({ ...h, r:rateFor(mode, h, hs.slice(i0 + k + 1)) }));
}
/** Wetter zu einem Zeitpunkt (lokal YYYY-MM-DDTHH:MM), wenn er in der Vorhersage liegt – wird bei der Arbeit gespeichert */
export function weatherAt(local: string) {
  const t = new Date(local).getTime(), hs = wetter.hours;
  const i = hs.findIndex(h => Math.abs(Date.parse(h.t) - 30 * MIN - t) <= 30 * MIN);
  return i < 0 ? null : { ...hs[i], r:rate(hs[i], hs.slice(i + 1), limits()) };
}
/** Tagesübersicht (bis 9 Tage) */
export const forecastDays = (): Day[] => mkDays(wetter.hours, wetter.met);
/** Tageswerte des Regens: gefallen und vorhergesagt */
export function rainSeries(back = 30) {
  const today = dayKey(Date.now()), from = dayKey(Date.now() - back * 86400_000);
  const past = wetter.past.filter(p => p.date >= from && p.date < today);
  const todayPast = wetter.past.find(p => p.date === today)?.rain ?? 0;
  // heute: schon gefallen + noch erwartet (Stunden ab jetzt)
  const rest = wetter.hours.filter(h => dayKey(Date.parse(h.t) - 30 * MIN) === today && Date.parse(h.t) > Date.now()).reduce((s, h) => s + h.rain, 0);
  const fut = forecastDays().filter(d => d.date > today).map(d => ({ date:d.date, rain:d.rain, prob:d.prob }));
  return { past, today:{ date:today, fell:todayPast, more:rest }, fut };
}
/** Regen in den nächsten 3 Stunden (Radar) */
export function nextRain() {
  const now = Date.now(), xs = wetter.now.filter(x => Date.parse(x.t) > now - 15 * MIN);
  const first = xs.find(x => x.rain >= .05);
  return { steps:xs, first:first ? Date.parse(first.t) - 15 * MIN : null, sum:xs.reduce((s, x) => s + x.rain, 0) };
}
