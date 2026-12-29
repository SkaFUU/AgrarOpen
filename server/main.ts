// AgrarOpen Hof-Server: hält den gemeinsamen Datenstand, gleicht mit allen Geräten ab und liefert die App aus.
// Start: node server/main.ts   (Node 24 oder neuer, keine weiteren Bausteine nötig)
// Daten liegen NICHT im Programmordner, sondern unter %LOCALAPPDATA%\AgrarOpen\Server bzw. ~/.local/share/agraropen-server
// (anders mit AGRAROPEN_DATA). Port 8443 (anders mit AGRAROPEN_PORT).
import { DatabaseSync } from 'node:sqlite';
import https from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { MIGRATIONS } from '../app/src/lib/db/schema.ts';
import { type Q, type Row } from '../app/src/lib/sync/core.ts';
import { initLog, pushRows, pullRows } from './abgleich.ts';
import { satPruefen, satLaeuft, geotiffLeser } from './satellit.ts';
import { satModulAn } from '../app/src/lib/core/satellit.ts';
import { getCertificate } from '../app/node_modules/@vitejs/plugin-basic-ssl/dist/index.mjs';
import http from 'node:http';
import { latest, download, newer, target, rootUpdate, type Manifest, type Kind } from './update.ts';
import { pairLink, qrRows } from '../app/src/lib/sync/pair.ts';
import { startDiscovery } from './discover.ts';
import { konsolenText } from './konsole.ts';
import { hofAngaben, schreibTx } from './hofinfo.ts';
import { initUsers, join, deviceOf, listDevices, newCode, request, requestStatus, requestCancel, listRequests, countRequests, devicesAction,
  refusal, setup, unberuehrt, beweis, adresseGehoertMir, type Device } from './users.ts';

const DATA = process.env.AGRAROPEN_DATA ?? (process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'AgrarOpen', 'Server')
  : path.join(os.homedir(), '.local', 'share', 'agraropen-server'));

// Version: beim Packen fest eingetragen (tools/bundle.mjs), beim Entwickeln aus app/package.json
declare const __AGRAROPEN_VERSION__: string;
const VERSION: string = typeof __AGRAROPEN_VERSION__ === 'string' ? __AGRAROPEN_VERSION__
  : JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../app/package.json'), 'utf8')).version;
/** windows = mit Installer, linux = Systemdienst (auch Proxmox), docker, dev = aus dem Quellcode */
const KIND = (process.env.AGRAROPEN_KIND ?? 'dev') as Kind;
/** läuft in einem Container (Proxmox-LXC) – systemd legt die Datei dort an */
const IN_CT = KIND === 'linux' && fs.existsSync('/run/systemd/container');

// Linux: als root vom Dienst agraropen-update aufgerufen → Update holen, prüfen, installieren, fertig
if (process.argv[2] === '--update') { await rootUpdate(DATA, VERSION); process.exit(); }
const PORT = Number(process.env.AGRAROPEN_PORT ?? 8443);
/** Nur am eigenen PC erreichbar (http, ohne Zertifikatswarnung) – fürs App-Fenster am Server-PC */
const LOCAL = Number(process.env.AGRAROPEN_LOCAL_PORT ?? PORT + 1);
for (const [k, p] of [['AGRAROPEN_PORT', PORT], ['AGRAROPEN_LOCAL_PORT', LOCAL]] as const)
  if (!Number.isInteger(p) || p < 1 || p > 65535) { console.error(`${k} ist ungültig („${process.env[k]}“) – eine Zahl von 1024 bis 65535 eintragen.`); process.exit(1); }
// Fertiges Programm: App liegt in "web" neben dem Server; beim Entwickeln in app/dist
const WEB = process.env.AGRAROPEN_WEB ?? [path.join(import.meta.dirname, 'web'), path.resolve(import.meta.dirname, '../app/dist')].find(d => fs.existsSync(d)) ?? path.resolve(import.meta.dirname, '../app/dist');
const docker = !!process.env.AGRAROPEN_DOCKER;   // im Container sind die eigenen Adressen nur intern
const cfgFile = path.join(DATA, 'server.json'), certDir = path.join(DATA, 'cert'), certFile = path.join(certDir, '_cert.pem');

/** Adressen im Heimnetz: echte Netzwerkkarten zuerst, virtuelle (VirtualBox, Hyper-V, WSL, Docker …) nur, wenn es sonst keine gibt */
function addrs() {
  const VIRT = /vethernet|virtualbox|vbox|vmware|hyper-v|wsl|docker|^br-|^veth|virbr|tailscale|zerotier|npcap|bluetooth|^lo/i;
  // Unter Windows heißen virtuelle Karten oft nur „Ethernet 2“ – dann verrät sie der Hersteller-Teil der MAC-Adresse:
  // VirtualBox-Host-Only 0a:00:27, Hyper-V 00:15:5d, VMware 00:50:56 / 00:0c:29 / 00:05:69 / 00:1c:14, Docker 02:42, OpenVPN-TAP 00:ff
  const VMAC = /^(0a:00:27|00:15:5d|00:50:56|00:0c:29|00:05:69|00:1c:14|02:42|00:ff:)/i;
  const priv = (ip: string) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => (list ?? [])
    .filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => ({ ip:a.address, virt:VIRT.test(name) || VMAC.test(a.mac) })));
  const real = all.filter(a => !a.virt), use = real.length ? real : all;
  // VirtualBox heißt unter Windows oft nur „Ethernet 2“ – sein übliches Netz 192.168.56.x darum nach hinten
  const rank = (ip: string) => (priv(ip) ? 2 : 0) - (ip.startsWith('192.168.56.') ? 1 : 0);
  return use.sort((a, b) => rank(b.ip) - rank(a.ip)).map(a => a.ip);
}
/** Weitere Namen/Adressen des Rechners (AGRAROPEN_NAMES, mit Komma getrennt): kommen ins Zertifikat. In Docker sind sie die
 *  einzigen brauchbaren Adressen (die eigenen sind nur Container-Adressen) – dort stehen sie auch im QR-Code. */
const NAMES = (process.env.AGRAROPEN_NAMES ?? '').split(',').map(s => s.trim()).filter(Boolean);
/** Adressen fürs Verbinden (QR-Code, Anzeige in der App) */
const ownAddrs = () => docker ? NAMES.filter(a => /^[\d.]+$|^[a-z0-9.-]+$/i.test(a) && a.toLowerCase() !== 'localhost') : addrs();
/** Fingerabdruck des Server-Schlüssels (SHA-256 des öffentlichen Schlüssels, base64url) – steht im QR-Code */
const pinOf = (pem: string) => crypto.createHash('sha256').update(crypto.createPublicKey(pem).export({ type:'spki', format:'der' })).digest('base64url');
const host = (ip: string) => `https://${ip}${PORT === 443 ? '' : ':' + PORT}`;

/** Wirklich leerer Hof-Server (kein Gerät, keine Hof-Daten)? (für --qr ohne laufenden Server: Datenbank nur lesen; fehlt sie, ist der Server neu) */
function ohneGeraet() {
  const f = path.join(DATA, 'hof.sqlite3');
  if (!fs.existsSync(f)) return true;
  try {
    const d = new DatabaseSync(f, { readOnly:true, timeout:5000 });
    try { return unberuehrt((sql, p = []) => d.prepare(sql).all(...(p as any[])) as Row[]); } finally { d.close(); }
  } catch { return false; }   // nicht lesbar: lieber kein „Hof einrichten“ anzeigen
}

// sudo agraropen / Proxmox-Konsole: Adresse, Weg zum Einrichten bzw. Hinzufügen und den Hof-Code als Notweg ausgeben (ändert nichts, Server muss nicht laufen)
if (process.argv[2] === '--qr') {
  let code = '', pin = '';
  try { code = JSON.parse(fs.readFileSync(cfgFile, 'utf8')).code; pin = pinOf(fs.readFileSync(certFile, 'utf8')); } catch { }
  const ip = process.argv[3] || addrs()[0];
  if (!code || !pin) console.log('  Der Hof-Server startet noch – gleich nochmal schauen.');
  else if (!ip) console.log(`  Kein Netzwerk gefunden.  Hof-Code (Notweg): ${code}`);
  else console.log(konsolenText(host(ip), code, pin, ohneGeraet()));
  process.exit();
}
fs.mkdirSync(DATA, { recursive:true });

// --- Hof-Kennung und Hof-Code (zum Verbinden der Geräte) ---
type Cfg = { id: string; code: string };
const cfg: Cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : { id:crypto.randomUUID(), code:newCode() };
fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));

// Zertifikat (selbst ausgestellt) – der Browser fragt beim ersten Mal nach. Die Handy-App vertraut ihm über den Fingerabdruck im QR-Code,
// darum gilt es 10 Jahre (früher 30 Tage → wird einmal ersetzt). Kein öffentliches Zertifikat, also gilt die 398-Tage-Grenze der Browser nicht.
// AGRAROPEN_NAMES: weitere Namen/Adressen fürs Zertifikat (in Docker die Adresse des Rechners, siehe NAMES)
try { if (new crypto.X509Certificate(fs.readFileSync(certFile)).validToDate.getTime() < Date.now() + 365 * 864e5) fs.rmSync(certFile); } catch { }
const names = ['localhost', os.hostname(), ...NAMES];
const pem: string = await getCertificate(certDir, 'AgrarOpen Hof-Server', names, 3650);
const pin = pinOf(pem);

// --- Datenbank: derselbe Aufbau wie in der App, dazu das Änderungsprotokoll des Servers ---
// timeout: ist die Datei kurz gesperrt (z. B. nach einem harten Stopp oder durch --qr), bis zu 5 s warten statt „database is locked“
const db = new DatabaseSync(path.join(DATA, 'hof.sqlite3'), { timeout:5000 });
db.exec('PRAGMA journal_mode = WAL');
for (let v = Number((db.prepare('PRAGMA user_version').get() as any).user_version); v < MIGRATIONS.length; v++) {
  db.exec('BEGIN IMMEDIATE'); db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT');
}
db.exec('UPDATE sync_flag SET applying = 1');   // am Server keine Merkliste, Zeitstempel kommen von den Geräten
const q: Q = (sql, params = []) => db.prepare(sql).all(...(params as any[])) as Row[];
const tx = schreibTx(db);   // BEGIN IMMEDIATE: wartet (busy_timeout), wenn ein anderer Prozess gerade schreibt
initLog(q);
initUsers(q);

// Abgleich: siehe server/abgleich.ts (geschickte Zeilen nur, was die Rolle darf; Pacht nur an Betriebsführer)
const push = (dev: string, me: Device, rows: { tbl: string; row: Row }[], alle = false) => tx(() => pushRows(q, dev, me, rows, alle));
const pull = (dev: string, since: number, alle: boolean, d: Device, nur: unknown) =>
  pullRows(q, dev, since, alle, d.role, Array.isArray(nur) ? nur.map(String) : undefined);
/** Wert einer Einstellung (JSON) oder undefined */
const setting = (key: string): unknown => { try { const v = q('SELECT value FROM setting WHERE key = ?', [key])[0]?.value; return v == null ? undefined : JSON.parse(String(v)); } catch { return undefined; } };

// --- Satellit (Modul, Standard aus): einmal am Tag neue Aufnahmen über den Schlägen auswerten (server/satellit.ts) ---
// Modul aus → keine Abfrage. Fehler nur ins Protokoll und in satStand („letzter Versuch … fehlgeschlagen“), die App läuft weiter.
async function satSuchen(url: string, b: unknown) {
  let r: Response;
  try {
    r = await fetch(url, { method:'POST', headers:{ 'content-type':'application/json', accept:'application/geo+json, application/json' }, body:JSON.stringify(b), signal:AbortSignal.timeout(30_000) });
  } catch (e: any) {   // „fetch failed“ allein hilft niemandem: Grund dazu (z. B. ENOTFOUND = Adresse gibt es nicht)
    throw new Error(e?.name === 'TimeoutError' ? `${url} antwortet nicht (30 s)` : `${url} nicht erreichbar (${e?.cause?.code ?? e?.cause?.message ?? e?.message ?? e})`);
  }
  if (!r.ok) throw new Error(`${url} antwortet mit ${r.status}`);
  try { return await r.json(); } catch { throw new Error(`${url} liefert keine Suchergebnisse`); }
}
async function satTick(erzwingen = false) {
  try {
    const st = await satPruefen(q, tx, { suchen:satSuchen, leser:geotiffLeser(), erzwingen });
    if (st?.fehler) console.error(`Satellit: letzter Versuch fehlgeschlagen – ${st.fehler}`);
    else if (st?.neu) console.log(`Satellit: ${st.neu} neue Auswertung(en)`);
  } catch (e) { console.error('Satellit:', e); }
}
setTimeout(satTick, 60_000);
setInterval(satTick, 30 * 60_000);

function info(voll: boolean) {
  const farm = q("SELECT value FROM setting WHERE key = 'farm'")[0];
  let name = ''; try { name = JSON.parse(String(farm?.value ?? '{}')).name ?? ''; } catch { }
  const n = (t: string) => Number(q(`SELECT count(*) AS n FROM ${t} WHERE deleted = 0`)[0].n);
  // Fremde Geräte erfahren weder Hofnamen noch Anzahlen, nur ob schon ein Betrieb da ist (server/hofinfo.ts)
  const hof = hofAngaben(voll, name, n('field'), n('measure'));
  // kind/ct: damit die App sagen kann, wo der Hof-Code steht (Windows-Symbol, Proxmox-Konsole, sudo agraropen)
  // schema: Datenbank-Stufe – die App blendet Neues (z. B. Bio ab Stufe 12) erst ein, wenn der Hof-Server es auch speichern kann
  // zugang: kann „Zugang anfragen“ (/api/request) – ältere Server haben das Feld nicht, die App zeigt dann nur das Code-Feld
  // einrichten: noch kein einziges Gerät eingetragen – das erste Gerät richtet den Hof ein und wird Betriebsführer (/api/setup).
  // Fehlt das Feld (ältere Server oder schon eingerichtet), zeigt die App die bisherigen Wege.
  return { app:'AgrarOpen', id:cfg.id, ...hof, version:1, release:VERSION, schema:MIGRATIONS.length, pin, kind:KIND, ct:IN_CT, zugang:true,
    ...(unberuehrt(q) ? { einrichten:true } : {}) };
}
/** Verbinden per QR-Code: je Adresse der Link mit Hof-Code und Fingerabdruck, dazu der QR-Code als 0/1-Zeilen (für das Windows-Symbol-Programm) */
function pairing(want: string[]) {
  const list = (want.length ? want.filter(a => /^[\d.]+$|^[a-z0-9.-]+$/i.test(a)) : ownAddrs()).slice(0, 8);
  return { code:cfg.code, pin, port:PORT, items:list.map(a => { const link = pairLink(host(a), cfg.code, pin); return { addr:host(a), link, qr:qrRows(link) }; }) };
}

// --- Updates: alle 6 Stunden nachsehen; installiert wird nur auf Knopfdruck in der App ---
const UPD = path.join(DATA, 'update');
const upd = { latest:null as Manifest | null, checked:'', busy:'' as '' | 'check' | 'download' | 'install', error:'' };
async function checkUpdate() {
  if (upd.busy) return;
  upd.busy = 'check'; upd.error = '';
  try { upd.latest = await latest(); } catch (e: any) { upd.error = String(e?.message ?? e); }
  upd.checked = new Date().toISOString(); upd.busy = '';
}
function updateState() {
  let last: unknown = null;
  try { last = JSON.parse(fs.readFileSync(path.join(UPD, 'result.json'), 'utf8')); } catch { }
  if (upd.busy === 'install' && (last as any)?.ok === false) upd.busy = '';   // abgelehnt oder fehlgeschlagen
  const avail = !!upd.latest && newer(upd.latest.version, VERSION);
  return { current:VERSION, kind:KIND, service:!!process.env.AGRAROPEN_UPDATE_TARGET, latest:upd.latest?.version ?? null, notes:avail ? upd.latest!.notes : '', date:upd.latest?.date ?? null,
    available:avail, canInstall:avail && !!target(KIND) && !!upd.latest!.files[target(KIND)!], checked:upd.checked, busy:upd.busy, error:upd.error, last,
    // für die Handy-App: neueste APK (die App vergleicht selbst mit ihrer Version)
    android:upd.latest?.files.android ? { version:upd.latest.version, name:upd.latest.files.android.name } : null };
}
async function installUpdate() {
  const m = upd.latest, t = target(KIND);
  if (!m || !t || !m.files[t] || !newer(m.version, VERSION) || upd.busy) return;
  fs.mkdirSync(UPD, { recursive:true });
  fs.rmSync(path.join(UPD, 'result.json'), { force:true });
  if (KIND === 'linux') {   // root-Dienst übernimmt (prüft selbst nochmal) – siehe linux/agraropen-update.*
    upd.busy = 'install';
    fs.writeFileSync(path.join(UPD, 'request'), new Date().toISOString());
    return;
  }
  upd.busy = 'download'; upd.error = '';
  try {
    const file = await download(m, m.files[t], UPD);
    // Windows: das Symbol-Programm sieht ready.json und startet das Installationsprogramm (Windows fragt einmal nach)
    fs.writeFileSync(path.join(UPD, 'ready.json'), JSON.stringify({ file, version:m.version }));
    upd.busy = 'install';
  } catch (e: any) { upd.error = String(e?.message ?? e); upd.busy = ''; }
}
if (KIND !== 'dev') { setTimeout(checkUpdate, 20_000); setInterval(checkUpdate, 6 * 3600_000); }

// --- HTTP ---
const TYPES: Record<string, string> = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.png':'image/png', '.wasm':'application/wasm', '.ico':'image/x-icon', '.woff2':'font/woff2',
  '.txt':'text/plain; charset=utf-8' };   // LICENSE.txt, THIRD-PARTY-NOTICES.txt (Info-Seite „Über AgrarOpen“)

function send(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { 'content-type':'application/json' }); res.end(JSON.stringify(body));
}
function body(req: IncomingMessage, max = 64e6): Promise<any> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = []; let n = 0;
    req.on('data', (c: Buffer) => { n += c.length; if (n > max) { no(new Error('zu groß')); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { no(e); } });
    req.on('error', no);
  });
}
const codeOk = (req: IncomingMessage) => {
  const a = Buffer.from(String(req.headers['x-hof-code'] ?? '').toUpperCase()), b = Buffer.from(cfg.code);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
/** Wer fragt? Eigener Schlüssel des Geräts; nur mit Hof-Code (App bis 0.1.6) = Betriebsführer ohne eigenen Eintrag */
const LEGACY: Device = { id:'hofcode', name:'Betriebsführer', role:'chef', created:'', seen:null, revoked:0 };
function whoIs(req: IncomingMessage): Device | null {
  const t = String(req.headers['x-hof-token'] ?? '');
  if (t) return deviceOf(q, t);
  return codeOk(req) ? LEGACY : null;
}
const me = (d: Device) => ({ id:d.id, name:d.name, role:d.role });
const saveCfg = () => fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));

const OWN = [`127.0.0.1:${LOCAL}`, `localhost:${LOCAL}`];
async function handle(req: IncomingMessage, res: ServerResponse, local = false) {
  if (local && !OWN.includes(String(req.headers.host))) { res.writeHead(403); res.end(); return; }   // Schutz gegen fremde Webseiten (DNS-Rebinding)
  // Die App darf auch von einer anderen Adresse aus abgleichen (z. B. Entwicklung am PC)
  if (req.headers.origin) {
    res.setHeader('access-control-allow-origin', req.headers.origin);
    res.setHeader('access-control-allow-headers', 'content-type, x-hof-code, x-hof-token');
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    if (req.headers['access-control-request-private-network']) res.setHeader('access-control-allow-private-network', 'true');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url ?? '/', 'https://x');
  try {
    if (url.pathname === '/api/info') {
      // Am Server-PC selbst bekommt die App den Hof-Code gleich mit – aber nur die eigene Seite, keine fremde
      const own = local && (!req.headers.origin || OWN.some(h => req.headers.origin === 'http://' + h));
      // Hofname und Anzahlen nur für verbundene Geräte (Schlüssel), mit Hof-Code oder am Server-PC selbst
      return send(res, 200, own ? { ...info(true), code:cfg.code, local:true, addrs:ownAddrs().map(host) } : info(!!whoIs(req)));
    }
    if (url.pathname === '/api/pair') {   // nur am Server-PC selbst (Symbol-Programm, „Andere Geräte verbinden“)
      if (!local || req.headers.origin) return send(res, 403, { error:'nur am Server-PC' });
      return send(res, 200, pairing(url.searchParams.getAll('a')));
    }
    if (url.pathname === '/api/join') {   // Gerät anmelden: Hof-Code (Betriebsführer) oder Einladung → eigener Schlüssel
      const b = req.method === 'POST' ? await body(req) : {};
      const r = join(q, cfg.code, b.code, b.name);
      if (!r) { await new Promise(ok => setTimeout(ok, 800)); return send(res, 403, { error:'Code stimmt nicht oder ist abgelaufen' }); }
      return send(res, 200, r);
    }
    // Ersteinrichtung ohne Konsole: nur solange der Hof-Server noch kein einziges Gerät kennt – danach für immer 403
    if (url.pathname === '/api/setup') {
      if (req.method !== 'POST') return send(res, 405, { error:'nur POST' });
      const b = await body(req, 2048);
      const r = setup(q, b.name);
      if (!r) { await new Promise(ok => setTimeout(ok, 300)); return send(res, 403, { error:'Der Hof ist schon eingerichtet' }); }
      const ip = String(req.socket.remoteAddress ?? '').replace(/^::ffff:/, '') || '?';
      console.log(`Hof eingerichtet von ${r.me.name} (${ip}) am ${new Date().toLocaleString('de-AT')}`);
      return send(res, 200, r);
    }
    // Zugang anfragen (ohne Anmeldung): ein Betriebsführer bestätigt am eigenen Gerät, beide sehen dieselbe Prüfzahl.
    // Kein Gerät kommt ohne Bestätigung hinein; der Hof-Code bleibt unberührt.
    if (url.pathname === '/api/request') {
      if (req.method !== 'POST') return send(res, 405, { error:'nur POST' });
      const b = await body(req, 2048);
      await new Promise(ok => setTimeout(ok, 300));   // kleine Bremse gegen Massenanfragen
      const ip = String(req.socket.remoteAddress ?? '').replace(/^::ffff:/, '') || null;
      return send(res, 200, request(q, b.name, ip));
    }
    if (url.pathname === '/api/request/status') {
      if (req.method !== 'POST') return send(res, 405, { error:'nur POST' });
      const b = await body(req, 2048);
      const r = requestStatus(q, b.id, b.secret);
      if (!r) { await new Promise(ok => setTimeout(ok, 800)); return send(res, 404, { status:'expired' }); }
      return send(res, 200, r);
    }
    // „Abbrechen“ am anfragenden Gerät: offene Anfrage zurückziehen, damit sie beim Betriebsführer verschwindet (ab 0.1.32)
    if (url.pathname === '/api/request/cancel') {
      if (req.method !== 'POST') return send(res, 405, { error:'nur POST' });
      const b = await body(req, 2048);
      if (!requestCancel(q, b.id, b.secret)) { await new Promise(ok => setTimeout(ok, 800)); return send(res, 404, { status:'expired' }); }
      return send(res, 200, { status:'cancelled' });
    }
    // O6: ausweisen, ohne dass das Gerät seinen Schlüssel schickt („Adresse ändern“ im Browser, users.ts beweis)
    if (url.pathname === '/api/beweis') {
      if (req.method !== 'POST') return send(res, 405, { error:'nur POST' });
      const b = await body(req, 2048);
      const adresse = String(b.adresse ?? '');
      // nur für eigene Adressen – sonst könnte ein fremder Server die Prüfung an diesen weiterreichen (users.ts beweis)
      if (!adresseGehoertMir(adresse, [...addrs(), ...NAMES], os.hostname())) return send(res, 409, { error:'fremde Adresse' });
      const mac = beweis(q, String(b.id ?? ''), String(b.nonce ?? ''), adresse);
      if (!mac) { await new Promise(ok => setTimeout(ok, 800)); return send(res, 404, { error:'Gerät unbekannt' }); }
      return send(res, 200, { mac });
    }
    if (url.pathname.startsWith('/api/')) {
      const d = whoIs(req);
      if (!d) return send(res, 403, { error:req.headers['x-hof-token'] ? refusal(q, String(req.headers['x-hof-token'])) : 'Hof-Code stimmt nicht' });
      const b = req.method === 'POST' ? await body(req) : {};
      const dev = String(b.dev ?? '');
      if (url.pathname === '/api/push') return send(res, 200, push(dev, d, b.rows ?? [], b.alle === true));
      // requests: offene Zugangs-Anfragen (nur für Betriebsführer, Hinweis auf „Heute“; ältere Apps übergehen das Feld)
      if (url.pathname === '/api/pull') return send(res, 200, { ...pull(dev, Number(b.since ?? 0), b.alle === true, d, b.nur), me:me(d), ...(d.role === 'chef' ? { requests:countRequests(q) } : {}) });
      if (url.pathname === '/api/devices') {   // Geräte und Einladungen – nur Betriebsführer
        const r = devicesAction(q, d, b);   // prüft die Rolle (nur Betriebsführer)
        if (r) return send(res, r.status, r.body);
        if (b.action === 'newcode') { cfg.code = newCode(); saveCfg(); }
        return send(res, 200, { ...listDevices(q), requests:listRequests(q), me:me(d), code:cfg.code });
      }
      if (url.pathname === '/api/update') {
        if (d.role !== 'chef' && b.action) return send(res, 403, { error:'Nur der Betriebsführer aktualisiert den Hof-Server.' });
        if (b.action === 'check') await checkUpdate();
        if (b.action === 'install') { installUpdate(); await new Promise(r => setTimeout(r, 300)); }
        return send(res, 200, updateState());
      }
      // Satellit: „Jetzt nachsehen“ (nur Betriebsführer) – startet im Hintergrund, Ergebnis kommt über den Abgleich (satStand, sat_feld)
      if (url.pathname === '/api/satellit') {
        if (b.action === 'jetzt') {
          if (d.role !== 'chef') return send(res, 403, { error:'Nur der Betriebsführer startet das Nachsehen.' });
          if (!satModulAn(setting('module'))) return send(res, 409, { error:'Das Modul Satellit ist aus.' });
          if (!satLaeuft()) satTick(true);
        }
        return send(res, 200, { laeuft:satLaeuft(), stand:setting('satStand') ?? null });
      }
      return send(res, 404, { error:'unbekannt' });
    }
    // App ausliefern; unbekannte Pfade → index.html
    let f = path.join(WEB, decodeURIComponent(url.pathname));
    if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(500); res.end('App fehlt: zuerst im Ordner app "npm run build" ausführen.'); return; }
    const ext = path.extname(f), fresh = ext === '.html' || f.endsWith('sw.js') || ext === '.webmanifest';
    res.writeHead(200, { 'content-type':TYPES[ext] ?? 'application/octet-stream', 'cache-control':fresh ? 'no-cache' : 'public, max-age=31536000, immutable' });
    fs.createReadStream(f).pipe(res);
  } catch (e: any) {
    console.error(e);
    send(res, 500, { error:String(e?.message ?? e) });
  }
}

const busy = (p: number) => (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${p} ist schon belegt – läuft der Hof-Server schon?` : String(e));
  process.exit(2);
};
http.createServer((req, res) => { handle(req, res, true); }).on('error', busy(LOCAL)).listen(LOCAL, '127.0.0.1');
https.createServer({ key:pem, cert:pem }, (req, res) => { handle(req, res); }).on('error', busy(PORT)).listen(PORT, () => {
  const ips = addrs();
  console.log(`\nAgrarOpen Hof-Server ${VERSION} läuft.`);
  if (docker) {
    for (const a of ownAddrs()) console.log(`  Im Heimnetz:  ${host(a)}`);
    if (!ownAddrs().length) console.log(`  Im Heimnetz:  https://<Adresse dieses Rechners>:${PORT}  (Adresse im Ordner der docker-compose.yml in die Datei .env eintragen: AGRAROPEN_NAMES=… – dann passt das Zertifikat und sie steht im QR-Code)`);
  } else {
    console.log(`  Am PC:        http://127.0.0.1:${LOCAL}`);
    for (const ip of ips) console.log(`  Im Heimnetz:  ${host(ip)}`);
  }
  if (unberuehrt(q)) console.log('  Neu:          im Browser öffnen und den Hof einrichten – das erste Gerät wird Betriebsführer');
  console.log(`  Hof-Code:     ${cfg.code}  (Notweg, wenn kein Betriebsführer-Gerät mehr da ist)`);
  console.log(`  Daten:        ${DATA}\n`);
  // Im Konsolenfenster gleich den QR-Code zum Scannen (nicht ins Protokoll des Windows-Programms oder des Systemdiensts)
  if (process.stdout.isTTY && ips[0]) console.log(konsolenText(host(ips[0]), cfg.code, pin, unberuehrt(q)) + '\n');
  // Die Handy-App findet den Hof-Server von selbst (in Docker nur mit network_mode: host – im Bridge-Netz kommen Rundrufe nicht an, dort QR-Code)
  // ohne Hofnamen: die Antwort bekommt jedes Gerät im WLAN (O3)
  startDiscovery(() => ({ id:cfg.id, port:PORT, pin, release:VERSION }));
});
