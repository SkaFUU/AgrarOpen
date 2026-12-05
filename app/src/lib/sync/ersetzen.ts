// Anfrage zulassen mit „ersetzt bestehendes Gerät“: Hinweis, wenn das alte Gerät noch aktiv (nicht gesperrt) ist –
// es verliert dann seinen Schlüssel und gleicht nicht mehr ab. Bei einem gesperrten Gerät ist das ohnehin so.

/** Hinweistext für das gewählte Gerät, oder '' (nichts gewählt, unbekannt oder schon gesperrt) */
export function replaceWarning(devices: readonly { id: string; revoked?: boolean | number | null }[], id: string | undefined): string {
  if (!id) return '';
  const d = devices.find(x => x.id === id);
  return d && !d.revoked ? 'Das alte Gerät gleicht danach nicht mehr ab.' : '';
}
