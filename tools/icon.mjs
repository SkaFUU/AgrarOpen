// App-Icon: erzeugt ALLE Icon-Dateien aus der einen Vorlage app/public/icon.svg (512×512, abgerundet).
//   node tools/icon.mjs            – alles neu erzeugen
//   node tools/icon.mjs --pruefen  – nur prüfen (Sicherheitszone Android/maskable, Dateien vorhanden)
// Gerendert wird mit der Tauri-CLI (resvg, aus desktop/node_modules); Splash-Bilder setzt das Skript selbst zusammen.
// Erlaubt sind nur technische Anpassungen der Vorlage: Verkleinern in die Sicherheitszone, Grund quadratisch/rund, einfarbig.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const root = path.resolve(import.meta.dirname, '..');
const nurPruefen = process.argv.includes('--pruefen');
const VORLAGE = path.join(root, 'app', 'public', 'icon.svg');
const RES = path.join(root, 'app', 'android', 'app', 'src', 'main', 'res');
const SEITEN = path.join(root, 'docs', 'seiten');
const FAVICON = '<link rel="icon" href="favicon.svg" type="image/svg+xml">\n<link rel="icon" href="favicon.png" type="image/png" sizes="32x32">';
const TAURI_ICONS =path.join(root, 'desktop', 'src-tauri', 'icons');
const SPLASH_GRUND = [0x16, 0x18, 0x1b];       // wie bisher (dunkler Splash-Grund)
const SPLASH_ANTEIL = 0.2778;                  // Icon-Seite = Anteil der kürzeren Bildseite (wie bisher 200 px bei 720 px)
const ANDROID_K = 0.70;                        // Motiv in der 66-dp-Sicherheitszone (Kreis r = 33 von 108)
const MASKABLE_K = 0.90;                       // Motiv im 80-%-Kreis (Web-App „maskable“)
const RUND_K = 0.90;                           // altes rundes Launcher-Icon (vor Android 8, nur Rückfall)
const MOTIV_MITTE = [256, 264.5];              // Mitte des Motivs (Blätter oben 120, Furche unten 409)

// ---------- Vorlage zerlegen ----------
const vorlage = fs.readFileSync(VORLAGE, 'utf8');
const defs = vorlage.match(/<defs>[\s\S]*?<\/defs>/)?.[0];
const motiv = vorlage.replace(/[\s\S]*?<rect [^>]*\/>/, '').replace(/<\/svg>\s*$/, '').trim();
if (!defs || !/url\(#bg\)/.test(vorlage) || !motiv.includes('<path')) throw new Error('Vorlage app/public/icon.svg nicht wie erwartet (defs mit #bg, rect, Pfade)');

const svg = inhalt => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}${inhalt}</svg>`;
const skaliert = (k, m = motiv) => `<g transform="translate(256 256) scale(${k}) translate(${-MOTIV_MITTE[0]} ${-MOTIV_MITTE[1]})">${m}</g>`;
const einfarbig = motiv.replace(/(fill|stroke)="#[0-9a-fA-F]{3,6}"/g, '$1="#ffffff"');
const V = {
  voll: vorlage,
  quadrat: svg(`<rect width="512" height="512" fill="url(#bg)"/>${motiv}`),                 // Apple, Play: System rundet selbst
  maskable: svg(`<rect width="512" height="512" fill="url(#bg)"/>${skaliert(MASKABLE_K)}`),
  rund: svg(`<circle cx="256" cy="256" r="256" fill="url(#bg)"/>${skaliert(RUND_K)}`),
  vorder: svg(skaliert(ANDROID_K)),
  hinter: svg(`<rect width="512" height="512" fill="url(#bg)"/>`),
  mono: svg(skaliert(ANDROID_K, einfarbig)),
};

// ---------- PNG lesen/schreiben (RGBA 8 bit) ----------
function pngLesen(datei) {
  const b = fs.readFileSync(datei);
  let p = 8, w = 0, h = 0, typ = 0, idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), t = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); typ = d[9]; if (d[8] !== 8 || d[12] !== 0) throw new Error(`${datei}: nur 8 bit, ohne Interlace`); }
    if (t === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  const bpp = { 6:4, 2:3 }[typ]; if (!bpp) throw new Error(`${datei}: Farbtyp ${typ}`);
  const roh = zlib.inflateSync(Buffer.concat(idat)), zl = w * bpp, px = Buffer.alloc(w * h * 4);
  let vor = Buffer.alloc(zl);
  for (let y = 0; y < h; y++) {
    const f = roh[y * (zl + 1)], z = Buffer.from(roh.subarray(y * (zl + 1) + 1, (y + 1) * (zl + 1)));
    for (let i = 0; i < zl; i++) {
      const a = i >= bpp ? z[i - bpp] : 0, o = vor[i], c = i >= bpp ? vor[i - bpp] : 0;
      const pa = Math.abs(o - c), pb = Math.abs(a - c), pc = Math.abs(a + o - 2 * c);
      z[i] = (z[i] + [0, a, o, (a + o) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? o : c][f]) & 255;
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) px[(y * w + x) * 4 + k] = k < bpp ? z[x * bpp + k] : 255;
    vor = z;
  }
  return { w, h, px };
}
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function pngSchreiben(datei, { w, h, px }, alpha = true) {
  const bpp = alpha ? 4 : 3, roh = Buffer.alloc(h * (w * bpp + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < bpp; k++) roh[y * (w * bpp + 1) + 1 + x * bpp + k] = px[(y * w + x) * 4 + k];
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'ascii'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  fs.writeFileSync(datei, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(roh, { level:9 })), chunk('IEND', Buffer.alloc(0))]));
}

// ---------- Rendern mit der Tauri-CLI ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agraropen-icon-'));
const cli = createRequire(path.join(root, 'desktop', 'package.json')).resolve('@tauri-apps/cli/tauri.js');
function tauriIcon(svgText, name, groessen) {
  const quelle = path.join(tmp, name + '.svg'), aus = path.join(tmp, name + (groessen ? '-' + groessen.join('_') : '-satz'));
  fs.writeFileSync(quelle, svgText);
  execFileSync(process.execPath, [cli, 'icon', quelle, '-o', aus, ...(groessen ? ['-p', groessen.join(',')] : [])], { cwd:path.join(root, 'desktop'), stdio:'pipe' });
  return aus;
}
const render = (variante, n) => pngLesen(path.join(tauriIcon(V[variante], variante, [n]), `${n}x${n}.png`));

// ---------- Prüfen: Motiv in der Sicherheitszone ----------
function sicherheitszone(bild, rAnteil) {
  const { w, h, px } = bild, r = rAnteil * w; let aussen = 0, maxR = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[(y * w + x) * 4 + 3] < 8) continue;
    const d = Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2); if (d > maxR) maxR = d; if (d > r) aussen++;
  }
  return { aussen, maxAnteil:maxR / w };
}
const fehler = [];
{
  const fg = render('vorder', 432), z = sicherheitszone(fg, 33 / 108);
  console.log(`Android-Vordergrund: Motiv bis ${(z.maxAnteil * 108).toFixed(1)} dp vom Mittelpunkt (Sicherheitszone 33 dp)`, z.aussen ? `✘ ${z.aussen} Pixel außerhalb` : '✔');
  if (z.aussen) fehler.push('Android-Sicherheitszone');
  const mk = render('maskable', 512), m = { ...mk, px:Buffer.from(mk.px) };
  // maskable: Motiv = Pixel, die vom Grund abweichen
  const g = render('hinter', 512);
  for (let i = 0; i < m.px.length; i += 4) m.px[i + 3] = Math.abs(m.px[i] - g.px[i]) + Math.abs(m.px[i + 1] - g.px[i + 1]) + Math.abs(m.px[i + 2] - g.px[i + 2]) > 30 ? 255 : 0;
  const zm = sicherheitszone(m, 0.4);
  console.log(`Web maskable: Motiv bis ${(zm.maxAnteil * 100).toFixed(1)} % (Sicherheitszone 40 %)`, zm.aussen ? `✘ ${zm.aussen} Pixel außerhalb` : '✔');
  if (zm.aussen) fehler.push('maskable-Sicherheitszone');
}

if (!nurPruefen) {
  const web = path.join(root, 'app', 'public');
  // Web-App / Hof-Server-Seite (icon.svg ist die Vorlage selbst)
  for (const [datei, variante, n] of [['icon-192.png', 'voll', 192], ['icon-512.png', 'voll', 512], ['icon-maskable.png', 'maskable', 512], ['apple-touch-icon.png', 'quadrat', 180]])
    pngSchreiben(path.join(web, datei), render(variante, n), variante === 'voll');
  // Play-Store-Icon (512, quadratisch; Google rundet selbst)
  fs.mkdirSync(path.join(root, 'store'), { recursive:true });
  pngSchreiben(path.join(root, 'store', 'play-icon-512.png'), render('quadrat', 512), false);
  // Seiten und Anleitung (docs/seiten): Favicon SVG + PNG-Rückfall; die Anleitung übernimmt beide beim Bauen (tools/anleitung.mjs)
  fs.copyFileSync(VORLAGE, path.join(SEITEN, 'favicon.svg'));
  pngSchreiben(path.join(SEITEN, 'favicon.png'), render('voll', 32));

  // PC-Programm (Tauri): Standardsatz aus der Vorlage, nur die Dateien übernehmen, die es schon gibt
  const satz = tauriIcon(V.voll, 'voll', null);
  for (const f of fs.readdirSync(TAURI_ICONS)) {
    const q = path.join(satz, f);
    if (!fs.statSync(path.join(TAURI_ICONS, f)).isFile()) continue;
    if (!fs.existsSync(q)) throw new Error(`Tauri-Satz ohne ${f}`);
    fs.copyFileSync(q, path.join(TAURI_ICONS, f));
  }

  // Android: Launcher (adaptiv + Rückfall) je Dichte
  const dichten = { mdpi:1, hdpi:1.5, xhdpi:2, xxhdpi:3, xxxhdpi:4 };
  for (const [d, f] of Object.entries(dichten)) {
    const ordner = path.join(RES, `mipmap-${d}`);
    pngSchreiben(path.join(ordner, 'ic_launcher.png'), render('voll', 48 * f));
    pngSchreiben(path.join(ordner, 'ic_launcher_round.png'), render('rund', 48 * f));
    pngSchreiben(path.join(ordner, 'ic_launcher_foreground.png'), render('vorder', 108 * f));
    pngSchreiben(path.join(ordner, 'ic_launcher_background.png'), render('hinter', 108 * f), false);
    pngSchreiben(path.join(ordner, 'ic_launcher_monochrome.png'), render('mono', 108 * f));
  }
  const adaptiv = `<?xml version="1.0" encoding="utf-8"?>
<!-- erzeugt von tools/icon.mjs aus app/public/icon.svg -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`;
  for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) fs.writeFileSync(path.join(RES, 'mipmap-anydpi-v26', f), adaptiv);
  // alte Vorlagen-Reste aus dem Android-Projekt (Roboter-Vordergrund, Gitter-Hintergrund, alte Grundfarbe)
  for (const f of ['drawable-v24/ic_launcher_foreground.xml', 'drawable/ic_launcher_background.xml', 'values/ic_launcher_background.xml'])
    fs.rmSync(path.join(RES, f), { force:true });

  // Android: Splash (Icon mittig auf dunklem Grund), Größen wie die vorhandenen Dateien
  const icons = new Map();
  for (const ordner of fs.readdirSync(RES).filter(o => o.startsWith('drawable'))) {
    const datei = path.join(RES, ordner, 'splash.png');
    if (!fs.existsSync(datei)) continue;
    const { w, h } = pngLesen(datei), n = Math.round(Math.min(w, h) * SPLASH_ANTEIL);
    if (!icons.has(n)) icons.set(n, render('voll', n));
    const ic = icons.get(n), px = Buffer.alloc(w * h * 4), x0 = Math.round((w - n) / 2), y0 = Math.round((h - n) / 2);
    for (let i = 0; i < w * h; i++) { px[i * 4] = SPLASH_GRUND[0]; px[i * 4 + 1] = SPLASH_GRUND[1]; px[i * 4 + 2] = SPLASH_GRUND[2]; px[i * 4 + 3] = 255; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const s = (y * n + x) * 4, z = ((y0 + y) * w + x0 + x) * 4, a = ic.px[s + 3] / 255;
      for (let k = 0; k < 3; k++) px[z + k] = Math.round(ic.px[s + k] * a + px[z + k] * (1 - a));
    }
    pngSchreiben(datei, { w, h, px }, false);
  }
  console.log('Icons erzeugt: app/public, store/play-icon-512.png, docs/seiten/favicon.*, desktop/src-tauri/icons, Android mipmap-* und splash.png');
}

// Logo in der Kopfzeile (Sprite.svelte, von Hand gepflegt): gleiche Formen und Farben wie die Vorlage?
{
  const sprite = fs.readFileSync(path.join(root, 'app', 'src', 'lib', 'ui', 'Sprite.svelte'), 'utf8');
  const teile = [...vorlage.matchAll(/ d="([^"]+)"|(?:stop-color|fill|stroke)="(#[0-9a-fA-F]{6})"/g)].map(m => m[1] ?? m[2]);
  const fehlt = teile.filter(t => !sprite.includes(t.startsWith('#') ? t : `d="${t}"`));
  console.log('Logo in Sprite.svelte wie Vorlage:', fehlt.length ? '✘ fehlt ' + fehlt.join(' ') : '✔');
  if (fehlt.length) fehler.push('Sprite-Logo weicht ab');
}

// vorhanden?
for (const f of ['icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png']) if (!fs.existsSync(path.join(root, 'app', 'public', f))) fehler.push('fehlt app/public/' + f);
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) for (const f of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground', 'ic_launcher_background', 'ic_launcher_monochrome'])
  if (!fs.existsSync(path.join(RES, `mipmap-${d}`, f + '.png'))) fehler.push(`fehlt mipmap-${d}/${f}.png`);
// Seiten und Anleitung: Favicon vorhanden, gleich wie die Vorlage, in jeder Seite verlinkt
for (const ordner of [SEITEN, path.join(SEITEN, 'anleitung')]) {
  const rel = path.relative(root, ordner).replaceAll('\\', '/');
  if (!fs.existsSync(path.join(ordner, 'favicon.png'))) fehler.push(`fehlt ${rel}/favicon.png`);
  const s = path.join(ordner, 'favicon.svg');
  if (!fs.existsSync(s) || fs.readFileSync(s, 'utf8') !== vorlage) fehler.push(`${rel}/favicon.svg fehlt oder weicht von der Vorlage ab`);
  for (const f of fs.readdirSync(ordner).filter(f => f.endsWith('.html')))
    if (!fs.readFileSync(path.join(ordner, f), 'utf8').includes(FAVICON)) fehler.push(`${rel}/${f} ohne Favicon-Link`);
}
fs.rmSync(tmp, { recursive:true, force:true });
console.log(fehler.length ? 'FEHLER: ' + fehler.join(', ') : 'Prüfung: 0 Fehler');
process.exit(fehler.length ? 1 : 0);
