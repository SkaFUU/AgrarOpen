// A16-1: „Zugang anfragen“ überlebt das Schließen der App – gespeichert, weiter gefragt, danach sofort aufgeräumt
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anfrageMerken, anfrageHolen, anfrageVergessen, anfrageSchritt, anfrageLauf, serverHatDaten, wieVerbinden, type Antwort, type Speicher, type Lauf } from './anfrage';

/** wie sync_state, nur im Speicher */
const store = () => { let v: string | null = null; const s: Speicher & { roh: () => string | null; setzen: (x: string) => void } = {
  lesen:async () => v, schreiben:async x => { v = x; }, loeschen:async () => { v = null; }, roh:() => v, setzen:x => { v = x; } }; return s; };
const T0 = Date.parse('2026-12-04T10:00:00Z');
const neu = (s: Speicher) => anfrageMerken({ id:'r1', secret:'geheim', check:'042', url:'https://192.168.1.20:8443', server:'srv-a', name:'Testhof', who:'Lehrling Handy' }, T0, s);
const joined = { token:'t', me:'Lehrling Handy', meId:'u1', role:'mitarbeit' as const };
const antwort = (a: Antwort) => async () => a;

describe('offene Anfrage am Gerät', () => {
  it('wird gespeichert und nach einem Neustart mit derselben Prüfzahl wieder geholt', async () => {
    const s = store(); await neu(s);
    const g = (await anfrageHolen(s))!;
    expect(g).toMatchObject({ id:'r1', check:'042', url:'https://192.168.1.20:8443', server:'srv-a', who:'Lehrling Handy' });
    expect(g.bis).toBe(T0 + 10 * 60_000);
  });
  it('kaputter oder unvollständiger Eintrag wird gelöscht', async () => {
    const s = store();
    s.setzen('{kaputt'); expect(await anfrageHolen(s)).toBeNull(); expect(s.roh()).toBeNull();
    s.setzen(JSON.stringify({ id:'r1' })); expect(await anfrageHolen(s)).toBeNull(); expect(s.roh()).toBeNull();
  });
  it('„Abbrechen“ löscht sie', async () => {
    const s = store(); await neu(s); await anfrageVergessen(s);
    expect(await anfrageHolen(s)).toBeNull();
  });
  it('Speicher nicht lesbar → keine Anfrage, kein Fehler', async () => {
    const kaputt: Speicher = { lesen:async () => { throw new Error('db'); }, schreiben:async () => { throw new Error('db'); }, loeschen:async () => { throw new Error('db'); } };
    expect(await anfrageHolen(kaputt)).toBeNull();
    expect((await neu(kaputt)).check).toBe('042');   // wartet trotzdem, solange die App offen ist
  });
});

describe('Start mit gespeicherter Anfrage: weiter fragen', () => {
  it('wartet noch → bleibt gespeichert', async () => {
    const s = store(), a = await neu(s);
    expect(await anfrageSchritt(a, antwort({ status:'wait' }), T0 + 60_000, s)).toEqual({ weiter:true });
    expect(await anfrageHolen(s)).not.toBeNull();
  });
  it('Netz weg → weiter warten, bleibt gespeichert', async () => {
    const s = store(), a = await neu(s);
    expect(await anfrageSchritt(a, async () => { throw new Error('weg'); }, T0 + 60_000, s)).toEqual({ weiter:true });
    expect(await anfrageHolen(s)).not.toBeNull();
  });
  it('bestätigt → Schlüssel kommt, Anfrage (mit secret) sofort gelöscht', async () => {
    const s = store(), a = await neu(s);
    let gefragt: unknown;
    const r = await anfrageSchritt(a, async (url, x) => { gefragt = [url, x.id, x.secret]; return { status:'ok', joined }; }, T0 + 60_000, s);
    expect(gefragt).toEqual(['https://192.168.1.20:8443', 'r1', 'geheim']);
    expect(r).toEqual({ fertig:'ok', joined });
    expect(s.roh()).toBeNull();
  });
  it('abgelehnt → Meldung, gelöscht', async () => {
    const s = store(), a = await neu(s);
    expect(await anfrageSchritt(a, antwort({ status:'denied' }), T0 + 60_000, s)).toEqual({ fertig:'denied' });
    expect(s.roh()).toBeNull();
  });
  it('abgelaufen laut Hof-Server → Meldung, gelöscht', async () => {
    const s = store(), a = await neu(s);
    expect(await anfrageSchritt(a, antwort({ status:'expired' }), T0 + 9 * 60_000, s)).toEqual({ fertig:'expired' });
    expect(s.roh()).toBeNull();
  });
  it('lange über der Zeit (App war zu) → abgelaufen ohne Rückfrage, gelöscht', async () => {
    const s = store(), a = await neu(s);
    let gefragt = false;
    expect(await anfrageSchritt(a, async () => { gefragt = true; return { status:'wait' }; }, T0 + 60 * 60_000, s)).toEqual({ fertig:'expired' });
    expect(gefragt).toBe(false);
    expect(s.roh()).toBeNull();
  });
  it('knapp über der Zeit (Uhren gehen verschieden) → der Hof-Server entscheidet', async () => {
    const s = store(), a = await neu(s);
    expect(await anfrageSchritt(a, antwort({ status:'ok', joined }), T0 + 11 * 60_000, s)).toEqual({ fertig:'ok', joined });
  });
});

// A16-M1: Die Anfrage läuft für die ganze App – beim Start abgeholt, egal ob Daten am Gerät sind und welche Ansicht offen ist
describe('Anfrage im Hintergrund (App-Start)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const lauf = (s: Speicher, frage: (url: string, a: any) => Promise<Antwort>, o: { verbunden?: boolean; fertig?: (a: any, j: any) => Promise<void>; zurueckziehen?: (url: string, a: any) => Promise<unknown> } = {}) => {
    const z: Lauf = { offen:null, antwort:'', fehler:'', verbindet:false };
    const verbunden = { v:!!o.verbunden }, fertig: unknown[] = [], gemeldet: string[] = [];
    const l = anfrageLauf({ zustand:z, frage, s, jetzt:() => T0 + 60_000, verbunden:() => verbunden.v, zurueckziehen:o.zurueckziehen,
      fertig:o.fertig ?? (async (a, j) => { fertig.push([a.check, j.token]); verbunden.v = true; }),
      melden:(r, t) => gemeldet.push(t ? `${r}: ${t}` : r) });
    return { z, l, fertig, gemeldet, verbunden };
  };
  const runde = async (ms = 3000) => { await vi.advanceTimersByTimeAsync(ms); };

  it('Gerät mit Daten startet mit gespeicherter Anfrage → Hinweis-Zustand mit Prüfzahl, fragt weiter, bestätigt → verbindet', async () => {
    const s = store(); await neu(s);   // vor dem Neustart angefragt (z. B. am Musterhof unter Geräte & Hof-Server)
    let antworten: Antwort[] = [{ status:'wait' }, { status:'ok', joined }], gefragt = 0;
    const { z, l, fertig } = lauf(s, async () => { gefragt++; return antworten.shift()!; });
    await l.weiter();
    expect(z.offen?.check).toBe('042');   // „Heute“ zeigt „Warte auf Bestätigung … · Prüfzahl 042“
    await runde(400); expect(gefragt).toBe(1); expect(z.offen).not.toBeNull();
    await runde(); expect(gefragt).toBe(2);
    expect(fertig).toEqual([['042', 't']]);
    expect(z.offen).toBeNull(); expect(z.verbindet).toBe(false); expect(s.roh()).toBeNull();
  });
  it('abgelehnt → Meldung, Hinweis weg', async () => {
    const s = store(); await neu(s);
    const { z, l, fertig, gemeldet } = lauf(s, antwort({ status:'denied' }));
    await l.weiter(); await runde(400);
    expect(z.offen).toBeNull(); expect(z.antwort).toBe('denied'); expect(gemeldet).toEqual(['denied']); expect(fertig).toEqual([]);
  });
  it('abgelaufen → Meldung, Hinweis weg', async () => {
    const s = store(); await neu(s);
    const { z, l, gemeldet } = lauf(s, antwort({ status:'expired' }));
    await l.weiter(); await runde(400);
    expect(z.offen).toBeNull(); expect(z.antwort).toBe('expired'); expect(gemeldet).toEqual(['expired']);
  });
  it('Verbinden scheitert → Fehler gemeldet, Hinweis weg', async () => {
    const s = store(); await neu(s);
    const { z, l, gemeldet } = lauf(s, antwort({ status:'ok', joined }), { fertig:async () => { throw new Error('Hof-Server nicht erreichbar'); } });
    await l.weiter(); await runde(400);
    expect(z.offen).toBeNull(); expect(z.fehler).toBe('Hof-Server nicht erreichbar'); expect(gemeldet).toEqual(['fehler: Hof-Server nicht erreichbar']);
  });
  it('schon verbunden → gespeicherte Anfrage wird gelöscht, nicht gefragt', async () => {
    const s = store(); await neu(s); let gefragt = false;
    const { z, l } = lauf(s, async () => { gefragt = true; return { status:'wait' }; }, { verbunden:true });
    await l.weiter(); await runde();
    expect(z.offen).toBeNull(); expect(gefragt).toBe(false); expect(s.roh()).toBeNull();
  });
  it('nichts gespeichert → nichts angezeigt, nicht gefragt', async () => {
    const s = store(); let gefragt = false;
    const { z, l } = lauf(s, async () => { gefragt = true; return { status:'wait' }; });
    await l.weiter(); await runde();
    expect(z.offen).toBeNull(); expect(gefragt).toBe(false);
  });
  it('„Abbrechen“ → hört auf zu fragen, gelöscht', async () => {
    const s = store(); await neu(s); let gefragt = 0;
    const { z, l } = lauf(s, async () => { gefragt++; return { status:'wait' }; });
    await l.weiter(); await runde(400); expect(gefragt).toBe(1);
    await l.abbrechen(); await runde(10_000);
    expect(gefragt).toBe(1); expect(z.offen).toBeNull(); expect(s.roh()).toBeNull();
  });
  it('„Abbrechen“ → Anfrage am Hof-Server zurückgezogen, ohne darauf zu warten', async () => {
    const s = store(); await neu(s); const gezogen: unknown[] = [];
    const { z, l } = lauf(s, async () => ({ status:'wait' }), { zurueckziehen:(url, a) => { gezogen.push([url, a.id, a.secret]); return new Promise(() => {}); } });
    await l.weiter();
    const id = z.offen!.id, secret = z.offen!.secret, url = z.offen!.url;
    await l.abbrechen();   // hängt nicht am (nie fertigen) Zurückziehen
    expect(gezogen).toEqual([[url, id, secret]]); expect(z.offen).toBeNull(); expect(s.roh()).toBeNull();
  });
  it('„Abbrechen“ bei älterem Hof-Server (Zurückziehen scheitert) → trotzdem still abgebrochen', async () => {
    const s = store(); await neu(s);
    const { z, l, gemeldet } = lauf(s, async () => ({ status:'wait' }), { zurueckziehen:async () => { throw new Error('403'); } });
    await l.weiter(); await l.abbrechen(); await runde();
    expect(z.offen).toBeNull(); expect(z.fehler).toBe(''); expect(gemeldet).toEqual([]);
  });
  it('„Abbrechen“ ohne offene Anfrage → nichts zurückgezogen', async () => {
    const s = store(); let n = 0;
    const { l } = lauf(s, async () => ({ status:'wait' }), { zurueckziehen:async () => { n++; } });
    await l.abbrechen(); expect(n).toBe(0);
  });
  it('neu angefragt → gespeichert und gefragt, alte Meldung weg', async () => {
    const s = store(); let gefragt = 0;
    const { z, l } = lauf(s, async () => { gefragt++; return { status:'wait' }; });
    z.antwort = 'denied';
    await l.starten({ id:'r2', secret:'x', check:'777', url:'https://192.168.1.20:8443', server:'srv-a', name:'Testhof', who:'PC' });
    expect(z.antwort).toBe(''); expect(z.offen?.check).toBe('777'); expect(JSON.parse(s.roh()!).check).toBe('777');
    await runde(); expect(gefragt).toBe(1);
  });
});

describe('nach der Bestätigung: übernehmen oder hinaufschicken (wie der Knopf im Formular)', () => {
  it('Hof-Server mit Betrieb → Daten vom Hof-Server (auch mit Musterhof am Gerät)', () => {
    expect(serverHatDaten({ fields:0, measures:0, name:'Testhof' })).toBe(true);
    expect(wieVerbinden(true, true)).toBe('take');
    expect(wieVerbinden(true, false)).toBe('take');
  });
  it('leerer Hof-Server → eigene Daten hinauf, ohne Daten neuer Betrieb', () => {
    expect(serverHatDaten({ fields:0, measures:0, name:'' })).toBe(false);
    expect(serverHatDaten(null)).toBe(false);
  });
  it('Server ab 0.1.35 zu fremden Geräten: nur „daten“, ohne Namen', () => {
    expect(serverHatDaten({ fields:1, measures:1, daten:true })).toBe(true);
    expect(serverHatDaten({ fields:0, measures:0, daten:false })).toBe(false);
    expect(wieVerbinden(false, true)).toBe('give');
    expect(wieVerbinden(false, false)).toBe('new');
  });
});

// App.svelte, Heute und Willkommen hängen an der App-Laufzeit – darum als Text geprüft
describe('Einbindung in der App', () => {
  const src = (p: string) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p), 'utf8');
  it('App-Start holt die Anfrage immer ab (nicht nur ohne Daten oder auf einer bestimmten Seite)', () => {
    const app = src('../../App.svelte');
    const start = app.slice(app.indexOf('load().then(initSync)'));
    const weiter = start.indexOf('zugangLauf.weiter()');
    expect(weiter).toBeGreaterThan(0);
    // vor jedem frühen return im Start-Block
    expect(weiter).toBeLessThan(start.indexOf('return'));
  });
  it('„Heute“ zeigt den Hinweis mit Prüfzahl, Tippen öffnet Geräte & Hof-Server', () => {
    const h = src('../../views/Heute.svelte');
    expect(h).toMatch(/\{#if zugang\.offen\}\s*<!--[^]*?-->\s*<button[^>]*onclick=\{\(\) => go\('setup', 'server'\)\}/);
    expect(h).toContain('Warte auf Bestätigung am Betriebsführer-Gerät · Prüfzahl <b class="num">{zugang.offen.check}</b>');
  });
  it('nur noch ein Ort fragt nach (keine eigene Abfrage in Willkommen oder ServerConnect)', () => {
    for (const p of ['../../views/Willkommen.svelte', '../ui/ServerConnect.svelte']) {
      const t = src(p);
      expect(t, p).not.toMatch(/anfrageHolen|anfrageSchritt|requestCheck/);
    }
  });
});
