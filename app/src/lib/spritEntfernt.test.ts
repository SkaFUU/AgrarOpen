// A19 Nachtrag: Spritpreise ganz entfernt (nicht nur stillgelegt) – kein Code, keine Abfrage, keine E-Control in Texten.
// Altes „sprit“ in settings.module wird still ignoriert: module.test.ts.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const lies = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
const dateien = (d: string): string[] => readdirSync(d, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? (e.name === 'node_modules' ? [] : dateien(join(d, e.name))) : [join(d, e.name)]);
const quellcode = [...dateien(resolve(ROOT, 'app/src')), ...dateien(resolve(ROOT, 'server'))]
  .filter(f => /\.(ts|svelte|mjs|js|css|html)$/.test(f) && !f.endsWith('spritEntfernt.test.ts'));
const rel = (f: string) => relative(ROOT, f).replace(/\\/g, '/');

describe('Spritpreise entfernt', () => {
  it('Dateien des Moduls gibt es nicht mehr', () => {
    for (const f of ['app/src/lib/sprit.svelte.ts', 'app/src/lib/core/spritModul.ts', 'app/src/lib/core/spritlog.ts', 'app/src/lib/ui/FuelStations.svelte',
      'app/src/lib/ui/SpritCard.svelte', 'app/src/lib/ui/SpritChart.svelte', 'app/src/views/Sprit.svelte']) expect(existsSync(resolve(ROOT, f)), f).toBe(false);
  });
  it('App und Hof-Server: keine E-Control-Adresse, kein fuelTick, kein Spritpreis-Text', () => {
    const treffer = quellcode.filter(f => !f.endsWith('.test.ts') && /\be-control|fuelTick|fuelLog|dpAuto|SPRIT_|spritModul|sprit\.svelte/i.test(readFileSync(f, 'utf8'))).map(rel);
    // einzige erlaubte Stelle: der Kommentar in MaschineDetail, dass ein altes dpAuto beim Speichern wegfällt
    expect(treffer).toEqual(['app/src/views/setup/MaschineDetail.svelte']);
    const md = lies('app/src/views/setup/MaschineDetail.svelte');
    expect(md.match(/dpAuto/g)).toHaveLength(3);
    const texte = quellcode.filter(f => !/module\.ts$|schema\.ts$|\.test\.ts$/.test(f) && /Spritpreis|Tankstell|derzeit nicht verfügbar/.test(readFileSync(f, 'utf8'))).map(rel);
    expect(texte).toEqual([]);
  });
  it('Hof-Server: keine Spritpreis-Abfrage mehr', () => {
    const s = lies('server/main.ts');
    expect(s).not.toMatch(/sprit|fuel_price|logPrice/i);
  });
  it('keine E-Control in NOTICES, Datenschutz, Anleitung, Release-Notes', () => {
    const docs = ['THIRD-PARTY-NOTICES.md', 'tools/notices.mjs', 'docs/seiten/datenschutz.html', 'docs/seiten/privacy.html', 'tools/release-notes-0.1.29.md',
      ...readdirSync(resolve(ROOT, 'docs/anleitung')).filter(f => f.endsWith('.md')).map(f => 'docs/anleitung/' + f)];
    for (const d of docs) {
      expect(lies(d), d).not.toMatch(/\be-control/i);
      expect(lies(d), d).not.toContain('derzeit nicht verfügbar');
    }
    expect(lies('docs/anleitung/10-module.md')).not.toMatch(/Spritpreis/);
  });
  it('0.1.32: gestrichen, kein Ersatz – nirgends mehr in Texten für Nutzer (Anleitung, Pages, README, NOTICES)', () => {
    const texte = ['README.md', 'THIRD-PARTY-NOTICES.md',
      ...readdirSync(resolve(ROOT, 'docs/anleitung')).filter(f => f.endsWith('.md')).map(f => 'docs/anleitung/' + f),
      ...readdirSync(resolve(ROOT, 'docs/seiten')).filter(f => f.endsWith('.html')).map(f => 'docs/seiten/' + f)];
    for (const d of texte) expect(lies(d), d).not.toMatch(/Spritpreis|Treibstoffpreis|Tankstell|fuel price/i);
    // die Kommentare an der alten Tabelle sagen klar: gestrichen, kein Ersatz geplant
    for (const d of ['app/src/lib/db/schema.ts', 'app/src/lib/module.ts']) expect(lies(d), d).toContain('gestrichen, kein Ersatz geplant');
  });
});
