// Neue Version veröffentlichen:  node tools/release.mjs "Was ist neu (kurz, für die Anzeige in der App)" [--proxmox] [--dry]
// 1. Version in app/package.json vorher erhöhen (z. B. 0.1.1 → 0.1.2)
// 2. baut Windows-Installer, Linux-Pakete, Android-App (und mit --proxmox die Container-Vorlage)
// 3. schreibt agraropen-update.json, signiert es mit dem geheimen Schlüssel (tools/keygen.mjs)
// 4. legt das GitHub-Release v<version> in SkaFUU/AgrarOpen-Releases an (braucht "gh", angemeldet)
// --dry: nur bauen und signieren (build/release/<version>), nichts hochladen
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, version, step } from './bundle.mjs';
import { keyFile } from './keygen.mjs';
import { RELEASE_LIZENZ_ZEILE } from '../app/src/lib/lizenz.ts';

const REPO = 'SkaFUU/AgrarOpen-Releases';
const CODE_REPO = 'SkaFUU/AgrarOpen';   // Code-Repo (privat): bekommt den Tag v<version>
/** Commit des Arbeitsstands (ohne git im PATH: aus .git gelesen) */
function headSha() {
  const g = path.join(root, '.git'), h = fs.readFileSync(path.join(g, 'HEAD'), 'utf8').trim();
  if (!h.startsWith('ref: ')) return h;
  const ref = h.slice(5), f = path.join(g, ref);
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  const line = fs.readFileSync(path.join(g, 'packed-refs'), 'utf8').split('\n').find(l => l.endsWith(' ' + ref));
  if (!line) throw new Error('HEAD nicht lesbar');
  return line.split(' ')[0];
}
const args = process.argv.slice(2), dry = args.includes('--dry'), proxmox = args.includes('--proxmox');
const notes = args.filter(a => !a.startsWith('--')).join(' ').trim();
if (!notes) { console.error('Bitte kurz angeben, was neu ist:  node tools/release.mjs "Neu: …"'); process.exit(1); }
if (!fs.existsSync(keyFile)) { console.error(`Signier-Schlüssel fehlt: ${keyFile}`); process.exit(1); }
const node = (f, ...a) => execFileSync(process.execPath, [path.join(root, 'tools', f), ...a], { stdio:'inherit' });

if (!dry) {
  let exists = false;
  try { execFileSync('gh', ['release', 'view', `v${version}`, '--repo', REPO], { stdio:'ignore' }); exists = true; } catch { }
  if (exists) { console.error(`v${version} gibt es schon – zuerst die Version in app/package.json erhöhen.`); process.exit(1); }
}

// Lizenzen der Bibliotheken müssen zum Stand passen (sonst: node tools/notices.mjs, committen)
step('Lizenzen der Bibliotheken prüfen');
node('notices.mjs', '--check');

node('build-windows.mjs');
node('build-desktop.mjs');
node('build-linux.mjs');
node('build-desktop-linux.mjs');
node('build-android.mjs');
if (proxmox) node('build-proxmox.mjs');

step('Manifest signieren');
const b = path.join(root, 'build');
// win-x64 bleibt das alte Programm (Symbol neben der Uhr): bestehende Installationen aktualisieren sich darüber weiter
// und werden nicht ungefragt auf das neue Programm umgestellt. Das neue kommt mit seinen eigenen Einträgen *-programm.
const legacy = `AgrarOpen-Altprogramm-${version}.exe`;
fs.copyFileSync(path.join(b, `AgrarOpen-Setup-${version}.exe`), path.join(b, legacy));
const files = {
  'win-x64':legacy,
  'win-x64-programm':`AgrarOpen-${version}-Setup.exe`,
  'linux-x64':`agraropen-${version}-linux-x64.tar.gz`,
  'linux-arm64':`agraropen-${version}-linux-arm64.tar.gz`,
  'linux-x64-programm':`AgrarOpen-${version}-amd64.deb`,
  'android':`AgrarOpen-${version}.apk`,
};
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(b, f))).digest('hex');
const manifest = { app:'AgrarOpen', version, date:new Date().toISOString().slice(0, 10), notes,
  files:Object.fromEntries(Object.entries(files).map(([k, f]) => [k, { name:f, sha256:sha(f), size:fs.statSync(path.join(b, f)).size }])) };
const out = path.join(b, 'release', version);
fs.rmSync(out, { recursive:true, force:true }); fs.mkdirSync(out, { recursive:true });
const json = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'agraropen-update.json'), json);
fs.writeFileSync(path.join(out, 'agraropen-update.json.sig'), crypto.sign(null, json, crypto.createPrivateKey(fs.readFileSync(keyFile))).toString('base64') + '\n');
// Lizenztext und Lizenzen der Bibliotheken liegen jedem Release bei (stecken auch in jedem Paket)
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE'));
fs.copyFileSync(path.join(root, 'THIRD-PARTY-NOTICES.md'), path.join(out, 'THIRD-PARTY-NOTICES.md'));
const assets = [...Object.values(files).map(f => path.join(b, f)), path.join(out, 'agraropen-update.json'), path.join(out, 'agraropen-update.json.sig'),
  path.join(out, 'LICENSE'), path.join(out, 'THIRD-PARTY-NOTICES.md')];
const lxc = path.join(b, `debian-13-agraropen_${version}-1_amd64.tar.zst`);
if (proxmox && fs.existsSync(lxc)) assets.push(lxc);
for (const a of assets) if (a.startsWith(b) && !a.startsWith(out)) fs.copyFileSync(a, path.join(out, path.basename(a)));
console.log(`  → build\\release\\${version}  (${assets.length} Dateien)`);
if (dry) process.exit(0);

step(`GitHub-Release v${version} in ${REPO}`);
const body = `${notes}\n\n**Installieren**\n- Windows-PC: \`AgrarOpen-${version}-Setup.exe\` (Programm mit eigener Kopie der Daten, Hof-Server zuschaltbar; ersetzt ein altes AgrarOpen und übernimmt dessen Hof-Server)\n- Linux-PC: \`AgrarOpen-${version}-amd64.deb\` (Ubuntu 24.04 / Debian 13 oder neuer)\n- Nur Hof-Server auf Linux / Raspberry Pi: \`agraropen-${version}-linux-x64.tar.gz\` bzw. \`-arm64\`, dann \`sudo sh install.sh\`\n- \`AgrarOpen-Altprogramm-${version}.exe\` ist nur für den Update-Knopf bisheriger Windows-Installationen\n- Android: \`AgrarOpen-${version}.apk\` am Handy öffnen und installieren (einmal „Aus dieser Quelle installieren“ erlauben), dann „QR-Code scannen“\n`
  + `- Proxmox mit einem Befehl (Knoten → Shell): \`bash -c "$(curl -fsSL https://raw.githubusercontent.com/${REPO}/main/proxmox.sh)"\`\n`
  + (proxmox ? `- Proxmox als fertige Vorlage: \`debian-13-agraropen_${version}-1_amd64.tar.zst\` als CT-Vorlage hochladen\n` : '')
  + `\nBestehende Hof-Server aktualisieren: in der App *Einrichten → Geräte & Hof-Server → Hof-Server → Aktualisieren*.`
  + `\n\n${RELEASE_LIZENZ_ZEILE}`;

// Stand dieser Version im Code-Repo markieren (Tag v<version>)
step(`Tag v${version} in ${CODE_REPO}`);
const head = headSha();
try { execFileSync('gh', ['api', `repos/${CODE_REPO}/git/refs`, '-f', `ref=refs/tags/v${version}`, '-f', `sha=${head}`], { stdio:['ignore', 'ignore', 'pipe'] }); }
catch (e) {
  const tag = (() => { try { return JSON.parse(execFileSync('gh', ['api', `repos/${CODE_REPO}/git/ref/tags/v${version}`]).toString()).object.sha; } catch { return null; } })();
  if (tag !== head) { console.error(`Tag v${version} ging nicht (${tag ? 'zeigt auf ' + tag : String(e.stderr ?? e)}). Ist ${head.slice(0, 7)} gepusht?`); process.exit(1); }
}
execFileSync('gh', ['release', 'create', `v${version}`, '--repo', REPO, '--title', `AgrarOpen ${version}`, '--notes', body, ...assets.map(a => path.join(out, path.basename(a)))], { stdio:'inherit' });
console.log('Fertig.');
