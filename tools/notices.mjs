// Erzeugt THIRD-PARTY-NOTICES.md: alle mitgelieferten Bausteine anderer mit Lizenz und Lizenztext.
//   node tools/notices.mjs           → schreibt THIRD-PARTY-NOTICES.md im Repo-Ordner
//   node tools/notices.mjs --check   → nur prüfen, ob die Datei aktuell ist (Exit 1, wenn nicht; release.mjs)
// Quellen: npm-Pakete aus dem echten App-Build (nur was in app/dist landet) und aus dem gepackten Hof-Server (server.mjs), Rust-Crates des Desktop-Programms
// (cargo metadata, Windows und Linux, ohne Bau-/Test-Abhängigkeiten und Makros), Android-Bibliotheken der APK
// (Gradle releaseRuntimeClasspath, Lizenz aus der POM), Node.js (liegt Hof-Server und Desktop bei).
// Lizenzen außerhalb der geprüften Liste werden am Ende genannt – ersetzt wird nichts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const app = path.join(root, 'app');
const OUT = path.join(root, 'THIRD-PARTY-NOTICES.md');
const check = process.argv.includes('--check');
const log = s => console.error('» ' + s);

// ---------- Lizenz-Ausdrücke (SPDX) prüfen ----------
// Geprüfte Lizenzen: freizügige Lizenzen und MPL-2.0 (gilt je Datei, Bibliotheken unverändert). Starke Copyleft-Lizenzen
// (GPL-Familie) und nicht quelloffene Bedingungen (z. B. Google-SDK, bis 0.1.28 im QR-Scanner) fehlen absichtlich:
// ein solcher Baustein würde unten gemeldet.
const OK = new Set(['MIT', 'MIT-0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', '0BSD', 'Unlicense', 'CC0-1.0',
  'MPL-2.0', 'Unicode-3.0', 'Unicode-DFS-2016', 'BSL-1.0', 'CDLA-Permissive-2.0', 'LLVM-exception', 'blessing', 'Public-Domain']);
function vereinbar(expr) {
  if (!expr) return false;
  const e = expr.replace(/\//g, ' OR ').replace(/[()]/g, ' ').trim();
  // OR: eine Wahl genügt; AND / WITH: alles muss passen
  return e.split(/\s+OR\s+/).some(alt => alt.split(/\s+(?:AND|WITH)\s+/).every(t => OK.has(t.trim())));
}
// Lizenznamen aus POM-Dateien auf SPDX abbilden
function spdxAusName(name = '', url = '') {
  const s = (name + ' ' + url).toLowerCase();
  if (/apache.*2|license-2\.0/.test(s)) return 'Apache-2.0';
  if (/\bmit\b/.test(s)) return 'MIT';
  if (/bsd.*3|new bsd|bsd-3/.test(s)) return 'BSD-3-Clause';
  if (/bsd.*2|simplified bsd/.test(s)) return 'BSD-2-Clause';
  if (/bsd/.test(s)) return 'BSD-3-Clause';
  if (/eclipse public/.test(s)) return 'EPL-' + (/2\.0/.test(s) ? '2.0' : '1.0');
  if (/android software development kit|developer\.android\.com\/studio\/terms|ml kit terms|developers\.google\.com\/ml-kit\/terms/.test(s)) return 'LicenseRef-Google-SDK-Terms';
  return 'LicenseRef-' + (name || url || 'unbekannt').replace(/\s+/g, '-');
}

// ---------- Lizenztexte aus einem Paketordner ----------
const LICFILE = /^(licen[cs]e|copying|notice|unlicense)([.\-_].*)?$/i;
function lizenzTexte(dir) {
  let names = [];
  try { names = fs.readdirSync(dir).filter(n => LICFILE.test(n) && fs.statSync(path.join(dir, n)).isFile()).sort(); } catch { }
  return names.map(n => fs.readFileSync(path.join(dir, n), 'utf8').replace(/\r\n/g, '\n').replace(/^﻿/, '').trim());
}

// ---------- 1. npm: was wirklich in app/dist landet ----------
const capture = dirs => ({ name:'notices-capture', generateBundle(_, bundle) {
  for (const c of Object.values(bundle)) for (const id of Object.keys(c.modules ?? {})) {
    const p = id.replace(/\\/g, '/').replace(/^\0/, '').split('?')[0];
    const m = [...p.matchAll(/\/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)].pop();
    if (m) dirs.add(p.slice(0, m.index + m[0].length - 1));
  }
} });
const npmEintrag = art => d => {
  const pj = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'));
  const lic = typeof pj.license === 'string' ? pj.license : pj.license?.type ?? (pj.licenses ?? []).map(l => l.type ?? l).join(' OR ');
  return { art, name:pj.name, version:pj.version, lizenz:lic, texte:lizenzTexte(d), quelle:pj.homepage ?? (typeof pj.repository === 'string' ? pj.repository : pj.repository?.url) ?? '' };
};
async function npmPakete() {
  log('npm: App bauen (nur im Speicher) und mitgelieferte Pakete sammeln');
  const req = createRequire(path.join(app, 'package.json'));
  const vite = await import(pathToFileURL(req.resolve('vite')).href);
  const dirs = new Set();
  await vite.build({ root:app, configFile:path.join(app, 'vite.config.ts'), logLevel:'silent', mode:'production',
    plugins:[capture(dirs)], worker:{ format:'es', plugins:() => [capture(dirs)] }, build:{ write:false } });
  const appPakete = [...dirs].map(npmEintrag('npm'));
  // zxing-wasm (MIT) bringt ZXing-C++ als WebAssembly mit (Apache-2.0, Text siehe unten); Stand = Commit aus dem Paket
  const zx = appPakete.find(p => p.name === 'zxing-wasm');
  if (zx) {
    const { ZXING_CPP_COMMIT } = req('zxing-wasm/reader');
    appPakete.push({ art:'npm', name:'ZXing-C++ (in zxing-wasm)', version:String(ZXING_CPP_COMMIT).slice(0, 7), lizenz:'Apache-2.0', texte:[], quelle:'https://github.com/zxing-cpp/zxing-cpp' });
  }
  // Hof-Server: wie tools/bundle.mjs in eine Datei gepackt (nur im Speicher); Pakete, die nur dort stecken (z. B. geotiff für Satellit)
  log('npm: Hof-Server packen (nur im Speicher) und Pakete sammeln');
  const sdirs = new Set();
  await vite.build({ configFile:false, root, logLevel:'silent', publicDir:false, plugins:[capture(sdirs)],
    define:{ __AGRAROPEN_VERSION__:'"0"' },
    build:{ ssr:'server/main.ts', write:false, target:'node24', minify:false, copyPublicDir:false,
      rollupOptions:{ output:{ format:'es', codeSplitting:false } } },
    ssr:{ noExternal:true, target:'node' } });
  const schon = new Set(appPakete.map(p => p.name + '@' + p.version));
  const serverPakete = [...sdirs].map(npmEintrag('server')).filter(p => !schon.has(p.name + '@' + p.version));
  const nachName = (a, b) => a.name.localeCompare(b.name);
  return [...appPakete.sort(nachName), ...serverPakete.sort(nachName)];
}

// ---------- 2. Rust: Desktop-Programm ----------
function cargoPakete() {
  log('Rust: cargo metadata (Windows und Linux)');
  const manifest = path.join(root, 'desktop', 'src-tauri', 'Cargo.toml');
  const cargo = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
  const env = { ...process.env, PATH:path.join(os.homedir(), '.cargo', 'bin') + path.delimiter + process.env.PATH };
  const found = new Map();
  for (const t of ['x86_64-pc-windows-msvc', 'x86_64-unknown-linux-gnu']) {
    const md = JSON.parse(execFileSync(cargo, ['metadata', '--format-version', '1', '--locked', '--filter-platform', t, '--manifest-path', manifest],
      { env, maxBuffer:256 << 20, stdio:['ignore', 'pipe', 'ignore'] }).toString());
    const pkgs = new Map(md.packages.map(p => [p.id, p])), nodes = new Map(md.resolve.nodes.map(n => [n.id, n]));
    const macro = p => p.targets.every(t => t.kind.includes('proc-macro'));
    const seen = new Set([md.resolve.root]), todo = [md.resolve.root];
    while (todo.length) {
      const n = nodes.get(todo.pop());
      for (const d of n.deps) {
        if (!d.dep_kinds.some(k => k.kind === null) || seen.has(d.pkg)) continue;   // nur normale Abhängigkeiten
        seen.add(d.pkg);
        const p = pkgs.get(d.pkg);
        if (macro(p)) continue;   // Makros laufen nur beim Übersetzen, stecken nicht im Programm
        todo.push(d.pkg);
        const key = p.name + '@' + p.version;
        if (!found.has(key)) found.set(key, { art:'rust', name:p.name, version:p.version, lizenz:p.license ?? (p.license_file ? 'LicenseRef-Datei' : ''),
          texte:lizenzTexte(path.dirname(p.manifest_path)), quelle:p.repository ?? '' });
      }
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

// ---------- 3. Android: Bibliotheken in der APK ----------
function gradleCache() { return path.join(process.env.GRADLE_USER_HOME ?? path.join(os.homedir(), '.gradle'), 'caches', 'modules-2', 'files-2.1'); }
function pom(g, a, v) {
  const d = path.join(gradleCache(), g, a, v);
  try { for (const h of fs.readdirSync(d)) { const f = path.join(d, h, `${a}-${v}.pom`); if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8'); } } catch { }
  return null;
}
function pomLizenz(g, a, v, tiefe = 0) {
  const x = pom(g, a, v);
  if (!x) return { name:'', url:'' };
  const lic = /<licenses>([\s\S]*?)<\/licenses>/.exec(x);
  if (lic) {
    const all = [...lic[1].matchAll(/<license>([\s\S]*?)<\/license>/g)].map(m => ({ name:(/<name>([\s\S]*?)<\/name>/.exec(m[1])?.[1] ?? '').trim(), url:(/<url>([\s\S]*?)<\/url>/.exec(m[1])?.[1] ?? '').trim() }));
    if (all.length) return { name:all.map(l => l.name).join(' / '), url:all.map(l => l.url).join(' '), alle:all };
  }
  const par = /<parent>([\s\S]*?)<\/parent>/.exec(x);
  if (par && tiefe < 3) {
    const t = k => (new RegExp(`<${k}>([^<]*)</${k}>`).exec(par[1])?.[1] ?? '').trim();
    return pomLizenz(t('groupId'), t('artifactId'), t('version'), tiefe + 1);
  }
  return { name:'', url:'' };
}
// Bausteine, deren POM nur einen Link nennt: Lizenz von Hand nachgesehen, Text in tools/lizenzen/ ({ 'gruppe:artefakt': { lizenz, datei, url } })
// (bis 0.1.28: ionbarcode-android aus dem Google-Scanner)
const BEKANNT = {};
function androidPakete() {
  log('Android: Gradle releaseRuntimeClasspath');
  const dir = path.join(app, 'android');
  const gw = process.platform === 'win32' ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', path.join(dir, 'gradlew.bat'), '-q', ':app:dependencies', '--configuration', 'releaseRuntimeClasspath']]
    : ['./gradlew', ['-q', ':app:dependencies', '--configuration', 'releaseRuntimeClasspath']];
  const out = execFileSync(gw[0], gw[1], { cwd:dir, maxBuffer:64 << 20, stdio:['ignore', 'pipe', 'ignore'] }).toString();
  const found = new Map();
  for (const line of out.split(/\r?\n/)) {
    if (/\((c|n)\)\s*$/.test(line)) continue;   // nur Einschränkungen, kein eigener Baustein
    const m = /[+\\]--- ([\w.\-]+):([\w.\-]+)(?::([\w.\-]+))?(?: -> ([\w.\-]+))?/.exec(line);
    if (!m) continue;
    const [, g, a, v0, v1] = m, v = v1 ?? v0;
    if (!v) continue;
    const key = `${g}:${a}`;
    if (found.has(key)) continue;
    const l = pomLizenz(g, a, v);
    const lizenz = (l.alle ?? [l]).map(x => spdxAusName(x.name, x.url)).filter((x, i, arr) => arr.indexOf(x) === i).join(' OR ');
    found.set(key, { art:'android', name:key, version:v, lizenz:l.name || l.url ? lizenz : '', lizenzName:l.name, lizenzUrl:l.url, texte:[], quelle:'' });
    // POM nennt nur einen Link: Lizenz von Hand nachgesehen, Text liegt in tools/lizenzen/
    const b = BEKANNT[key];
    if (b) Object.assign(found.get(key), { lizenz:b.lizenz, lizenzName:b.lizenz, lizenzUrl:b.url, texte:[fs.readFileSync(path.join(root, 'tools', 'lizenzen', b.datei), 'utf8').replace(/\r\n/g, '\n').trim()] });
  }
  // Teile der Capacitor-Pakete (aus node_modules, liegen als Projekt bei)
  for (const p of ['@capacitor/android']) {
    const d = path.join(app, 'node_modules', ...p.split('/'));
    const pj = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'));
    found.set(p, { art:'android', name:p + ' (Android-Teil)', version:pj.version, lizenz:pj.license, texte:lizenzTexte(d), quelle:pj.homepage ?? '' });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- 4. Node.js ----------
function nodeJs() {
  const f = path.join(path.dirname(process.execPath), 'LICENSE');
  return [{ art:'node', name:'Node.js', version:process.version.slice(1), lizenz:'MIT', texte:fs.existsSync(f) ? [fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').trim()] : [], quelle:'https://nodejs.org' }];
}

// ---------- Standardtexte (nur für Bausteine ohne eigenen Lizenztext, z. B. aus Maven) ----------
const APACHE_URL = 'https://www.apache.org/licenses/LICENSE-2.0.txt';
async function apacheText(rust) {
  // Bevorzugt aus einem Crate (liegt lokal vor), sonst von apache.org
  for (const p of rust) for (const t of p.texte) if (/^\s*Apache License\s+Version 2\.0, January 2004/.test(t) && t.length > 9000) return t;
  return (await (await fetch(APACHE_URL)).text()).replace(/\r\n/g, '\n').trim();
}

// ---------- Ausgabe ----------
const ART = { npm:'App (alle Pakete: Web-App am Hof-Server, Handy, Desktop)', server:'Hof-Server (alle Pakete: Windows, Linux, Docker)',rust:'Desktop-Programm (Windows, Linux)', android:'Handy-App (APK)', node:'Hof-Server und Desktop-Programm (Windows, Linux)' };
function copyrightZeilen(t) { return t.split('\n').filter(l => /^\s*(copyright\b|\(c\)\s|©)/i.test(l) && l.length < 300).map(l => l.trim()); }
function rumpf(t) { return t.split('\n').filter(l => !/^\s*(copyright\b|\(c\)\s|©)/i.test(l)).join('\n').trim(); }
const schluessel = t => rumpf(t).replace(/\s+/g, ' ').toLowerCase();

const items = [...await npmPakete(), ...cargoPakete(), ...androidPakete(), ...nodeJs()];
const apache = await apacheText(items.filter(p => p.art === 'rust'));
const unklar = items.filter(p => !vereinbar(p.lizenz));

// Lizenztexte zusammenfassen: gleicher Text (ohne Copyright-Zeilen) nur einmal, mit allen Bausteinen und deren Copyright-Zeilen
const gruppen = new Map();
for (const p of items) {
  const texte = p.texte.length ? p.texte : (/Apache-2\.0/.test(p.lizenz ?? '') ? [apache] : []);
  for (const t of texte) {
    const k = schluessel(t);
    if (!gruppen.has(k)) gruppen.set(k, { text:rumpf(t), wer:[] });
    gruppen.get(k).wer.push({ p, cr:copyrightZeilen(t) });
  }
}
const md = [];
md.push('# Lizenzen der verwendeten Bibliotheken', '',
  'AgrarOpen selbst: Copyright (C) 2026 Michael Thallmayer (MT-Automation). Freie Software unter der GNU Affero General Public License Version 3 (AGPL-3.0-only) mit Zusatzbedingungen nach § 7, siehe `LICENSE`.', '',
  'AgrarOpen enthält Bausteine anderer Urheber. Sie stehen unter ihren eigenen Lizenzen, die hier mit Copyright-Hinweisen und Lizenztexten wiedergegeben sind. Die Datei wird mit `node tools/notices.mjs` aus den tatsächlich mitgelieferten Bausteinen erzeugt.', '',
  '## Daten und Dienste', '',
  'Diese Daten werden nicht mitgeliefert, sondern zur Laufzeit von den Diensten geladen. Namensnennungen stehen in der App an der jeweiligen Stelle (z. B. in der Karte).', '',
  '- **Karten (Luftbild, Grundkarte grau):** basemap.at, Verwaltungsgrundkarte von Österreich, Lizenz CC BY 4.0. In der Karte: „Datenquelle: basemap.at“, „basemap.at“ als Link auf https://basemap.at.',
  '- **Wetter, Regen, Radar:** GeoSphere Austria (Data Hub), CC BY 4.0. In der App: „Datenquelle: GeoSphere Austria – https://data.hub.geosphere.at“.',
  '- **Wetter Tage 3–9:** MET Norway (api.met.no), CC BY 4.0 / NLOD 2.0. In der App: „MET Norway (CC BY 4.0)“.',
  '- **Satellitenbilder (Ebene „Bestand“):** Copernicus Sentinel-2, über Earth Search (Element 84). In der Karte: „Contains modified Copernicus Sentinel data <Jahr>“.',
  '- **INVEKOS-Schläge (Fruchtfolge früherer Jahre):** Agrarmarkt Austria, CC BY 4.0 (https://gis.lfrz.gv.at). In der App: „© Agrarmarkt Austria, CC BY 4.0“.',
  '- **Pflanzenschutzmittel-Register:** Bundesamt für Ernährungssicherheit (BAES), psmregister.baes.gv.at.',
  '- **Regeln und Richtwerte in der App** (eigene Umsetzung, Quellenangabe, ohne Gewähr): Nitrat-Aktionsprogramm-Verordnung (BGBl. II Nr. 495/2022 i. d. F. BGBl. II Nr. 198/2024; Rechtsvorschrift, freies Werk nach § 7 UrhG); Richtlinien für die sachgerechte Düngung, 8. Auflage (BML); AMA-Merkblätter ÖPUL 2023 und Konditionalität; ÖKL-Richtwerte (Berechnungsweise und Pauschalrichtwerte von oekl.at, nur einzelne Werte, die Maschinenliste des ÖKL ist nicht enthalten).',
  '- **Schriften und Symbole:** Die App verwendet die Systemschriften des Geräts; die Symbole sind eigene Zeichnungen von AgrarOpen.', '',
  '## Hinweise zu einzelnen Bausteinen', '',
  '- **SQLite** (in @sqlite.org/sqlite-wasm): Die Datenbank SQLite selbst ist gemeinfrei (Public Domain, https://sqlite.org/copyright.html); der WebAssembly-Rahmen steht unter Apache-2.0.',
  '- **zxing-wasm** (QR-Code scannen in der Handy-App): MIT; enthält ZXing-C++ (https://github.com/zxing-cpp/zxing-cpp) als WebAssembly unter Apache-2.0. Die Kamera läuft über die Android-WebView, ohne Google-Dienste.', '',
  '## Werkzeuge in den Installationsprogrammen', '',
  '- Windows-Programm: Installationsprogramm erstellt mit NSIS (zlib/libpng-Lizenz, https://nsis.sourceforge.io/License); Programmteile aus Tauri (siehe Rust-Bausteine).',
  '- Altes Windows-Programm: Installationsprogramm erstellt mit Inno Setup (https://jrsoftware.org/files/is/license.txt).', '',
  '## Übersicht', '', '| Baustein | Version | Lizenz | steckt in |', '|---|---|---|---|');
for (const p of items) md.push(`| ${p.name} | ${p.version} | ${p.lizenz || (p.lizenzName ? p.lizenzName : 'keine Angabe')} | ${ART[p.art]} |`);
md.push('', '## Lizenztexte', '');
let i = 0;
for (const g of gruppen.values()) {
  i++;
  md.push(`### ${i}. ${g.wer.map(w => `${w.p.name} ${w.p.version}`).filter((x, j, a) => a.indexOf(x) === j).join(', ')}`, '');
  const cr = [...new Set(g.wer.flatMap(w => w.cr))];
  if (cr.length) md.push(...cr.map(c => '    ' + c), '');
  md.push('```', g.text.replace(/```/g, "'''"), '```', '');
}
const ohneText = items.filter(p => !p.texte.length && !/Apache-2\.0/.test(p.lizenz ?? ''));
if (ohneText.length) {
  md.push('## Bausteine ohne Lizenztext im Paket', '', 'Für diese Bausteine liegt im Paket kein Lizenztext bei; maßgeblich ist die angegebene Lizenz bzw. die Lizenzseite des Herstellers.', '');
  for (const p of ohneText) md.push(`- ${p.name} ${p.version}: ${p.lizenz || 'keine Angabe'}${p.lizenzUrl ? ' – ' + p.lizenzUrl : ''}`);
  md.push('');
}
const text = md.join('\n') + '\n';

console.error(`Bausteine: npm ${items.filter(p => p.art === 'npm').length}, Hof-Server ${items.filter(p => p.art === 'server').length}, Rust ${items.filter(p => p.art === 'rust').length}, Android ${items.filter(p => p.art === 'android').length}, Node 1 · Lizenztexte ${gruppen.size}`);
if (unklar.length) {
  console.error(`\nPRÜFEN – Lizenz nicht in der geprüften Liste (${unklar.length}):`);
  for (const p of unklar) console.error(`  ${p.art}  ${p.name} ${p.version}  →  ${p.lizenz || 'keine Angabe'}${p.lizenzName ? '  (' + p.lizenzName + ')' : ''}${p.lizenzUrl ? '  ' + p.lizenzUrl : ''}`);
}
if (process.argv.includes('--json')) fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(items.map(({ texte, ...r }) => ({ ...r, lizenztext:texte.length > 0 })), null, 1));
if (check) {
  const alt = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (alt !== text) { console.error('\nTHIRD-PARTY-NOTICES.md ist nicht aktuell – node tools/notices.mjs ausführen und committen.'); process.exit(1); }
  console.error('THIRD-PARTY-NOTICES.md ist aktuell.');
} else {
  fs.writeFileSync(OUT, text);
  console.error(`→ ${path.relative(root, OUT)} (${(text.length / 1024).toFixed(0)} KB)`);
}
