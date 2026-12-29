// O6: „Adresse ändern“ im Browser – dort gibt es keinen Fingerabdruck (Zertifikat bestätigt der Browser selbst), und die
// Kennung des Hof-Servers (/api/info, Suche) kennt jeder im Heimnetz. Bevor das Gerät seinen Schlüssel an die neue Adresse
// schickt, muss sich der Server ausweisen: HMAC über eine Zufallszahl mit dem Hash des Schlüssels, den nur der echte Hof-Server
// gespeichert hat (server/users.ts beweis). Der Schlüssel selbst verlässt das Gerät dabei nicht.
// Die angesprochene Adresse (Host[:Port]) gehört mit in den HMAC: Ein fremder Server kann die Prüfung nicht an den echten
// weiterreichen (der antwortet nur für eigene Adressen, und eine andere Adresse ergibt einen anderen Wert).

export const BEWEIS = 'agraropen-beweis-1';
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const enc = new TextEncoder();

/** Zufallszahl für eine Prüfung (hex, 32 Bytes) */
export const beweisNonce = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer);

/** Erwartete Antwort des echten Hof-Servers – gleich wie server/users.ts beweis (Schlüssel dort: sha256-hex des Tokens) */
export async function beweisMac(token: string, id: string, nonce: string, adresse: string): Promise<string> {
  const k = hex(await crypto.subtle.digest('SHA-256', enc.encode(token)));
  const key = await crypto.subtle.importKey('raw', enc.encode(k), { name:'HMAC', hash:'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${BEWEIS}|${id}|${nonce}|${adresse}`)));
}

/** Adresse, wie sie in den Beweis eingeht (Host[:Port] der URL, klein, ohne Standard-Port) */
export const beweisAdresse = (url: string) => new URL(url).host;

/** Zeichen für Zeichen gleich lang und gleich (ohne früh abzubrechen) */
export function gleich(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/**
 * Ergebnis der Prüfung: 'ok' = echter Hof-Server; 'fremd' = falsche Antwort oder kennt dieses Gerät nicht;
 * 'alt' = Hof-Server kann das noch nicht (vor 0.1.35: /api/beweis fällt dort unter „nur mit Schlüssel“ → 403).
 */
export function beweisUrteil(status: number, mac: unknown, erwartet: string): 'ok' | 'fremd' | 'alt' | 'adresse' {
  if (status === 403) return 'alt';
  if (status === 409) return 'adresse';   // Hof-Server kennt die Adresse nicht als eigene (z. B. Name fehlt in AGRAROPEN_NAMES)
  if (status !== 200 || typeof mac !== 'string') return 'fremd';
  return gleich(mac, erwartet) ? 'ok' : 'fremd';
}
