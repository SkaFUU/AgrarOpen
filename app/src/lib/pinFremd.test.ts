// A24-Nacharbeit (Abnahme, Testhandy): Hof-Server mit fremdem Zertifikat → eigener Text statt „nicht erreichbar“
import { describe, expect, it, vi } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
const hofFetch = vi.fn();
vi.mock('./native', async orig => ({ ...(await orig<typeof import('./native')>()), hofFetch }));
const { serverInfo, hofNichtDa, TEXT_PIN_FREMD } = await import('./sync/sync.svelte');
const { hofFehler } = await import('./native');

describe('fremdes Zertifikat am Hof-Server', () => {
  it('Text wie abgestimmt', () => expect(TEXT_PIN_FREMD).toBe('Hof-Server meldet sich mit einem anderen Zertifikat – neu koppeln?'));
  it('serverInfo: Pin-Abweisung → eigener Text, kein „away“ (wird angezeigt)', async () => {
    hofFetch.mockRejectedValueOnce(hofFehler(Object.assign(new Error('Fingerabdruck des Hof-Servers ist nicht gemerkt'), { code:'PIN_FREMD' })));
    const e = await serverInfo('https://10.0.0.5:8443').then(() => null, (x: unknown) => x) as Error & { away?: boolean };
    expect(e.message).toBe(TEXT_PIN_FREMD);
    expect(e.away).toBeUndefined();
  });
  it('serverInfo: Netzfehler bleibt „nicht erreichbar“ und away', async () => {
    hofFetch.mockRejectedValueOnce(hofFehler('Hof-Server nicht erreichbar: connect timed out'));
    const e = await serverInfo('https://10.0.0.5:8443').then(() => null, (x: unknown) => x) as Error & { away?: boolean };
    expect(e.message).toMatch(/^Hof-Server nicht erreichbar/);
    expect(e.away).toBe(true);
  });
  it('H5: fremdes Zertifikat ist markiert (fremd) und der Abgleich sucht dann den Hof-Server unter neuer Adresse', async () => {
    expect((hofNichtDa(hofFehler({ message:'x', code:'PIN_FREMD' }), 'https://x') as Error & { fremd?: boolean }).fremd).toBe(true);
    expect((hofNichtDa(hofFehler('connect timed out'), 'https://x') as Error & { fremd?: boolean }).fremd).toBeUndefined();
    const fs = await import('node:fs'), path = await import('node:path');
    const s = fs.readFileSync(path.join(import.meta.dirname, 'sync/sync.svelte.ts'), 'utf8');
    expect(s).toContain('fremd = !!e?.fremd;');
    expect(s).toContain('if ((sync.away || fremd) && sync.conf === c) await umzugPruefen(c)');
  });
  it('PC-Programm (Text aus hof.rs) ebenso', () => {
    expect(hofNichtDa(hofFehler('error sending request: Unbekannter Hof-Server (Fingerabdruck nicht gemerkt)'), 'https://x').message).toBe(TEXT_PIN_FREMD);
  });
});
