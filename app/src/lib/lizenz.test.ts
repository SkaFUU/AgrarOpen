// Lizenz: GNU AGPL-3.0 mit Zusatzbedingungen nach § 7 – Angaben überall gleich (LICENSE, Manifeste, NOTICES, Info-Seite)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { COPYRIGHT, NAMENSNENNUNG, LIZENZ_SPDX, RELEASE_LIZENZ_ZEILE, SEITEN, NUTZUNGSBEDINGUNGEN_URL, DATENSCHUTZ_URL, LIZENZ_URL, ANLEITUNG_URL, QUELLCODE_URL } from './lizenz';

const root = new URL('../../../', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root));

describe('Lizenz: AGPL-3.0-only mit § 7-Zusätzen', () => {
  it('LICENSE: AGPL-Text, Zusätze A1–A3 mit Namensnennung, frühere Versionen, keine Entwurfs-Reste', () => {
    const t = read('LICENSE').toString('utf8');
    for (const s of ['GNU AFFERO GENERAL PUBLIC LICENSE', 'Version 3, 19 November 2007', 'ADDITIONAL TERMS FOR AGRAROPEN',
      COPYRIGHT, `"${NAMENSNENNUNG}"`, 'A1. Author attribution', 'A2. Marking of modified versions', 'A3. Names and logo',
      'up to and including 0.1.30', SEITEN + 'terms']) expect(t, s).toContain(s);
    expect(t).not.toContain('skafuu.github.io');   // A17 Phase 2 (3a): nur feste Adressen über mt-automation.at
    expect(t).not.toMatch(/Entwurf|Draft|\bCLA\b|Contributor License|Alle Rechte vorbehalten/);
    expect(t).not.toContain('Franz');
  });
  it('alle Manifeste: AGPL-3.0-only, gleicher Rechteinhaber', () => {
    expect(LIZENZ_SPDX).toBe('AGPL-3.0-only');
    for (const f of ['app/package.json', 'server/package.json', 'desktop/package.json'])
      expect(JSON.parse(read(f).toString('utf8')), f).toMatchObject({ license:LIZENZ_SPDX, author:'Michael Thallmayer (MT-Automation)' });
    expect(JSON.parse(read('app/package-lock.json').toString('utf8')).packages[''].license).toBe(LIZENZ_SPDX);
    const tauri = JSON.parse(read('desktop/src-tauri/tauri.conf.json').toString('utf8'));
    expect(tauri.bundle.copyright).toBe(NAMENSNENNUNG);
    expect(tauri.bundle.license).toBe(LIZENZ_SPDX);
    const cargo = read('desktop/src-tauri/Cargo.toml').toString('utf8');
    expect(cargo).toContain(`license = "${LIZENZ_SPDX}"`);
    expect(cargo).not.toContain('license-file');
  });
  it('Rechteinhaber und Namensnennung (A1) wie vorgegeben, README nennt AGPL-3.0', () => {
    expect(COPYRIGHT).toBe('Copyright (C) 2026 Michael Thallmayer (MT-Automation)');
    expect(NAMENSNENNUNG).toBe('AgrarOpen – © 2026 Michael Thallmayer (MT-Automation)');
    const readme = read('README.md').toString('utf8');
    for (const s of ['AGPL-3.0', '© 2026 Michael Thallmayer (MT-Automation)', '0.1.30']) expect(readme, s).toContain(s);
    expect(readme).not.toMatch(/Alle Rechte vorbehalten|All rights reserved|Entwurf|\bCLA\b/);
  });
  it('Release-Text nennt die Lizenz wie vorgegeben', () => {
    expect(RELEASE_LIZENZ_ZEILE).toBe('Lizenz: GNU AGPL-3.0 mit Zusatzbedingungen nach § 7 (siehe LICENSE). Fremdlizenzen: THIRD-PARTY-NOTICES.');
  });
  it('THIRD-PARTY-NOTICES: Kopf nennt AGPL-3.0-only für AgrarOpen', () => {
    const kopf = read('THIRD-PARTY-NOTICES.md').toString('utf8').split('\n').slice(0, 5).join('\n');
    expect(kopf).toContain(`${COPYRIGHT}. Freie Software unter der GNU Affero General Public License Version 3 (AGPL-3.0-only) mit Zusatzbedingungen nach § 7, siehe \`LICENSE\`.`);
    expect(kopf).not.toContain('Alle Rechte vorbehalten');
  });
  it('Info-Seite: Namensnennung (A1), AGPL-3.0, Verweis auf LICENSE', () => {
    const ueber = read('app/src/views/setup/Ueber.svelte').toString('utf8');
    for (const s of ['{NAMENSNENNUNG}', '{COPYRIGHT}', 'GNU AGPL-3.0', 'LICENSE', '§ 7']) expect(ueber, s).toContain(s);
    expect(ueber).not.toContain('Alle Rechte vorbehalten');
  });
  it('A19: feste Adressen auf mt-automation.at, alle an einer Stelle', () => {
    expect(SEITEN).toBe('https://www.mt-automation.at/agraropen/');
    expect([ANLEITUNG_URL, NUTZUNGSBEDINGUNGEN_URL, DATENSCHUTZ_URL, LIZENZ_URL, QUELLCODE_URL]).toEqual([
      'https://www.mt-automation.at/agraropen/anleitung/', 'https://www.mt-automation.at/agraropen/nutzungsbedingungen',
      'https://www.mt-automation.at/agraropen/datenschutz', 'https://www.mt-automation.at/agraropen/lizenz',
      'https://www.mt-automation.at/agraropen/quellcode']);
    const ueber = read('app/src/views/setup/Ueber.svelte').toString('utf8');
    for (const k of ['ANLEITUNG_URL', 'NUTZUNGSBEDINGUNGEN_URL', 'DATENSCHUTZ_URL', 'LIZENZ_URL', 'QUELLCODE_URL']) expect(ueber, k).toContain(`href={${k}}`);
    expect(ueber).not.toMatch(/href="https?:/);   // keine Adresse von Hand
  });
  it('A17 Teil 3: Quellcode-Link (AGPL § 13) auf der Info-Seite, kein Verweis auf interne Berichte', () => {
    const ueber = read('app/src/views/setup/Ueber.svelte').toString('utf8');
    expect(ueber).toMatch(/<span>Quellcode<\/span>/);
    expect(read('app/src/lib/lizenz.ts').toString('utf8')).not.toMatch(/docs\/team|bericht-/);
  });
  it('THIRD-PARTY-NOTICES liegt bei und nennt die App-Bibliotheken', () => {
    const t = read('THIRD-PARTY-NOTICES.md').toString('utf8');
    for (const p of ['leaflet', 'svelte', '@sqlite.org/sqlite-wasm', 'uqr', 'tauri', 'Node.js', 'basemap.at']) expect(t, p).toContain(p);
  });
});
