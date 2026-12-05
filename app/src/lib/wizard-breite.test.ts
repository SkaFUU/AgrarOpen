// M2: Der Assistent war bei 360 px 403 px breit (Grid-Spalte „auto“ wächst mit dem breitesten Inhalt).
// Kein Browser im Test – deshalb werden die Regeln geprüft, die das verhindern. Gemessen (Edge, 320/360 px,
// alle Schritte, „Arbeit ändern“ mit drei Knöpfen): scrollWidth = Breite, nichts abgeschnitten.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../app.css', import.meta.url)), 'utf8').replace(/\s+/g, ' ');
const svelte = readFileSync(fileURLToPath(new URL('../views/Wizard.svelte', import.meta.url)), 'utf8');
const regel = (sel: string) => css.match(new RegExp(sel.replace(/[.#]/g, '\\$&') + ' \\{([^}]*)\\}'))?.[1] ?? '';
const schmal = css.match(/@media \(max-width:420px\) \{(.*?)\} \}/)?.[1] ?? '';

describe('Assistent passt in 320–360 px (M2)', () => {
  it('Grid hat eine feste Spalte, Inhalt kann sie nicht verbreitern', () => {
    expect(regel('#wiz')).toContain('grid-template-columns:minmax(0,1fr)');
  });
  it('Knöpfe unten dürfen schrumpfen; schmal: „Löschen“ nur als Symbol, Text bleibt für Screenreader', () => {
    expect(regel('.wfoot button')).toContain('min-width:0');
    expect(schmal).toContain('.wfoot .del .lbl { display:none; }');
    expect(svelte).toMatch(/aria-label="Arbeit löschen" class="del"/);
  });
  it('Schrittleiste: schmal kompakter, aktiver Schritt wird ins Bild gerückt', () => {
    expect(schmal).toContain('#wiz .st { padding:10px 5px;');
    expect(svelte).toContain('bind:this={stepsEl}');
  });
});
