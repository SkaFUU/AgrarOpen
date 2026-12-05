import { describe, it, expect } from 'vitest';
import { feldRechnung, fuellungen, behaelterLesen } from './feldmodus';

const spritze = { menge:3000, einheit:'l' as const };

describe('Feld-Modus: Pflanzenschutz', () => {
  it('Beispiel der Planung: 22,4 ha, 300 l/ha, 1,2 l/ha, 3000-l-Spritze → 3 Füllungen, 2 × 12 l, letzte 720 l mit 2,88 l', () => {
    const r = feldRechnung({ restHa:22.4, rate:1.2, einheit:'l', wasser:300, psm:true, behaelter:spritze, haH:6 });
    expect(r.bruehe).toBe(6720);
    expect(r.mittel).toBeCloseTo(26.88, 6);
    expect(r.fuellungen).toEqual({ anzahl:3, voll:{ menge:3000, mittel:12 }, letzte:{ menge:720, mittel:2.88 }, einheit:'l' });
    expect(r.stunden).toBeCloseTo(22.4 / 6, 6);
  });
  it('genau volle Füllungen: keine „letzte“', () => {
    const r = feldRechnung({ restHa:20, rate:1, einheit:'l', wasser:300, psm:true, behaelter:spritze, haH:null });
    expect(r.fuellungen).toEqual({ anzahl:2, voll:{ menge:3000, mittel:10 }, letzte:null, einheit:'l' });
    expect(r.stunden).toBeNull();
  });
  it('weniger als eine Füllung: nur die letzte (kleinere)', () => {
    const r = feldRechnung({ restHa:3.4, rate:1, einheit:'l', wasser:250, psm:true, behaelter:spritze, haH:6 });
    expect(r.fuellungen).toEqual({ anzahl:1, voll:null, letzte:{ menge:850, mittel:3.4 }, einheit:'l' });
  });
  it('Rest 0: keine Füllung, 0 Stunden', () => {
    const r = feldRechnung({ restHa:0, rate:1, einheit:'l', wasser:300, psm:true, behaelter:spritze, haH:6 });
    expect(r.fuellungen).toEqual({ anzahl:0, voll:null, letzte:null, einheit:'l' });
    expect(r.stunden).toBe(0);
    expect(r.mittel).toBe(0);
  });
  it('sehr kleiner Rest bleibt eine eigene Füllung, Gleitkomma-Reste nicht', () => {
    expect(fuellungen(3000.5, 3000, .004, 'l')).toEqual({ anzahl:2, voll:{ menge:3000, mittel:12 }, letzte:{ menge:.5, mittel:.002 }, einheit:'l' });
    expect(fuellungen(.1 * 3 * 10000, 3000, 1, 'l')!.anzahl).toBe(1);   // 0,1 × 3 = 0,30000000000000004
  });
  it('ohne Behälter, ohne Wasser, ohne Menge oder Behälter in kg: nur das Sichere', () => {
    expect(feldRechnung({ restHa:10, rate:1, einheit:'l', wasser:300, psm:true, behaelter:null, haH:6 })).toMatchObject({ bruehe:3000, mittel:10, fuellungen:null });
    expect(feldRechnung({ restHa:10, rate:1, einheit:'l', wasser:null, psm:true, behaelter:spritze, haH:6 })).toMatchObject({ bruehe:null, mittel:10, fuellungen:null });
    expect(feldRechnung({ restHa:10, rate:null, einheit:'l', wasser:300, psm:true, behaelter:spritze, haH:6 })).toMatchObject({ bruehe:3000, mittel:null, fuellungen:null });
    expect(feldRechnung({ restHa:10, rate:1, einheit:'l', wasser:300, psm:true, behaelter:{ menge:3000, einheit:'kg' }, haH:6 }).fuellungen).toBeNull();
  });
});

describe('Feld-Modus: Dünger, Saat, Gülle', () => {
  it('NAC 200 kg/ha auf 16,69 ha, Streuer 1500 kg → 3 Füllungen, letzte 338 kg', () => {
    const r = feldRechnung({ restHa:16.69, rate:200, einheit:'kg', psm:false, behaelter:{ menge:1500, einheit:'kg' }, haH:8 });
    expect(r.mittel).toBe(3338);
    expect(r.bruehe).toBeNull();
    expect(r.fuellungen).toEqual({ anzahl:3, voll:{ menge:1500, mittel:1500 }, letzte:{ menge:338, mittel:338 }, einheit:'kg' });
  });
  it('Gülle 25 m³/ha auf 4,82 ha, Fass 12 m³ → 11 Füllungen, letzte 0,5 m³', () => {
    const r = feldRechnung({ restHa:4.82, rate:25, einheit:'m³', psm:false, behaelter:{ menge:12, einheit:'m³' }, haH:1.5 });
    expect(r.mittel).toBe(120.5);
    expect(r.fuellungen).toEqual({ anzahl:11, voll:{ menge:12, mittel:12 }, letzte:{ menge:.5, mittel:.5 }, einheit:'m³' });
  });
  it('eindeutig umrechenbar: Kompost in t, Behälter in kg; Mittel je Füllung in t', () => {
    const r = feldRechnung({ restHa:2, rate:10, einheit:'t', psm:false, behaelter:{ menge:8000, einheit:'kg' }, haH:null });
    expect(r.fuellungen).toEqual({ anzahl:3, voll:{ menge:8000, mittel:8 }, letzte:{ menge:4000, mittel:4 }, einheit:'kg' });
  });
  it('Einheiten passen nicht (kg-Dünger im l-Behälter, Einh. Saatgut): nur die Gesamtmenge', () => {
    expect(feldRechnung({ restHa:5, rate:200, einheit:'kg', psm:false, behaelter:{ menge:1500, einheit:'l' }, haH:8 })).toMatchObject({ mittel:1000, fuellungen:null });
    expect(feldRechnung({ restHa:5, rate:1.7, einheit:'Einh.', psm:false, behaelter:{ menge:600, einheit:'kg' }, haH:2 })).toMatchObject({ mittel:8.5, fuellungen:null });
  });
  it('ohne Mittel (Bodenbearbeitung): nur Rest-ha und Zeit', () => {
    expect(feldRechnung({ restHa:9, rate:null, einheit:null, psm:false, behaelter:null, haH:1.8 })).toEqual({ restHa:9, bruehe:null, mittel:null, fuellungen:null, stunden:5 });
  });
});

describe('Behälter lesen (tool.settings)', () => {
  it('nur gültige Angaben', () => {
    expect(behaelterLesen({ WW:{ dos:'x' }, behaelter:{ menge:3000, einheit:'l' } })).toEqual({ menge:3000, einheit:'l' });
    expect(behaelterLesen({ behaelter:{ menge:0, einheit:'l' } })).toBeNull();
    expect(behaelterLesen({ behaelter:{ menge:10, einheit:'Einh.' } })).toBeNull();
    expect(behaelterLesen(null)).toBeNull();
    expect(behaelterLesen({})).toBeNull();
  });
});
