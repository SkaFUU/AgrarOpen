// Prüft vor dem Release, dass Pakete, Tag und Docker-Image aus demselben Quellcode kommen (AGPL „corresponding source“):
// Die Pakete baut release.mjs aus dem Arbeitsordner dieses Repos, Tag und Image kommen aus dem öffentlichen Klon.
//  1. Beide Arbeitsordner sind sauber (keine geänderten oder neuen Dateien).
//  2. Der Export von HEAD (tools/export-oeffentlich.mjs) ist Datei für Datei gleich dem HEAD des Klons.
//
//   node tools/gleicher-stand.mjs [<klon>]      (Standard: AGRAROPEN_OEFFENTLICH bzw. ../AgrarOpen)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

/** Liefert eine Liste von Fehlern (leer = gleich). */
export function gleicherStand(klon) {
  const GIT = process.env.GIT || 'git';
  const git = (dir, ...a) => execFileSync(GIT, ['-C', dir, ...a], { maxBuffer:1 << 30 }).toString();
  if (!fs.existsSync(path.join(klon, '.git'))) return [`Öffentlicher Klon fehlt: ${klon}`];
  const fehler = [];
  for (const [dir, name] of [[root, 'Dieses Repo'], [klon, 'Der öffentliche Klon']]) {
    const s = git(dir, 'status', '--porcelain', '--untracked-files=all').trimEnd();
    if (s) fehler.push(`${name} hat ungesicherte Änderungen (${dir}):\n  ${s.split('\n').slice(0, 20).join('\n  ')}`);
  }
  if (fehler.length) return fehler;
  const tmp = fs.mkdtempSync(path.join(path.dirname(klon), 'ao-export-pruef-'));
  try {
    execFileSync(process.execPath, [path.join(root, 'tools', 'export-oeffentlich.mjs'), tmp, '--stand', 'HEAD'],
      { stdio:['ignore', 'ignore', 'inherit'], env:{ ...process.env, GIT } });
    // Blob-Kennung wie git (sha1 über „blob <Länge>\0<Inhalt>“), ohne Filter: Inhalt genau wie im Commit
    const blob = b => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
    const exp = new Map();
    const lauf = (d, rel = '') => { for (const e of fs.readdirSync(d, { withFileTypes:true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) lauf(path.join(d, e.name), r); else exp.set(r, blob(fs.readFileSync(path.join(d, e.name))));
    } };
    lauf(tmp);
    const imKlon = new Map(git(klon, 'ls-tree', '-r', '-z', '--full-tree', 'HEAD').split('\0').filter(Boolean).map(z => {
      const [kopf, name] = z.split('\t'); return [name, kopf.split(' ')[2]];
    }));
    const diff = [];
    for (const [n, o] of exp) if (imKlon.get(n) !== o) diff.push(`${imKlon.has(n) ? 'anders' : 'fehlt im Klon'}: ${n}`);
    for (const n of imKlon.keys()) if (!exp.has(n)) diff.push(`nur im Klon: ${n}`);
    if (diff.length) fehler.push(`Export von HEAD ≠ HEAD des Klons (${diff.length} Dateien):\n  ${diff.slice(0, 20).join('\n  ')}`);
    else console.log(`  ✔ ${exp.size} Dateien gleich (HEAD ${git(root, 'rev-parse', '--short', 'HEAD').trim()} ↔ Klon ${git(klon, 'rev-parse', '--short', 'HEAD').trim()})`);
  } finally { fs.rmSync(tmp, { recursive:true, force:true }); }
  return fehler;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(root, 'tools', 'gleicher-stand.mjs')) {
  const klon = path.resolve(process.argv[2] ?? process.env.AGRAROPEN_OEFFENTLICH ?? path.join(root, '..', 'AgrarOpen'));
  const f = gleicherStand(klon);
  if (f.length) { console.error(f.join('\n')); process.exit(1); }
}
