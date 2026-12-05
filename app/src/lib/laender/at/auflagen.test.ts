/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { AUFLAGEN } from './auflagen';

const ids = new Set(AUFLAGEN.map(a => a.id));
// nur offizielle bzw. etablierte Stellen (siehe Kopf von auflagen.ts)
const ERLAUBT = /^https:\/\/(www\.)?(ama\.at|bmluk\.gv\.at|ris\.bka\.gv\.at|eur-lex\.europa\.eu|psmregister\.baes\.gv\.at|baes\.gv\.at|ages\.at|bio-austria\.at|verbrauchergesundheit\.gv\.at|lkv\.at)\//;   // lkv.at: LKV Austria (Landeskontrollverbände)

describe('Nachschlagewerk „Auflagen“', () => {
  it('jeder Eintrag hat Thema, Text, Quelle, Stand und einen offiziellen https-Link', () => {
    for (const a of AUFLAGEN) {
      expect(a.thema, a.id).toBeTruthy();
      expect(a.quelle, a.id).toBeTruthy();
      expect(a.stand, a.id).toMatch(/\d{4}/);
      expect(a.url, a.id).toMatch(ERLAUBT);
      expect(['alle', 'bio', 'konv'], a.id).toContain(a.gilt);
      const saetze = a.text.split(/(?<=[.!?])\s+/).filter(Boolean).length;
      expect(saetze, `${a.id}: 2–5 Sätze`).toBeGreaterThanOrEqual(2);
      expect(saetze, `${a.id}: 2–5 Sätze`).toBeLessThanOrEqual(5);
    }
    expect(ids.size).toBe(AUFLAGEN.length);   // keine doppelten ids
  });

  it('die verlangten Themen sind da', () => {
    for (const id of ['bio-vo', 'bio-dvo', 'umstellung', 'bio-saatgut', 'parallel', 'bio-kontrolle', 'oepul-bio', 'oepul-ubb', 'oepul-begruenung',
      'gloez', 'napv', 'sachgerecht', 'psm-register', 'psm-aufzeichnung']) expect(ids.has(id), id).toBe(true);
  });

  it('jedes „Warum?“ im Code verweist auf einen vorhandenen Eintrag', () => {
    const src = path.resolve(import.meta.dirname, '../..', '..');   // app/src
    const files: string[] = [];
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes:true })) { const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.(ts|svelte)$/.test(e.name) && !/\.test\.ts$/.test(e.name)) files.push(p); } };
    walk(src);
    const used = new Set<string>();
    for (const f of files) {
      const t = fs.readFileSync(f, 'utf8');
      // Vergleichswerte (h.art === 'leguminosen' ? …) sind keine Verweise
      for (const m of t.matchAll(/(?:warum|whyBox)\(([^)]*)\)/g)) for (const q of m[1].matchAll(/(?<!===\s*)'([a-z][a-z0-9-]*)'/g)) used.add(q[1]);
      for (const m of t.matchAll(/why:\s*'([a-z][a-z0-9-]*)'/g)) used.add(m[1]);
      // Förderprüfung: warumFoerderung liefert diese Einträge
      for (const m of t.matchAll(/warumFoerderung = [^\n]*/g)) for (const q of m[0].matchAll(/\? '([a-z][a-z0-9-]*)'|: '([a-z][a-z0-9-]*)'/g)) used.add(q[1] ?? q[2]);
    }
    expect(used.size).toBeGreaterThan(8);
    for (const id of used) expect(ids.has(id), `„Warum?“ → ${id}`).toBe(true);
  });
});
