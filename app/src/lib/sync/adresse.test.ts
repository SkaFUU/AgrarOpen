import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { hofAdresse, ADRESS_FELD } from './adresse';
import { satQuelle } from '../core/satellit';

describe('Adresse des Hof-Servers (0.1.32)', () => {
  it('Handy schreibt groß: „Https://“ und „HTTPS://“ werden kleingeschrieben, nur der Schema-Teil', () => {
    expect(hofAdresse('Https://192.168.1.20:8443')).toBe('https://192.168.1.20:8443');
    expect(hofAdresse('HTTPS://Hof.Local:8443/')).toBe('https://Hof.Local:8443');
    expect(hofAdresse('HTTP://127.0.0.1:8491')).toBe('http://127.0.0.1:8491');
  });
  it('ohne Schema → https://, Leerzeichen und Schrägstriche am Ende weg', () => {
    expect(hofAdresse('  192.168.1.20:8443// ')).toBe('https://192.168.1.20:8443');
    expect(hofAdresse('https://x:1')).toBe('https://x:1');
  });
  it('Satellit-Quelle verträgt „Https://“ ebenso', () => {
    expect(satQuelle({ stac:'Https://example.org/v2/' }).stac).toBe('https://example.org/v2');
  });
  it('Adress- und Code-Felder: keine Großschreibung, Autokorrektur, Rechtschreibprüfung', () => {
    expect(ADRESS_FELD).toMatchObject({ autocapitalize:'off', autocorrect:'off', spellcheck:false, inputmode:'url' });
    const felder: [string, string[]][] = [
      ['src/lib/ui/ServerConnect.svelte', ['sc-url', 'sc-code']],
      ['src/lib/ui/ServerMove.svelte', ['mv-url', 'mv-code']],
      ['src/views/setup/Betrieb.svelte', ['neue-adr']],
      ['src/lib/ui/SatModul.svelte', ['sat-stac']],
    ];
    for (const [datei, ids] of felder) {
      const t = readFileSync(new URL('../../../' + datei, import.meta.url), 'utf8');
      for (const id of ids) expect(t, `${datei} #${id}`).toMatch(new RegExp(`<input id="${id}"[^>]*\\{\\.\\.\\.ADRESS_FELD\\}`));
    }
  });
});
