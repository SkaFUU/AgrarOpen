// A18-Befund: Adresse abgetippt, Hof-Server nicht erreichbar → im PC-Programm kam keine Meldung.
// Ursache: trustAddress rief hof_probe direkt; Tauri lehnt mit einem reinen Text ab (kein Error), das Formular zeigte
// e.message = undefined. Jetzt geht trustAddress über probePin (fängt ab, merkt nichts), und serverInfo meldet
// „Hof-Server nicht erreichbar …“. native.ts hängt an Capacitor/Tauri – darum als Text geprüft.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(dir, 'native.ts'), 'utf8');
const fn = (name: string) => { const i = src.indexOf(`export async function ${name}(`); return src.slice(i, src.indexOf('\n}', i) + 2); };

describe('trustAddress bei nicht erreichbarem Hof-Server', () => {
  it('fragt nur über probePin (fängt Fehler ab) und merkt nur einen gelesenen Fingerabdruck', () => {
    const t = fn('trustAddress');
    expect(t).toContain('await probePin(url)');
    expect(t).toMatch(/if \(pin\) await trustPin\(pin\)/);
    expect(t).not.toMatch(/invoke|HofPin\.probe/);
  });
  it('probePin wirft nie (nicht erreichbar → null)', () => {
    const p = fn('probePin');
    expect(p).toMatch(/try \{[^]*\} catch \{ return null; \}/);
  });
  it('danach meldet serverInfo verständlich „nicht erreichbar“ (ein Error mit Text)', () => {
    const s = fs.readFileSync(path.join(dir, 'sync/sync.svelte.ts'), 'utf8');
    expect(s).toMatch(/catch \(e\) \{ throw hofNichtDa\(e, u\); \}/);
    expect(s).toMatch(/: away\(unreachable\(url\)\);/);   // ohne fremdes Zertifikat weiter „nicht erreichbar“ (pinFremd.test.ts)
    expect(s).toContain('const away = (msg: string) => Object.assign(new Error(msg)');
  });
});
