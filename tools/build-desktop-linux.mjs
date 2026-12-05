// Baut das Desktop-Programm für Linux:  node tools/build-desktop-linux.mjs
//   build\AgrarOpen-<version>-amd64.deb   (Ubuntu 24.04 oder neuer, Debian 13 oder neuer)
// Braucht: WSL Ubuntu-24.04 mit Rust und libwebkit2gtk-4.1-dev, vorher app/dist und tools/build-linux.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, version, step } from './bundle.mjs';

const DISTRO = 'Ubuntu-24.04', USER = process.env.AGRAROPEN_WSL_USER ?? 'ubuntu';   // der Benutzer in WSL, der Rust installiert hat
const tgz = path.join(root, 'build', `agraropen-${version}-linux-x64.tar.gz`);
if (!fs.existsSync(tgz)) { console.error(`Zuerst bauen: node tools/build-linux.mjs (${path.basename(tgz)} fehlt)`); process.exit(1); }
if (!fs.existsSync(path.join(root, 'app', 'dist', 'index.html'))) { console.error('app/dist fehlt – zuerst die App bauen.'); process.exit(1); }

const wsl = (...a) => ['-d', DISTRO, ...(USER ? ['-u', USER] : []), '--', ...a];
const wslRoot = '/mnt/' + root[0].toLowerCase() + root.slice(2).replace(/\\/g, '/');
// Skript mit LF in den WSL-Ordner legen (Git unter Windows macht gern CRLF daraus)
const script = path.join(root, 'build', 'build-desktop.sh');
fs.writeFileSync(script, fs.readFileSync(path.join(root, 'linux', 'build-desktop.sh'), 'utf8').replace(/\r\n/g, '\n'));

step('Desktop-Programm für Linux bauen (WSL)');
execFileSync('wsl', wsl('bash', `${wslRoot}/build/build-desktop.sh`, wslRoot, version, process.version), { stdio:'inherit' });
const out = path.join(root, 'build', `AgrarOpen-${version}-amd64.deb`);
console.log(`\nFertig: ${path.relative(root, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
