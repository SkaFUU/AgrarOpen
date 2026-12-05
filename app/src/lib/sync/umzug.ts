// Hof-Server unter neuer Adresse (A16): Der Router hat ihm eine andere IP gegeben oder der Port wurde geändert.
// Übernommen wird eine neue Adresse nur, wenn dort DERSELBE Hof-Server läuft (gleiche Server-ID, bei bekanntem
// Fingerabdruck auch gleicher Pin) – ein fremder Server nie, weder von selbst noch von Hand.
import type { Found } from '../native';

type Ziel = { id: string; pin?: string };
/** Verbindung dieses Geräts: Adresse, Server-ID und (falls bekannt) Fingerabdruck des Zertifikats */
export type Verbindung = { url: string; server: string; pin?: string };

/** Läuft unter der Adresse derselbe Hof-Server? Ohne gemerkten Pin zählt die ID (TLS prüft in App/Programm ohnehin den gemerkten Pin). */
export const gleicherServer = (c: Pick<Verbindung, 'server' | 'pin'>, i: Ziel) =>
  !!c.server && i.id === c.server && (!c.pin || i.pin === c.pin);

/** Abstand zwischen zwei Suchen im WLAN – nur gesucht wird, wenn der Hof-Server nicht erreichbar ist */
export const UMZUG_ABSTAND = 60_000;
const ohneSchraegstrich = (u: string) => u.replace(/\/+$/, '');

/**
 * Sucher für die neue Adresse: höchstens einmal je `abstand` im WLAN suchen (discover), Treffer mit derselben Server-ID
 * über /api/info nachprüfen. Liefert die neue Adresse oder null.
 */
export function umzugSucher(d: { discover: () => Promise<Found[]>; info: (url: string) => Promise<Ziel>; jetzt?: () => number }, abstand = UMZUG_ABSTAND) {
  let zuletzt = -Infinity;
  return async (c: Verbindung): Promise<string | null> => {
    const t = (d.jetzt ?? Date.now)();
    if (t - zuletzt < abstand) return null;
    zuletzt = t;
    const alt = ohneSchraegstrich(c.url);
    for (const f of await d.discover().catch(() => [] as Found[])) {
      // Die Antwort im WLAN kann jeder schicken: nur ein Vorfilter, entschieden wird nach /api/info (über die geprüfte Verbindung)
      if (f.id !== c.server || (c.pin && f.pin !== c.pin)) continue;
      const url = `https://${f.ip}:${f.port}`;
      if (url === alt) continue;
      try { if (gleicherServer(c, await d.info(url))) return url; } catch { }
    }
    return null;
  };
}
