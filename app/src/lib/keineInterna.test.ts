// Quelltext ist öffentlich: Kommentare verweisen nicht auf interne Unterlagen (Board, Berichte), die nicht mit veröffentlicht werden.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const dateien = (d: string): string[] => readdirSync(d, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? (['node_modules', 'target', 'gen'].includes(e.name) ? [] : dateien(join(d, e.name))) : [join(d, e.name)]);

describe('keine Verweise auf interne Unterlagen', () => {
  it('App, Hof-Server, PC-Programm', () => {
    const treffer = ['app/src', 'server', 'desktop/src-tauri/src'].flatMap(d => dateien(resolve(ROOT, d)))
      .filter(f => /\.(ts|svelte|mjs|js|css|html|rs)$/.test(f))
      .map(f => relative(ROOT, f).replace(/\\/g, '/'))
      // Prüfungen, die genau danach suchen, dürfen das Muster enthalten
      .filter(f => !['app/src/lib/lizenz.test.ts', 'app/src/lib/keineInterna.test.ts'].includes(f))
      .filter(f => /docs\/team|bericht-A\d/.test(readFileSync(resolve(ROOT, f), 'utf8')));
    expect(treffer).toEqual([]);
  });
});
