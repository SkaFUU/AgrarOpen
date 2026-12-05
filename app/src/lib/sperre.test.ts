// Gesperrte Funktionen (Server-Stufe): „Hof-Server älter“ und „gerade nicht erreichbar“ unterscheiden
import { describe, expect, it, vi, beforeAll, beforeEach } from 'vitest';
vi.mock('./db/client', async () => (await import('./test/dbmock')).client);
import { neu } from './test/dbmock';
import { demoStmts } from './db/seed';
import { load } from './data.svelte';
import { sync, serverKann, sperrText, serverAelter } from './sync/sync.svelte';
import { stufe15, stufe16, nOptionen } from './logic';
import { sperrBeispiele, sperrKlammer, SPERR_BEISPIELE } from './sperrBeispiele';

const verbunden = (schema: number) => { sync.conf = { url:'https://hof:8443', code:'', server:'s1', name:'Hof', dev:'d1', since:0 }; sync.schema = schema; };
const hoch3 = () => nOptionen('WW')!.opts!.find(o => o.i === 4)!.gesperrt;

describe('Sperre je Stufe des Hof-Servers', () => {
  beforeAll(async () => { neu(demoStmts()); await load(); });
  beforeEach(() => { sync.conf = null; sync.schema = -1; });

  it('ohne Hof-Server: nichts gesperrt', () => {
    expect([serverKann(17), sperrText(17), stufe15(), stufe16(), hoch3(), serverAelter(17)]).toEqual(['ok', undefined, true, true, undefined, false]);
  });
  it('Hof-Server älter (Stufe 14): „geht, sobald der Hof-Server aktualisiert ist“ und Hinweis „älter“', () => {
    verbunden(14);
    expect([serverKann(15), stufe15(), stufe16(), serverAelter(17)]).toEqual(['alt', false, false, true]);
    expect(hoch3()).toBe('geht, sobald der Hof-Server aktualisiert ist');
  });
  it('Stufe nicht bekannt (seit dem Update nicht erreicht): „Hof-Server gerade nicht erreichbar“, kein Hinweis „älter“', () => {
    verbunden(-1);
    expect([serverKann(15), stufe15(), serverAelter(17)]).toEqual(['weg', false, false]);
    expect(hoch3()).toBe('Hof-Server gerade nicht erreichbar – geht, sobald er wieder antwortet');
  });
  it('Hinweis „Hof-Server ist älter als diese App“: sobald der Server auch nur eine Stufe zurück ist', () => {
    verbunden(16);
    expect([serverAelter(17), serverAelter(16), serverKann(16), serverKann(17)]).toEqual([true, false, 'ok', 'alt']);
  });
  it('Beispiele im Hinweis „älter“ nur mit Funktionen, die bei dieser Server-Stufe gesperrt sind', () => {
    verbunden(19);   // häufigster Fall: Server 0.1.25 vor App 0.1.26
    expect(sperrBeispiele()).toBe('Satellit');
    expect(sperrBeispiele(18)).toBe('Satellit, Feld-Modus mit Schlägen einzeln');
    expect(sperrBeispiele(17)).toBe('Satellit, Feld-Modus mit Schlägen einzeln, Belege und Pacht');
    expect(sperrBeispiele(12)).toBe('Satellit, Feld-Modus mit Schlägen einzeln, Belege und Pacht');   // höchstens 3, die neuesten
    expect(sperrBeispiele(-1)).toBe('');   // Stufe unbekannt → kein Beispiel, nur „neuere Funktionen“
    expect(sperrBeispiele(20)).toBe('');
    expect(SPERR_BEISPIELE.map(b => b.stufe)).toEqual([20, 19, 18, 16, 15]);
    // Befund Update-Test 0.1.26: „gesperrt(z. B. …)“ ohne Leerzeichen – die Klammer bringt es selbst mit
    expect('gesperrt' + sperrKlammer(19) + ';').toBe('gesperrt (z. B. Satellit);');
    expect('gesperrt' + sperrKlammer(-1) + ';').toBe('gesperrt;');
  });
  it('Hof-Server aktuell (auch offline mit der zuletzt bekannten Stufe): frei', () => {
    verbunden(17);
    sync.away = true;
    expect([serverKann(17), stufe15(), stufe16(), hoch3(), serverAelter(17)]).toEqual(['ok', true, true, undefined, false]);
  });
});
