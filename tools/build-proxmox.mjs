// Baut die fertige Proxmox-Container-Vorlage:  node tools/build-proxmox.mjs
//   build\debian-13-agraropen_<version>-1_amd64.tar.zst
// Braucht WSL mit Ubuntu/Debian und darin: apt install debootstrap zstd debian-archive-keyring
// Baut vorher das Linux-Paket, falls es fehlt.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, version, step } from './bundle.mjs';

const pkg = path.join(root, 'build', `agraropen-${version}-linux-x64.tar.gz`);
if (!fs.existsSync(pkg)) { step('Linux-Paket fehlt – wird gebaut'); execFileSync(process.execPath, [path.join(root, 'tools', 'build-linux.mjs')], { stdio:'inherit' }); }

const wsl = p => '/mnt/' + p[0].toLowerCase() + p.slice(2).replace(/\\/g, '/');   // C:\x → /mnt/c/x
step('Proxmox-Vorlage bauen (im WSL, dauert ein paar Minuten)');
const script = fs.readFileSync(path.join(root, 'linux', 'build-lxc.sh'), 'utf8').replace(/\r\n/g, '\n');
fs.writeFileSync(path.join(root, 'build', 'build-lxc.sh'), script);
execFileSync('wsl.exe', ['-u', 'root', '--', 'sh', wsl(path.join(root, 'build', 'build-lxc.sh')), wsl(pkg), wsl(path.join(root, 'build'))], { stdio:'inherit' });
