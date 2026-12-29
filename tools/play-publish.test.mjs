// Test für tools/play-publish.mjs mit einer API-Attrappe (kein Netz, kein Schlüssel nötig):
//   node --test tools/play-publish.test.mjs
// Belegt: ohne --commit wird edits.commit NIE aufgerufen und die Bearbeitung verworfen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs, upload, status, keyPath, clean, UsageError, versionCode, packageOf, readListing, imageSets, fp, signaturSoll, altSigniert } from './play-publish.mjs';

const PKG = 'io.github.skafuu.agraropen';
const UNSER = 'AA:'.repeat(31) + 'AA', FREMD = 'BB'.repeat(32);

// Testpaket wie das Repo (build/, store/play/, app/) in einem Temp-Ordner
function fixture(version = '0.1.33') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-playpub-'));
  const w = (p, c) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), c); };
  w(`build/AgrarOpen-${version}.aab`, 'aab-' + version);
  w('app/capacitor.config.json', JSON.stringify({ appId: PKG }));
  w('app/package.json', JSON.stringify({ version }));
  w('store/play-icon-512.png', 'icon');
  for (const l of ['de', 'en']) {
    w(`store/play/${l}/titel.txt`, 'AgrarOpen');
    w(`store/play/${l}/kurz.txt`, 'Kurz');
    w(`store/play/${l}/beschreibung.txt`, 'Lang');
    w(`store/play/screenshots/${l}/1-start.png`, 'png1');
    w(`store/play/screenshots/${l}/2-felder.png`, 'png2');
    w(`store/play/grafik/vorstellung-1024x500-${l}.png`, 'feat');
  }
  w(`store/play/versionshinweise/${version}.txt`, '<en-US>\nFixes.\n</en-US>\n<de-DE>\nKorrekturen.\n</de-DE>\n');
  w('store/play/signatur-sha256.txt', '# Kommentar\n' + UNSER + '\n');
  return root;
}

// Attrappe: schreibt jeden Aufruf mit Namen mit
function fakeApi({ bundles = [], newVc = 133, cert = 'aaaa'.repeat(16) } = {}) {
  const calls = [];
  const fn = (name, res) => async (p) => { calls.push({ name, p }); return { data: typeof res === 'function' ? res(p) : res }; };
  const api = {
    generatedapks: { list: fn('generatedapks.list', cert ? { generatedApks: [{ certificateSha256Hash: cert }] } : {}) },
    edits: {
      insert: fn('edits.insert', { id: 'E1' }),
      delete: fn('edits.delete', {}),
      validate: fn('edits.validate', {}),
      commit: fn('edits.commit', {}),
      bundles: { list: fn('bundles.list', { bundles }), upload: fn('bundles.upload', { versionCode: newVc }) },
      listings: { get: fn('listings.get', {}), update: fn('listings.update', {}) },
      images: { list: fn('images.list', { images: [] }), deleteall: fn('images.deleteall', {}), upload: fn('images.upload', {}) },
      tracks: {
        get: fn('tracks.get', { track: 'internal', releases: [{ name: '0.1.32', versionCodes: ['132'], status: 'completed' }] }),
        list: fn('tracks.list', { tracks: [{ track: 'production', releases: [{ name: '0.1.32', versionCodes: ['132'], status: 'draft' }] }] }),
        update: fn('tracks.update', {}),
      },
    },
  };
  return { api, calls, names: () => calls.map(c => c.name) };
}
const quiet = () => {};

test('Paketname kommt aus der App', () => {
  assert.equal(packageOf(), PKG);
  const f = fakeApi();
  return upload(f.api, parseArgs(['upload']), { root: fixture(), log: quiet }).then(() => {
    assert.ok(f.calls.every(c => c.p === undefined || c.p.packageName === PKG));
  });
});

test('Trockenlauf (Standard): validiert, ruft NIE edits.commit, verwirft die Bearbeitung', async () => {
  const root = fixture();
  const f = fakeApi();
  const o = parseArgs(['upload', '--listing', '--images', '--track', 'production', '--rollout', '20']);
  assert.equal(o.commit, false);
  const r = await upload(f.api, o, { root, log: quiet });
  assert.equal(r.committed, false);
  assert.ok(!f.names().includes('edits.commit'), 'edits.commit darf im Trockenlauf nicht vorkommen');
  assert.ok(f.names().includes('edits.validate'));
  assert.equal(f.names().at(-1), 'edits.delete');
  const tu = f.calls.find(c => c.name === 'tracks.update').p.requestBody;
  assert.equal(tu.track, 'production');
  assert.deepEqual(tu.releases[0].versionCodes, ['133']);
  assert.equal(tu.releases[0].status, 'inProgress');
  assert.equal(tu.releases[0].userFraction, 0.2);
  assert.deepEqual(tu.releases[0].releaseNotes.map(n => n.language), ['de-DE', 'en-US']);
  assert.equal(f.calls.filter(c => c.name === 'listings.update').length, 2);
  // je Sprache: Symbol, Vorstellungsgrafik, 2 Screenshots
  assert.equal(f.calls.filter(c => c.name === 'images.upload').length, 8);
  assert.ok(!f.names().some(n => n.includes('deobfuscation')), 'keine Symbole');
});

test('Trockenlauf mit jeder Optionskombination ohne --commit: nie edits.commit', async () => {
  const root = fixture();
  const sets = [[], ['--no-review-yet'], ['--draft'], ['--no-bundle'], ['--listing', '--images', '--no-notes'], ['--track', 'closed'], ['--track', 'beta', '--no-review-yet']];
  for (const s of sets) {
    const f = fakeApi({ bundles: s.includes('--no-bundle') ? [{ versionCode: 133, sha256: 'x' }] : [] });
    await upload(f.api, parseArgs(['upload', ...s]), { root, log: quiet });
    assert.ok(!f.names().includes('edits.commit'), 'commit bei ' + s.join(' '));
    assert.equal(f.names().at(-1), 'edits.delete');
  }
  for (const cmd of ['listing', 'images']) {
    const f = fakeApi();
    await upload(f.api, parseArgs([cmd]), { root, log: quiet });
    assert.ok(!f.names().includes('edits.commit'));
    assert.ok(!f.names().includes('tracks.update') && !f.names().includes('bundles.upload'), cmd + ' fasst keinen Track an');
    assert.equal(f.names().at(-1), 'edits.delete');
  }
});

test('Fehler mitten im Ablauf: Bearbeitung wird verworfen, kein commit', async () => {
  const root = fixture();
  const f = fakeApi({ bundles: [{ versionCode: 132, sha256: 'alt' }] });
  f.api.edits.validate = async () => { throw new Error('Google sagt nein'); };
  await assert.rejects(upload(f.api, parseArgs(['upload', '--commit']), { root, log: quiet }), /Google sagt nein/);
  assert.ok(!f.names().includes('edits.commit'));
  assert.equal(f.names().at(-1), 'edits.delete');
});

test('nur --commit reicht ein; --no-review-yet setzt changesNotSentForReview', async () => {
  const root = fixture();
  let f = fakeApi({ bundles: [{ versionCode: 132, sha256: 'alt' }] });
  await upload(f.api, parseArgs(['upload', '--commit']), { root, log: quiet });
  let c = f.calls.find(x => x.name === 'edits.commit');
  assert.ok(c);
  assert.equal(c.p.changesNotSentForReview, undefined);
  assert.ok(!f.names().includes('edits.delete'));
  f = fakeApi({ bundles: [{ versionCode: 132, sha256: 'alt' }] });
  await upload(f.api, parseArgs(['upload', '--commit', '--no-review-yet']), { root, log: quiet });
  c = f.calls.find(x => x.name === 'edits.commit');
  assert.equal(c.p.changesNotSentForReview, true);
  // validate kennt den Parameter nicht und lehnt ab → mit --no-review-yet weglassen, auch im Trockenlauf
  assert.ok(!f.names().includes('edits.validate'), 'kein validate bei --no-review-yet');
  f = fakeApi();
  await upload(f.api, parseArgs(['listing', '--no-review-yet']), { root, log: quiet });
  assert.ok(!f.names().includes('edits.validate') && !f.names().includes('edits.commit'));
  assert.equal(f.names().at(-1), 'edits.delete');
});

test('gleiches Bundle schon in Play: kein neuer Upload', async () => {
  const root = fixture();
  const sum = crypto.createHash('sha256').update('aab-0.1.33').digest('hex');
  const f = fakeApi({ bundles: [{ versionCode: 133, sha256: sum }] });
  await upload(f.api, parseArgs(['upload', '--track', 'production']), { root, log: quiet });
  assert.ok(!f.names().includes('bundles.upload'));
  assert.ok(!f.names().includes('edits.commit'));
});

test('anderes Bundle mit belegtem versionCode: Abbruch vor jedem Upload', async () => {
  const root = fixture();
  const f = fakeApi({ bundles: [{ versionCode: 133, sha256: 'anders' }] });
  await assert.rejects(upload(f.api, parseArgs(['upload']), { root, log: quiet }), /ANDEREN Bundle/);
  assert.ok(!f.names().includes('bundles.upload'));
  assert.equal(f.names().at(-1), 'edits.delete');
});

test('lokale Fehler (Bundle/Hinweise fehlen, Text zu lang): keine Bearbeitung angelegt', async () => {
  for (const [weg, re] of [['build/AgrarOpen-0.1.33.aab', /App Bundle fehlt/], ['store/play/versionshinweise/0.1.33.txt', /Versionshinweise fehlen/]]) {
    const root = fixture();
    fs.rmSync(path.join(root, weg));
    const f = fakeApi();
    await assert.rejects(upload(f.api, parseArgs(['upload']), { root, log: quiet }), re);
    assert.equal(f.calls.length, 0);
  }
  const root = fixture();
  fs.writeFileSync(path.join(root, 'store/play/de/titel.txt'), 'x'.repeat(31));
  const f = fakeApi();
  await assert.rejects(upload(f.api, parseArgs(['listing']), { root, log: quiet }), /title: 31 Zeichen/);
  assert.equal(f.calls.length, 0);
});

test('Signatur: fremdes Zertifikat in Play → nichts eingereicht, Bearbeitung verworfen', async () => {
  const root = fixture();
  const f = fakeApi({ bundles: [{ versionCode: 132, sha256: 'alt' }], cert: FREMD });
  await assert.rejects(upload(f.api, parseArgs(['upload', '--commit']), { root, log: quiet }), /SIGNATUR FALSCH/);
  assert.ok(!f.names().includes('bundles.upload') && !f.names().includes('edits.commit'));
  assert.equal(f.names().at(-1), 'edits.delete');
  assert.equal(f.calls.find(c => c.name === 'generatedapks.list').p.versionCode, 132);
});

test('Signatur: erstes Bundle mit --commit nur mit --erstes-bundle, danach sofort geprüft', async () => {
  const root = fixture();
  let f = fakeApi();
  await assert.rejects(upload(f.api, parseArgs(['upload', '--commit']), { root, log: quiet }), /--erstes-bundle/);
  assert.ok(!f.names().includes('bundles.upload') && !f.names().includes('edits.commit'));
  f = fakeApi();                                   // Trockenlauf geht ohne, mit Hinweis
  const out = [];
  await upload(f.api, parseArgs(['upload']), { root, log: l => out.push(l) });
  assert.match(out.join('\n'), /erstes Bundle/);
  f = fakeApi({ cert: FREMD });                      // Play meldet den fremden Schlüssel schon vor dem Einreichen → nichts eingereicht
  await assert.rejects(upload(f.api, parseArgs(['upload', '--commit', '--erstes-bundle']), { root, log: quiet }), /SIGNATUR FALSCH/);
  assert.ok(!f.names().includes('edits.commit'));
  f = fakeApi();                                     // erst nach dem Einreichen erzeugt, fremd → laut melden
  f.api.generatedapks.list = async () => ({ data: f.names().includes('edits.commit') ? { generatedApks: [{ certificateSha256Hash: FREMD }] } : {} });
  const r = await upload(f.api, parseArgs(['upload', '--commit', '--erstes-bundle']), { root, log: quiet });
  assert.equal(r.committed, true);
  assert.equal(r.signatur, false);
  f = fakeApi();
  assert.equal((await upload(f.api, parseArgs(['upload', '--commit', '--erstes-bundle']), { root, log: quiet })).signatur, true);
  f = fakeApi({ cert: null });                       // noch nichts erzeugt: nur Hinweis
  assert.equal((await upload(f.api, parseArgs(['upload', '--commit', '--erstes-bundle']), { root, log: quiet })).signatur, null);
});

test('Signatur: nicht abrufbar → nur Hinweis, kein Abbruch', async () => {
  const f = fakeApi({ bundles: [{ versionCode: 132, sha256: 'alt' }] });
  f.api.generatedapks.list = async () => { throw new Error('403'); };
  const out = [];
  const r = await upload(f.api, parseArgs(['upload', '--commit']), { root: fixture(), log: l => out.push(l) });
  assert.equal(r.committed, true);
  assert.match(out.join('\n'), /nicht abrufbar/);
});

test('Signatur: echte Soll-Datei ist ein SHA-256', () => {
  assert.equal(fp(signaturSoll()).length, 64);
});

// Schlüsseltausch: 133 liegt noch mit dem alten Schlüssel in Play
function fixtureAlt(version) {
  const root = fixture(version);
  fs.writeFileSync(path.join(root, 'store/play/alt-signiert.txt'), '# vor dem Schlüsseltausch\n133\n');
  return root;
}
const fremdFuer = (f, vcs) => { f.api.generatedapks.list = async (p) => { f.calls.push({ name: 'generatedapks.list', p }); return { data: { generatedApks: [{ certificateSha256Hash: vcs.includes(p.versionCode) ? FREMD : UNSER }] } }; }; };

test('alt-signiert: alter versionCode nur gemeldet, neues Bundle vor dem Einreichen geprüft', async () => {
  const f = fakeApi({ bundles: [{ versionCode: 133, sha256: 'alt' }], newVc: 134 });
  fremdFuer(f, [133]);
  const out = [];
  const r = await upload(f.api, parseArgs(['upload', '--commit']), { root: fixtureAlt('0.1.34'), log: l => out.push(l) });
  assert.equal(r.committed, true);
  assert.equal(r.signatur, true);
  assert.match(out.join('\n'), /133 vor dem Schlüsseltausch/);
  assert.deepEqual(f.calls.filter(c => c.name === 'generatedapks.list').map(c => c.p.versionCode), [134]);
  assert.ok(f.names().indexOf('generatedapks.list') < f.names().indexOf('edits.commit'), 'Prüfung vor dem Einreichen');
});

test('alt-signiert: neues Bundle mit fremdem Schlüssel → nichts eingereicht', async () => {
  const f = fakeApi({ bundles: [{ versionCode: 133, sha256: 'alt' }], newVc: 134 });
  fremdFuer(f, [133, 134]);
  await assert.rejects(upload(f.api, parseArgs(['upload', '--commit']), { root: fixtureAlt('0.1.34'), log: quiet }), /SIGNATUR FALSCH: Play liefert versionCode 134/);
  assert.ok(f.names().includes('bundles.upload') && !f.names().includes('edits.commit'));
  assert.equal(f.names().at(-1), 'edits.delete');
});

test('alt-signiert: alter versionCode wird nicht in einen Track gestellt', async () => {
  const sum = crypto.createHash('sha256').update('aab-0.1.33').digest('hex');
  const f = fakeApi({ bundles: [{ versionCode: 133, sha256: sum }] });
  fremdFuer(f, [133]);
  await assert.rejects(upload(f.api, parseArgs(['upload']), { root: fixtureAlt('0.1.33'), log: quiet }), /alt-signiert/);
  assert.ok(!f.names().includes('tracks.update') && !f.names().includes('edits.commit'));
  assert.ok(!f.names().includes('generatedapks.list'));
});

test('alt-signiert: status meldet nur, prüft das höchste neue Bundle', async () => {
  let f = fakeApi({ bundles: [{ versionCode: 133 }] });
  fremdFuer(f, [133]);
  const out = [];
  await status(f.api, { root: fixtureAlt(), log: l => out.push(l) });
  assert.doesNotMatch(out.join('\n'), /SIGNATUR FALSCH/);
  assert.ok(!f.names().includes('generatedapks.list'));
  f = fakeApi({ bundles: [{ versionCode: 133 }, { versionCode: 134 }] });
  fremdFuer(f, [133]);
  await status(f.api, { root: fixtureAlt(), log: quiet });
  assert.deepEqual(f.calls.filter(c => c.name === 'generatedapks.list').map(c => c.p.versionCode), [134]);
});

// realistisch: ein neues Bundle kennt Play (generatedapks) erst nach dem Einreichen
const realistisch = (f, certs, neu) => {
  f.api.generatedapks.list = async (p) => {
    const nach = f.names().includes('edits.commit');
    f.calls.push({ name: 'generatedapks.list', p, nach });
    if (p.versionCode === neu && !nach) throw new Error(`The following App Bundle version code could not be found: ${neu}.`);
    return { data: { generatedApks: [{ certificateSha256Hash: certs[p.versionCode] }] } };
  };
};
const geprueft = f => f.calls.filter(c => c.name === 'generatedapks.list').map(c => `${c.p.versionCode}${c.nach ? ' nach' : ''}`);

test('M3: Bestand ok, neues Bundle erst nach dem Einreichen prüfbar und fremd → laut melden (Exit 1)', async () => {
  const f = fakeApi({ bundles: [{ versionCode: 134, sha256: 'b134' }], newVc: 135 });
  realistisch(f, { 134: UNSER, 135: FREMD }, 135);
  const out = [];
  const r = await upload(f.api, parseArgs(['upload', '--commit']), { root: fixtureAlt('0.1.35'), log: l => out.push(l) });
  assert.equal(r.committed, true);
  assert.equal(r.signatur, false, 'signatur false → main gibt 1 zurück');
  assert.deepEqual(geprueft(f), ['134', '135', '135 nach']);
  assert.match(out.join('\n'), /versionCode 135 noch nicht in Play – Prüfung nach dem Einreichen/);
  assert.match(out.join('\n'), /ACHTUNG – schon eingereicht, aber: SIGNATUR FALSCH: Play liefert versionCode 135/);
});

test('M3: Bestand ok, neues Bundle nach dem Einreichen ok → ✔ mit versionCode', async () => {
  const f = fakeApi({ bundles: [{ versionCode: 134, sha256: 'b134' }], newVc: 135 });
  realistisch(f, { 134: UNSER, 135: UNSER }, 135);
  const out = [];
  const r = await upload(f.api, parseArgs(['upload', '--commit']), { root: fixtureAlt('0.1.35'), log: l => out.push(l) });
  assert.equal(r.signatur, true);
  assert.deepEqual(geprueft(f), ['134', '135', '135 nach']);
  assert.match(out.join('\n'), /versionCode 134 mit dem erwarteten Zertifikat aus ✔/);
  assert.match(out.join('\n'), /versionCode 135 mit dem erwarteten Zertifikat aus ✔/);
});

test('H6: alt-signiert, neues Bundle erst nach dem Einreichen prüfbar', async () => {
  let f = fakeApi({ bundles: [{ versionCode: 133, sha256: 'alt' }], newVc: 134 });
  realistisch(f, { 133: FREMD, 134: FREMD }, 134);
  let r = await upload(f.api, parseArgs(['upload', '--commit']), { root: fixtureAlt('0.1.34'), log: quiet });
  assert.equal(r.committed, true);
  assert.equal(r.signatur, false);
  assert.deepEqual(geprueft(f), ['134', '134 nach']);
  f = fakeApi({ bundles: [{ versionCode: 133, sha256: 'alt' }], newVc: 134 });
  realistisch(f, { 133: FREMD, 134: UNSER }, 134);
  r = await upload(f.api, parseArgs(['upload', '--commit']), { root: fixtureAlt('0.1.34'), log: quiet });
  assert.equal(r.signatur, true);
  f = fakeApi({ bundles: [{ versionCode: 133, sha256: 'alt' }], newVc: 134 });   // Trockenlauf: nur Hinweis, keine Prüfung danach
  realistisch(f, { 133: FREMD, 134: UNSER }, 134);
  const out = [];
  r = await upload(f.api, parseArgs(['upload']), { root: fixtureAlt('0.1.34'), log: l => out.push(l) });
  assert.equal(r.committed, false);
  assert.equal(r.signatur, null);
  assert.deepEqual(geprueft(f), ['134']);
  assert.match(out.join('\n'), /noch nicht in Play – Prüfung nach dem Einreichen/);
});

test('alt-signiert: echte Datei nennt 133', () => {
  assert.deepEqual(altSigniert(), [133]);
});

test('status: listet Tracks, verwirft die Bearbeitung, kein commit', async () => {
  const f = fakeApi({ bundles: [{ versionCode: 132 }] });
  const out = [];
  await status(f.api, { root: fixture(), log: l => out.push(l) });
  assert.match(out.join('\n'), /Track production/);
  assert.match(out.join('\n'), /0\.1\.32\s+versionCode 132\s+draft/);
  assert.ok(!f.names().includes('edits.commit'));
  assert.equal(f.names().at(-1), 'edits.delete');
});

test('Schlüssel: klare Meldung, nie Pfad oder Inhalt, nie im Repo', () => {
  assert.throws(() => keyPath({}), e => e instanceof UsageError && /AGRAROPEN_PLAY_KEY/.test(e.message) && /play-api-einrichten\.md/.test(e.message));
  assert.throws(() => keyPath({ AGRAROPEN_PLAY_KEY: 'C:\\gibt\\es\\nicht.json' }), e => /keine Datei/.test(e.message) && !/gibt/.test(e.message));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-key-'));
  const k = path.join(dir, 'key.json');
  const PK = 'PRIVATE ' + 'KEY'; // zerlegt, damit Secret-Scanner (gitleaks) den Test-Dummy nicht melden
  fs.writeFileSync(k, JSON.stringify({ type: 'service_account', private_key: `-----BEGIN ${PK}-----\nGEHEIM\n-----END ${PK}-----\n`, client_email: 'x@y' }));
  assert.equal(keyPath({ AGRAROPEN_PLAY_KEY: k }, path.join(dir, 'repo')), k);
  assert.throws(() => keyPath({ AGRAROPEN_PLAY_KEY: k }, dir), /im Repo-Ordner/);
  // Verknüpfung außerhalb, die in den Repo-Ordner zeigt: realpath erkennt das
  const aussen = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-link-'));
  const link = path.join(aussen, 'j');
  fs.symlinkSync(dir, link, 'junction');
  assert.throws(() => keyPath({ AGRAROPEN_PLAY_KEY: path.join(link, 'key.json') }, dir), /im Repo-Ordner/);
  // Rückfall auf UNFORGET_PLAY_KEY (dasselbe Dienstkonto); AGRAROPEN_PLAY_KEY hat Vorrang
  assert.equal(keyPath({ UNFORGET_PLAY_KEY: k }, path.join(dir, 'repo')), k);
  assert.throws(() => keyPath({ AGRAROPEN_PLAY_KEY: 'C:\\fehlt.json', UNFORGET_PLAY_KEY: k }, path.join(dir, 'repo')), /AGRAROPEN_PLAY_KEY zeigt auf keine Datei/);
  fs.writeFileSync(k, JSON.stringify({ type: 'authorized_user' }));
  assert.throws(() => keyPath({ AGRAROPEN_PLAY_KEY: k }, path.join(dir, 'repo')), /kein Dienstkonto/);
  assert.doesNotMatch(clean(new Error(`bad "private_key": "-----BEGIN ${PK}-----\nGEHEIM\n-----END ${PK}-----\n"`)), /GEHEIM/);
});

test('.gitignore schließt Play-Schlüssel aus', () => {
  const gi = fs.readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
  assert.match(gi, /^\.agraropen-play\/$/m);
  assert.match(gi, /^key\.json$/m);
});

test('Optionen: falsche Werte werden abgewiesen', () => {
  assert.throws(() => parseArgs(['upload', '--track', 'irgendwo']), UsageError);
  assert.throws(() => parseArgs(['upload', '--rollout', '150']), UsageError);
  assert.throws(() => parseArgs(['upload', '--draft', '--rollout', '10']), UsageError);
  assert.throws(() => parseArgs(['upload', '--version']), UsageError);
  assert.throws(() => parseArgs(['hochladen']), UsageError);
  assert.throws(() => parseArgs([]), UsageError);
  assert.equal(parseArgs(['upload', '--track', 'closed']).track, 'closed');
  assert.equal(parseArgs(['upload']).commit, false);
});

test('versionCode wie tools/build-android.mjs', () => {
  assert.equal(versionCode('0.1.33'), 133);
  assert.equal(versionCode('1.0.0'), 10000);
  assert.equal(versionCode('1.2.3'), 10203);
  for (const bad of ['1.0', '0.1.100', '1.0.0-rc.1']) assert.throws(() => versionCode(bad), UsageError, bad);
});

test('echte Store-Dateien im Repo halten die Grenzen ein', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
  for (const l of ['de', 'en']) {
    readListing(root, l);
    const s = imageSets(root, l);
    assert.equal(s.icon.length, 1);
    assert.equal(s.featureGraphic.length, 1, 'Vorstellungsgrafik ' + l);
    assert.ok(s.phoneScreenshots.length >= 2 && s.phoneScreenshots.length <= 8, 'Screenshots ' + l);
  }
});
