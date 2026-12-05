// Verbinden: welche Wege zeigt die App je nach Hof-Server (neu → „Hof einrichten“, sonst „Zugang anfragen“, alt → nur Code)
import { describe, expect, it, vi } from 'vitest';
vi.mock('../db/client', async () => (await import('../test/dbmock')).client);
import { readFileSync } from 'node:fs';
import { wege, hauptWeg, TEXT_CODE_FALSCH, codeWhere, sofortVerbinden } from './sync.svelte';

describe('Nach dem QR-Code gleich verbinden', () => {
  const o = { serverData:true, localData:false, demo:false, einrichten:false };
  it('neues Gerät, Hof-Server mit Daten: sofort verbinden (Daten übernehmen), ohne Tippen', () => {
    expect(sofortVerbinden(o)).toBe(true);
  });
  it('nur der Musterhof am Gerät: sofort verbinden (Beispieldaten werden ersetzt)', () => {
    expect(sofortVerbinden({ ...o, localData:true, demo:true })).toBe(true);
  });
  it('eigene Daten am Gerät: nicht sofort – das Formular zeigt „wird ersetzt“ bzw. die Wahl', () => {
    expect(sofortVerbinden({ ...o, localData:true })).toBe(false);
  });
  it('Hof-Server ohne Daten oder neu: nicht sofort (hinaufschicken bzw. einrichten ist eine Entscheidung)', () => {
    expect(sofortVerbinden({ ...o, serverData:false })).toBe(false);
    expect(sofortVerbinden({ ...o, einrichten:true })).toBe(false);
  });
});

describe('Hof-Code nur noch als Notweg am Server', () => {
  it('codeWhere nennt nur Orte am Server selbst – kein verbundenes Gerät, kein „Weiteres Gerät verbinden“', () => {
    for (const i of [null, { ct:true }, { kind:'linux' }, { kind:'windows' }, { kind:'docker' }, { kind:'dev' }] as any[]) {
      const t = codeWhere(i);
      expect(t).not.toMatch(/verbundenen Gerät|Weiteres Gerät|Zugang anfragen/);
    }
    expect(codeWhere({ ct:true } as any)).toMatch(/Konsole des Containers.*\/usr\/local\/bin\/agraropen/);
    expect(codeWhere({ kind:'linux' } as any)).toMatch(/sudo agraropen/);
    // PC-Programm ohne Symbol neben der Uhr → nur der Weg im Programm, das alte Symbol wird nicht mehr genannt
    const win = codeWhere({ kind:'windows' } as any);
    expect(win).toMatch(/^am Server-PC: AgrarOpen dort öffnen.*„Daten vom Hof-Server übernehmen“/);
    expect(win).not.toMatch(/neben der Uhr|älteres AgrarOpen-Programm/);
    expect(codeWhere(null)).toMatch(/Windows: AgrarOpen dort öffnen/);
    expect(codeWhere(null)).not.toMatch(/neben der Uhr/);
  });
});

describe('Wege beim Verbinden', () => {
  it('neuer Hof-Server (einrichten): nur „Hof einrichten“, kein „Zugang anfragen“ (niemand könnte bestätigen)', () => {
    expect(wege({ zugang:true, einrichten:true })).toEqual({ einrichten:true, anfragen:false });
  });
  it('eingerichteter Hof-Server (Feld fehlt): „Zugang anfragen“ wie bisher', () => {
    expect(wege({ zugang:true })).toEqual({ einrichten:false, anfragen:true });
  });
  it('alter Hof-Server ohne zugang/einrichten (bis 0.1.20): bisheriger Weg, nur das Code-Feld', () => {
    expect(wege({})).toEqual({ einrichten:false, anfragen:false });
  });
  it('am Server-PC selbst (local, Hof-Code schon da) oder mit QR-Code gekommen: kein „Zugang anfragen“', () => {
    expect(wege({ zugang:true, local:true })).toEqual({ einrichten:false, anfragen:false });
    expect(wege({ zugang:true }, true)).toEqual({ einrichten:false, anfragen:false });
  });
  it('nur einrichten:true zählt (kein anderer Wert schaltet die Ersteinrichtung ein)', () => {
    expect(wege({ zugang:true, einrichten:'ja' as any }).einrichten).toBe(false);
  });
});

describe('Verbinden-Seite 0.1.32', () => {
  it('nur EIN Hauptknopf: ohne Code „Zugang anfragen“, mit Code (eingetippt oder gescannt) „Mit Code verbinden“', () => {
    expect(hauptWeg(true, false, '')).toBe('anfragen');
    expect(hauptWeg(true, false, ' AB12 ')).toBe('code');
    expect(hauptWeg(true, true, 'AB12')).toBe('code');
    expect(hauptWeg(false, false, '')).toBe('code');   // alter Hof-Server: nur der Code-Weg
  });
  it('nach einem Scan in der App (ausQr) kein „Zugang anfragen“', () => {
    const t = readFileSync(new URL('../ui/ServerConnect.svelte', import.meta.url), 'utf8');
    expect(t).toMatch(/wege\(info, ausQr\)/);
    // je Knopf: Hauptknopf nur über codeHaupt, kein fest roter Knopf mehr neben dem anderen Weg
    expect(t).toMatch(/class:cta=\{!codeHaupt\}[^>]*onclick=\{anfragen\}/);
    expect(t).toMatch(/class:cta=\{codeHaupt\}[^>]*onclick=\{\(\) => go\('take'\)\}[^]*?<Icon name="link" \/>/);
  });
  it('abgelaufene Einladung: Meldung nennt den Ausweg', () => {
    expect(TEXT_CODE_FALSCH).toMatch(/abgelaufen\. Am Betriebsführer-Gerät eine neue Einladung erstellen lassen\.$/);
  });
});
