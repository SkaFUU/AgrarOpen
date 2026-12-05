// A13 Nacharbeit: auf dem Luftbild Rand kräftig in der Kulturfarbe
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randStil } from './kartenRand';
import { CROPS } from '../laender/at';

describe('Rand der Schläge', () => {
  it('Luftbild: Rand in der Kulturfarbe, kräftig und deckend', () => {
    expect(randStil({ gewaehlt:false, hell:false, einfach:false, farbe:CROPS.WG.color })).toEqual({ color:CROPS.WG.color, weight:3, opacity:1 });
    // Wintergerste und Winterraps: unterschiedlicher Rand
    expect(randStil({ gewaehlt:false, hell:false, einfach:false, farbe:CROPS.WG.color }).color)
      .not.toBe(randStil({ gewaehlt:false, hell:false, einfach:false, farbe:CROPS.WR.color }).color);
  });
  it('gewählt: gelb und dicker; einfache Ansicht: schwarz wie bisher', () => {
    expect(randStil({ gewaehlt:true, hell:false, einfach:false, farbe:'#123456' })).toEqual({ color:'#ffd400', weight:4, opacity:1 });
    expect(randStil({ gewaehlt:false, hell:true, einfach:true, farbe:'#123456' })).toEqual({ color:'#000', weight:2, opacity:.85 });
  });
  it('die Karte nutzt randStil mit der Füllfarbe', () => {
    const k = readFileSync(fileURLToPath(new URL('../ui/FieldMap.svelte', import.meta.url)), 'utf8');
    expect(k).toContain('randStil({ gewaehlt:on, hell, einfach:plain, farbe:fill })');
  });
});
