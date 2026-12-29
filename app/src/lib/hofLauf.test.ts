// O14: der echte Hof-Server (server/main.ts) als eigener Prozess – nur mit erfundenen Daten, eigenem Ordner und Test-Ports
// (nie der echte Server, keine Suche im Heimnetz: die Suche wird direkt an 127.0.0.1 und den Test-Port geschickt).
// Prüft /api/info für Fremde, Verbundene und den Server-PC selbst (O3), die Antwort der Suche ohne Hofnamen (O3)
// und dass ein Abgleich wartet, solange ein anderer Prozess die Datenbank sperrt (O5).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import https from 'node:https';
import http from 'node:http';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 18771, LOCAL = 18772, SUCHE = 18773;
const MAIN = fileURLToPath(new URL('../../../server/main.ts', import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-lauf-'));
let srv: ChildProcess | null = null, log = '';

type Antwort = { status: number; j: any };
function rufe(p: string, o: { lokal?: boolean; headers?: Record<string, string>; body?: unknown } = {}): Promise<Antwort> {
  const body = o.body === undefined ? undefined : JSON.stringify(o.body);
  const opt = { host:'127.0.0.1', port:o.lokal ? LOCAL : PORT, path:p, method:body ? 'POST' : 'GET', rejectUnauthorized:false,
    headers:{ ...(body ? { 'content-type':'application/json' } : {}), ...o.headers } };
  return new Promise((ok, err) => {
    const r = (o.lokal ? http : https).request(opt, res => {
      let s = ''; res.setEncoding('utf8'); res.on('data', c => s += c);
      res.on('end', () => { let j: any = null; try { j = JSON.parse(s); } catch { } ok({ status:res.statusCode ?? 0, j }); });
    });
    r.on('error', err); r.setTimeout(15_000, () => r.destroy(new Error('Zeitüberschreitung')));
    r.end(body);
  });
}
const warte = (ms: number) => new Promise(r => setTimeout(r, ms));

let token = '', code = '';
beforeAll(async () => {
  srv = spawn(process.execPath, [MAIN], { stdio:['ignore', 'pipe', 'pipe'], env:{ ...process.env,
    AGRAROPEN_DATA:dir, AGRAROPEN_PORT:String(PORT), AGRAROPEN_LOCAL_PORT:String(LOCAL), AGRAROPEN_DISCOVERY_PORT:String(SUCHE), AGRAROPEN_KIND:'dev' } });
  srv.stdout!.on('data', d => log += d); srv.stderr!.on('data', d => log += d);
  const bis = Date.now() + 30_000;
  for (;;) {
    try { const r = await rufe('/api/info', { lokal:true }); if (r.status === 200) { code = r.j.code; break; } } catch { }
    if (Date.now() > bis) throw new Error('Hof-Server startet nicht:\n' + log);
    await warte(200);
  }
  // erstes Gerät richtet ein (Betriebsführer), dann ein erfundener Betrieb
  const s = await rufe('/api/setup', { body:{ name:'Test-PC' } });
  expect(s.status).toBe(200);
  token = s.j.token;
  const t = new Date().toISOString();
  const p = await rufe('/api/push', { headers:{ 'x-hof-token':token }, body:{ dev:'d1', rows:[
    { tbl:'setting', row:{ key:'farm', value:JSON.stringify({ name:'Musterhof Lauftest' }), updated:t } },
    { tbl:'field', row:{ id:'f1', name:'Hausacker', ha:2.5, updated:t, deleted:0 } }] } });
  expect(p.status).toBe(200);
}, 60_000);

afterAll(async () => {
  if (srv && srv.exitCode === null) { srv.kill(); await new Promise(r => srv!.once('exit', r)); }
  fs.rmSync(dir, { recursive:true, force:true });
});

describe('laufender Hof-Server: /api/info (O3)', () => {
  it('fremdes Gerät: kein Hofname, keine Anzahlen, nur „hat Daten“, kein Hof-Code', async () => {
    const r = await rufe('/api/info');
    expect(r.status).toBe(200);
    expect(r.j).toMatchObject({ app:'AgrarOpen', name:'', fields:1, measures:1, daten:true, verdeckt:true });   // beide 1 = „hat Daten“ (alte Apps)
    expect(r.j.code).toBeUndefined();
    expect(JSON.stringify(r.j)).not.toContain('Musterhof');
  });
  it('falscher Schlüssel oder Code: wie fremd', async () => {
    expect((await rufe('/api/info', { headers:{ 'x-hof-token':'falsch' } })).j.verdeckt).toBe(true);
    expect((await rufe('/api/info', { headers:{ 'x-hof-code':'AAAA-BBBB' } })).j.verdeckt).toBe(true);
  });
  it('mit Schlüssel oder Hof-Code: Hofname und Anzahlen', async () => {
    for (const h of [{ 'x-hof-token':token }, { 'x-hof-code':code }] as Record<string, string>[]) {
      const r = await rufe('/api/info', { headers:h });
      expect(r.j).toMatchObject({ name:'Musterhof Lauftest', fields:1, measures:0 });
      expect(r.j.verdeckt).toBeUndefined();
      expect(r.j.code).toBeUndefined();   // den Hof-Code gibt es nur am Server-PC selbst
    }
  });
  it('am Server-PC selbst (lokaler Port): alles samt Hof-Code; mit fremder Herkunft nicht', async () => {
    const r = await rufe('/api/info', { lokal:true });
    expect(r.j).toMatchObject({ name:'Musterhof Lauftest', local:true, code });
    const f = await rufe('/api/info', { lokal:true, headers:{ origin:'https://fremd.example' } });
    expect(f.j.code).toBeUndefined();
    expect(f.j.verdeckt).toBe(true);
  });
});

describe('laufender Hof-Server: Suche (O3)', () => {
  it('antwortet direkt an 127.0.0.1 mit ID und Port, ohne Hofnamen und ohne Hof-Code', async () => {
    const s = dgram.createSocket('udp4');
    try {
      const antwort = new Promise<string>((ok, err) => {
        s.on('message', m => ok(m.toString('utf8')));
        setTimeout(() => err(new Error('keine Antwort auf die Suche')), 5000);
      });
      const frage = Buffer.alloc(512, 0x20); frage.write('AGRAROPEN-SUCHE 1', 'latin1');
      s.send(frage, SUCHE, '127.0.0.1');
      const j = JSON.parse(await antwort);
      expect(j).toMatchObject({ app:'AgrarOpen', port:PORT });
      expect(typeof j.id).toBe('string');
      expect(j.name).toBeUndefined();
      expect(JSON.stringify(j)).not.toContain('Musterhof');
      expect(JSON.stringify(j)).not.toContain(code);
    } finally { s.close(); }
  });
});

describe('laufender Hof-Server: ausweisen (O6)', () => {
  it('/api/beweis ohne Schlüssel: richtige Antwort für das eigene Gerät, 404 für ein unbekanntes', async () => {
    const { beweisMac, beweisNonce, beweisUrteil } = await import('./sync/beweis');
    const me = (await rufe('/api/pull', { headers:{ 'x-hof-token':token }, body:{ dev:'d1', since:0 } })).j.me;
    const n = beweisNonce(), adresse = `127.0.0.1:${PORT}`;
    const r = await rufe('/api/beweis', { body:{ id:me.id, nonce:n, adresse } });
    expect(r.status).toBe(200);
    expect(beweisUrteil(r.status, r.j.mac, await beweisMac(token, me.id, n, adresse))).toBe('ok');
    const f = await rufe('/api/beweis', { body:{ id:'gibtsnicht', nonce:n, adresse } });
    expect(f.status).toBe(404);
    expect(beweisUrteil(f.status, f.j?.mac, await beweisMac(token, me.id, n, adresse))).toBe('fremd');
    // weitergereicht von einem fremden Server (dessen Adresse): der echte antwortet nicht
    const w = await rufe('/api/beweis', { body:{ id:me.id, nonce:n, adresse:'192.0.2.66:8443' } });
    expect(w.status).toBe(409);
    expect(w.j.mac).toBeUndefined();
    expect(beweisUrteil(w.status, w.j?.mac, '')).toBe('adresse');
    // auch nicht über einen Namen, der nur mit dem Rechnernamen beginnt (Wildcard-DNS wie nip.io zeigt auf einen fremden Rechner)
    const nip = await rufe('/api/beweis', { body:{ id:me.id, nonce:n, adresse:`${os.hostname().toLowerCase()}.192.0.2.66.nip.io:8443` } });
    expect(nip.status).toBe(409);
  });
});

describe('laufender Hof-Server: gesperrte Datenbank (O5)', () => {
  it('Abgleich wartet, bis ein anderer Prozess die Schreibsperre freigibt (statt Fehler 500)', async () => {
    const bereit = path.join(dir, 'bereit');
    const kind = `const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(${JSON.stringify(path.join(dir, 'hof.sqlite3'))});
      d.exec('BEGIN IMMEDIATE'); require('node:fs').writeFileSync(${JSON.stringify(bereit)}, '1');
      const e = Date.now() + 1500; while (Date.now() < e) {} d.exec('COMMIT');`;
    const p = spawn(process.execPath, ['-e', kind], { stdio:'ignore' });
    const exit = new Promise(r => p.once('exit', r));
    const bis = Date.now() + 10_000;
    while (!fs.existsSync(bereit) && Date.now() < bis) await warte(20);
    expect(fs.existsSync(bereit)).toBe(true);
    const t0 = Date.now();
    const r = await rufe('/api/push', { headers:{ 'x-hof-token':token }, body:{ dev:'d1', rows:[
      { tbl:'field', row:{ id:'f2', name:'Leiten', ha:1, updated:new Date().toISOString(), deleted:0 } }] } });
    expect(r.status).toBe(200);
    expect(Date.now() - t0).toBeGreaterThan(300);
    await exit;
    expect((await rufe('/api/info', { headers:{ 'x-hof-token':token } })).j.fields).toBe(2);
  }, 30_000);
});
