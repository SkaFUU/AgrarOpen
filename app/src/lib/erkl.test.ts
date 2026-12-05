// A13/3 Erklärtexte: sichtbar ein Einzeiler (360 px), der Rest hinter „?“ – ein gemeinsamer Baustein (ui/Erkl.svelte).
// Kein Browser im Test: geprüft werden die Quelltexte aller Ansichten. Die Breite selbst wurde einmal im Browser bei 360 px gemessen.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const alle = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? alle(p) : p.endsWith('.svelte') ? [p] : []; });
const dateien = alle(SRC).map(p => ({ p:p.slice(SRC.length), q:readFileSync(p, 'utf8') }));
const bloecke = dateien.flatMap(d => [...d.q.matchAll(/<Erkl\b[\s\S]*?(?:\/>|<\/Erkl>)/g)].map(m => ({ p:d.p, b:m[0] })));
/** feste Einzeiler (kurz="…"); bei {a ? 'x' : 'y'} beide Fassungen */
const einzeiler = bloecke.flatMap(({ p, b }) => {
  const k = b.match(/kurz=(?:"([^"]*)"|\{([^}]*)\})/);
  if (!k) return [{ p, t:'(kein kurz)' }];
  if (k[1] !== undefined) return [{ p, t:k[1] }];
  return [...k[2].matchAll(/'([^']*)'|`([^`]*)`/g)].map(m => ({ p, t:(m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, '01.12.2026') }));
});

describe('Erklärtexte (A13/3)', () => {
  it('der Baustein wird in vielen Ansichten genutzt', () => {
    expect(bloecke.length).toBeGreaterThanOrEqual(40);
    expect(new Set(bloecke.map(b => b.p)).size).toBeGreaterThanOrEqual(20);
  });
  it('jeder Einzeiler passt bei 360 px in eine Zeile (≤ 46 Zeichen, mit „?“ daneben)', () => {
    const zuLang = einzeiler.filter(e => e.t.length > 46 || e.t === '(kein kurz)');
    expect(zuLang.map(e => `${e.p}: ${e.t} (${e.t.length})`)).toEqual([]);
  });
  it('„?“ zum Aufklappen gibt es nur im gemeinsamen Baustein (keine Kopien)', () => {
    const mitKnopf = dateien.filter(d => /class="ekq"|aria-expanded=\{offen\}/.test(d.q)).map(d => d.p.replace(/\\/g, '/'));
    expect(mitKnopf).toEqual(['lib/ui/Erkl.svelte']);
  });
  it('Pflicht-Hinweise stehen nie hinter „?“ (Quellen, Rechtliches, Warnungen)', () => {
    const pflicht = ['Copernicus', 'Ohne Gewähr', 'ohne Gewähr', 'CC BY', 'Quelle', 'Datenquelle', 'AMA_TEXT', 'GEOSPHERE_URL', 'MET_TEXT', 'Nicht geprüft', 'wird durch den Stand vom Hof-Server ersetzt',
      'NAPV § 8', 'löscht es seine Pachtdaten', 'Registernummer fehlt'];
    for (const { p, b } of bloecke) for (const s of pflicht) expect(b.includes(s), `${p}: „${s}“ hinter „?“`).toBe(false);
    // und sie sind noch da
    // Wortlaute der Datenquellen stehen seit A19 in lib/quellen.ts
    const ganz = dateien.map(d => d.q).join('\n') + readFileSync(join(SRC, 'lib/core/satellit.ts'), 'utf8') + readFileSync(join(SRC, 'lib/quellen.ts'), 'utf8');
    for (const s of ['Contains modified Copernicus Sentinel data', 'Nicht geprüft: gefrorener', 'wird durch den Stand vom Hof-Server ersetzt', '© Agrarmarkt Austria, CC BY 4.0'])
      expect(ganz).toContain(s);
  });
  it('Baustein: zu = nur Einzeiler, Knopf mit aria-expanded und verständlicher Beschriftung', () => {
    const e = dateien.find(d => d.p.endsWith('Erkl.svelte'))!.q;
    expect(e).toContain('let offen = $state(false)');
    expect(e).toMatch(/\{#if offen && children\}/);
    expect(e).toContain("aria-label={offen ? 'Erklärung zuklappen' : 'Mehr dazu'}");
  });
  it('Tippfläche des „?“ mindestens 40 px, sichtbar klein (A13 Nacharbeit)', () => {
    const e = dateien.find(d => d.p.endsWith('Erkl.svelte'))!.q.replace(/\s+/g, ' ');
    const knopf = e.match(/\.ekq \{([^}]*)\}/)![1];
    expect(Number(knopf.match(/width:(\d+)px/)![1])).toBeGreaterThanOrEqual(40);
    expect(Number(knopf.match(/height:(\d+)px/)![1])).toBeGreaterThanOrEqual(40);
    expect(e).toMatch(/\.ekk \{ width:26px; height:26px;/);
  });
});
