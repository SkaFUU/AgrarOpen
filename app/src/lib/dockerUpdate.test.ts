import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DOCKER_UPDATE, dockerVorImage, versionKleiner } from './dockerUpdate';

describe('Docker-Update-Hinweis', () => {
  it('vergleicht Versionen als Zahlen', () => {
    expect(versionKleiner('0.1.30', '0.1.31')).toBe(true);
    expect(versionKleiner('0.1.9', '0.1.31')).toBe(true);
    expect(versionKleiner('0.1.31', '0.1.31')).toBe(false);
    expect(versionKleiner('0.1.100', '0.1.31')).toBe(false);
    expect(versionKleiner('0.2.0', '0.1.31')).toBe(false);
    expect(versionKleiner('0.1.31-rc.1', '0.1.31')).toBe(false);
  });
  it('alte Docker-Server (vor dem fertigen Image) bekommen den Hinweis auf die neue docker-compose.yml', () => {
    expect(dockerVorImage('0.1.30')).toBe(true);
    expect(dockerVorImage('0.1.31')).toBe(false);
    expect(dockerVorImage('0.1.32')).toBe(false);
    expect(dockerVorImage(null)).toBe(false);
    expect(dockerVorImage('')).toBe(false);
  });
  it('Befehl wie in Anleitung und docker-compose.yml', () => {
    expect(DOCKER_UPDATE).toBe('docker compose pull && docker compose up -d');
  });
  it('docker-compose.yml liest Port und Adresse aus der .env – ohne .env wie bisher (8443, keine Namen)', () => {
    const y = readFileSync(new URL('../../../docker-compose.yml', import.meta.url), 'utf8');
    expect(y).toContain('- "${AGRAROPEN_PORT:-8443}:${AGRAROPEN_PORT:-8443}"');
    expect(y).toMatch(/^\s+AGRAROPEN_PORT: \$\{AGRAROPEN_PORT:-8443\}$/m);
    expect(y).toMatch(/^\s+AGRAROPEN_NAMES: \$\{AGRAROPEN_NAMES:-\}$/m);
    expect(y).toMatch(/^\s+image: ghcr\.io\/skafuu\/agraropen:latest$/m);
  });
});
