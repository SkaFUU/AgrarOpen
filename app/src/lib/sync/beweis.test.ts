// O6: Hof-Server weist sich aus, ohne dass das Gerät seinen Schlüssel schickt (server/users.ts beweis ↔ sync/beweis.ts)
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { MIGRATIONS } from '../db/schema';
import type { Q } from './core';
import { initUsers, join, invite, approveRequest, request, requestStatus, devicesAction, beweis, adresseGehoertMir, BEWEIS as SRV_BEWEIS } from '../../../../server/users.ts';
import { beweisMac, beweisNonce, beweisUrteil, beweisAdresse, gleich, BEWEIS } from './beweis';

const HOF = 'ABCD-EFGH', A = '192.168.1.5:8443';
function server() {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) db.exec(m);
  const q: Q = (sql, p = []) => db.prepare(sql).all(...(p as any[])) as any;
  initUsers(q);
  return q;
}

describe('O6: Hof-Server ausweisen', () => {
  it('Gerät rechnet dasselbe wie der Hof-Server (nur mit dem eigenen Schlüssel)', async () => {
    const q = server(), a = join(q, HOF, HOF, 'PC')!;
    const n = beweisNonce();
    expect(n).toMatch(/^[0-9a-f]{64}$/);
    expect(beweisNonce()).not.toBe(n);
    expect(BEWEIS).toBe(SRV_BEWEIS);
    const mac = beweis(q, a.me.id, n, A)!;
    expect(mac).toMatch(/^[0-9a-f]{64}$/);
    expect(await beweisMac(a.token, a.me.id, n, A)).toBe(mac);
    expect(await beweisMac(a.token + 'x', a.me.id, n, A)).not.toBe(mac);   // anderer Schlüssel → andere Antwort
    expect(beweis(q, a.me.id, beweisNonce(), A)).not.toBe(mac);            // neue Zufallszahl → neue Antwort (kein Wiederholen)
  });
  it('unbekanntes, gesperrtes oder ersetztes Gerät und kaputte Zufallszahl: keine Antwort', () => {
    const q = server(), chef = join(q, HOF, HOF, 'PC')!, sepp = join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!;
    expect(beweis(q, 'gibtsnicht', beweisNonce(), A)).toBeNull();
    expect(beweis(q, '', beweisNonce(), A)).toBeNull();
    expect(beweis(q, chef.me.id, 'kurz', A)).toBeNull();
    expect(beweis(q, chef.me.id, 'z'.repeat(64), A)).toBeNull();
    expect(beweis(q, chef.me.id, 'a'.repeat(200), A)).toBeNull();
    const ich = { ...chef.me, created:'', seen:null, revoked:0 } as any;
    expect(devicesAction(q, ich, { action:'set', id:sepp.me.id, revoked:1 })).toBeNull();
    expect(beweis(q, sepp.me.id, beweisNonce(), A)).toBeNull();
  });
  it('ersetztes Gerät: der Hof-Server antwortet mit dem NEUEN Schlüssel – das alte Gerät erkennt das nicht als seinen Server', async () => {
    const q = server(), sepp = join(q, HOF, invite(q, 'Sepp', 'mitarbeit').code, '')!;
    const r = request(q, 'Neues Handy', null);
    approveRequest(q, r.id, { role:'mitarbeit', replace:sepp.me.id });
    expect(requestStatus(q, r.id, r.secret)?.status).toBe('ok');   // neues Gerät holt seinen Schlüssel ab – erst dann ist der alte ungültig
    const n = beweisNonce();
    expect(beweisUrteil(200, beweis(q, sepp.me.id, n, A), await beweisMac(sepp.token, sepp.me.id, n, A))).toBe('fremd');
  });
  it('Weiterreichen: Ein fremder Server gibt die Prüfung an den echten weiter – passt nicht', async () => {
    const q = server(), a = join(q, HOF, HOF, 'PC')!, n = beweisNonce();
    const fremd = '192.168.1.66:8443', eigene = ['192.168.1.5'];
    // fremder Server reicht seine eigene Adresse durch: der echte antwortet nicht (409)
    expect(adresseGehoertMir(fremd, eigene, 'hofpc')).toBe(false);
    // fremder Server tauscht die Adresse gegen die echte: der Wert passt nicht zu dem, was das Gerät für die fremde erwartet
    const mac = beweis(q, a.me.id, n, A)!;
    expect(beweisUrteil(200, mac, await beweisMac(a.token, a.me.id, n, fremd))).toBe('fremd');
    expect(beweisUrteil(200, mac, await beweisMac(a.token, a.me.id, n, A))).toBe('ok');
  });
  it('eigene Adressen: nur genaue Treffer (IPs, AGRAROPEN_NAMES, Rechnername mit fester Heimnetz-Endung, localhost)', () => {
    const e = ['192.168.1.5', 'Hof.example.at', 'fd00::5'];
    for (const ok of ['192.168.1.5:8443', '192.168.1.5', 'hof.example.at:8443', 'hofpc:8443', 'hofpc.local:8443', 'hofpc.lan', 'hofpc.home.arpa',
      'localhost:8443', '127.0.0.1:5280', '[::1]:8443', '[fd00::5]:8443'])
      expect(adresseGehoertMir(ok, e, 'HofPC'), ok).toBe(true);
    for (const nein of ['', '192.168.1.6:8443', 'evil.example.at', 'hofpcx:8443', 'x.hofpc', '192.168.1.5/x', 'a@192.168.1.5', '192.168.1.5:8443:1',
      'hofpc.evil.example:8443', 'hofpc.192.0.2.66.nip.io:8443', 'hofpc.local.evil.example', 'hofpc.fritz.box.evil.example', 'x.hofpc.local', '[fd00::6]:8443', 'hofpc.box', 'hofpc.box:8443', 'hofpc.fritz.box'])
      expect(adresseGehoertMir(nein, e, 'HofPC'), nein).toBe(false);
    expect(beweisAdresse('https://192.168.1.5:8443')).toBe('192.168.1.5:8443');
    expect(beweisAdresse('https://HofPC.local')).toBe('hofpc.local');
    expect(beweis(server(), 'x', beweisNonce(), '')).toBeNull();
  });
  it('Urteil: nur die richtige Antwort zählt; 403 = Hof-Server zu alt (nimmt die Adresse trotzdem nicht)', () => {
    expect(beweisUrteil(200, 'ab', 'ab')).toBe('ok');
    expect(beweisUrteil(200, 'ac', 'ab')).toBe('fremd');
    expect(beweisUrteil(200, undefined, 'ab')).toBe('fremd');
    expect(beweisUrteil(404, 'ab', 'ab')).toBe('fremd');
    expect(beweisUrteil(500, 'ab', 'ab')).toBe('fremd');
    expect(beweisUrteil(403, 'ab', 'ab')).toBe('alt');
    expect(beweisUrteil(409, 'ab', 'ab')).toBe('adresse');
    expect(gleich('abc', 'abc')).toBe(true);
    expect(gleich('abc', 'abd')).toBe(false);
    expect(gleich('abc', 'ab')).toBe(false);
  });
  it('„Adresse ändern“: im Browser erst ausweisen, dann übernehmen; der Schlüssel geht nicht mit', () => {
    const src = readFileSync(new URL('./sync.svelte.ts', import.meta.url), 'utf8');
    const a = src.slice(src.indexOf('export async function adresseAendern('), src.indexOf('export const TEXT_NICHT_AUSGEWIESEN'));
    expect(a).toMatch(/if \(!hasPin\) await ausweisen\(/);
    expect(a.indexOf('await ausweisen(')).toBeLessThan(a.indexOf('await changeUrl('));
    const f = src.slice(src.indexOf('async function ausweisen('), src.indexOf('// Hof-Server nicht erreichbar: höchstens'));
    expect(f).toContain("'/api/beweis'");
    expect(f).not.toMatch(/x-hof-token|authOf|c\.token\s*}/);   // kein Schlüssel im Kopf oder Inhalt der Anfrage
    expect(f).toMatch(/body:JSON\.stringify\(\{ id:c\.meId, nonce, adresse \}\)/);
  });
});
