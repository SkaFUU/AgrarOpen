// Docker-Image ghcr.io/skafuu/agraropen für linux/amd64 und linux/arm64 (Raspberry Pi), Tags :<version> und :latest.
//   node tools/build-docker.mjs [--kontext <ordner>] [--push]
// --kontext: aus diesem Ordner bauen. Beim Release ist das der öffentliche Klon (= genau der Release-Commit),
//            Standard ist dieser Arbeitsordner.
// ohne --push: nur bauen, das Image bleibt im lokalen Docker (Phase A, Test). --push: in die Registry
//            (vorher einmal  gh auth token | docker login ghcr.io -u SkaFUU --password-stdin  in WSL, Token mit write:packages).
// Docker läuft in WSL (Distribution AGRAROPEN_WSL, Standard Ubuntu-24.04) mit buildx und qemu für arm64.
// Ergebnis (Tags und Digests) steht in build/docker-<version>.json – tools/release.mjs schreibt es in die Release-Notes.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { root, version, step } from './bundle.mjs';

export const IMAGE = 'ghcr.io/skafuu/agraropen';
export const PLATTFORMEN = ['linux/amd64', 'linux/arm64'];
const WSL = process.env.AGRAROPEN_WSL ?? 'Ubuntu-24.04';

/** Windows-Pfad → Pfad in WSL (C:\x\y → /mnt/c/x/y) */
const wslPfad = p => path.resolve(p).replace(/^([A-Za-z]):/, (_, d) => '/mnt/' + d.toLowerCase()).replace(/\\/g, '/');
/** Befehl in WSL als root (Docker, binfmt); Argumente einzeln in '…' */
const q = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
export const wsl = (cmd, opt = {}) => execFileSync('wsl.exe', ['-d', WSL, '-u', 'root', '--', 'sh', '-c', cmd], { maxBuffer:1 << 26, ...opt });

export function buildDocker({ kontext = root, push = false } = {}) {
  const ctx = path.resolve(kontext);
  for (const f of ['Dockerfile', '.dockerignore', 'app/package.json']) if (!fs.existsSync(path.join(ctx, f))) throw new Error(`${f} fehlt in ${ctx}`);
  const v = JSON.parse(fs.readFileSync(path.join(ctx, 'app', 'package.json'), 'utf8')).version;
  if (v !== version) throw new Error(`Version im Kontext (${v}) passt nicht zu diesem Stand (${version})`);

  step(`Docker-Image ${IMAGE}:${version} (${PLATTFORMEN.join(', ')})${push ? ' – mit Push' : ' – nur lokal'}`);
  // qemu für arm64: nach jedem Neustart von WSL neu anmelden (binfmt_misc ist nicht dauerhaft)
  wsl('test -e /proc/sys/fs/binfmt_misc/qemu-aarch64 || cat /usr/lib/binfmt.d/qemu-aarch64.conf > /proc/sys/fs/binfmt_misc/register', { stdio:'inherit' });
  const tags = [`${IMAGE}:${version}`, `${IMAGE}:latest`];
  wsl(['docker buildx build', `--platform ${PLATTFORMEN.join(',')}`, `--build-arg VERSION=${q(version)}`,
    ...tags.map(t => `-t ${q(t)}`), push ? '--push' : '--load', '--provenance=false', q(wslPfad(ctx))].join(' '), { stdio:'inherit' });

  // Digests: mit Push aus der Registry (Index + je Plattform), sonst aus dem lokalen Docker (nur zur Kontrolle)
  const ergebnis = { image:IMAGE, version, tags, push, plattformen:{} };
  if (push) {
    const raw = JSON.parse(wsl(`docker buildx imagetools inspect ${q(tags[0])} --format '{{json .Manifest}}'`).toString());
    ergebnis.digest = raw.digest;
    for (const m of raw.manifests ?? []) if (m.platform) ergebnis.plattformen[`${m.platform.os}/${m.platform.architecture}`] = m.digest;
  } else {
    ergebnis.digest = wsl(`docker image inspect ${q(tags[0])} --format '{{.Id}}'`).toString().trim();
    for (const p of PLATTFORMEN) {
      const [id, arch] = wsl(`docker image inspect --platform ${p} ${q(tags[0])} --format '{{.Id}} {{.Architecture}}'`).toString().trim().split(' ');
      if (arch !== p.split('/')[1]) throw new Error(`Image für ${p} fehlt (gefunden: ${arch})`);
      ergebnis.plattformen[p] = id;
    }
  }
  const f = path.join(root, 'build', `docker-${version}.json`);
  fs.mkdirSync(path.dirname(f), { recursive:true });
  fs.writeFileSync(f, JSON.stringify(ergebnis, null, 2) + '\n');
  console.log(`  → ${path.relative(root, f)}  ${ergebnis.digest}`);
  return ergebnis;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const a = process.argv.slice(2), i = a.indexOf('--kontext');
  buildDocker({ kontext:i >= 0 ? a[i + 1] : root, push:a.includes('--push') });
}
