// „Zulassen“ einer Anfrage mit „ersetzt Gerät …“: Hinweis, was mit dem alten Gerät passiert
// (server/users.ts approveRequest – das neue Gerät übernimmt Eintrag und Rechte, der alte Schlüssel gilt nicht mehr).

/**
 * Hinweistext für das gewählte Gerät, oder '' (nichts gewählt, unbekannt oder schon gesperrt).
 * O8: Was das alte Gerät noch nicht abgeglichen hat, kommt erst, wenn es dort neu verbunden wird (sync.svelte.ts connect behält es).
 */
export function replaceWarning(devices: readonly { id: string; revoked?: boolean | number | null }[], id: string | undefined): string {
  if (!id) return '';
  const d = devices.find(x => x.id === id);
  return d && !d.revoked ? 'Das alte Gerät gleicht danach nicht mehr ab. Was es noch nicht abgeglichen hat, schickt es erst, wenn es dort neu verbunden wird („Verbindung lösen“, dann neu verbinden).' : '';
}
