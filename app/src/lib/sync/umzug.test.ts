// A16-2: Hof-Server unter neuer Adresse – nur derselbe Server (ID, Pin) wird übernommen, Suche gedrosselt
import { describe, it, expect } from 'vitest';
import { umzugSucher, gleicherServer, UMZUG_ABSTAND } from './umzug';
import type { Found } from '../native';

// nur erfundene Adressen (Testnetz), nie ein echter Hof-Server
const c = { url:'https://192.168.1.20:8443', server:'srv-a', pin:'PIN-A' };
const f = (o: Partial<Found>): Found => ({ ip:'192.168.1.21', port:8443, name:'Testhof', id:'srv-a', pin:'PIN-A', release:'0.1.28', ...o });
/** /api/info je Adresse (was dort WIRKLICH läuft) */
const infos = (m: Record<string, { id: string; pin?: string }>) => {
  const gefragt: string[] = [];
  return { gefragt, info:async (url: string) => { gefragt.push(url); const i = m[url]; if (!i) throw new Error('nicht erreichbar'); return i; } };
};

describe('gleicherServer', () => {
  it('gleiche ID und gleicher Pin → ja', () => expect(gleicherServer(c, { id:'srv-a', pin:'PIN-A' })).toBe(true));
  it('andere ID → nein', () => expect(gleicherServer(c, { id:'srv-b', pin:'PIN-A' })).toBe(false));
  it('gleiche ID, anderer Pin → nein', () => expect(gleicherServer(c, { id:'srv-a', pin:'PIN-X' })).toBe(false));
  it('gleiche ID, Pin fehlt in der Antwort, obwohl einer gemerkt ist → nein', () => expect(gleicherServer(c, { id:'srv-a' })).toBe(false));
  it('Verbindung von vor A16 ohne gemerkten Pin: ID entscheidet', () => expect(gleicherServer({ server:'srv-a' }, { id:'srv-a', pin:'PIN-Z' })).toBe(true));
  it('ohne Server-ID nie', () => expect(gleicherServer({ server:'' }, { id:'' })).toBe(false));
});

describe('umzugSucher', () => {
  it('gleiche ID unter neuer Adresse → übernommen', async () => {
    const i = infos({ 'https://192.168.1.21:8443':{ id:'srv-a', pin:'PIN-A' } });
    const s = umzugSucher({ discover:async () => [f({})], info:i.info, jetzt:() => 0 });
    expect(await s(c)).toBe('https://192.168.1.21:8443');
  });
  it('anderer Port am selben Rechner → übernommen', async () => {
    const i = infos({ 'https://192.168.1.20:9443':{ id:'srv-a', pin:'PIN-A' } });
    const s = umzugSucher({ discover:async () => [f({ ip:'192.168.1.20', port:9443 })], info:i.info, jetzt:() => 0 });
    expect(await s(c)).toBe('https://192.168.1.20:9443');
  });
  it('fremder Server mit anderer ID → nie übernommen, nicht einmal gefragt', async () => {
    const i = infos({ 'https://192.168.1.30:8443':{ id:'srv-b', pin:'PIN-B' } });
    const s = umzugSucher({ discover:async () => [f({ ip:'192.168.1.30', id:'srv-b', pin:'PIN-B' })], info:i.info, jetzt:() => 0 });
    expect(await s(c)).toBeNull();
    expect(i.gefragt).toEqual([]);
  });
  it('WLAN-Antwort lügt (gibt sich als srv-a aus), /api/info sagt etwas anderes → nicht übernommen', async () => {
    const i = infos({ 'https://192.168.1.30:8443':{ id:'srv-b', pin:'PIN-A' } });
    const s = umzugSucher({ discover:async () => [f({ ip:'192.168.1.30' })], info:i.info, jetzt:() => 0 });
    expect(await s(c)).toBeNull();
    expect(i.gefragt).toEqual(['https://192.168.1.30:8443']);
  });
  it('Pin falsch (in der WLAN-Antwort oder laut /api/info) → nicht übernommen', async () => {
    const i1 = infos({ 'https://192.168.1.21:8443':{ id:'srv-a', pin:'PIN-A' } });
    expect(await umzugSucher({ discover:async () => [f({ pin:'PIN-X' })], info:i1.info, jetzt:() => 0 })(c)).toBeNull();
    const i2 = infos({ 'https://192.168.1.21:8443':{ id:'srv-a', pin:'PIN-X' } });
    expect(await umzugSucher({ discover:async () => [f({})], info:i2.info, jetzt:() => 0 })(c)).toBeNull();
  });
  it('dieselbe Adresse wie bisher → nichts zu ändern', async () => {
    const i = infos({ 'https://192.168.1.20:8443':{ id:'srv-a', pin:'PIN-A' } });
    const s = umzugSucher({ discover:async () => [f({ ip:'192.168.1.20' })], info:i.info, jetzt:() => 0 });
    expect(await s(c)).toBeNull();
  });
  it('fremder und eigener Server im WLAN → der eigene', async () => {
    const i = infos({ 'https://192.168.1.30:8443':{ id:'srv-b', pin:'PIN-B' }, 'https://192.168.1.21:8443':{ id:'srv-a', pin:'PIN-A' } });
    const s = umzugSucher({ discover:async () => [f({ ip:'192.168.1.30', id:'srv-b', pin:'PIN-B' }), f({})], info:i.info, jetzt:() => 0 });
    expect(await s(c)).toBe('https://192.168.1.21:8443');
  });
  it('Suche gedrosselt: höchstens einmal je Minute', async () => {
    let t = 0, suchen = 0;
    const s = umzugSucher({ discover:async () => { suchen++; return []; }, info:async () => ({ id:'x' }), jetzt:() => t });
    await s(c); t = 30_000; await s(c); t = UMZUG_ABSTAND - 1; await s(c);
    expect(suchen).toBe(1);
    t = UMZUG_ABSTAND; await s(c);
    expect(suchen).toBe(2);
  });
  it('Suche schlägt fehl → null, kein Fehler', async () => {
    const s = umzugSucher({ discover:async () => { throw new Error('kein WLAN'); }, info:async () => ({ id:'x' }), jetzt:() => 0 });
    expect(await s(c)).toBeNull();
  });
});
