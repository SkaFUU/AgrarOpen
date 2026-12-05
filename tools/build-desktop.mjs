// Baut das Desktop-Programm (Tauri) mit Installationsprogramm:  node tools/build-desktop.mjs [--vorschau]
//   build\desktop\server\   node.exe + server.mjs + web\ (der Hof-Server-Teil, kommt als Unterordner "server" ins Programm)
//   build\AgrarOpen-<version>-Setup.exe   (bzw. AgrarOpen-Vorschau-<version>-Setup.exe: nur Client, eigener Ordner und eigene Daten)
// Braucht: Rust (cargo im PATH oder unter %USERPROFILE%\.cargo\bin), npm install in desktop\.
import fs from 'node:fs';
import path from 'node:path';
import { root, version, step, run, bundle } from './bundle.mjs';

const vorschau = process.argv.includes('--vorschau');
const desk = path.join(root, 'desktop');
const env = { ...process.env, PATH:`${process.env.PATH};${path.join(process.env.USERPROFILE ?? '', '.cargo', 'bin')}`, CARGO_ENCODED_RUSTFLAGS:rustFlags() };

/** Keine Pfade des Bau-PCs im Programm (A19): Rust schreibt sonst Quellpfade wie C:\Users\<Name>\.cargo\registry\… in
 *  Panik-Meldungen, und der Linker den vollen Pfad der PDB-Datei. Umgeleitet: Benutzerordner → ~, Projekt → agraropen
 *  (die spätere Angabe gewinnt); PDB nur mit Dateinamen. CARGO_ENCODED_RUSTFLAGS: Teile mit \x1f getrennt, Leerzeichen egal. */
function rustFlags(home = process.env.USERPROFILE ?? '', projekt = root) {
  return [`--remap-path-prefix=${home}=~`, `--remap-path-prefix=${projekt}=agraropen`, '-Clink-arg=/PDBALTPATH:%_PDB%'].join('\x1f');
}

// Version überall gleich (app/package.json ist maßgeblich)
for (const f of [path.join(desk, 'package.json'), path.join(desk, 'src-tauri', 'tauri.conf.json')]) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8')); j.version = version; fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}
const cargo = path.join(desk, 'src-tauri', 'Cargo.toml');
fs.writeFileSync(cargo, fs.readFileSync(cargo, 'utf8').replace(/^version = ".*"$/m, `version = "${version}"`));

if (!vorschau) {
  const out = path.join(root, 'build', 'desktop', 'server');
  fs.rmSync(out, { recursive:true, force:true });
  await bundle(out);
  step('Node mitliefern (' + process.version + ')');
  fs.copyFileSync(process.execPath, path.join(out, 'node.exe'));
  const nodeLic = path.join(path.dirname(process.execPath), 'LICENSE');
  if (fs.existsSync(nodeLic)) fs.copyFileSync(nodeLic, path.join(out, 'node-LICENSE.txt'));
}

step('Desktop-Programm übersetzen und Installationsprogramm bauen');
const args = ['/d', '/c', 'npx', 'tauri', 'build', '--bundles', 'nsis', ...(vorschau ? ['--config', 'vorschau.json'] : [])];
run(process.env.ComSpec ?? 'cmd.exe', args, desk, env);

const dir = path.join(desk, 'src-tauri', 'target', 'release', 'bundle', 'nsis');
const name = vorschau ? `AgrarOpen Vorschau_${version}_x64-setup.exe` : `AgrarOpen_${version}_x64-setup.exe`;
const dest = path.join(root, 'build', vorschau ? `AgrarOpen-Vorschau-${version}-Setup.exe` : `AgrarOpen-${version}-Setup.exe`);
fs.copyFileSync(path.join(dir, name), dest);
console.log(`\nFertig: ${path.relative(root, dest)} (${(fs.statSync(dest).size / 1e6).toFixed(1)} MB)`);
