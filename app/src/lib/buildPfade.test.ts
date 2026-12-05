// A19 (4): keine echten Heimnetz-Adressen als Beispiel, keine Pfade des Bau-PCs im PC-Programm
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const lies = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
const dateien = (d: string): string[] => readdirSync(d, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? (e.name === 'node_modules' || e.name === 'target' ? [] : dateien(join(d, e.name))) : [join(d, e.name)]);

describe('A19: Platzhalter-Adressen', () => {
  it('kein 192.168.16.x im Quellcode von App, Hof-Server und PC-Programm', () => {
    const treffer = [...dateien(resolve(ROOT, 'app/src')), ...dateien(resolve(ROOT, 'server')), ...dateien(resolve(ROOT, 'desktop/src-tauri/src'))]
      .filter(f => /\.(ts|svelte|rs|mjs|js)$/.test(f) && /192\.168\.16\./.test(readFileSync(f, 'utf8')) && !f.endsWith('buildPfade.test.ts'));
    expect(treffer).toEqual([]);
  });
  it('Beispiele: ServerMove 192.168.1.21, hof.rs 192.168.1.x', () => {
    expect(lies('app/src/lib/ui/ServerMove.svelte')).toContain('placeholder="z. B. 192.168.1.21:8443"');
    const rs = lies('desktop/src-tauri/src/hof.rs');
    expect(rs).toContain('rank("192.168.1.20")');
    expect(rs).toContain('192.168.1.255');
  });
});

describe('A19: Build-Pfade', () => {
  it('Windows: Benutzerordner und Projekt umgeleitet, PDB nur mit Dateinamen', () => {
    const b = lies('tools/build-desktop.mjs');
    expect(b).toContain('CARGO_ENCODED_RUSTFLAGS:rustFlags()');
    expect(b).toContain('`--remap-path-prefix=${home}=~`');
    expect(b).toContain('`--remap-path-prefix=${projekt}=agraropen`');
    expect(b).toContain("'-Clink-arg=/PDBALTPATH:%_PDB%'");
  });
  it('Linux (WSL): RUSTFLAGS mit --remap-path-prefix', () => {
    const sh = lies('linux/build-desktop.sh');
    expect(sh).toContain('export RUSTFLAGS="--remap-path-prefix=$HOME=~ --remap-path-prefix=$B=agraropen"');
  });
});
