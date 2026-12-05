// Baut das Windows-Programm und das Installationsprogramm:  node tools/build-windows.mjs
//   build\win\AgrarOpen\   AgrarOpen.exe (Symbol neben der Uhr), node.exe, server.mjs (ganzer Server in einer Datei), web\ (die App)
//   build\AgrarOpen-Setup-<version>.exe
// Braucht: Node 24 (wird mitgeliefert), die Bausteine in app\ (npm install), Inno Setup 6 (winget install JRSoftware.InnoSetup).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { root, version, step, run, bundle } from './bundle.mjs';

const out = path.join(root, 'build', 'win', 'AgrarOpen');
fs.rmSync(out, { recursive:true, force:true });
await bundle(out);

step('Node mitliefern (' + process.version + ')');
fs.copyFileSync(process.execPath, path.join(out, 'node.exe'));
const nodeLic = path.join(path.dirname(process.execPath), 'LICENSE');
if (fs.existsSync(nodeLic)) fs.copyFileSync(nodeLic, path.join(out, 'node-LICENSE.txt'));

step('Symbol (agraropen.ico)');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agraropen-ico-'));
const sizes = [16, 20, 24, 32, 40, 48, 64, 256];
// Verkleinern mit System.Drawing (in jedem Windows), dann als PNG-Einträge in eine .ico-Datei packen
run('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; $s=[Drawing.Image]::FromFile('${path.join(root, 'app', 'public', 'icon-512.png')}');
  foreach($n in ${sizes.join(',')}){ $b=New-Object Drawing.Bitmap $n,$n; $g=[Drawing.Graphics]::FromImage($b); $g.InterpolationMode='HighQualityBicubic'; $g.PixelOffsetMode='HighQuality'; $g.DrawImage($s,0,0,$n,$n); $b.Save('${tmp}\\'+$n+'.png'); $g.Dispose(); $b.Dispose() }`]);
const pngs = sizes.map(n => fs.readFileSync(path.join(tmp, n + '.png')));
const head = Buffer.alloc(6 + 16 * pngs.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
let off = head.length;
pngs.forEach((p, i) => {
  const e = 6 + 16 * i, n = sizes[i] % 256;
  head[e] = n; head[e + 1] = n; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(p.length, e + 8); head.writeUInt32LE(off, e + 12); off += p.length;
});
const ico = path.join(out, 'agraropen.ico');
fs.writeFileSync(ico, Buffer.concat([head, ...pngs]));
fs.rmSync(tmp, { recursive:true, force:true });

// Datei-Eigenschaften (Details): Dateiversion, Produktversion, Produktname, Copyright – Windows will Zahlen a.b.c.d
const COPYRIGHT = '© 2026 Michael Thallmayer (MT-Automation)';
const verNum = version.replace(/[^0-9.].*$/, '').split('.').concat(['0', '0', '0', '0']).slice(0, 4).join('.');

step('AgrarOpen.exe übersetzen');
const csc = path.join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const info = path.join(os.tmpdir(), `agraropen-assemblyinfo-${process.pid}.cs`);
fs.writeFileSync(info, [
  'using System.Reflection;',
  '[assembly: AssemblyTitle("AgrarOpen")]',
  '[assembly: AssemblyProduct("AgrarOpen")]',
  `[assembly: AssemblyCopyright("${COPYRIGHT}")]`,
  `[assembly: AssemblyVersion("${verNum}")]`,
  `[assembly: AssemblyFileVersion("${verNum}")]`,
  `[assembly: AssemblyInformationalVersion("${version}")]`, ''].join('\n'));
try {
  run(csc, ['/nologo', '/codepage:65001', '/optimize+', '/target:winexe', '/platform:anycpu', `/win32icon:${ico}`, `/out:${path.join(out, 'AgrarOpen.exe')}`,
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', path.join(root, 'windows', 'AgrarOpen.cs'), info]);
} finally { fs.rmSync(info, { force:true }); }

step('Installationsprogramm');
const iscc = [path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  path.join(process.env['ProgramFiles(x86)'] ?? '', 'Inno Setup 6', 'ISCC.exe'), path.join(process.env.ProgramFiles ?? '', 'Inno Setup 6', 'ISCC.exe')].find(p => fs.existsSync(p));
if (!iscc) console.log('Inno Setup 6 fehlt (winget install JRSoftware.InnoSetup) – nur der Ordner build\\win\\AgrarOpen wurde gebaut.');
else {
  // Inno Setup erkennt UTF-8 (Umlaute) nur mit BOM – Editoren lassen es gern weg
  const iss = path.join(root, 'windows', 'agraropen.iss'), txt = fs.readFileSync(iss, 'utf8');
  if (!txt.startsWith('﻿')) fs.writeFileSync(iss, '﻿' + txt);
  run(iscc, ['/Q', `/DAppVer=${version}`, `/DAppVerNum=${verNum}`, iss]);
  console.log(`\nFertig: build\\AgrarOpen-Setup-${version}.exe`);
}
