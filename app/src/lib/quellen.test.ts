// A19 (3): Quellenangaben im vorgeschriebenen Wortlaut – App, THIRD-PARTY-NOTICES, Anleitung
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BASEMAP_TEXT, BASEMAP_HTML, BASEMAP_URL, GEOSPHERE_TEXT, GEOSPHERE_HTML, GEOSPHERE_URL, MET_TEXT, AMA_TEXT } from './quellen';
import { satHinweis } from './core/satellit';

const ROOT = resolve(__dirname, '../../..');
const lies = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

describe('A19: Wortlaut der Quellenangaben', () => {
  it('basemap.at: „Datenquelle: basemap.at“, basemap.at als Link', () => {
    expect(BASEMAP_TEXT).toBe('Datenquelle: basemap.at');
    expect(BASEMAP_URL).toBe('https://basemap.at');
    expect(BASEMAP_HTML.replace(/<[^>]+>/g, '')).toBe(BASEMAP_TEXT);
    expect(BASEMAP_HTML).toContain('<a href="https://basemap.at"');
  });
  it('GeoSphere: „Datenquelle: GeoSphere Austria – https://data.hub.geosphere.at“', () => {
    expect(GEOSPHERE_TEXT).toBe('Datenquelle: GeoSphere Austria – https://data.hub.geosphere.at');
    expect(GEOSPHERE_HTML.replace(/<[^>]+>/g, '')).toBe(GEOSPHERE_TEXT);
    expect(GEOSPHERE_URL).toBe('https://data.hub.geosphere.at');
  });
  it('MET Norway, AMA, Copernicus wie im Bericht', () => {
    expect(MET_TEXT).toBe('MET Norway (CC BY 4.0)');
    expect(AMA_TEXT).toBe('© Agrarmarkt Austria, CC BY 4.0');
    expect(satHinweis(2026)).toBe('Contains modified Copernicus Sentinel data 2026');
  });
});

describe('A19: Angaben an Karte, Radar und Wetter', () => {
  it('Karte (Luftbild): basemap.at im Wortlaut', () => {
    const s = lies('app/src/lib/ui/FieldMap.svelte');
    expect(s).toContain('attribution:BASEMAP_HTML');
    expect(s).not.toContain("attribution:'basemap.at'");
  });
  it('Radar: basemap.at und GeoSphere', () => {
    expect(lies('app/src/lib/ui/RadarMap.svelte')).toContain('attribution:`${BASEMAP_HTML} · Radar: ${GEOSPHERE_HTML}`');
  });
  it('Wetter-Kachel und Wetter-Seite: GeoSphere mit Adresse, MET Norway', () => {
    const muster = 'Datenquelle: GeoSphere Austria – <a href={GEOSPHERE_URL} target="_blank" rel="noopener">{GEOSPHERE_URL}</a>';
    expect(lies('app/src/lib/ui/WetterCard.svelte')).toContain(muster);
    const w = lies('app/src/views/Wetter.svelte');
    expect(w).toContain(muster);
    expect(w).toContain('{MET_TEXT}');
    for (const f of ['app/src/lib/ui/WetterCard.svelte', 'app/src/views/Wetter.svelte']) expect(lies(f), f).not.toContain('Quelle: GeoSphere Austria (CC BY 4.0)');
  });
  it('AMA-Übernahme: © Agrarmarkt Austria', () => {
    expect(lies('app/src/lib/ui/AmaImport.svelte')).toContain('{AMA_TEXT}');
  });
});

describe('A19: dieselben Angaben in THIRD-PARTY-NOTICES und Anleitung', () => {
  it('THIRD-PARTY-NOTICES', () => {
    const t = lies('THIRD-PARTY-NOTICES.md');
    for (const s of ['„Datenquelle: basemap.at“', 'https://basemap.at', `„${GEOSPHERE_TEXT}“`, `„${MET_TEXT}“`, '„Contains modified Copernicus Sentinel data <Jahr>“', `„${AMA_TEXT}“`])
      expect(t, s).toContain(s);
    expect(t).not.toMatch(/Spritpreisrechner-Schnittstelle/);
  });
  it('Anleitung Kap. 13', () => {
    const a = lies('docs/anleitung/13-datenschutz.md');
    for (const s of ['Datenquelle: [basemap.at](https://basemap.at)', 'Datenquelle: GeoSphere Austria – [https://data.hub.geosphere.at](https://data.hub.geosphere.at)',
      MET_TEXT, 'Contains modified Copernicus Sentinel data', AMA_TEXT]) expect(a, s).toContain(s);
  });
});
