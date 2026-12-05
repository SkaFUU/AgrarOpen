// Spritzwetter: einfache Ampel aus Wind, Böen, Temperatur, Luftfeuchte und Regen.
// ORIENTIERUNGSWERTE aus der gängigen Beratung – die Auflagen auf dem Etikett des Mittels gehen immer vor.

export type Hour = { t: string; temp: number; rh: number; wind: number; gust: number; rain: number };  // °C, %, m/s, m/s, mm in dieser Stunde
export type Level = 0 | 1 | 2;   // 0 gut, 1 bedingt, 2 nicht spritzen
export type Rating = { level: Level; why: string[] };

export type Limits = { wind: number[]; gust: number[]; tempHi: number[]; tempLo: number; rh: number[]; rainNow: number; rainSoon: number };
export const LIMITS: Limits = {
  wind:[3, 5],      // m/s: bis 3 gut, bis 5 nur mit abdriftmindernden Düsen, darüber nicht
  gust:[7, 10],     // m/s Böen
  tempHi:[22, 25],  // °C: darüber verdunstet viel, Gefahr von Verbrennungen
  tempLo:3,         // °C: darunter wirken viele Mittel schlecht
  rh:[60, 40],      // %: unter 60 bedingt, unter 40 nicht
  rainNow:.2,       // mm in der Stunde: nass, nicht spritzen
  rainSoon:1        // mm in den nächsten 3 Stunden: Abwaschgefahr
};

/** Bewertung einer Stunde; `next` = die folgenden Stunden (für Regen danach); `L` = eigene Grenzen */
export function rateHour(h: Hour, next: Hour[] = [], L: Limits = LIMITS): Rating {
  const why: string[] = []; let level: Level = 0;
  const up = (l: Level, txt: string) => { if (l > level) level = l; why.push(txt); };
  const f1 = (x: number) => x.toFixed(1).replace('.', ',');
  if (h.wind > L.wind[1]) up(2, `Wind ${f1(h.wind)} m/s`); else if (h.wind > L.wind[0]) up(1, `Wind ${f1(h.wind)} m/s – nur abdriftmindernd`);
  if (h.gust > L.gust[1]) up(2, `Böen ${f1(h.gust)} m/s`); else if (h.gust > L.gust[0]) up(1, `Böen ${f1(h.gust)} m/s`);
  if (h.temp > L.tempHi[1]) up(2, `${Math.round(h.temp)} °C zu heiß`); else if (h.temp > L.tempHi[0]) up(1, `${Math.round(h.temp)} °C warm`);
  if (h.temp < L.tempLo) up(1, `${Math.round(h.temp)} °C kalt, schwächere Wirkung`);
  if (h.rh < L.rh[1]) up(2, `Luftfeuchte ${Math.round(h.rh)} %`); else if (h.rh < L.rh[0]) up(1, `Luftfeuchte ${Math.round(h.rh)} %`);
  if (h.rain > L.rainNow) up(2, `Regen ${f1(h.rain)} mm`);
  else { const soon = next.slice(0, 3).reduce((s, x) => s + x.rain, 0); if (soon > L.rainSoon) up(1, `Regen in den nächsten 3 Std. (${f1(soon)} mm)`); }
  return { level, why };
}

/** Wind aus Ost- und Nord-Anteil */
export const speed = (u: number, v: number) => Math.hypot(u, v);
/** Stundenregen aus aufsummiertem Niederschlag */
export const perHour = (acc: number[]) => acc.map((x, i) => i ? Math.max(0, x - acc[i - 1]) : 0);
