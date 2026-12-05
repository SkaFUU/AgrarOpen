// A13/5 „Mein Standort“: Kompass-Richtung, Fehlerart, Meldungen; Knopf/Kegel/Kreis auf der Karte (Quelltext geprüft, kein Browser im Test)
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { kompassRichtung, gpsFehler, standortMeldung } from './standort';

const karte = readFileSync(fileURLToPath(new URL('../ui/FieldMap.svelte', import.meta.url)), 'utf8');
const gpsTs = readFileSync(fileURLToPath(new URL('../gps.svelte.ts', import.meta.url)), 'utf8');

describe('Kompass-Richtung', () => {
  it('Android (absolute): alpha zählt gegen den Uhrzeigersinn', () => {
    expect(kompassRichtung({ alpha:0, absolute:true })).toBe(0);
    expect(kompassRichtung({ alpha:90, absolute:true })).toBe(270);   // nach Westen gedreht
    expect(kompassRichtung({ alpha:270, absolute:true })).toBe(90);
  });
  it('nicht absolut (relativ zum Start) → kein Kegel', () => {
    expect(kompassRichtung({ alpha:120, absolute:false })).toBeNull();
    expect(kompassRichtung({ alpha:null, absolute:true })).toBeNull();
    expect(kompassRichtung({})).toBeNull();
  });
  it('iOS: webkitCompassHeading direkt; Bildschirm quer wird eingerechnet', () => {
    expect(kompassRichtung({ webkitCompassHeading:45, alpha:10, absolute:false })).toBe(45);
    expect(kompassRichtung({ webkitCompassHeading:350 }, 90)).toBe(80);
    expect(kompassRichtung({ alpha:10, absolute:true }, -90)).toBe(260);
  });
});

describe('Meldungen – nichts blockiert', () => {
  it('Fehlerart', () => { expect(gpsFehler(1)).toBe('verweigert'); expect(gpsFehler(2)).toBe('kein'); expect(gpsFehler(3)).toBe('kein'); });
  it('je Lage eine Meldung, Fehler als Warnung mit Ausweg, mit Standort keine', () => {
    expect(standortMeldung({ moeglich:true, err:'verweigert', pos:null })).toEqual({ text:'Standort nicht verfügbar – in den Einstellungen des Geräts erlauben.', warn:true });
    const aus = standortMeldung({ moeglich:false, err:null, pos:null })!, kein = standortMeldung({ moeglich:true, err:'kein', pos:null })!;
    for (const m of [aus, kein]) { expect(m.warn).toBe(true); expect(m.text).toMatch(/ – .*(einschalten|erlauben)/); }
    expect(standortMeldung({ moeglich:true, err:null, pos:null })).toEqual({ text:'Standort wird gesucht …', warn:false });
    expect(standortMeldung({ moeglich:true, err:null, pos:[48, 16] })).toBeNull();
  });
  it('Warnung gelb statt grün (#toast.w), die Karte meldet Fehler über warne()', () => {
    const css = readFileSync(fileURLToPath(new URL('../../app.css', import.meta.url)), 'utf8');
    expect(css).toMatch(/#toast\.w \{ background:var\(--warn\); color:#000; \}/);
    expect(karte).toContain('(m.warn ? warne : say)(m.text)');
  });
});

describe('Karte', () => {
  it('runder Knopf „Mein Standort“, Genauigkeitskreis, Kegel nur mit Kompass; die Karte dreht sich nicht', () => {
    expect(karte).toContain("'lbtn rund standort'");
    expect(karte).toContain("setAttribute('aria-label', 'Mein Standort')");
    expect(karte).toMatch(/L\.circle\(p, \{ radius:acc/);
    expect(karte).toContain("classList.toggle('mitkegel', h !== null)");
    expect(karte).not.toMatch(/setBearing|rotate:\s*true/);
    expect(karte).toContain('stopKompass()');   // Sensor aus, wenn die Karte zu ist
  });
  it('Standort wird nirgends gespeichert oder geschickt (nur gps-Zustand im Speicher)', () => {
    for (const q of [karte, gpsTs]) {
      expect(q).not.toMatch(/localStorage\.setItem\([^)]*(gps|standort)/i);
      expect(q).not.toMatch(/\bfetch\(|db\.(run|batch)|update\(/);
    }
  });
});
