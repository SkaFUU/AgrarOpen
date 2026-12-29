import { describe, expect, it } from 'vitest';
import { replaceWarning } from './ersetzen';

const devices = [
  { id:'a', name:'Sepp Handy', revoked:false },
  { id:'b', name:'Altes Tablet', revoked:true },
  { id:'c', name:'Server-Antwort mit 0/1', revoked:0 },
];

describe('Anfrage zulassen: ersetzt bestehendes Gerät', () => {
  it('aktives Gerät gewählt → Hinweis', () => {
    expect(replaceWarning(devices, 'a')).toMatch(/^Das alte Gerät gleicht danach nicht mehr ab\. .*neu verbunden/);
    expect(replaceWarning(devices, 'c')).toBe(replaceWarning(devices, 'a'));
  });
  it('gesperrtes Gerät gewählt → kein Hinweis', () => {
    expect(replaceWarning(devices, 'b')).toBe('');
  });
  it('nichts gewählt oder unbekannt → kein Hinweis', () => {
    expect(replaceWarning(devices, '')).toBe('');
    expect(replaceWarning(devices, undefined)).toBe('');
    expect(replaceWarning(devices, 'x')).toBe('');
  });
});
