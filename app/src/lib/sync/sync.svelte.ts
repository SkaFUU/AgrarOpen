// Abgleich mit dem Hof-Server: eigene Änderungen schicken, die der anderen Geräte holen.
// Läuft von selbst (nach Änderungen, beim Öffnen, wenn das Netz wiederkommt, jede Minute) – ohne Server bleibt alles lokal.
import { db, uid, now } from '../db/client';
import { load, hooks, data } from '../data.svelte';
import { encodeRow, decodeRow, markAllSql, nachholen, stufeFragen, CHUNK, NUR_CHEF, nurChefWegSql, nurChefZahlSql, NUR_CHEF_VACUUM } from './core';
import { readPair } from './pair';
import { hofAdresse } from './adresse';
import { farbUmstellung, farbUmstellungStmts } from '../kulturFarben';
import { hofFetch, hasPin, discover, probePin, PIN_FREMD } from '../native';
import { umzugSucher, gleicherServer } from './umzug';
import { behalten, behaltenBeiTake, einspielen } from './behalten';
import { beweisMac, beweisNonce, beweisUrteil, beweisAdresse } from './beweis';
import { say } from '../nav.svelte';

/** Rolle dieses Geräts am Hof-Server (siehe server/users.ts). Ohne Server: alles erlaubt. */
export type Role = 'chef' | 'mitarbeit' | 'ansehen';
export const ROLE_NAMES: Record<Role, string> = { chef:'Betriebsführer', mitarbeit:'Mitarbeiter', ansehen:'Nur ansehen' };
/** token = eigener Schlüssel dieses Geräts; me/meId/role = wie der Hof-Server dieses Gerät kennt;
 *  pin = Fingerabdruck seines Zertifikats (ab A16 gemerkt, für „Hof-Server unter neuer Adresse“) */
export type Conf = { url: string; code: string; server: string; name: string; dev: string; since: number; token?: string; me?: string; meId?: string; role?: Role; pin?: string };
/** code/local/addrs nur, wenn die App am Server-PC selbst läuft (http://127.0.0.1); pin = Fingerabdruck des Server-Zertifikats */
export type Info = { app: string; id: string; name?: string; fields: number; measures: number; code?: string;
  /** ab 0.1.35: liegt schon ein Betrieb am Server; verdeckt = fremdes Gerät, ohne Hofnamen, fields/measures nur 1/0 */
  daten?: boolean; verdeckt?: boolean; local?: boolean; release?: string; pin?: string; addrs?: string[];
  /** Datenbank-Stufe des Servers (ab 0.1.18) */
  schema?: number;
  /** wie der Server läuft (ab 0.1.11) – für den Hinweis, wo der Hof-Code steht */
  kind?: 'windows' | 'linux' | 'docker' | 'dev'; ct?: boolean;
  /** kann „Zugang anfragen“ (Bestätigung durch einen Betriebsführer statt Hof-Code) */
  zugang?: boolean;
  /** neuer Hof-Server ohne ein einziges Gerät: dieses Gerät kann den Hof einrichten und wird Betriebsführer (ab 0.1.23) */
  einrichten?: boolean };
/**
 * Welche Wege zeigt „Mit dem Hof-Server verbinden“? Neuer Hof-Server → nur „Hof einrichten“ (es gäbe niemanden, der eine Anfrage
 * bestätigt); sonst „Zugang anfragen“, wenn der Server es kann. Ältere Server ohne die Felder: wie bisher nur das Code-Feld.
 */
export function wege(i: Pick<Info, 'zugang' | 'einrichten' | 'local'>, fromQr = false) {
  const einrichten = i.einrichten === true;
  return { einrichten, anfragen:!einrichten && !!i.zugang && !i.local && !fromQr };
}
/** Welcher Weg bekommt den einen roten Hauptknopf? Mit Code, sobald einer da ist (Scan oder eingetippt) oder es keinen anderen Weg gibt. */
export const hauptWeg = (anfragen: boolean, ausQr: boolean, code: string): 'code' | 'anfragen' =>
  !anfragen || ausQr || !!code.trim() ? 'code' : 'anfragen';
/** Meldung bei falschem oder abgelaufenem Einladungs-Code – mit Ausweg */
export const TEXT_CODE_FALSCH = 'Der Code stimmt nicht oder die Einladung ist abgelaufen. Am Betriebsführer-Gerät eine neue Einladung erstellen lassen.';
/**
 * Nach einem QR-Code (Einladung oder Hof-Code) gleich verbinden, ohne Tippen – wie bei Unforget und Google.
 * Nur wenn es nichts zu entscheiden gibt: Der Hof-Server hat Daten (also „übernehmen“), dieses Gerät hat keine eigenen
 * (oder nur den Musterhof zum Ausprobieren), und der Server ist nicht neu. Sonst bleibt das Formular mit seinen Hinweisen.
 * Den Namen gibt die Einladung vor.
 */
export function sofortVerbinden(o: { serverData: boolean; localData: boolean; demo: boolean; einrichten: boolean }) {
  return !o.einrichten && o.serverData && (!o.localData || o.demo);
}
/**
 * Wo steht der Hof-Code dieses Servers? Nur noch am Server selbst (Konsole, Windows-Symbol) – er ist der Notweg, wenn kein
 * Betriebsführer-Gerät mehr da ist. Weitere Geräte kommen mit einer Einladung („Gerät hinzufügen“) oder „Zugang anfragen“.
 */
export function codeWhere(i: Info | null) {
  // voller Pfad: geht auch, wenn im Container der Suchpfad /usr/local/bin fehlt (Proxmox-Nummer steht links beim Container)
  if (i?.ct) return 'in Proxmox in der Konsole des Containers (oder in der Proxmox-Shell: pct exec <Nummer> -- /usr/local/bin/agraropen – die Nummer steht in Proxmox links beim Container)';
  if (i?.kind === 'linux') return 'am Server mit dem Befehl sudo agraropen';
  if (i?.kind === 'docker') return 'im Protokoll des Docker-Containers (docker logs)';
  // Windows: das PC-Programm hat kein Symbol neben der Uhr – dort AgrarOpen am Server-PC öffnen (das alte Symbol wird nicht mehr erwähnt)
  // („Auf diesem PC läuft schon ein Hof-Server“ → „Daten vom Hof-Server übernehmen“ meldet als Betriebsführer an, ohne Abtippen)
  if (i?.kind === 'windows') return 'am Server-PC: AgrarOpen dort öffnen, bei „Auf diesem PC läuft schon ein Hof-Server“ auf „Daten vom Hof-Server übernehmen“ tippen – das meldet den PC ohne Abtippen als Betriebsführer an';
  return 'am Server-PC (Windows: AgrarOpen dort öffnen, „Daten vom Hof-Server übernehmen“; Proxmox: Konsole des Containers; Linux: sudo agraropen)';
}
/** schema: Datenbank-Stufe des Hof-Servers (−1 = noch nicht gefragt, 0 = alter Server ohne Angabe) */
/** requests: offene Zugangs-Anfragen am Hof-Server (nur Betriebsführer, kommt mit dem Abgleich) */
export const sync = $state({ conf:null as Conf | null, busy:false, error:'', away:false, open:0, last:'', schema:-1, requests:0 });

/** Mit dem QR-Code geöffnet (…/#hof=CODE&k=…): Hof-Code merken, Link aus der Adresszeile nehmen */
export const pairing = $state({ code:'', pin:'' });
export function takePair() {
  const p = readPair(location.hash);
  if (!p) return false;
  pairing.code = p.code; pairing.pin = p.pin ?? '';
  history.replaceState(null, '', location.pathname + location.search);   // Hof-Code nicht in der Adresszeile stehen lassen
  return true;
}
/** Server nicht erreichbar (z. B. am Feld) – kein Fehler, nur später */
const away = (msg: string) => Object.assign(new Error(msg), { away:true });

async function readState() {
  const r = await db.all<{ k: string; v: string }>('SELECT k, v FROM sync_state');
  return Object.fromEntries(r.map(x => [x.k, x.v])) as Record<string, string>;
}
const writeState = (p: Record<string, string | number>) =>
  db.batch(Object.entries(p).map(([k, v]) => ({ sql:'INSERT OR REPLACE INTO sync_state (k, v) VALUES (?, ?)', params:[k, String(v)] })));

/**
 * Kann der Hof-Server Daten einer Stufe speichern? Sonst gingen sie beim Abgleich verloren (Funktion gesperrt).
 * 'ok' = ja (oder kein Hof-Server); 'alt' = der Hof-Server hat eine ältere Stufe (aktualisieren); 'weg' = seine Stufe ist noch nicht
 * bekannt, weil er seit dem App-Update nicht geantwortet hat. Die zuletzt bekannte Stufe wird gemerkt (sync_state „schema“),
 * damit offline am Feld nichts gesperrt ist, was der Server kann.
 */
export function serverKann(stufe: number): 'ok' | 'alt' | 'weg' {
  if (!sync.conf) return 'ok';
  if (sync.schema < 0) return 'weg';
  return sync.schema >= stufe ? 'ok' : 'alt';
}
/** Text für eine gesperrte Funktion („geht, sobald …“), undefined = nicht gesperrt */
export function sperrText(stufe: number): string | undefined {
  const k = serverKann(stufe);
  return k === 'weg' ? 'Hof-Server gerade nicht erreichbar – geht, sobald er wieder antwortet'
    : k === 'alt' ? 'geht, sobald der Hof-Server aktualisiert ist' : undefined;
}
/** Hof-Server hat eine ältere Stufe als diese App (Hinweis „zuerst den Hof-Server aktualisieren“) */
export const serverAelter = (appStufe: number) => !!sync.conf && sync.schema >= 0 && sync.schema < appStufe;
/** Stufe des Hof-Servers merken (auch über einen Neustart) */
async function setSchema(n: number) { sync.schema = n; await writeState({ schema:n }); }
const countOpen = async () => { sync.open = Number((await db.get('SELECT count(*) AS n FROM sync_out'))?.n ?? 0); };

const clean = hofAdresse;
const unreachable = (url: string) => `Hof-Server nicht erreichbar. Ist er eingeschaltet und bist du im selben WLAN? ${hasPin ? '' : `Beim ersten Mal ${url} einmal im Browser öffnen und die Zertifikatswarnung bestätigen.`}`;
export const TEXT_PIN_FREMD = 'Hof-Server meldet sich mit einem anderen Zertifikat – neu koppeln?';
/** Fehler aus hofFetch: fremdes Zertifikat ist ein echter Fehler (wird angezeigt), alles andere „nicht erreichbar“ (kommt später) */
export const hofNichtDa = (e: unknown, url: string) =>
  (e as { code?: string } | null)?.code === PIN_FREMD ? Object.assign(new Error(TEXT_PIN_FREMD), { fremd:true }) : away(unreachable(url));

const authOf = (c: { code?: string; token?: string }): Record<string, string> => c.token ? { 'x-hof-token':c.token } : c.code ? { 'x-hof-code':c.code } : {};
/**
 * Was ist unter dieser Adresse? Hofname und Anzahlen nennt der Hof-Server (ab 0.1.35) nur verbundenen Geräten –
 * darum unter der eigenen Adresse den Schlüssel mitschicken (sonst nur „hat Daten“, siehe Info.verdeckt).
 */
export async function serverInfo(url: string, als?: { code?: string; token?: string }): Promise<Info> {
  const u = clean(url), c = sync.conf;
  const auth = als ? authOf(als) : c && c.url === u ? authOf(c) : {};
  let r: Response;
  try { r = await hofFetch(u + '/api/info', { headers:auth, timeout:6000 }); } catch (e) { throw hofNichtDa(e, u); }
  const j = await r.json().catch(() => null);
  if (!j || j.app !== 'AgrarOpen') throw new Error('Unter dieser Adresse läuft kein AgrarOpen Hof-Server.');
  return j;
}

async function api(c: Pick<Conf, 'url' | 'code' | 'token'>, path: string, body: unknown) {
  let r: Response;
  const auth = authOf(c);
  try {
    r = await hofFetch(c.url + path, { method:'POST', headers:{ 'content-type':'application/json', ...auth }, body:JSON.stringify(body), timeout:60000 });
  } catch (e) { throw hofNichtDa(e, c.url); }
  const j = await r.json().catch(() => null);
  if (r.status === 403) throw new Error(c.token ? (j?.error === 'Gerät gesperrt' ? 'Dieses Gerät ist am Hof-Server gesperrt. Der Betriebsführer kann es wieder freigeben.'
      // entfernt oder durch ein neues Gerät ersetzt: Freigeben geht nicht mehr, nur neu verbinden
      : j?.error === 'Gerät unbekannt' ? 'Dieses Gerät ist am Hof-Server nicht mehr eingetragen (entfernt oder durch ein neues Gerät ersetzt). Zum Weiterarbeiten „Verbindung lösen“ und neu verbinden – noch nicht abgeglichene Einträge bleiben dabei erhalten.'
      : j?.error ?? 'Nicht erlaubt.')
    : path === '/api/join' ? TEXT_CODE_FALSCH : 'Der Hof-Code stimmt nicht.');
  if (!r.ok) throw new Error(j?.error ? 'Hof-Server: ' + j.error : 'Hof-Server meldet einen Fehler (' + r.status + ').');
  return j;
}

/** Name, unter dem sich ein Gerät meldet, wenn keiner angegeben ist */
const defaultName = () => /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Handy' : 'PC';
/** Gerät beim Hof-Server anmelden: Hof-Code oder Einladung → eigener Schlüssel und Rolle */
async function joinServer(url: string, code: string, name: string) {
  const r = await api({ url, code:'' }, '/api/join', { code, name:name.trim() || defaultName() });
  return { token:r.token as string, me:r.me.name as string, meId:r.me.id as string, role:r.me.role as Role };
}

/** Neuen Hof-Server einrichten: dieses Gerät wird Betriebsführer (geht nur, solange der Server noch kein Gerät kennt) */
export async function setupServer(url: string, name: string): Promise<Joined> {
  const u = clean(url);
  let r: Response;
  try { r = await hofFetch(u + '/api/setup', { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ name:name.trim() || defaultName() }), timeout:20000 }); }
  catch (e) { throw hofNichtDa(e, u); }
  const j = await r.json().catch(() => null);
  if (r.status === 403) throw new Error('Dieser Hof ist schon eingerichtet – ein anderes Gerät war schneller. Bitte „Zugang anfragen“ und dort bestätigen lassen.');
  if (!r.ok || !j?.token) throw new Error('Hof-Server meldet einen Fehler (' + r.status + ').');
  return { token:j.token, me:j.me.name, meId:j.me.id, role:j.me.role };
}

/** Antwort auf eine Anfrage: id + secret (zum Abholen des Schlüssels) und die Prüfzahl, die auch der Betriebsführer sieht */
export type Anfrage = { id: string; secret: string; check: string };
export type Joined = Awaited<ReturnType<typeof joinServer>>;
/** Zugang anfragen (ohne Hof-Code): ein Betriebsführer bestätigt an seinem Gerät */
export async function requestAccess(url: string, name: string): Promise<Anfrage> {
  const u = clean(url);
  let r: Response;
  try { r = await hofFetch(u + '/api/request', { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ name:name.trim() || defaultName() }), timeout:20000 }); }
  catch (e) { throw hofNichtDa(e, u); }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.id) throw new Error(r.status === 403 || r.status === 404 ? 'Dieser Hof-Server kann das noch nicht – Hof-Server aktualisieren, dann geht es ohne Code. Bis dahin mit dem Hof-Code verbinden.'
    : 'Hof-Server meldet einen Fehler (' + r.status + ').');
  return j;
}
/** Stand der Anfrage: wartet, abgelehnt, abgelaufen – oder bestätigt mit eigenem Schlüssel und Rolle (kommt nur einmal) */
export async function requestCheck(url: string, a: Anfrage): Promise<{ status: 'wait' | 'denied' | 'expired' } | { status: 'ok'; joined: Joined }> {
  const u = clean(url);
  let r: Response;
  try { r = await hofFetch(u + '/api/request/status', { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ id:a.id, secret:a.secret }), timeout:20000 }); }
  catch (e) { throw hofNichtDa(e, u); }
  const j = await r.json().catch(() => null);
  if (j?.status === 'ok' && j.token) return { status:'ok', joined:{ token:j.token, me:j.me.name, meId:j.me.id, role:j.me.role } };
  return { status:j?.status === 'wait' || j?.status === 'denied' ? j.status : 'expired' };
}

/** „Abbrechen“: offene Anfrage am Hof-Server zurückziehen. Ältere Hof-Server kennen das nicht (403) – dann still weiter, sie läuft dort ab. */
export async function requestCancel(url: string, a: Pick<Anfrage, 'id' | 'secret'>): Promise<boolean> {
  try {
    const r = await hofFetch(clean(url) + '/api/request/cancel', { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ id:a.id, secret:a.secret }), timeout:8000 });
    return r.ok;
  } catch { return false; }
}

/** Rolle dieses Geräts (ohne Hof-Server: Betriebsführer) */
export const role = (): Role => sync.conf?.role ?? 'chef';

/**
 * Feld-Modus: Haben zwei Geräte die letzten Schläge eines Auftrags gleichzeitig erledigt, hat keines ihn geschlossen (jedes sah noch
 * einen offenen Schlag). Nach dem Abgleich sieht dieses Gerät alle erledigt und schließt ihn – damit ältere Apps ihn nicht weiter zeigen.
 * Gleich auf mehreren Geräten ist unschädlich (deleted = 1 bleibt deleted = 1).
 */
export async function fertigeAuftraegeSchliessen() {
  if (!can.enter() || !data.planFertig.length) return;
  const t = now();
  await db.batch(data.planFertig.map(id => ({ sql:'UPDATE plan SET deleted = 1, updated = ? WHERE id = ? AND deleted = 0', params:[t, id] })));
  await load();
}
/**
 * Neue Standard-Farben der Kulturen (A13) übernehmen – nur wo die Farbe noch genau die alte Standard-Farbe ist (lib/kulturFarben.ts).
 * Jedes Gerät selbst, ohne neuen Zeitstempel und ohne Merkliste (A13-M1): eine echte Wahl gewinnt beim Abgleich immer.
 * Beim Start und nach jedem Abgleich mit Neuem (falls wieder eine alte Standard-Farbe hereinkam).
 */
export async function farbenNachziehen() {
  const u = farbUmstellung(Object.values(data.crops));
  if (!u.length) return;
  try { await db.batch(farbUmstellungStmts(u)); await load(); }
  catch (e) { console.warn('Kultur-Farben nicht umgestellt', e); }   // nur Optik – darf den Start nie aufhalten
}
/** Was darf dieses Gerät? Die App blendet aus, der Hof-Server prüft. */
export const can = {
  setup:() => role() === 'chef',            // Einrichten, Stammdaten, Geräte verwalten, Server aktualisieren
  enter:() => role() !== 'ansehen',         // Arbeiten eintragen, Fotos
  /** Arbeit ändern/löschen: Betriebsführer alle, Mitarbeiter nur selbst eingetragene */
  editMeasure:(m: { enteredDev?: string | null }) => role() === 'chef' || (role() === 'mitarbeit' && !!m.enteredDev && m.enteredDev === sync.conf?.meId),
};
/** Für „eingetragen von“ bei neuen Arbeiten */
export const enteredBy = () => sync.conf?.meId ? { by:sync.conf.me ?? '', dev:sync.conf.meId } : null;

export type UpdateState = { current: string; kind: 'windows' | 'linux' | 'docker' | 'dev'; service?: boolean; latest: string | null; notes: string; date: string | null;
  available: boolean; canInstall: boolean; checked: string; busy: '' | 'check' | 'download' | 'install'; error: string; last: { ok: boolean; error?: string; version?: string } | null;
  android?: { version: string; name: string } | null };
export type DeviceRow = { id: string; name: string; role: Role; created: string; seen: string | null; revoked: number };
export type InviteRow = { code: string; name: string; role: Role; created: string; expires: string };
/** offene Anfrage „Zugang anfragen“: check = Prüfzahl, die auch am anfragenden Gerät steht */
export type RequestRow = { id: string; name: string; ip: string | null; created: string; expires: string; check: string };
export type DevicesState = { devices: DeviceRow[]; invites: InviteRow[]; requests?: RequestRow[]; me: { id: string; name: string; role: Role }; code: string };
/** Geräte und Einladungen (nur Betriebsführer). Ohne action: Liste; invite liefert { code, expires, role } */
export async function devicesApi(action: Record<string, unknown> = {}): Promise<any> {
  const c = sync.conf; if (!c) throw new Error('Nicht mit einem Hof-Server verbunden.');
  const r = await api(c, '/api/devices', action);
  if (r.code && c.code !== r.code && c.role === 'chef') { c.code = r.code; await writeState({ code:r.code }); }   // Hof-Code neu erzeugt
  if (Array.isArray(r.requests)) sync.requests = r.requests.length;
  return r;
}

/** Update des Hof-Servers: Stand abfragen, nachsehen lassen oder installieren */
export async function serverUpdate(action?: 'check' | 'install'): Promise<UpdateState> {
  const c = sync.conf; if (!c) throw new Error('Nicht mit einem Hof-Server verbunden.');
  return api(c, '/api/update', { action });
}

/** Satellit (A11): Stand am Hof-Server; „jetzt“ = Nachsehen starten (nur Betriebsführer, läuft im Hintergrund weiter) */
export async function satellitApi(action?: 'jetzt'): Promise<{ laeuft: boolean; stand: unknown }> {
  const c = sync.conf; if (!c) throw new Error('Nicht mit einem Hof-Server verbunden.');
  return api(c, '/api/satellit', { action });
}

/**
 * Mit einem Hof-Server verbinden.
 * take = Daten vom Server übernehmen (was auf diesem Gerät ist, wird ersetzt), give = eigene Daten auf den (leeren) Server.
 */
let connecting = false;
export async function connect(url: string, code: string, how: 'take' | 'give', person = '', joined?: Joined) {
  if (connecting) return;   // doppelt getippt
  connecting = true;
  try {
    const u = clean(url), c = code.trim().toUpperCase(), info = await serverInfo(u);
    // mit Code: prüft den Code, liefert Schlüssel und Rolle; nach einer bestätigten Anfrage ist beides schon da (kein Hof-Code am Gerät)
    const j = joined ?? await joinServer(u, c, person);
    if (how !== 'take' && j.role !== 'chef') how = 'take';   // nur der Betriebsführer schickt einen ganzen Betrieb hinauf
    // Läuft gerade noch ein Abgleich (alte Verbindung, Zeitgeber), erst den fertig werden lassen –
    // sonst würde der eigene Abgleich unten übersprungen und die App bliebe leer (Willkommen-Seite)
    sync.conf = null; clearTimeout(timer);
    await running;
    // O8: wieder mit demselben Hof (z. B. nach „Gerät unbekannt“, ersetzt oder entfernt): Nicht Abgeglichenes nicht mitlöschen
    const st = await readState();
    const offen = behaltenBeiTake(how, st.server || st.vorher, info.id) ? behalten(await db.syncTake(Infinity), j.role) : null;
    if (how === 'take') await db.wipe(); else await db.run(markAllSql());
    // Hof-Code nur beim Betriebsführer merken (für „Weiteres Gerät verbinden“); Mitarbeiter haben nur ihren Schlüssel
    // Hofname erst mit dem neuen Schlüssel (fremden Geräten nennt ihn der Hof-Server nicht)
    const name = info.name || (await serverInfo(u, j).catch(() => null))?.name || '';
    const conf: Conf = { url:u, code:j.role === 'chef' && !joined ? c : '', server:info.id, name, dev:uid('d'), since:0, ...j, ...(info.pin ? { pin:info.pin } : {}) };
    await writeState({ ...conf });
    // Stufe des Servers gleich übernehmen (sonst bleiben Bio/Zukauf bis zum nächsten App-Start gesperrt)
    sync.conf = conf; await setSchema(info.schema ?? 0); checked = true;
    await syncNow();
    // erst nach dem Holen einspielen (Verweise auf Schläge usw. sind dann da); die jüngere Fassung gilt, dann gleich schicken
    let n = 0;
    if (offen?.rows.length) { n = await einspielen(db, offen); await syncNow(); }
    await load();
    return n;
  } finally { connecting = false; }
}

/** Verbindung lösen – die Daten bleiben auf dem Gerät */
export async function disconnect() {
  // Hof merken: verbindet das Gerät wieder mit demselben, bleibt Nicht-Abgeglichenes erhalten (connect, O8)
  if (sync.conf?.server) await writeState({ vorher:sync.conf.server });
  await db.run("DELETE FROM sync_state WHERE k IN ('url', 'code', 'server', 'name', 'since', 'token', 'me', 'meId', 'role', 'schema', 'pin')");
  sync.conf = null; sync.error = ''; sync.schema = -1;
}

/** Der Hof-Server ist unter einer neuen Adresse (Port am eigenen PC geändert) – Verbindung und Daten bleiben */
export async function changeUrl(url: string) {
  const c = sync.conf; if (!c) return;
  c.url = clean(url); checked = false;
  await writeState({ url:c.url });
}

/**
 * „Adresse ändern“ von Hand (Geräte & Hof-Server): nur übernehmen, wenn dort derselbe Hof-Server läuft. Jedes Gerät für sich.
 * Kein trustAddress: Ein neuer Fingerabdruck würde einen fremden Server vertrauenswürdig machen; derselbe Server hat denselben.
 */
export async function adresseAendern(url: string) {
  const c = sync.conf; if (!c) throw new Error('Nicht mit einem Hof-Server verbunden.');
  let info: Info;
  try { info = await serverInfo(url); }
  catch (e) {
    // App/Programm: Ein fremdes Zertifikat lässt die Verbindung gar nicht zu – dann den Grund nennen statt „nicht erreichbar“
    const pin = c.pin ? await probePin(clean(url)) : null;
    if (pin && pin !== c.pin) throw new Error('Das ist ein anderer Hof-Server.');
    throw e;
  }
  if (!gleicherServer(c, info)) throw new Error('Das ist ein anderer Hof-Server.');
  // Browser: kein Fingerabdruck, die Kennung ist öffentlich – erst ausweisen lassen, bevor der Schlüssel dorthin geht (O6)
  if (!hasPin) await ausweisen(clean(url), c);
  await changeUrl(url);
  sync.error = '';
  await syncNow();
}

export const TEXT_NICHT_AUSGEWIESEN = 'Der Server unter dieser Adresse konnte nicht beweisen, dass er dein Hof-Server ist. Adresse nicht übernommen.';
export const TEXT_BEWEIS_ALT = 'Der Hof-Server unter dieser Adresse ist zu alt, um sich auszuweisen. Zuerst den Hof-Server aktualisieren (am Server-PC), dann die Adresse nochmal ändern.';
export const TEXT_BEWEIS_ADRESSE = 'Der Hof-Server kennt diese Adresse nicht als seine eigene. Adresse nicht übernommen. Die Adresse aus „Andere Geräte verbinden“ am Server-PC verwenden oder dort in AGRAROPEN_NAMES eintragen.';
async function ausweisen(u: string, c: Conf) {
  // Verbindung von vor 0.1.7 ohne eigenen Schlüssel (sehr alt): dann nur neu verbinden
  if (!c.token || !c.meId) throw new Error('Dieses Gerät hat noch keinen eigenen Schlüssel am Hof-Server – „Verbindung lösen“ und neu verbinden.');
  if (!globalThis.crypto?.subtle) throw new Error(TEXT_NICHT_AUSGEWIESEN);   // nur über https/localhost – sonst lieber nicht übernehmen
  const nonce = beweisNonce(), adresse = beweisAdresse(u);
  let r: Response;
  try { r = await hofFetch(u + '/api/beweis', { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ id:c.meId, nonce, adresse }), timeout:15000 }); }
  catch (e) { throw hofNichtDa(e, u); }
  const j = await r.json().catch(() => null);
  const urteil = beweisUrteil(r.status, j?.mac, await beweisMac(c.token, c.meId, nonce, adresse));
  if (urteil === 'alt') throw new Error(TEXT_BEWEIS_ALT);
  if (urteil === 'adresse') throw new Error(TEXT_BEWEIS_ADRESSE);
  if (urteil !== 'ok') throw new Error(TEXT_NICHT_AUSGEWIESEN);
}

// Hof-Server nicht erreichbar: höchstens einmal je Minute im WLAN nach demselben Server (ID, Pin) unter neuer Adresse suchen
const umzug = umzugSucher({ discover, info:serverInfo });
async function umzugPruefen(c: Conf) {
  if (!hasPin || !navigator.onLine) return;
  const neu = await umzug(c);
  if (!neu || sync.conf !== c) return;
  await changeUrl(neu);
  say('Hof-Server unter neuer Adresse gefunden.');
  soon(300);
}

let checked = false;   // einmal je Start prüfen, ob unter der Adresse noch derselbe Server läuft
let running: Promise<void> | null = null;
/** Abgleichen. Läuft schon einer, auf den warten statt einen zweiten zu starten. */
export function syncNow(): Promise<void> {
  if (running) return running;
  if (!sync.conf) return Promise.resolve();
  running = syncOnce().finally(() => { running = null; });
  return running;
}
async function syncOnce() {
  const c = sync.conf;
  if (!c) return;
  if (!navigator.onLine) { sync.away = true; await countOpen(); return; }
  sync.busy = true; sync.error = '';
  let fremd = false;
  try {
    // „Neu beginnen“ oder eine eingespielte Sicherung löscht die Verbindung – dann nichts schicken
    if ((await readState()).server !== c.server) { sync.conf = null; return; }
    if (stufeFragen(checked, sync.schema, data.info.schema)) {
      const info = await serverInfo(c.url);
      if (info.id !== c.server) throw new Error('Unter der Adresse läuft ein anderer Hof-Server. Bitte unter „Geräte & Hof-Server“ neu verbinden.');
      await setSchema(info.schema ?? 0);
      if (info.name && info.name !== c.name) { c.name = info.name; await writeState({ name:info.name }); }
      // Fingerabdruck merken (Verbindungen von vor A16 haben keinen) – für „Hof-Server unter neuer Adresse“
      if (info.pin && !c.pin) { c.pin = info.pin; await writeState({ pin:info.pin }); }
      checked = true;
    }
    // Verbunden mit einer App bis 0.1.6 (nur Hof-Code): einmal einen eigenen Schlüssel holen – als Betriebsführer
    if (!c.token) {
      const j = await joinServer(c.url, c.code, defaultName());
      Object.assign(c, j); await writeState(j);
    }
    let changed = 0;
    // Nach einem Update der App-Datenbank (neue Stufe, siehe db/worker.ts migrate) oder an einem älteren Hof-Server:
    // „vollständiges Nachholen offen“ merken und erst ausführen, wenn der Server die Stufe dieses Geräts hat –
    // dann alles holen und (Betriebsführer) alles nochmal schicken; beide Seiten ergänzen nur leere Spalten.
    const plan = nachholen((await readState()).repull === '1', sync.schema, data.info.schema);
    if (plan === 'merken') await writeState({ repull:'1' });
    const repull = plan === 'jetzt';
    if (repull) {
      c.since = 0;
      if (!c.role || c.role === 'chef') await db.run(markAllSql());
    }
    for (;;) {   // schicken, in Paketen von wenigen MB (Fotos)
      // Zeilen neuer Tabellen bleiben vorgemerkt, solange der Hof-Server älter ist (würden dort sonst still verworfen)
      const t = await db.syncTake(CHUNK, sync.schema);
      if (!t.rows.length) break;
      const r = await api(c, '/api/push', { dev:c.dev, rows:t.rows.map(x => ({ tbl:x.tbl, row:encodeRow(x.row) })), ...(repull ? { alle:true } : {}) });
      await db.syncDone(t.sent);
      // abgelehnt (Rolle) oder vom Server ergänzt: dessen Fassung übernehmen
      if (r.back?.length) changed += await db.syncForce(r.back.map((x: any) => ({ tbl:x.tbl, pk:x.pk, row:x.row ? decodeRow(x.row) : undefined })));
      if (!t.more) break;
    }
    for (;;) {   // holen
      const p = await api(c, '/api/pull', { dev:c.dev, since:c.since, ...(repull ? { alle:true } : {}) });
      if (p.rows.length) changed += await db.syncApply(p.rows.map((x: any) => ({ tbl:x.tbl, row:decodeRow(x.row) })), repull);
      c.since = p.rev; await writeState({ since:p.rev });
      // Rolle oder Name hat der Betriebsführer geändert. Neu Betriebsführer: Pacht nachholen (bekam das Gerät bisher nicht)
      if (p.me && (p.me.role !== c.role || p.me.name !== c.me)) {
        if (p.me.role === 'chef' && c.role && c.role !== 'chef') await writeState({ pachtHolen:'1' });
        c.role = p.me.role; c.me = p.me.name; await writeState({ role:p.me.role, me:p.me.name });
      }
      // offene Zugangs-Anfragen (nur an Betriebsführer; ein älterer Hof-Server schickt das Feld nicht)
      sync.requests = typeof p.requests === 'number' && c.role === 'chef' ? p.requests : 0;
      if (!p.more) break;
    }
    if (repull) await db.run("DELETE FROM sync_state WHERE k = 'repull'");
    changed += await pachtAbgleich(c);
    sync.last = new Date().toISOString(); sync.away = false; await writeState({ last:sync.last });
    if (changed) { quiet = true; await load(); quiet = false; await fertigeAuftraegeSchliessen(); await farbenNachziehen(); }
  } catch (e: any) {
    if (e?.away) sync.away = true;                  // kein Netz oder Server daheim nicht erreichbar: kein Fehler, kommt später
    else { sync.error = String(e?.message ?? e); fremd = !!e?.fremd; }
  } finally {
    sync.busy = false;
    await countOpen();
  }
  // auch bei fremdem Zertifikat suchen: unter der alten Adresse kann jetzt ein anderes Gerät antworten (Hof-Server hat neue IP).
  // umzugPruefen übernimmt nur denselben Server (ID und Pin) – findet es ihn, verschwindet der Hinweis beim nächsten Abgleich.
  if ((sync.away || fremd) && sync.conf === c) await umzugPruefen(c).catch(() => {});
}

/**
 * Pacht sieht nur der Betriebsführer (der Hof-Server schickt sie nur ihm, server/abgleich.ts).
 * Anderes Gerät (z. B. vom Betriebsführer zum Mitarbeiter gemacht): vorhandene Pacht hier löschen – ohne Abgleich, auch aus der
 * Sicherung danach. Gerade Betriebsführer geworden: die Pacht einmal vom Hof-Server holen. Gibt die Zahl geänderter Zeilen zurück.
 */
async function pachtAbgleich(c: Conf): Promise<number> {
  if (data.info.schema < 18 || sync.schema < 18 || !c.role) return 0;
  if (c.role !== 'chef') {
    const n = Number((await db.get(nurChefZahlSql()))?.n ?? 0);
    if (n) { await db.run(nurChefWegSql()); await db.run(NUR_CHEF_VACUUM); }
    return n;
  }
  if ((await readState()).pachtHolen !== '1') return 0;
  let n = 0, since = 0;
  for (;;) {
    const p = await api(c, '/api/pull', { dev:c.dev, since, nur:NUR_CHEF });
    if (p.rows.length) n += await db.syncApply(p.rows.map((x: any) => ({ tbl:x.tbl, row:decodeRow(x.row) })));
    since = p.rev;
    if (!p.more) break;
  }
  await db.run("DELETE FROM sync_state WHERE k = 'pachtHolen'");
  return n;
}

// --- von selbst abgleichen ---
let timer: ReturnType<typeof setTimeout> | undefined, quiet = false;
const soon = (ms: number) => { clearTimeout(timer); timer = setTimeout(syncNow, ms); };
/** Änderung ohne load() (Fotos): wie nach anderen Änderungen bald abgleichen – sonst erst beim nächsten Minutentakt oder Öffnen */
export function syncSoon() { countOpen(); if (sync.conf) soon(3000); }
export async function initSync() {
  const s = await readState();
  sync.last = s.last ?? '';
  // zuletzt bekannte Stufe des Hof-Servers (gefragt wird trotzdem einmal je Start, siehe stufeFragen)
  if (s.schema != null && s.schema !== '') sync.schema = Number(s.schema);
  if (s.url && (s.code || s.token) && s.dev) sync.conf = { url:s.url, code:s.code ?? '', server:s.server, name:s.name ?? '', dev:s.dev, since:Number(s.since ?? 0),
    token:s.token || undefined, me:s.me, meId:s.meId, role:(s.role as Role) || undefined, pin:s.pin || undefined };
  await countOpen();
  hooks.afterLoad = () => { countOpen(); if (!quiet && sync.conf) soon(3000); };   // nach jeder Änderung
  addEventListener('online', () => soon(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(500); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60_000);
  if (sync.conf) soon(800);
}
