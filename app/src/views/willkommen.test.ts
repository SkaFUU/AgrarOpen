// A16-4 (A15-H4): Die Kachel „Eigenen Betrieb beginnen“ nennt alle Module, die man unter Einrichten → Betrieb → Module dazuschaltet
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(dir, 'Willkommen.svelte'), 'utf8');
// Modulnamen aus lib/module.ts (MODUL_TEXT) – die Datei hängt an der App-Laufzeit, darum als Text gelesen
const namen = [...fs.readFileSync(path.join(dir, '../lib/module.ts'), 'utf8').matchAll(/^\s+\w+:\{ name:'([^']+)'/gm)].map(m => m[1]);

describe('Willkommen-Kacheln', () => {
  it('„Eigenen Betrieb beginnen“ nennt jedes Modul (auch Satellit)', () => {
    // Spritpreise sind seit 0.1.29 ganz entfernt
    expect(namen).toEqual(['Bio', 'Tiere', 'Pacht', 'Wetter', 'Satellit']);
    const zeile = src.split('\n').find(l => l.includes('schaltest du unter Einrichten → Betrieb → Module dazu'));
    expect(zeile).toBeTruthy();
    for (const n of namen) expect(zeile, n).toContain(n);
    expect(src).not.toContain('Spritpreise');
  });
});
