// A16-3: Link „Anleitung“ – Adresse an EINER Stelle (lib/lizenz.ts), jeder Sprung „Mehr in der Anleitung“ zeigt auf eine
// vorhandene Seite mit vorhandenem Anker (gebaute Anleitung in docs/seiten/anleitung)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANLEITUNG_URL, anleitung, SEITEN } from './lizenz';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEITEN_DIR = path.resolve(SRC, '../../docs/seiten/anleitung');
const dateien = (d: string): string[] => fs.readdirSync(d, { withFileTypes:true })
  .flatMap(e => e.isDirectory() ? dateien(path.join(d, e.name)) : /\.(svelte|ts)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path.join(d, e.name)] : []);

describe('Link „Anleitung“', () => {
  it('Adresse der Online-Anleitung (A19: feste Adresse auf mt-automation.at)', () => {
    expect(ANLEITUNG_URL).toBe('https://www.mt-automation.at/agraropen/anleitung/');
    expect(anleitung('heute.html#die-doku-ampel')).toBe(ANLEITUNG_URL + 'heute.html#die-doku-ampel');
    expect(ANLEITUNG_URL.startsWith(SEITEN)).toBe(true);
  });
  it('die Adresse steht nur in lib/lizenz.ts', () => {
    const treffer = dateien(SRC).filter(f => /github\.io\/AgrarOpen\/anleitung|['"`]anleitung\//.test(fs.readFileSync(f, 'utf8')));
    expect(treffer.map(f => path.relative(SRC, f).replace(/\\/g, '/'))).toEqual(['lib/lizenz.ts']);
  });
  it('A19: keine Pages-Adresse und keine github.com-Seite mehr als Link in der App', () => {
    const treffer = dateien(SRC).filter(f => /skafuu\.github\.io|github\.com\/SkaFUU\/[^'"`]*\/blob\//.test(fs.readFileSync(f, 'utf8')));
    expect(treffer).toEqual([]);
  });
  it('jedes mehr="…" zeigt auf eine vorhandene Seite und einen vorhandenen Anker', () => {
    const ziele = dateien(SRC).flatMap(f => [...fs.readFileSync(f, 'utf8').matchAll(/\bmehr="([^"]+)"/g)].map(m => m[1]));
    expect(ziele.length).toBeGreaterThanOrEqual(3);
    for (const z of ziele) {
      const [seite, anker] = z.split('#');
      const html = fs.readFileSync(path.join(SEITEN_DIR, seite), 'utf8');
      if (anker) expect(html, z).toContain(`id="${anker}"`);
    }
  });
  it('Einrichten, Über AgrarOpen und die Willkommen-Seite haben den Link', () => {
    for (const f of ['views/Einrichten.svelte', 'views/setup/Ueber.svelte', 'views/Willkommen.svelte'])
      expect(fs.readFileSync(path.join(SRC, f), 'utf8'), f).toMatch(/href=\{ANLEITUNG_URL\} target="_blank"/);
  });
});
