// Gemeinsam für Windows, Linux und Docker: App bauen und den Hof-Server in eine einzige Datei packen.
//   node tools/bundle.mjs <Zielordner>   →  <Ziel>/server.mjs + <Ziel>/web/
// Der gepackte Server braucht nur noch Node 24 – keine node_modules.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const root = path.resolve(import.meta.dirname, '..');
// AGRAROPEN_VERSION nur zum Testen (z. B. eine absichtlich alte Version bauen)
export const version = process.env.AGRAROPEN_VERSION ?? JSON.parse(fs.readFileSync(path.join(root, 'app', 'package.json'), 'utf8')).version;
export const step = s => console.log('\n» ' + s);
export const run = (cmd, args, cwd = root, env = process.env) => execFileSync(cmd, args, { cwd, stdio:'inherit', env });

export async function bundle(out) {
  fs.mkdirSync(out, { recursive:true });
  step('App bauen');
  if (process.platform === 'win32') run(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'npm run build'], path.join(root, 'app'));
  else run('npm', ['run', 'build'], path.join(root, 'app'));
  fs.rmSync(path.join(out, 'web'), { recursive:true, force:true });
  fs.cpSync(path.join(root, 'app', 'dist'), path.join(out, 'web'), { recursive:true });
  // Lizenz und Lizenzen der Bibliotheken liegen jedem Paket bei (Windows, Linux, Desktop, Docker)
  for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) fs.copyFileSync(path.join(root, f), path.join(out, f));

  step('Hof-Server in eine Datei packen');
  const vite = await import(pathToFileURL(createRequire(path.join(root, 'app', 'package.json')).resolve('vite')).href);
  await vite.build({
    configFile:false, root, logLevel:'warn', publicDir:false,
    define:{ __AGRAROPEN_VERSION__:JSON.stringify(version) },
    build:{ ssr:'server/main.ts', outDir:out, emptyOutDir:false, target:'node24', minify:true, copyPublicDir:false,
      rollupOptions:{ output:{ entryFileNames:'server.mjs', format:'es', codeSplitting:false } } },
    ssr:{ noExternal:true, target:'node' },
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await bundle(path.resolve(process.argv[2] ?? 'build/bundle'));
