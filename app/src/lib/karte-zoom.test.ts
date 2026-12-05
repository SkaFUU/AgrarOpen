// A13/4: Zoom-Knöpfe der Karte waren im dunklen Modus weiß (leaflet.css). Jetzt in App-Farben wie die Quellenzeile.
// Kein Browser im Test – geprüft werden die Regeln und der Kontrast der App-Farben (hell und dunkel).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../app.css', import.meta.url)), 'utf8').replace(/\s+/g, ' ');
const regel = (sel: string) => css.match(new RegExp(sel.replace(/[.#]/g, '\\$&') + ' \\{([^}]*)\\}'))?.[1] ?? '';
const werte = (v: string) => [...css.matchAll(new RegExp(`--${v}:(#[0-9a-f]{6})`, 'g'))].map(m => m[1]);
const lum = (h: string) => {
  const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
};
const kontrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

describe('Zoom-Knöpfe der Karte (A13/4)', () => {
  it('Hintergrund und Schrift aus den App-Farben, vor leaflet.css (gleiche Schreibweise wie die Quellenzeile)', () => {
    const a = regel('.lmap.leaflet-container .leaflet-bar a');
    expect(a).toContain('background:var(--top)');
    expect(a).toContain('color:var(--fg)');
    expect(regel('.lmap.leaflet-container .leaflet-control-attribution')).toContain('var(--top)');
  });
  it('hell und dunkel gut lesbar (Kontrast ≥ 7)', () => {
    const top = werte('top'), fg = werte('fg');
    expect(top.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 2; i++) expect(kontrast(top[i], fg[i])).toBeGreaterThanOrEqual(7);
    expect(lum(top[0])).toBeLessThan(.05);   // dunkler Modus: Knopf dunkel
  });
});
