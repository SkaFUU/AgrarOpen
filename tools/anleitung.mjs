// Bedienungsanleitung: Markdown aus docs/anleitung → statisches HTML in docs/seiten/anleitung (ohne Framework, ohne Bibliothek)
//   node tools/anleitung.mjs            bauen
//   node tools/anleitung.mjs --pruefen  bauen und jeden Link und jedes Bild prüfen
// Quellen: index.md (Startseite der Anleitung) und NN-name.md (ein Kapitel je Datei, Reihenfolge = Nummer, Seite = name.html).
// Bilder liegen in docs/anleitung/bilder; Dateien mit „@2x“ im Namen sind doppelt so groß aufgenommen und werden halb so breit gezeigt.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATENSCHUTZ_URL, NUTZUNGSBEDINGUNGEN_URL, QUELLCODE_URL } from '../app/src/lib/lizenz.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const QUELLE = path.join(root, 'docs', 'anleitung');
export const ZIEL = path.join(root, 'docs', 'seiten', 'anleitung');
export const MAX_BILD = 150 * 1024;

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Anker aus Überschriften: klein, Umlaute ausgeschrieben, nur a–z, 0–9 und Bindestrich
export const anker = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// Seitenname: „04-geraete-verbinden.md“ → „geraete-verbinden.html“, „index.md“ → „index.html“
export const seite = datei => path.basename(datei).replace(/\.md$/, '').replace(/^\d+-/, '') + '.html';

// ---------- Markdown (nur was die Anleitung braucht) ----------
function inline(text, ctx) {
  const teile = [];
  const halte = html => `\u0000${teile.push(html) - 1}\u0000`;
  let s = text.replace(/`([^`]+)`/g, (_, c) => halte(`<code>${esc(c)}</code>`));
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => halte(bild(src, alt, ctx, false)));
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
    const extern = /^https?:/.test(href);
    return halte(`<a href="${esc(ziel(href))}"${extern ? ' rel="noopener"' : ''}>`) + t + halte('</a>');
  });
  s = esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(„])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => teile[+i]);
}
// Link auf ein anderes Kapitel: „05-heute.md#ampel“ → „heute.html#ampel“
function ziel(href) {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  const [p, h] = href.split('#');
  const datei = p.endsWith('.md') ? seite(p) : p;
  return datei + (h ? '#' + h : '');
}
function bild(src, alt, ctx, gross) {
  ctx.bilder.add(src);
  const masse = ctx.masse?.(src);
  const halb = /@2x\./.test(src);
  const w = masse ? (halb ? Math.round(masse.w / 2) : masse.w) : null, h = masse ? (halb ? Math.round(masse.h / 2) : masse.h) : null;
  return `<img src="${esc(src)}" alt="${esc(alt)}"${w ? ` width="${w}" height="${h}"` : ''} loading="lazy"${gross ? '' : ' class="klein"'}>`;
}

export function md(text, ctx = { bilder:new Set() }) {
  const zeilen = text.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  ctx.titel ??= ''; ctx.abschnitte ??= [];
  let i = 0;
  const leer = l => !l.trim();
  const istListe = l => /^\s*(-|\d+\.)\s+/.test(l);
  const sonder = l => /^(#{1,3}\s|>|\||!\[|<!--|```)/.test(l) || istListe(l);
  while (i < zeilen.length) {
    const l = zeilen[i];
    if (leer(l)) { i++; continue; }
    let m;
    if ((m = /^(#{1,3})\s+(.*)$/.exec(l))) {
      const stufe = m[1].length, t = m[2].trim();
      if (stufe === 1) { ctx.titel = t; out.push(`<h1>${inline(t, ctx)}</h1>`); }
      else {
        const id = anker(t);
        if (stufe === 2) ctx.abschnitte.push({ id, t });
        out.push(`<h${stufe} id="${id}">${inline(t, ctx)}</h${stufe}>`);
      }
      i++; continue;
    }
    if (l.startsWith('<!--')) { while (i < zeilen.length && !zeilen[i].includes('-->')) i++; i++; continue; }
    if (l.startsWith('```')) {
      const code = []; i++;
      while (i < zeilen.length && !zeilen[i].startsWith('```')) code.push(zeilen[i++]);
      i++; out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); continue;
    }
    if (l.startsWith('>')) {
      const block = [];
      while (i < zeilen.length && zeilen[i].startsWith('>')) block.push(zeilen[i++].replace(/^>\s?/, ''));
      const innen = md(block.join('\n'), { ...ctx, abschnitte:[] });
      const art = /^\*\*(Achtung|Wichtig)/.test(block[0]) ? 'hinweis warn' : 'hinweis';
      out.push(`<div class="${art}">${innen}</div>`); continue;
    }
    if (l.startsWith('|')) {
      const rows = [];
      while (i < zeilen.length && zeilen[i].startsWith('|')) rows.push(zeilen[i++]);
      const zellen = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const kopf = zellen(rows[0]), body = rows.slice(2).map(zellen);
      out.push(`<div class="tabelle"><table><thead><tr>${kopf.map(c => `<th>${inline(c, ctx)}</th>`).join('')}</tr></thead><tbody>`
        + body.map(r => `<tr>${r.map(c => `<td>${inline(c, ctx)}</td>`).join('')}</tr>`).join('') + '</tbody></table></div>');
      continue;
    }
    if (/^!\[[^\]]*\]\([^)]+\)\s*$/.test(l)) {
      // ein oder mehrere Bilder untereinander = eine Bildgruppe; die Beschreibung (alt) steht darunter
      const gruppe = [];
      while (i < zeilen.length && /^!\[[^\]]*\]\([^)]+\)\s*$/.test(zeilen[i])) gruppe.push(/^!\[([^\]]*)\]\(([^)]+)\)/.exec(zeilen[i++]));
      out.push(`<div class="bilder">${gruppe.map(([, alt, src]) => `<figure>${bild(src, alt, ctx, true)}<figcaption>${inline(alt, { ...ctx, bilder:new Set() })}</figcaption></figure>`).join('')}</div>`);
      continue;
    }
    if (istListe(l)) { i = liste(zeilen, i, out, ctx); continue; }
    const absatz = [];
    while (i < zeilen.length && !leer(zeilen[i]) && !sonder(zeilen[i])) absatz.push(zeilen[i++].trim());
    out.push(`<p>${inline(absatz.join(' '), ctx)}</p>`);
  }
  return out.join('\n');
}
function liste(zeilen, i, out, ctx) {
  const tiefe = zeilen[i].match(/^\s*/)[0].length;
  const geordnet = /^\s*\d+\./.test(zeilen[i]);
  const punkte = [];
  while (i < zeilen.length) {
    const l = zeilen[i];
    const m = /^(\s*)(-|\d+\.)\s+(.*)$/.exec(l);
    if (m && m[1].length === tiefe) { punkte.push({ text:m[3], unter:[] }); i++; continue; }
    if (m && m[1].length > tiefe) { const u = []; i = liste(zeilen, i, u, ctx); punkte.at(-1).unter.push(...u); continue; }
    if (!m && l.trim() && /^\s+/.test(l) && punkte.length) { punkte.at(-1).text += ' ' + l.trim(); i++; continue; }
    break;
  }
  const tag = geordnet ? 'ol' : 'ul';
  out.push(`<${tag}>${punkte.map(p => `<li>${inline(p.text, ctx)}${p.unter.join('')}</li>`).join('')}</${tag}>`);
  return i;
}

// Klartext für die Suche (ohne Markdown-Zeichen)
const klartext = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/^\s*(-|\d+\.)\s+/gm, '').replace(/^\|?\s*-{3,}.*$/gm, '').replace(/[*`>|#]/g, ' ').replace(/\s+/g, ' ').trim();
// je Abschnitt (## und ###) ein Eintrag – so führt ein Treffer direkt zur passenden Stelle
function suchteile(text, titel, datei) {
  const teile = []; let h = '', id = '', buf = [];
  const fertig = () => { const t = klartext(buf.join('\n')); if (t) teile.push({ k:titel, h, u:datei + (id ? '#' + id : ''), t }); buf = []; };
  for (const l of text.split(/\r?\n/)) {
    const m = /^###?\s+(.*)$/.exec(l);
    if (m) { fertig(); h = m[1].trim(); id = anker(h); continue; }
    if (/^#\s/.test(l)) continue;
    buf.push(l);
  }
  fertig();
  return teile;
}

// Maße von PNG und WebP aus dem Dateikopf (für width/height, damit die Seite beim Laden nicht springt)
export function bildMasse(buf) {
  if (buf.readUInt32BE(0) === 0x89504e47) return { w:buf.readUInt32BE(16), h:buf.readUInt32BE(20) };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const art = buf.toString('ascii', 12, 16);
    if (art === 'VP8 ') return { w:buf.readUInt16LE(26) & 0x3fff, h:buf.readUInt16LE(28) & 0x3fff };
    if (art === 'VP8L') { const b = buf.readUInt32LE(21); return { w:(b & 0x3fff) + 1, h:((b >> 14) & 0x3fff) + 1 }; }
    if (art === 'VP8X') return { w:buf.readUIntLE(24, 3) + 1, h:buf.readUIntLE(27, 3) + 1 };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let o = 2;
    while (o < buf.length) { const m = buf[o + 1], len = buf.readUInt16BE(o + 2); if (m >= 0xc0 && m <= 0xc3) return { w:buf.readUInt16BE(o + 7), h:buf.readUInt16BE(o + 5) }; o += 2 + len; }
  }
  return null;
}

// ---------- Seite ----------
function rahmen({ titel, inhalt, kapitel, aktuell, abschnitte, zurueck, weiter, stand }) {
  const menue = kapitel.map((k, n) => {
    const an = k.datei === aktuell;
    const unter = an && abschnitte.length ? `<ul>${abschnitte.map(a => `<li><a href="#${a.id}">${esc(a.t)}</a></li>`).join('')}</ul>` : '';
    return `<li${an ? ' class="an"' : ''}><a href="${k.datei}"${an ? ' aria-current="page"' : ''}>${n ? `<span class="nr">${n}</span>` : ''}${esc(k.titel)}</a>${unter}</li>`;
  }).join('\n');
  const blaettern = (zurueck || weiter) ? `<nav class="blaettern" aria-label="Blättern">${zurueck ? `<a class="zurueck" href="${zurueck.datei}"><small>zurück</small>${esc(zurueck.titel)}</a>` : '<span></span>'}${weiter ? `<a class="weiter" href="${weiter.datei}"><small>weiter</small>${esc(weiter.titel)}</a>` : '<span></span>'}</nav>` : '';
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titel)} – AgrarOpen Anleitung</title>
<meta name="color-scheme" content="light dark">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon.png" type="image/png" sizes="32x32">
<link rel="stylesheet" href="anleitung.css">
<!-- gebaut mit tools/anleitung.mjs aus docs/anleitung – hier nichts von Hand ändern -->
</head>
<body>
<header class="kopf">
<button class="menueknopf" type="button" aria-expanded="false" aria-controls="menue">Menü</button>
<a class="marke" href="index.html">AgrarOpen <span>Anleitung</span></a>
<div class="suche" role="search"><input id="suche" type="search" placeholder="Suchen …" aria-label="In der Anleitung suchen" autocomplete="off"><div id="treffer" hidden></div></div>
</header>
<div class="rahmen">
<nav id="menue" class="menue" aria-label="Kapitel">
<ol>
${menue}
</ol>
<p class="zuseite"><a href="../index.html">Zur Startseite und zum Download</a></p>
</nav>
<main>
${inhalt}
${blaettern}
<footer>Anleitung für AgrarOpen ${esc(stand)} · <a href="../index.html">Startseite</a> · <a href="${DATENSCHUTZ_URL}">Datenschutz</a> · <a href="${NUTZUNGSBEDINGUNGEN_URL}">Nutzungsbedingungen</a> · <a href="${QUELLCODE_URL}">Quellcode</a> · <a href="https://www.mt-automation.at/impressum.html">Impressum</a></footer>
</main>
</div>
<script src="suche.js"></script>
<script src="anleitung.js"></script>
</body>
</html>
`;
}

const CSS = `:root { --bg:#ffffff; --fg:#1d2024; --muted:#5b636d; --line:#dde1e6; --accent:#1f8a4c; --box:#f3f5f7; --warn:#b45309; --mark:#fff3b0; }
@media (prefers-color-scheme: dark) { :root { --bg:#1d2024; --fg:#e8eaed; --muted:#a6adb6; --line:#363b42; --accent:#4cc27e; --box:#262a30; --warn:#f0a35a; --mark:#5a4b00; } }
* { box-sizing:border-box; }
html { scroll-padding-top:64px; }
body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; overflow-x:hidden; }
a { color:var(--accent); }
.kopf { position:sticky; top:0; z-index:10; display:flex; align-items:center; gap:12px; padding:8px 16px; background:var(--bg); border-bottom:1px solid var(--line); }
.marke { font-weight:700; color:var(--fg); text-decoration:none; white-space:nowrap; }
.marke span { color:var(--accent); font-weight:600; }
.menueknopf { display:none; font:inherit; font-weight:600; background:var(--box); color:var(--fg); border:1px solid var(--line); border-radius:8px; padding:6px 12px; }
.suche { position:relative; margin-left:auto; flex:0 1 320px; min-width:0; }
.suche input { width:100%; font:inherit; padding:6px 10px; border:1px solid var(--line); border-radius:8px; background:var(--box); color:var(--fg); }
#treffer { position:absolute; right:0; top:calc(100% + 6px); width:min(480px, calc(100vw - 32px)); max-height:70vh; overflow:auto; background:var(--bg); border:1px solid var(--line); border-radius:8px; box-shadow:0 6px 24px rgba(0,0,0,.18); }
#treffer a { display:block; padding:8px 12px; border-top:1px solid var(--line); color:var(--fg); text-decoration:none; }
#treffer a:first-child { border-top:0; }
#treffer a:hover, #treffer a.an { background:var(--box); }
#treffer b { display:block; color:var(--accent); }
#treffer small { color:var(--muted); }
#treffer p { margin:0; padding:10px 12px; color:var(--muted); }
mark { background:var(--mark); color:inherit; border-radius:2px; }
.rahmen { display:flex; max-width:1180px; margin:0 auto; }
.menue { flex:0 0 270px; position:sticky; top:53px; align-self:flex-start; max-height:calc(100vh - 53px); overflow:auto; padding:16px 12px 32px 16px; border-right:1px solid var(--line); font-size:.95em; }
.menue ol { list-style:none; margin:0; padding:0; }
.menue li a { display:flex; gap:8px; padding:5px 8px; border-radius:6px; color:var(--fg); text-decoration:none; }
.menue li a:hover { background:var(--box); }
.menue li.an > a { background:var(--box); color:var(--accent); font-weight:600; }
.menue .nr { color:var(--muted); min-width:1.4em; text-align:right; }
.menue ul { list-style:none; margin:2px 0 6px 30px; padding:0; border-left:2px solid var(--line); font-size:.92em; }
.menue ul a { padding:3px 10px; color:var(--muted); }
.zuseite { margin:20px 8px 0; font-size:.92em; }
main { flex:1 1 auto; min-width:0; max-width:820px; padding:24px 24px 48px; }
h1 { font-size:1.8em; line-height:1.25; margin:0 0 12px; }
h2 { font-size:1.3em; margin:36px 0 8px; padding-top:8px; border-top:1px solid var(--line); }
h3 { font-size:1.08em; margin:24px 0 6px; }
li { margin:4px 0; }
code { background:var(--box); border-radius:4px; padding:1px 5px; font-size:.92em; overflow-wrap:anywhere; }
pre { background:var(--box); border-radius:8px; padding:12px; overflow-x:auto; white-space:pre-wrap; word-break:break-all; }
pre code { padding:0; }
.hinweis { background:var(--box); border-left:4px solid var(--accent); border-radius:6px; padding:2px 14px; margin:16px 0; }
.hinweis.warn { border-left-color:var(--warn); }
.tabelle { overflow-x:auto; margin:12px 0; }
table { border-collapse:collapse; width:100%; font-size:.95em; }
th, td { text-align:left; vertical-align:top; padding:6px 8px; border-bottom:1px solid var(--line); }
th { background:var(--box); }
.bilder { display:flex; flex-wrap:wrap; gap:16px; align-items:flex-start; margin:16px 0; }
figure { margin:0; max-width:100%; }
figure img { display:block; max-width:100%; height:auto; border:1px solid var(--line); border-radius:8px; }
figcaption { color:var(--muted); font-size:.88em; margin-top:4px; max-width:360px; }
img.klein { max-width:100%; height:auto; vertical-align:middle; }
.kapitelliste { list-style:none; padding:0; counter-reset:k; }
.kapitelliste li { padding:10px 0; border-top:1px solid var(--line); }
.kapitelliste a { font-weight:600; }
.kapitelliste span { display:block; color:var(--muted); font-size:.95em; }
.blaettern { display:flex; justify-content:space-between; gap:12px; margin:48px 0 0; padding-top:16px; border-top:1px solid var(--line); }
.blaettern a { display:block; max-width:48%; padding:10px 14px; border:1px solid var(--line); border-radius:8px; text-decoration:none; font-weight:600; }
.blaettern a:hover { background:var(--box); }
.blaettern small { display:block; color:var(--muted); font-weight:400; }
.blaettern .weiter { text-align:right; margin-left:auto; }
footer { color:var(--muted); font-size:.88em; margin-top:32px; }
@media (max-width: 800px) {
  .menueknopf { display:inline-block; }
  .kopf { flex-wrap:wrap; padding:8px 12px; }
  .suche { flex:1 1 100%; order:3; }
  .menue { display:none; position:fixed; z-index:9; inset:var(--kopf, 96px) 0 0 0; max-height:none; border-right:0; background:var(--bg); padding:12px 16px 40px; }
  body.offen .menue { display:block; }
  body.offen { overflow:hidden; }
  main { padding:16px 16px 40px; }
  h1 { font-size:1.5em; }
  #treffer { left:0; right:auto; width:100%; }
}
@media print { .kopf, .menue, .blaettern { display:none; } main { max-width:none; } }
`;

const JS = `// Menü am Handy und Suche über alle Kapitel (Index in suche.js, alles im Browser, kein fremder Dienst)
(function () {
  var knopf = document.querySelector('.menueknopf'), kopf = document.querySelector('.kopf');
  function hoehe() { document.documentElement.style.setProperty('--kopf', kopf.offsetHeight + 'px'); }
  hoehe(); window.addEventListener('resize', hoehe);
  function zu() { document.body.classList.remove('offen'); knopf.setAttribute('aria-expanded', 'false'); }
  knopf.addEventListener('click', function () { var auf = document.body.classList.toggle('offen'); knopf.setAttribute('aria-expanded', auf ? 'true' : 'false'); hoehe(); });
  document.querySelectorAll('.menue a').forEach(function (a) { a.addEventListener('click', zu); });

  var feld = document.getElementById('suche'), liste = document.getElementById('treffer'), daten = window.ANLEITUNG_SUCHE || [], wahl = -1;
  function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/ß/g, 'ss'); }
  var index = daten.map(function (d) { return { d:d, k:norm(d.k), h:norm(d.h), t:norm(d.t) }; });
  function e(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function auszug(d, woerter) {
    var t = d.t, n = norm(t), p = -1;
    for (var i = 0; i < woerter.length && p < 0; i++) p = n.indexOf(woerter[i]);
    var von = Math.max(0, p - 50), s = (von ? '… ' : '') + t.slice(von, von + 150) + (von + 150 < t.length ? ' …' : '');
    var h = e(s);
    woerter.forEach(function (w) { if (w.length < 2) return; var nh = norm(h), pos = nh.indexOf(w); if (pos >= 0) h = h.slice(0, pos) + '<mark>' + h.slice(pos, pos + w.length) + '</mark>' + h.slice(pos + w.length); });
    return h;
  }
  function suchen() {
    var q = norm(feld.value.trim()); wahl = -1;
    if (q.length < 2) { liste.hidden = true; liste.innerHTML = ''; return; }
    var woerter = q.split(/\\s+/);
    var treffer = index.map(function (x) {
      var p = 0;
      for (var i = 0; i < woerter.length; i++) {
        var w = woerter[i], an = false;
        if (x.h.indexOf(w) >= 0) { p += 5; an = true; }
        if (x.k.indexOf(w) >= 0) { p += 3; an = true; }
        if (x.t.indexOf(w) >= 0) { p += 1; an = true; }
        if (!an) return null;
      }
      return { x:x, p:p };
    }).filter(Boolean).sort(function (a, b) { return b.p - a.p; }).slice(0, 12);
    liste.innerHTML = treffer.length ? treffer.map(function (r) { var d = r.x.d; return '<a href="' + d.u + '"><b>' + e(d.h || d.k) + '</b><small>' + e(d.k) + '</small><br>' + auszug(d, woerter) + '</a>'; }).join('') : '<p>Nichts gefunden. Anderes Wort probieren, z. B. „Einladung“, „Dünger“, „Update“.</p>';
    liste.hidden = false;
  }
  feld.addEventListener('input', suchen);
  feld.addEventListener('focus', function () { if (feld.value.trim().length >= 2) suchen(); });
  feld.addEventListener('keydown', function (ev) {
    var a = liste.querySelectorAll('a');
    if (ev.key === 'Escape') { liste.hidden = true; feld.blur(); return; }
    if (!a.length) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); wahl = (wahl + (ev.key === 'ArrowDown' ? 1 : a.length - 1)) % a.length; a.forEach(function (x, i) { x.classList.toggle('an', i === wahl); }); a[wahl].scrollIntoView({ block:'nearest' }); }
    if (ev.key === 'Enter') { ev.preventDefault(); location.href = a[Math.max(wahl, 0)].getAttribute('href'); liste.hidden = true; zu(); }
  });
  liste.addEventListener('click', function () { liste.hidden = true; zu(); });
  document.addEventListener('click', function (ev) { if (!ev.target.closest('.suche')) liste.hidden = true; });
})();
`;

// ---------- Bauen ----------
export function bauen(quelle = QUELLE, ziel = ZIEL) {
  const dateien = fs.readdirSync(quelle).filter(f => /^\d+-.+\.md$/.test(f)).sort();
  const lies = f => fs.readFileSync(path.join(quelle, f), 'utf8').replace(/^﻿/, '');
  const masse = src => { const p = path.join(quelle, src); return fs.existsSync(p) ? bildMasse(fs.readFileSync(p)) : null; };
  const startText = lies('index.md');
  const stand = /<!--\s*stand:\s*([^>]+?)\s*-->/.exec(startText)?.[1] ?? '';
  // erst alle Kapitel lesen (Titel fürs Menü), dann Seiten schreiben
  const kapitel = dateien.map(f => {
    const text = lies(f), ctx = { bilder:new Set(), masse };
    const html = md(text, ctx);
    const kurz = /<!--\s*kurz:\s*([\s\S]*?)\s*-->/.exec(text)?.[1] ?? '';
    return { quelle:f, datei:seite(f), titel:ctx.titel, html, abschnitte:ctx.abschnitte, bilder:ctx.bilder, kurz, text };
  });
  const startCtx = { bilder:new Set(), masse };
  const liste = `<ol class="kapitelliste">${kapitel.map((k, n) => `<li><a href="${k.datei}">${n + 1}. ${esc(k.titel)}</a>${k.kurz ? `<span>${inline(k.kurz, startCtx)}</span>` : ''}</li>`).join('')}</ol>`;
  const start = { quelle:'index.md', datei:'index.html', titel:'', html:md(startText, startCtx).replace('<p>[kapitel]</p>', liste), abschnitte:[], bilder:startCtx.bilder, text:startText };
  start.titel = startCtx.titel || 'Anleitung';
  const alle = [start, ...kapitel];

  fs.rmSync(ziel, { recursive:true, force:true });
  fs.mkdirSync(path.join(ziel, 'bilder'), { recursive:true });
  const suche = [];
  alle.forEach((k, n) => {
    fs.writeFileSync(path.join(ziel, k.datei), rahmen({ titel:k.titel, inhalt:k.html, kapitel:alle, aktuell:k.datei, abschnitte:k.abschnitte, zurueck:alle[n - 1], weiter:alle[n + 1], stand }));
    if (n) suche.push(...suchteile(k.text, k.titel, k.datei));
  });
  const bilder = new Set(alle.flatMap(k => [...k.bilder]));
  for (const b of bilder) { const von = path.join(quelle, b); if (fs.existsSync(von)) fs.copyFileSync(von, path.join(ziel, b)); }
  // Favicon aus docs/seiten (erzeugt von tools/icon.mjs) – die Anleitung bleibt so auch allein lauffähig
  for (const f of ['favicon.svg', 'favicon.png']) fs.copyFileSync(path.join(root, 'docs', 'seiten', f), path.join(ziel, f));
  fs.writeFileSync(path.join(ziel, 'anleitung.css'), CSS);
  fs.writeFileSync(path.join(ziel, 'anleitung.js'), JS);
  // als Skript statt JSON: so geht die Suche auch, wenn die Seiten direkt von der Platte geöffnet werden (file://)
  fs.writeFileSync(path.join(ziel, 'suche.js'), '// gebaut mit tools/anleitung.mjs\nwindow.ANLEITUNG_SUCHE = ' + JSON.stringify(suche, null, 0).replace(/},{/g, '},\n{') + ';\n');
  return { seiten:alle.map(k => k.datei), bilder:[...bilder], suche:suche.length };
}

// ---------- Prüfen: jeder Link und jedes Bild zeigt auf eine vorhandene Datei (und auf einen vorhandenen Anker) ----------
export function pruefen(ziel = ZIEL, { quelle = QUELLE } = {}) {
  const fehler = [], hinweise = [];
  const ids = new Map();
  const idsVon = datei => {
    if (!ids.has(datei)) ids.set(datei, new Set([...fs.readFileSync(datei, 'utf8').matchAll(/\sid="([^"]+)"/g)].map(m => m[1])));
    return ids.get(datei);
  };
  const html = fs.readdirSync(ziel).filter(f => f.endsWith('.html'));
  for (const f of html) {
    const datei = path.join(ziel, f), text = fs.readFileSync(datei, 'utf8');
    for (const [, attr, wert] of text.matchAll(/\s(href|src)="([^"]*)"/g)) {
      if (!wert) { fehler.push(`${f}: leeres ${attr}`); continue; }
      if (/^(https?:|mailto:)/.test(wert)) continue;
      const [p, h] = wert.split('#');
      const zielDatei = p ? path.resolve(path.dirname(datei), decodeURI(p)) : datei;
      if (!fs.existsSync(zielDatei) || fs.statSync(zielDatei).isDirectory()) { fehler.push(`${f}: ${attr}="${wert}" – Datei fehlt`); continue; }
      if (h && zielDatei.endsWith('.html') && !idsVon(zielDatei).has(h)) fehler.push(`${f}: ${attr}="${wert}" – Anker #${h} fehlt`);
    }
  }
  const bildOrdner = path.join(ziel, 'bilder');
  for (const b of fs.existsSync(bildOrdner) ? fs.readdirSync(bildOrdner) : []) {
    const groesse = fs.statSync(path.join(bildOrdner, b)).size;
    if (groesse > MAX_BILD) fehler.push(`bilder/${b}: ${Math.round(groesse / 1024)} KB (Ziel unter ${MAX_BILD / 1024} KB)`);
  }
  const qb = path.join(quelle, 'bilder');
  if (fs.existsSync(qb)) for (const b of fs.readdirSync(qb)) if (!fs.existsSync(path.join(bildOrdner, b))) hinweise.push(`docs/anleitung/bilder/${b} wird nirgends verwendet`);
  return { fehler, hinweise, seiten:html.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = bauen();
  console.log(`Anleitung gebaut: ${r.seiten.length} Seiten, ${r.bilder.length} Bilder, ${r.suche} Suchabschnitte → ${path.relative(root, ZIEL)}`);
  if (process.argv.includes('--pruefen')) {
    const p = pruefen();
    for (const h of p.hinweise) console.log('Hinweis: ' + h);
    for (const f of p.fehler) console.log('FEHLER: ' + f);
    console.log(p.fehler.length ? `${p.fehler.length} Fehler` : `Alle Links und Bilder in ${p.seiten} Seiten vorhanden.`);
    process.exitCode = p.fehler.length ? 1 : 0;
  }
}
