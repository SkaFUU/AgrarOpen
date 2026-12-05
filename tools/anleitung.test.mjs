// Test der Anleitung: node --test tools/anleitung.test.mjs
// 1. Markdown-Umwandlung (Listen, Tabellen, Hinweise, Kapitel-Links)
// 2. frisch gebaut: jeder Link und jedes Bild zeigt auf eine vorhandene Datei, Bilder unter 150 KB
// 3. docs/seiten/anleitung ist auf dem Stand der Quellen (sonst: node tools/anleitung.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { md, anker, seite, bauen, pruefen, bildMasse, QUELLE, ZIEL } from './anleitung.mjs';

test('Markdown: Überschriften, Listen, Tabelle, Hinweis, Kapitel-Link', () => {
  const ctx = { bilder:new Set() };
  const h = md(`# Titel\n\n## Gerät hinzufügen\n\nText mit **fett** und [Heute](05-heute.md#doku-ampel).\n\n1. eins\n2. zwei\n   - unter\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n> **Achtung:** wichtig\n`, ctx);
  assert.equal(ctx.titel, 'Titel');
  assert.deepEqual(ctx.abschnitte, [{ id:'geraet-hinzufuegen', t:'Gerät hinzufügen' }]);
  assert.match(h, /<h2 id="geraet-hinzufuegen">/);
  assert.match(h, /<strong>fett<\/strong>/);
  assert.match(h, /href="heute\.html#doku-ampel"/);
  assert.match(h, /<ol><li>eins<\/li><li>zwei<ul><li>unter<\/li><\/ul><\/li><\/ol>/);
  assert.match(h, /<table>.*<th>A<\/th>.*<td>2<\/td>/s);
  assert.match(h, /<div class="hinweis warn">/);
  assert.equal(anker('„Zugang anfragen“ & Rollen'), 'zugang-anfragen-rollen');
  assert.equal(seite('04-geraete-verbinden.md'), 'geraete-verbinden.html');
});

test('Markdown: HTML im Text wird nicht ausgeführt', () => {
  assert.match(md('a <script>x</script> b'), /a &lt;script&gt;x&lt;\/script&gt; b/);
});

test('Bildmaße aus PNG-Kopf', () => {
  const png = Buffer.alloc(24); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(720, 16); png.writeUInt32BE(1400, 20);
  assert.deepEqual(bildMasse(png), { w:720, h:1400 });
});

test('frisch gebaut: alle Links und Bilder vorhanden, Bilder klein genug', () => {
  // in einen Ordner neben den echten Seiten bauen, damit Links wie ../datenschutz.html auflösbar bleiben
  const tmp = fs.mkdtempSync(path.join(path.dirname(ZIEL), '.anleitung-test-'));
  try {
    const r = bauen(QUELLE, tmp);
    assert.ok(r.seiten.length >= 14, `zu wenige Seiten: ${r.seiten.length}`);
    const p = pruefen(tmp);
    assert.deepEqual(p.fehler, []);
    assert.deepEqual(p.hinweise, [], 'nicht verwendete Bilder in docs/anleitung/bilder');
    // Suchindex: keine versteckten Kommentare, auch Unterabschnitte (###) einzeln findbar
    const suche = fs.readFileSync(path.join(tmp, 'suche.js'), 'utf8');
    assert.ok(!suche.includes('<!--') && !suche.includes('kurz:'), 'Kommentar im Suchindex');
    assert.match(suche, /"h":"Die Einladung ist abgelaufen","u":"fragen-und-probleme\.html#die-einladung-ist-abgelaufen"/);
  } finally { fs.rmSync(tmp, { recursive:true, force:true }); }
});

test('Prüfung findet kaputte Links, fehlende Anker und fehlende Bilder', () => {
  const tmp = fs.mkdtempSync(path.join(path.dirname(ZIEL), '.anleitung-test-'));
  try {
    bauen(QUELLE, tmp);
    fs.appendFileSync(path.join(tmp, 'index.html'), '<a href="gibtsnicht.html">x</a><a href="heute.html#gibtsnicht">y</a><img src="bilder/fehlt.webp">');
    const p = pruefen(tmp);
    assert.equal(p.fehler.length, 3, p.fehler.join('\n'));
  } finally { fs.rmSync(tmp, { recursive:true, force:true }); }
});

test('docs/seiten/anleitung ist auf dem Stand der Quellen', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'anleitung-'));
  try {
    bauen(QUELLE, tmp);
    const liste = d => fs.readdirSync(d, { recursive:true }).map(String).filter(f => !fs.statSync(path.join(d, f)).isDirectory()).sort();
    assert.deepEqual(liste(ZIEL), liste(tmp), 'Dateien weichen ab – node tools/anleitung.mjs ausführen');
    // Text ohne Rücksicht auf Zeilenenden vergleichen (Git unter Windows checkt mit CRLF aus), Bilder Byte für Byte
    const lies = p => /\.(html|css|js)$/.test(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : fs.readFileSync(p).toString('base64');
    for (const f of liste(tmp)) assert.ok(lies(path.join(tmp, f)) === lies(path.join(ZIEL, f)), `${f} veraltet – node tools/anleitung.mjs ausführen`);
  } finally { fs.rmSync(tmp, { recursive:true, force:true }); }
});
