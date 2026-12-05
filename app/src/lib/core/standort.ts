// „Mein Standort“ auf der Karte (A13/5): reine Hilfen ohne Browser – Kompass-Richtung, Fehlerart, Meldung.
// Der Standort bleibt auf dem Gerät: nichts davon wird gespeichert oder geschickt.

/** Blickrichtung in Grad (0 = Norden, im Uhrzeigersinn) aus einem deviceorientation-Ereignis, oder null (kein Kompass).
 *  iOS: webkitCompassHeading. Android: nur „absolute“ Werte (deviceorientationabsolute), alpha zählt gegen den Uhrzeigersinn.
 *  bildschirm: Drehung des Bildschirms (screen.orientation.angle) – quer gehalten zeigt der Kegel trotzdem nach vorn. */
export function kompassRichtung(e: { alpha?: number | null; absolute?: boolean; webkitCompassHeading?: number | null }, bildschirm = 0): number | null {
  let h: number | null = null;
  if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading;
  else if (e.absolute && typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) h = 360 - e.alpha;
  if (h === null) return null;
  return Math.round((((h + bildschirm) % 360) + 360) % 360);
}

/** GeolocationPositionError.code → Art des Fehlers (1 = nicht erlaubt; sonst kein Signal/Zeit um) */
export const gpsFehler = (code: number): 'verweigert' | 'kein' => code === 1 ? 'verweigert' : 'kein';

export type StandortLage = { moeglich: boolean; err: 'verweigert' | 'kein' | null; pos: unknown };
/** Meldung beim Antippen von „Mein Standort“; null = Karte springt hin. Nichts davon hält etwas auf.
 *  warn: als Warnung zeigen (gelb), der Text nennt den Ausweg; „wird gesucht“ ist keine Warnung. */
export function standortMeldung(l: StandortLage): { text: string; warn: boolean } | null {
  if (!l.moeglich) return { text:'Standort nicht verfügbar – Ortung am Gerät einschalten bzw. die App statt des Browsers nutzen.', warn:true };
  if (l.err === 'verweigert') return { text:'Standort nicht verfügbar – in den Einstellungen des Geräts erlauben.', warn:true };
  if (!l.pos) return l.err === 'kein' ? { text:'Kein Standort-Signal – Ortung einschalten oder im Freien noch einmal tippen.', warn:true }
    : { text:'Standort wird gesucht …', warn:false };
  return null;
}
