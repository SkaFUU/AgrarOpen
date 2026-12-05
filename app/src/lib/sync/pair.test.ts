import { describe, expect, it } from 'vitest';
import { pairLink, readPair, qrRows, qrText, qrPath } from './pair';

const PIN = 'a'.repeat(40) + '-_0';

describe('Verbinden per QR-Code', () => {
  it('Link hin und zurück', () => {
    const l = pairLink('https://192.168.1.20:8443/', 'K7QM-4TXA', PIN);
    expect(l).toBe(`https://192.168.1.20:8443/#hof=K7QM-4TXA&k=${PIN}`);
    expect(readPair(new URL(l).hash)).toEqual({ code:'K7QM-4TXA', pin:PIN });
  });
  it('Kleinbuchstaben werden groß', () => expect(readPair('#hof=k7qm-4txa')).toEqual({ code:'K7QM-4TXA' }));
  it('kaputter Fingerabdruck wird weggelassen', () => expect(readPair('#hof=K7QM-4TXA&k=xyz')).toEqual({ code:'K7QM-4TXA' }));
  it('ohne Hof-Code nichts', () => { expect(readPair('')).toBeNull(); expect(readPair('#hof=<script>')).toBeNull(); });
  it('QR-Code quadratisch, Konsole mit Rand', () => {
    const r = qrRows(pairLink('https://192.168.100.200:8443', 'ABCD-EFGH', PIN));
    expect(r.length).toBeGreaterThanOrEqual(21);
    expect(r.every(x => x.length === r.length)).toBe(true);
    expect(r[0].slice(0, 7)).toBe('1111111');   // Suchmuster oben links
    const t = qrText(r, '').split('\n');
    expect(t.length).toBe(Math.ceil((r.length + 4) / 2));
    expect(t[0]).toBe('█'.repeat(r.length + 4));
    expect(qrPath(['101', '111'])).toBe('M0 0h1v1h-1zM2 0h1v1h-1zM0 1h3v1h-3z');
  });
});
