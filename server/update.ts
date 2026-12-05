// Updates für den Hof-Server: nachsehen, prüfen, herunterladen.
// Neue Versionen liegen als GitHub-Release in SkaFUU/AgrarOpen-Releases. Dazu gehört agraropen-update.json
// (Version, Dateien mit Prüfsumme), signiert mit dem geheimen Schlüssel des Herausgebers (tools/release.mjs).
// Angenommen wird nur, was zur Signatur mit dem öffentlichen Schlüssel unten passt.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const GITHUB = 'https://github.com/SkaFUU/AgrarOpen-Releases/releases/';
/** Zum Testen: AGRAROPEN_UPDATES = eigener Ordner im Web, in dem Manifest, Signatur und Dateien liegen */
const TEST = process.env.AGRAROPEN_UPDATES;
const PUBLIC_KEY = 'MCowBQYDK2VwAyEAMVK/Azf423Ams9M88BR/uSX5o4o61u9yyRhelX4teC0=';

export type File = { name: string; sha256: string; size: number };
export type Manifest = { app: 'AgrarOpen'; version: string; date: string; notes: string; files: Record<string, File> };
/** Wie der Hof-Server läuft – davon hängt ab, wie aktualisiert wird */
export type Kind = 'windows' | 'linux' | 'docker' | 'dev';

/** Schlüssel der Datei im Manifest für diese Art und dieses System */
export const target = (kind: Kind) => process.env.AGRAROPEN_UPDATE_TARGET   // Windows-Dienst: Installationsprogramm des Desktop-Programms
  ?? (kind === 'windows' ? 'win-x64' : kind === 'linux' ? `linux-${process.arch}` : null);

/** a neuer als b? (1.2.10 > 1.2.9) */
export function newer(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

export function verify(json: Buffer, sig: string, key = PUBLIC_KEY) {
  try {
    const pub = crypto.createPublicKey({ key:Buffer.from(key, 'base64'), format:'der', type:'spki' });
    return crypto.verify(null, json, pub, Buffer.from(sig.trim(), 'base64'));
  } catch { return false; }
}

const UA = { 'user-agent':'AgrarOpen-Hof-Server' };
const REPO = 'SkaFUU/AgrarOpen-Releases';
/**
 * Datei aus dem Release holen (version null = neueste). Erst der normale Download-Link von github.com;
 * klemmt der (kommt vor: 504 über Stunden), dann derselbe Inhalt über die GitHub-API.
 * Geprüft wird danach immer gleich (Signatur bzw. Prüfsumme) – der Weg ist egal.
 */
async function fetchRelease(name: string, version: string | null, ms: number): Promise<Response> {
  const opt = (h = {}) => ({ signal:AbortSignal.timeout(ms), headers:{ ...UA, ...h } });
  if (TEST) return fetch(TEST + name, opt());
  let first: Response | null = null;
  try {
    first = await fetch(version ? `${GITHUB}download/v${version}/${name}` : `${GITHUB}latest/download/${name}`, opt());
    if (first.ok || first.status === 404) return first;
    await first.body?.cancel();
  } catch { /* Netz – API versuchen */ }
  try {
    const rel = await fetch(`https://api.github.com/repos/${REPO}/releases/${version ? 'tags/v' + version : 'latest'}`, opt({ accept:'application/vnd.github+json' }));
    if (!rel.ok) throw new Error(String(rel.status));
    const a = ((await rel.json()) as { assets: { name: string; url: string }[] }).assets.find(x => x.name === name);
    if (!a) return new Response(null, { status:404 });
    const r = await fetch(a.url, opt({ accept:'application/octet-stream' }));
    if (r.ok || !first) return r;
    await r.body?.cancel();
  } catch (e) { if (!first) throw e; }
  return first;
}
const failed = (s: number) => s >= 500 || s === 429 ? `GitHub ist gerade nicht erreichbar (${s}) – später nochmal versuchen.` : `Update-Server meldet ${s}.`;

/** Neueste Version holen – nur wenn die Signatur stimmt, sonst Fehler */
export async function latest(): Promise<Manifest> {
  const get = async (f: string) => {
    let r: Response;
    try { r = await fetchRelease(f, null, 30_000); } catch { throw new Error('Keine Verbindung zum Update-Server (Internet?).'); }
    if (r.status === 404) throw new Error('Noch keine Version veröffentlicht.');
    if (!r.ok) throw new Error(failed(r.status));
    return Buffer.from(await r.arrayBuffer());
  };
  const [json, sig] = await Promise.all([get('agraropen-update.json'), get('agraropen-update.json.sig')]);
  if (!verify(json, sig.toString('utf8'))) throw new Error('Die Signatur des Updates stimmt nicht – Update abgelehnt.');
  const m = JSON.parse(json.toString('utf8')) as Manifest;
  if (m.app !== 'AgrarOpen' || !/^\d+\.\d+\.\d+$/.test(m.version)) throw new Error('Unbekanntes Update-Format.');
  return m;
}

/** Datei herunterladen und Prüfsumme kontrollieren. Gibt den Pfad zurück. */
export async function download(m: Manifest, f: File, dir: string) {
  if (!/^[\w.-]+$/.test(f.name)) throw new Error('Ungültiger Dateiname im Update.');
  fs.mkdirSync(dir, { recursive:true });
  const dest = path.join(dir, f.name), part = dest + '.part';
  const r = await fetchRelease(f.name, m.version, 15 * 60_000);
  if (!r.ok || !r.body) throw new Error(r.status >= 500 ? failed(r.status) : `Download fehlgeschlagen (${r.status}).`);
  const hash = crypto.createHash('sha256'), out = fs.createWriteStream(part);
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) { hash.update(chunk); if (!out.write(chunk)) await new Promise<void>(ok => out.once('drain', () => ok())); }
  await new Promise<void>((ok, no) => out.end((e?: Error | null) => e ? no(e) : ok()));
  if (hash.digest('hex') !== f.sha256) { fs.rmSync(part, { force:true }); throw new Error('Prüfsumme stimmt nicht – Download beschädigt.'); }
  fs.renameSync(part, dest);
  return dest;
}

/**
 * Linux: läuft als root (agraropen-update.service), ausgelöst über die Datei update/request vom Hof-Server.
 * Holt und prüft das Update selbst – der Datei des (unprivilegierten) Hof-Servers wird nichts geglaubt.
 */
export async function rootUpdate(data: string, installed: string) {
  const dir = path.join(data, 'update'), result = (r: object) => fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ ...r, at:new Date().toISOString() }));
  fs.rmSync(path.join(dir, 'request'), { force:true });
  const tmp = '/var/tmp/agraropen-update';
  try {
    const m = await latest();
    if (!newer(m.version, installed)) { result({ ok:true, version:installed, note:'schon aktuell' }); return; }
    const f = m.files[target('linux')!];
    if (!f) throw new Error(`Für dieses System (${process.arch}) gibt es kein Paket.`);
    fs.rmSync(tmp, { recursive:true, force:true });
    const tgz = await download(m, f, tmp);
    execFileSync('tar', ['xzf', tgz, '-C', tmp]);
    console.log(`Update ${installed} → ${m.version} wird installiert`);
    result({ ok:true, version:m.version });   // vor install.sh: das stoppt den Hof-Server
    execFileSync('sh', [path.join(tmp, 'agraropen', 'install.sh')], { stdio:'inherit' });
  } catch (e: any) {
    console.error('Update fehlgeschlagen:', e?.message ?? e);
    result({ ok:false, error:String(e?.message ?? e) });
    process.exitCode = 1;
  } finally {
    fs.rmSync(tmp, { recursive:true, force:true });
  }
}
