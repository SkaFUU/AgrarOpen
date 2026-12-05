// Wetter: Symbole, Tageswerte und die Streu-Ampel. Reine Rechnungen ohne Abruf, damit sie testbar sind.
import type { Hour, Level, Rating } from './spritzen';

export type Sym = 'sun' | 'moon' | 'partly' | 'partlyn' | 'cloud' | 'fog' | 'rain' | 'snow' | 'thunder';
export const SYM_TXT: Record<Sym, string> = { sun:'sonnig', moon:'klar', partly:'heiter', partlyn:'teils bewölkt', cloud:'bewölkt', fog:'Nebel',
  rain:'Regen', snow:'Schnee', thunder:'Gewitter' };

/** Sonnenhöhe in Grad (genau genug für Tag/Nacht) */
export function sunAlt(ms: number, lat: number, lon: number) {
  const d = ms / 86400_000 - 10957.5, rad = Math.PI / 180;            // Tage seit 1.1.2000 12 Uhr
  const g = (357.529 + .98560028 * d) * rad, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = (23.439 - .00000036 * d) * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}

/** Symbol aus Bewölkung, Niederschlag, Schnee und Gewitterenergie */
export function symbolOf(h: { rain: number; snow?: number; cloud?: number; cape?: number; rh: number; wind: number }, day: boolean): Sym {
  if ((h.snow ?? 0) >= .1) return 'snow';
  if (h.rain >= .1) return (h.cape ?? 0) > 800 && h.rain >= 1 ? 'thunder' : 'rain';
  if (h.rh >= 97 && h.wind < 2) return 'fog';
  const c = h.cloud ?? 50;
  return c < 25 ? (day ? 'sun' : 'moon') : c < 75 ? (day ? 'partly' : 'partlyn') : 'cloud';
}
/** Symbol des norwegischen Wetterdienstes (z. B. "lightrainshowers_day") auf unsere Symbole */
export function symbolMet(code: string | undefined): Sym {
  const c = code ?? '';
  if (c.includes('thunder')) return 'thunder';
  if (c.includes('snow') || c.includes('sleet')) return 'snow';
  if (c.includes('rain')) return 'rain';
  if (c.includes('fog')) return 'fog';
  if (c.startsWith('cloudy')) return 'cloud';
  const night = c.endsWith('_night') || c.endsWith('_polartwilight');
  if (c.startsWith('clearsky')) return night ? 'moon' : 'sun';
  return night ? 'partlyn' : 'partly';
}

/** Ein Tag der Vorhersage */
export type Day = { date: string; tmin: number; tmax: number; rain: number; prob: number | null; wind: number; gust: number; sym: Sym; src: 'geo' | 'met' };
/** Ein Vorhersage-Abschnitt (Stunde oder 6 Std.) des norwegischen Wetterdienstes */
export type MetStep = { t: string; hours: number; temp: number; tmin?: number; tmax?: number; rain: number; prob: number | null; wind: number; gust: number; sym: Sym };

const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export { dayKey };

/** Tage aus Stundenwerten (GeoSphere) und dahinter aus dem norwegischen Wetterdienst. Ein Tag zählt aus GeoSphere,
 *  wenn mindestens 18 seiner Stunden da sind. */
export function days(hours: (Hour & { sym: Sym })[], met: MetStep[], from = Date.now()): Day[] {
  const out = new Map<string, Day>(), today = dayKey(from);
  const g = new Map<string, (Hour & { sym: Sym })[]>();
  const mid = (t: string) => Date.parse(t) - 1800_000;   // Stundenwert gilt für die Stunde davor
  for (const h of hours) { const k = dayKey(mid(h.t)); if (k >= today) (g.get(k) ?? g.set(k, []).get(k)!).push(h); }
  for (const [k, hs] of g) {
    if (hs.length < 18 && k !== today) continue;
    const midday = hs.filter(h => { const x = new Date(mid(h.t)).getHours(); return x >= 9 && x <= 17; });
    out.set(k, { date:k, tmin:Math.min(...hs.map(h => h.temp)), tmax:Math.max(...hs.map(h => h.temp)), rain:hs.reduce((s, h) => s + h.rain, 0), prob:null,
      wind:Math.max(...hs.map(h => h.wind)), gust:Math.max(...hs.map(h => h.gust)), sym:worst((midday.length ? midday : hs).map(h => h.sym)), src:'geo' });
  }
  const m = new Map<string, MetStep[]>();
  for (const s of met) { const k = dayKey(Date.parse(s.t)); if (k >= today && !out.has(k)) (m.get(k) ?? m.set(k, []).get(k)!).push(s); }
  for (const [k, ss] of m) {
    const covered = ss.reduce((s, x) => s + x.hours, 0);
    if (covered < 12 && k !== today) continue;
    const mid = ss.filter(s => { const x = new Date(s.t).getHours(); return x >= 6 && x <= 14; });
    out.set(k, { date:k, tmin:Math.min(...ss.map(s => s.tmin ?? s.temp)), tmax:Math.max(...ss.map(s => s.tmax ?? s.temp)), rain:ss.reduce((s, x) => s + x.rain, 0),
      prob:ss.some(s => s.prob != null) ? Math.max(...ss.map(s => s.prob ?? 0)) : null,
      wind:Math.max(...ss.map(s => s.wind)), gust:Math.max(...ss.map(s => s.gust)), sym:worst((mid.length ? mid : ss).map(s => s.sym)), src:'met' });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}
/** Das „wichtigste“ Symbol eines Zeitraums: Niederschlag vor Wolken vor Sonne; bei Sonne/Wolken das häufigste */
function worst(ss: Sym[]): Sym {
  for (const s of ['thunder', 'snow', 'rain'] as Sym[]) if (ss.filter(x => x === s).length >= Math.max(1, ss.length / 6)) return s;
  const n = (s: Sym[]) => ss.filter(x => s.includes(x)).length;
  const sun = n(['sun', 'moon']), part = n(['partly', 'partlyn']), cl = n(['cloud', 'fog']);
  return cl >= sun && cl >= part ? (n(['fog']) > n(['cloud']) ? 'fog' : 'cloud') : part >= sun ? 'partly' : 'sun';
}

// ---- Streu-Ampel (Mineraldünger mit dem Schleuderstreuer) ----
// ORIENTIERUNGSWERTE: Wind verzieht das Streubild (v. a. beim Grenzstreuen), nasser Dünger klebt, Starkregen schwemmt ab,
// auf gefrorenen, schneebedeckten oder wassergesättigten Böden darf laut Nitrat-Aktionsprogramm nicht gedüngt werden.
export type SpreadLimits = { wind: number[]; rainNow: number[]; rain24: number; frost: number };
export const SPREAD: SpreadLimits = {
  wind:[5, 8],        // m/s: bis 5 gut, bis 8 nur mit Vorsicht (Grenzstreuen, Feinanteil), darüber nicht
  rainNow:[.5, 4],    // mm in der Stunde: nass → bedingt, Starkregen → nicht
  rain24:15,          // mm in den nächsten 24 Std.: Abschwemmgefahr
  frost:-2            // °C: darunter Boden vermutlich gefroren
};
export function rateSpread(h: Hour & { snow?: number }, next: Hour[] = [], L: SpreadLimits = SPREAD): Rating {
  const why: string[] = []; let level: Level = 0;
  const up = (l: Level, txt: string) => { if (l > level) level = l; why.push(txt); };
  const f1 = (x: number) => x.toFixed(1).replace('.', ',');
  if (h.wind > L.wind[1]) up(2, `Wind ${f1(h.wind)} m/s`); else if (h.wind > L.wind[0]) up(1, `Wind ${f1(h.wind)} m/s – Streubild leidet, Grenze vorsichtig`);
  if ((h.snow ?? 0) >= .1) up(2, 'Schneefall');
  if (h.rain > L.rainNow[1]) up(2, `Starkregen ${f1(h.rain)} mm`); else if (h.rain > L.rainNow[0]) up(1, `Regen ${f1(h.rain)} mm – Dünger wird nass`);
  if (h.temp < L.frost) up(1, `${Math.round(h.temp)} °C – Boden gefroren? Dann nicht düngen`);
  const r24 = next.slice(0, 24).reduce((s, x) => s + x.rain, 0);
  if (r24 > L.rain24) up(1, `${Math.round(r24)} mm Regen in 24 Std. – Abschwemmgefahr`);
  else if (r24 >= 2 && level === 0) why.push(`${f1(r24)} mm Regen danach – löst den Dünger gut`);
  else if (r24 < 1 && h.temp > 20) why.push('trocken und warm: Harnstoff gast leicht aus');
  return { level, why };
}
