// Standort des Geräts. Browser geben ihn nur über https oder localhost frei.
// Bleibt auf dem Gerät (Karte, Schlag unter mir); gespeichert nur mit einem Foto (Aufnahmeort).
import { inRing, type LatLon } from './core/geo';
import { kompassRichtung, gpsFehler } from './core/standort';
import { visibleFields, isDemo } from './data.svelte';

export const gps = $state({ pos:null as LatLon | null, acc:null as number | null, err:null as 'verweigert' | 'kein' | null,
  heading:null as number | null, started:false });

export const gpsMoeglich = () => typeof navigator !== 'undefined' && !!navigator.geolocation && typeof window !== 'undefined' && window.isSecureContext;

let watch: number | null = null;
/** Standort beobachten; neu = nach einem Fehler noch einmal versuchen (z. B. inzwischen erlaubt) */
export function startGps(neu = false) {
  if (!gpsMoeglich() || (gps.started && !(neu && gps.err))) return;
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  gps.started = true;
  watch = navigator.geolocation.watchPosition(p => {
    gps.pos = [p.coords.latitude, p.coords.longitude];
    gps.acc = Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null;
    gps.err = null;
  }, e => { gps.err = gpsFehler(e.code); }, { enableHighAccuracy:true, maximumAge:10000 });
}

// Kompass (nur Handy, nur solange die Karte „Mein Standort“ zeigt): Blickrichtung für den Kegel, die Karte dreht sich nicht
let kompass: ((e: Event) => void) | null = null;
export function startKompass() {
  if (kompass || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
  const req = (window as any).DeviceOrientationEvent?.requestPermission;   // iOS fragt nach – Android nicht
  if (typeof req === 'function') req.call((window as any).DeviceOrientationEvent).catch(() => {});
  kompass = e => {
    const r = kompassRichtung(e as any, screen.orientation?.angle ?? 0);
    if (r !== null && (gps.heading === null || Math.abs(((r - gps.heading + 540) % 360) - 180) >= 2)) gps.heading = r;   // erst ab 2° neu zeichnen
  };
  window.addEventListener('deviceorientationabsolute', kompass, true);
  window.addEventListener('deviceorientation', kompass, true);
}
export function stopKompass() {
  if (!kompass) return;
  window.removeEventListener('deviceorientationabsolute', kompass, true);
  window.removeEventListener('deviceorientation', kompass, true);
  kompass = null; gps.heading = null;
}

/** Schlag, auf dem man gerade steht (im Musterhof nie, die Felder sind erfunden) */
export const fieldAtGps = () => !gps.pos || isDemo() ? undefined : visibleFields().find(f => f.geom && inRing(gps.pos!, f.geom[0]));
