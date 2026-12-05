import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { notizenHtml } from './notizen';

describe('Release-Notizen im Update-Fenster', () => {
  it('leer bleibt leer', () => {
    expect(notizenHtml('')).toBe('');
    expect(notizenHtml(null)).toBe('');
    expect(notizenHtml(undefined)).toBe('');
  });

  it('Überschrift, Liste, fett, Absatz', () => {
    const h = notizenHtml('## Neu\n\n- **Karte** dunkel\n- Code-Feld\n\nText eins\nweiter\r\n\r\n**Behoben**\n* Punkt');
    expect(h).toBe(
      '<p class="nh"><b>Neu</b></p>' +
      '<ul><li><b>Karte</b> dunkel</li><li>Code-Feld</li></ul>' +
      '<p>Text eins weiter</p>' +
      '<p class="nh"><b>Behoben</b></p>' +
      '<ul><li>Punkt</li></ul>');
  });

  it('Link nur mit http(s), mit target und rel', () => {
    expect(notizenHtml('[Anleitung](https://skafuu.github.io/AgrarOpen/anleitung/?a=1&b=2)'))
      .toBe('<p><a href="https://skafuu.github.io/AgrarOpen/anleitung/?a=1&amp;b=2" target="_blank" rel="noopener">Anleitung</a></p>');
    const js = notizenHtml('[klick](javascript:alert(1))');
    expect(js).not.toContain('<a');
    expect(js).not.toContain('href');
  });

  it('HTML aus den Notizen kommt nie durch', () => {
    const h = notizenHtml('<script>alert(1)</script>\n- <img src=x onerror=alert(1)>\n[x](https://a.b/"onmouseover="alert(1))');
    expect(h).not.toMatch(/<script|<img/);
    // Anführungszeichen bleiben &quot; – das href-Attribut kann nicht ausbrechen
    expect(h).not.toMatch(/"\s*onmouseover/);
    expect(h).toContain('href="https://a.b/&quot;onmouseover=&quot;');
    expect(h).toContain('&lt;script&gt;');
    expect(h).toContain('&lt;img');
  });

  it('beide Update-Fenster zeigen die Notizen formatiert statt roh', () => {
    for (const datei of ['src/lib/ui/ServerUpdate.svelte', 'src/lib/ui/DesktopUpdate.svelte']) {
      const s = readFileSync(new URL('../../' + datei, import.meta.url), 'utf8');
      expect(s).toContain('<Notizen text={st.notes} />');
      expect(s).not.toContain("' – ' + st.notes");
    }
  });
});
