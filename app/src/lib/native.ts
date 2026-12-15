// Nur in der Android-App (Capacitor) bzw. im Desktop-Programm: dem eigenen Hof-Server über seinen Fingerabdruck vertrauen u. a.
// Im Browser ist isNative false und hier passiert nichts.
import { Capacitor, registerPlugin } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

/** Desktop-Programm (Tauri, desktop/src-tauri): Hof-Server-Anfragen laufen über Rust (desktop/src-tauri/src/hof.rs) */
type Tauri = { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> };
const tauri = (globalThis as any).__TAURI_INTERNALS__ as Tauri | undefined;
export const isDesktop = !!tauri;
/** Kann dem Hof-Server über den Fingerabdruck vertrauen und im Heimnetz suchen (Handy-App oder Desktop-Programm) */
export const hasPin = isNative || isDesktop;

/** Hof-Server auf diesem PC (nur Desktop-Programm unter Windows, desktop/src-tauri/src/dienst.rs) */
export type LocalServer = { installed: boolean; running: boolean; port: number; data?: string; unsupported?: boolean; keepAwake?: boolean | null };
export const localServer = {
  status: () => tauri ? tauri.invoke<LocalServer>('server_status') : Promise.resolve<LocalServer>({ installed:false, running:false, port:8443, unsupported:true }),
  /** einschalten (on) bzw. entfernen – das System fragt einmal nach Administrator-Rechten; liefert die Meldung */
  setup: (on: boolean) => tauri!.invoke<string>('server_setup', { on }),
  /** Port und „PC wach halten“ ändern, der Dienst startet neu */
  configure: (port: number, keepAwake: boolean) => tauri!.invoke<string>('server_configure', { port, keepAwake }),
};
export const onWindows = /Windows/.test(navigator.userAgent);

/** Update des Desktop-Programms selbst (desktop/src-tauri/src/update.rs) */
export type AppUpdate = { current: string; latest: string | null; notes: string; date: string; available: boolean; canInstall: boolean; error: string };
export const appUpdate = {
  status: () => tauri!.invoke<AppUpdate>('app_update_status'),
  /** lädt, prüft und installiert; das Fenster schließt sich dabei und kommt neu */
  install: () => tauri!.invoke<string>('app_update_install'),
};

/** Fehlercode, wenn der Hof-Server ein fremdes Zertifikat zeigt (HofPin.java CODE_PIN; am PC erkennt man es am Text aus hof.rs) */
export const PIN_FREMD = 'PIN_FREMD';
/** Fehler von HofPin.http bzw. hof_http als Error; fremdes Zertifikat bekommt code PIN_FREMD */
export function hofFehler(e: unknown): Error & { code?: string } {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  const code = typeof e === 'object' && e && 'code' in e ? (e as { code: unknown }).code : undefined;
  const fremd = code === PIN_FREMD || /Fingerabdruck (des Hof-Servers ist )?nicht gemerkt/.test(msg);
  return Object.assign(new Error(msg), fremd ? { code:PIN_FREMD } : {});
}

/** fetch für Anfragen an den Hof-Server – im Desktop-Programm über Rust, in der Handy-App über HofPin.http
 *  (beide vertrauen nur dem gemerkten Fingerabdruck; die WebView selbst nimmt kein selbst ausgestelltes Zertifikat an) */
export async function hofFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string; timeout?: number } = {}): Promise<Response> {
  let r: { status: number; body: string };
  if (tauri) {
    try { r = await tauri.invoke<{ status: number; body: string }>('hof_http', { req:{ url, method:init.method, headers:init.headers, body:init.body, timeout_ms:init.timeout } }); }
    catch (e) { throw hofFehler(e); }
  }
  else if (isNative) {
    try { r = await HofPin.http({ url, method:init.method ?? 'GET', headers:init.headers ?? {}, body:init.body, timeout:init.timeout ?? 60000 }); }
    catch (e) { throw hofFehler(e); }
  }
  else return fetch(url, { method:init.method, headers:init.headers, body:init.body, signal:AbortSignal.timeout(init.timeout ?? 60000) });
  return new Response(r.body, { status:r.status, headers:{ 'content-type':'application/json' } });
}

declare const __APP_VERSION__: string;
/** Version der App (aus app/package.json, beim Bauen eingesetzt) */
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

declare const __PLAY__: boolean;
/** Play-Variante (AGRAROPEN_PLAY=1 beim Bauen, tools/build-android.mjs): Updates nur über Google Play, kein APK-Hinweis und kein Download-Link */
export const PLAY: boolean = __PLAY__;

/** Neue APK im Browser des Handys herunterladen – Android installiert sie dann über die alte (gleicher Schlüssel, Daten bleiben).
 *  In der Play-Variante leer (dort wird der Knopf nie gezeigt und die Adresse fällt beim Bauen ganz weg). */
export const apkUrl = (version: string, name: string) => PLAY ? '' : `https://github.com/SkaFUU/AgrarOpen/releases/download/v${version}/${name}`;
/** a neuer als b? (1.2.10 > 1.2.9) */
export function newer(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}
/** Neuere APK laut Hof-Server: nur, wenn sie gezeigt werden darf (Handy-App, nicht aus Google Play) */
export function apkHinweis(st: { android?: { version: string; name: string } | null }, o: { native: boolean; play: boolean; version: string }) {
  return !o.play && o.native && st.android && newer(st.android.version, o.version) ? st.android : null;
}
/** Neuere APK laut Hof-Server (nur in der Handy-App außerhalb von Play, sonst null) */
export const newerApk = (st: { android?: { version: string; name: string } | null }) =>
  PLAY ? null : apkHinweis(st, { native:isNative, play:PLAY, version:APP_VERSION });

/** Drucken bzw. als PDF speichern. Im Android-WebView tut window.print() nichts – dort der Druckdienst
 *  (android/.../Drucken.java); das Versprechen erfüllt sich erst, wenn der Druck fertig oder abgebrochen ist. */
const Drucken = registerPlugin<{ seite(o: { titel: string }): Promise<void> }>('Drucken');
export async function printPage(titel = 'AgrarOpen') {
  if (isNative) { await Drucken.seite({ titel }); return; }
  // Browser: der Seitentitel wird beim „Als PDF speichern“ zum Dateinamen
  const alt = document.title;
  const zurueck = () => { document.title = alt; removeEventListener('afterprint', zurueck); };
  document.title = titel; addEventListener('afterprint', zurueck);
  window.print();
}

/** Handy-App: Datei (z. B. Beleg-PDF) im passenden Programm des Handys öffnen (android/.../Datei.java) */
const Datei = registerPlugin<{ oeffnen(o: { name: string; mime: string; data: string }): Promise<void> }>('Datei');
export async function openFile(name: string, mime: string, bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  await Datei.oeffnen({ name, mime, data:btoa(s) });
}

/** Desktop-Programm: https-Link im Standard-Browser (desktop/src-tauri/src/lib.rs open_url) */
export const openUrlDesktop = (url: string) => tauri!.invoke<void>('open_url', { url });

/** Adresse außerhalb der App öffnen (Capacitor gibt fremde Adressen an den Browser des Handys weiter) */
export const openExternal = (url: string) => { location.href = url; };

/** siehe android/app/src/main/java/io/github/skafuu/agraropen/HofPin.java */
export type Found = { ip: string; port: number; name: string; id: string; pin: string; release: string };
const HofPin = registerPlugin<{
  trust(o: { pin: string }): Promise<void>;
  probe(o: { url: string }): Promise<{ pin: string }>;
  discover(o: { hosts?: string[]; port?: number; ms?: number }): Promise<{ servers: Found[] }>;
  http(o: { url: string; method: string; headers: Record<string, string>; body?: string; timeout: number }): Promise<{ status: number; body: string }>;
}>('HofPin');

/** Hof-Server im Heimnetz suchen (UDP-Rundruf, nur in der Handy-App). Hof-Code kommt dabei nie mit. */
export async function discover(): Promise<Found[]> {
  if (!hasPin) return [];
  // zum Testen: localStorage 'ao-discover' = {"hosts":["10.0.2.2"],"port":9445} (Emulator) bzw. {"hosts":["127.0.0.1"],"port":9445}
  let test = {}; try { test = JSON.parse(localStorage.getItem('ao-discover') ?? '{}'); } catch { }
  try { return tauri ? await tauri.invoke<Found[]>('hof_discover', { ms:1500, ...test }) : (await HofPin.discover({ ms:1500, ...test })).servers; } catch { return []; }
}

/** Fingerabdruck aus dem QR-Code merken – ab dann keine Zertifikatswarnung für diesen Server */
export const trustPin = (pin: string) => tauri ? tauri.invoke<void>('hof_trust', { pin }) : isNative ? HofPin.trust({ pin }) : Promise.resolve();

/** Fingerabdruck des Zertifikats unter dieser Adresse nur lesen, NICHT merken (null = kein https oder nicht erreichbar) */
export async function probePin(url: string): Promise<string | null> {
  if (!hasPin || !url.startsWith('https://')) return null;
  try { return tauri ? await tauri.invoke<string>('hof_probe', { url }) : (await HofPin.probe({ url })).pin; } catch { return null; }
}
/** Ohne QR-Code (Adresse abgetippt): Fingerabdruck beim ersten Verbinden lesen und merken (wie bei SSH) */
// Nicht erreichbar: nichts merken und nicht werfen – serverInfo danach meldet „Hof-Server nicht erreichbar …“.
// (Vorher warf das PC-Programm hier einen reinen Text statt eines Error: das Formular zeigte dann gar keine Meldung.)
export async function trustAddress(url: string) {
  const pin = await probePin(url);
  if (pin) await trustPin(pin);
}

// QR-Code scannen: lib/ui/QrScanner.svelte (zxing-wasm, ab 0.1.29 ohne Google ML Kit)
