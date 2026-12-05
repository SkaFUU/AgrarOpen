// Baut die Linux-Pakete:  node tools/build-linux.mjs
//   build\agraropen-<version>-linux-x64.tar.gz     (PC, Server, Proxmox-Container)
//   build\agraropen-<version>-linux-arm64.tar.gz   (Raspberry Pi 4/5 mit 64-Bit-System)
// Inhalt: Node für Linux (von nodejs.org, wird zwischengespeichert), server.mjs, web/, install.sh, Systemdienst.
import fs from 'node:fs';
import path from 'node:path';
import { root, version, step, run, bundle } from './bundle.mjs';

const NODE = process.version;   // dieselbe Node-Version wie beim Bauen
const cache = path.join(root, 'build', 'cache');
const common = path.join(root, 'build', 'linux', 'common');
fs.rmSync(path.join(root, 'build', 'linux'), { recursive:true, force:true });
await bundle(common);

for (const arch of ['x64', 'arm64']) {
  step(`Linux ${arch}`);
  const name = `node-${NODE}-linux-${arch}`, tgz = path.join(cache, name + '.tar.gz');
  if (!fs.existsSync(tgz)) {
    fs.mkdirSync(cache, { recursive:true });
    console.log(`  lade ${name} …`);
    const r = await fetch(`https://nodejs.org/dist/${NODE}/${name}.tar.gz`);
    if (!r.ok) throw new Error(`Node für Linux nicht ladbar (${r.status})`);
    fs.writeFileSync(tgz + '.part', Buffer.from(await r.arrayBuffer()));
    fs.renameSync(tgz + '.part', tgz);
  }
  const dir = path.join(root, 'build', 'linux', arch), pkg = path.join(dir, 'agraropen');
  fs.mkdirSync(pkg, { recursive:true });
  run('tar', ['-xzf', tgz, '-C', dir, `${name}/bin/node`, `${name}/LICENSE`]);
  fs.renameSync(path.join(dir, name, 'bin', 'node'), path.join(pkg, 'node'));
  fs.renameSync(path.join(dir, name, 'LICENSE'), path.join(pkg, 'node-LICENSE'));
  fs.rmSync(path.join(dir, name), { recursive:true });
  fs.cpSync(path.join(common, 'web'), path.join(pkg, 'web'), { recursive:true });
  fs.copyFileSync(path.join(common, 'server.mjs'), path.join(pkg, 'server.mjs'));
  for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) fs.copyFileSync(path.join(common, f), path.join(pkg, f));
  // Skripte immer mit LF (Git unter Windows macht gern CRLF daraus)
  for (const f of ['install.sh', 'uninstall.sh', 'agraropen', 'agraropen.service', 'agraropen-update.service', 'agraropen-update.path', 'agraropen-issue', 'agraropen-issue.service'])
    fs.writeFileSync(path.join(pkg, f), fs.readFileSync(path.join(root, 'linux', f), 'utf8').replace(/\r\n/g, '\n'));
  fs.writeFileSync(path.join(pkg, 'VERSION'), version + '\n');
  const out = path.join(root, 'build', `agraropen-${version}-linux-${arch}.tar.gz`);
  run('tar', ['-czf', out, '-C', dir, 'agraropen']);
  console.log(`  → build\\${path.basename(out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
}
