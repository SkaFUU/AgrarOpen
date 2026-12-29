// Google Play per Befehl (Play Developer API v3, Dienstkonto). Standard ist der TROCKENLAUF:
// alles in eine Bearbeitung (edit) laden, von Google prüfen lassen (edits.validate), zeigen was sich ändern würde,
// Bearbeitung verwerfen. Eingereicht wird NUR mit --commit (und nur nach Zustimmung des Nutzers).
//
//   node tools/play-publish.mjs status
//       welcher versionCode in welchem Track mit welchem Status liegt
//   node tools/play-publish.mjs upload [--version 0.1.33] [--track internal|closed|beta|production]
//       [--rollout <prozent>] [--draft] [--listing] [--images] [--no-bundle] [--no-notes] [--no-review-yet] [--commit]
//       [--erstes-bundle]
//       App Bundle + Versionshinweise in einen Track (mit --listing/--images auch Store-Texte und Bilder)
//       Signatur: Play muss mit dem Zertifikat aus store/play/signatur-sha256.txt ausliefern (generatedapks).
//       Weicht es ab, wird nichts eingereicht. Das allererste Bundle legt den App-Signaturschlüssel fest
//       und geht nur mit --erstes-bundle ein (erst nach store/play-api-einrichten.md Abschnitt 2).
//   node tools/play-publish.mjs listing [--commit]     nur Store-Texte DE/EN
//   node tools/play-publish.mjs images [--commit]      nur Bilder DE/EN (Symbol, Vorstellungsgrafik, Screenshots)
//
// Quellen: build/AgrarOpen-<v>.aab (node tools/build-android.mjs), store/play/versionshinweise/<v>.txt,
// store/play/<de|en>/titel.txt, kurz.txt, beschreibung.txt, store/play/screenshots/<de|en>/*.png,
// store/play/grafik/vorstellung-1024x500-<de|en>.png, store/play-icon-512.png.
// Keine Debug-Symbole: die App hat keinen eigenen nativen Code (kein lib/ im Bundle).
// Schlüssel: Pfad NUR über die Umgebungsvariable AGRAROPEN_PLAY_KEY – darf dieselbe key.json wie bei anderen Apps sein
// (ein Dienstkonto für das ganze Play-Konto); ohne sie gilt UNFORGET_PLAY_KEY. Ein Schlüssel im Repo-Ordner wird abgelehnt.
// Inhalt und Pfad des Schlüssels werden nie ausgegeben. Einrichtung: store/play-api-einrichten.md
// Das Paket @googleapis/androidpublisher liegt in tools/ (einmalig: cd tools; npm ci).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Paketname aus der App (app/capacitor.config.json → appId) */
export const packageOf = (root = ROOT) => JSON.parse(fs.readFileSync(path.join(root, 'app', 'capacitor.config.json'), 'utf8')).appId;
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const LANGS = { de: 'de-DE', en: 'en-US' };
const TRACKS = { internal: 'internal', closed: 'alpha', alpha: 'alpha', beta: 'beta', open: 'beta', production: 'production' };
export const LIMIT = { title: 30, shortDescription: 80, fullDescription: 4000, notes: 500 };
const HELP = 'Einrichtung: store/play-api-einrichten.md';
const ENV = 'AGRAROPEN_PLAY_KEY', ENV_RUECKFALL = 'UNFORGET_PLAY_KEY';

export class UsageError extends Error {}

export function parseArgs(argv) {
  const o = { cmd: argv[0], bundle: true, notes: true, listing: false, images: false, commit: false, noReviewYet: false, draft: false, track: 'internal' };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i], next = () => { const v = argv[++i]; if (v === undefined) throw new UsageError(`${a}: Wert fehlt`); return v; };
    switch (a) {
      case '--version': o.version = next(); break;
      case '--track': o.track = next(); break;
      case '--rollout': o.rollout = Number(next()); break;
      case '--draft': o.draft = true; break;
      case '--listing': o.listing = true; break;
      case '--images': o.images = true; break;
      case '--no-bundle': o.bundle = false; break;
      case '--no-notes': o.notes = false; break;
      case '--no-review-yet': o.noReviewYet = true; break;
      case '--commit': o.commit = true; break;
      case '--erstes-bundle': o.erstesBundle = true; break;
      default: throw new UsageError(`Unbekannte Option: ${a}`);
    }
  }
  if (!['status', 'upload', 'listing', 'images'].includes(o.cmd)) throw new UsageError('Befehl: status | upload | listing | images  (siehe Kopf von tools/play-publish.mjs)');
  if (!TRACKS[o.track]) throw new UsageError(`--track: internal | closed | beta | production (nicht „${o.track}“)`);
  if (o.rollout !== undefined && !(o.rollout > 0 && o.rollout < 100)) throw new UsageError('--rollout: Prozent zwischen 0 und 100 (ohne = 100 %)');
  if (o.rollout !== undefined && o.draft) throw new UsageError('--rollout und --draft schließen sich aus');
  if (o.cmd === 'listing') Object.assign(o, { listing: true, images: false });
  if (o.cmd === 'images') Object.assign(o, { listing: false, images: true });
  return o;
}

// Schlüssel prüfen, ohne Inhalt oder Pfad auszugeben.
// Ein Dienstkonto für alle Apps des Play-Kontos: AGRAROPEN_PLAY_KEY darf auf dieselbe key.json zeigen wie andere Apps desselben Kontos.
// Ist AGRAROPEN_PLAY_KEY nicht gesetzt, gilt UNFORGET_PLAY_KEY (Rückfall); gesetzt, aber falsch, ist ein Fehler.
export function keyPath(env = process.env, root = ROOT) {
  const name = env[ENV] ? ENV : env[ENV_RUECKFALL] ? ENV_RUECKFALL : null;
  if (!name) throw new UsageError(`Kein Play-Schlüssel: Umgebungsvariable ${ENV} (oder ${ENV_RUECKFALL}) ist nicht gesetzt.\n${HELP}.`);
  const p = env[name];
  if (!fs.existsSync(p)) throw new UsageError(`Play-Schlüssel nicht gefunden: ${name} zeigt auf keine Datei.\n${HELP}.`);
  // realpath: Verknüpfungen/Junctions auflösen, damit ein Link außerhalb nicht auf eine Datei im Repo zeigt
  const real = x => { try { return fs.realpathSync.native(x); } catch { return path.resolve(x); } };
  const abs = real(p), r = real(root) + path.sep;
  if (abs.toLowerCase().startsWith(r.toLowerCase())) throw new UsageError('Der Play-Schlüssel liegt im Repo-Ordner – bitte nach %USERPROFILE%\\.agraropen-play\\ verschieben und im Repo löschen.');
  let j;
  try { j = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { throw new UsageError(`Play-Schlüssel ist keine gültige JSON-Datei.\n${HELP}.`); }
  if (j.type !== 'service_account' || !j.private_key || !j.client_email) throw new UsageError(`Play-Schlüssel ist kein Dienstkonto-Schlüssel (type service_account).\n${HELP}.`);
  return abs;
}

// echter API-Zugang (nur hier wird das Paket geladen)
export async function realApi(key) {
  let mod;
  try { mod = await import('@googleapis/androidpublisher'); }
  catch { throw new UsageError('Paket @googleapis/androidpublisher fehlt – einmalig: cd tools; npm ci'); }
  const { androidpublisher, auth } = mod;
  const j = JSON.parse(fs.readFileSync(key, 'utf8'));
  const client = new auth.JWT({ email: j.client_email, key: j.private_key, scopes: [SCOPE] });
  return androidpublisher({ version: 'v3', auth: client, timeout: 15 * 60 * 1000 });
}

// Fehlermeldung ohne Geheimnisse
export function clean(e) {
  const m = e?.response?.data?.error?.message || e?.errors?.[0]?.message || e?.message || String(e);
  return m.replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, '[Schlüssel entfernt]').replace(/"private_key"\s*:\s*"[^"]*"/g, '"private_key":"[entfernt]"');
}

const sha256 = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const chars = s => [...(s || '')].length;
const read = f => fs.readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n').trim();

/** wie tools/build-android.mjs: a.b.c → a*10000 + b*100 + c */
export function versionCode(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (!m || +m[2] > 99 || +m[3] > 99) throw new UsageError(`Version „${v}“: erwartet a.b.c (b, c höchstens 99)`);
  return +m[1] * 10000 + +m[2] * 100 + +m[3];
}

export function readNotes(file) {
  if (!fs.existsSync(file)) throw new UsageError('Versionshinweise fehlen: ' + path.relative(ROOT, file));
  const txt = read(file), out = [];
  for (const tag of Object.values(LANGS)) {
    const m = txt.match(new RegExp(`<${tag}>\\n?([\\s\\S]*?)\\n?</${tag}>`));
    if (!m) throw new UsageError(`Versionshinweise: <${tag}> fehlt`);
    const text = m[1].trim();
    if (chars(text) > LIMIT.notes) throw new UsageError(`Versionshinweise ${tag}: ${chars(text)} Zeichen (höchstens ${LIMIT.notes})`);
    out.push({ language: tag, text });
  }
  return out;
}

/** Store-Texte einer Sprache lesen und Längen prüfen */
export function readListing(root, l) {
  const d = path.join(root, 'store', 'play', l);
  const f = n => { const p = path.join(d, n); if (!fs.existsSync(p)) throw new UsageError(`Store-Text fehlt: store/play/${l}/${n}`); return read(p); };
  const neu = { language: LANGS[l], title: f('titel.txt'), shortDescription: f('kurz.txt'), fullDescription: f('beschreibung.txt') };
  for (const k of ['title', 'shortDescription', 'fullDescription'])
    if (chars(neu[k]) > LIMIT[k]) throw new UsageError(`Store-Eintrag ${LANGS[l]} ${k}: ${chars(neu[k])} Zeichen (höchstens ${LIMIT[k]})`);
  return neu;
}

/** Bilder einer Sprache: Dateien je Bildtyp der API */
export function imageSets(root, l) {
  const sdir = path.join(root, 'store', 'play', 'screenshots', l);
  const exist = f => fs.existsSync(f) ? [f] : [];
  return {
    icon: exist(path.join(root, 'store', 'play-icon-512.png')),
    featureGraphic: exist(path.join(root, 'store', 'play', 'grafik', `vorstellung-1024x500-${l}.png`)),
    phoneScreenshots: fs.existsSync(sdir) ? fs.readdirSync(sdir).filter(f => /\.png$/i.test(f))
      .sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b)).map(f => path.join(sdir, f)) : [],
  };
}

// ---------- Signatur (Play App Signing) ----------
/** Fingerabdruck vergleichbar machen: nur Hex, Großbuchstaben */
export const fp = s => String(s || '').replace(/[^0-9a-f]/gi, '').toUpperCase();
/** erwartetes Zertifikat (SHA-256), mit dem Play die App ausliefern soll */
export function signaturSoll(root = ROOT) {
  const f = path.join(root, 'store', 'play', 'signatur-sha256.txt');
  if (!fs.existsSync(f)) throw new UsageError('Fehlt: store/play/signatur-sha256.txt (SHA-256 des App-Signaturzertifikats)');
  const s = read(f).split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#'));
  if (fp(s).length !== 64) throw new UsageError('store/play/signatur-sha256.txt: kein SHA-256 (64 Hex-Zeichen)');
  return s;
}
/** versionCodes aus der Zeit vor dem Schlüsseltausch (store/play/alt-signiert.txt): Play liefert sie mit dem alten
 *  Schlüssel aus. Sie werden nur gemeldet, nicht geprüft, und nicht mehr in einen Track gestellt. */
export function altSigniert(root = ROOT) {
  const f = path.join(root, 'store', 'play', 'alt-signiert.txt');
  if (!fs.existsSync(f)) return [];
  return read(f).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(Number).filter(Number.isInteger);
}
/** höchstes Bundle, das nicht alt-signiert ist, prüfen; alt-signierte nur melden */
async function bestandPruefen(api, packageName, bundles, alt, soll, log) {
  const vor = bundles.filter(b => alt.includes(b.versionCode)).map(b => b.versionCode);
  if (vor.length) log(`  Signatur: versionCode ${vor.join(', ')} vor dem Schlüsseltausch (store/play/alt-signiert.txt) – nur Hinweis`);
  const neu = bundles.filter(b => !alt.includes(b.versionCode));
  return neu.length ? signaturPruefen(api, packageName, Math.max(...neu.map(b => b.versionCode)), soll, log) : null;
}
/** Zertifikat der von Play erzeugten APKs für einen versionCode gegen das Soll prüfen.
 *  Abweichung → UsageError. Nicht abrufbar → nur Hinweis (z. B. fehlende Berechtigung). */
export async function signaturPruefen(api, packageName, vc, soll, log, { vorCommit = false } = {}) {
  let ist;
  try { ist = ((await api.generatedapks.list({ packageName, versionCode: vc })).data.generatedApks || []).map(g => g.certificateSha256Hash).filter(Boolean); }
  catch (e) {
    if (vorCommit) { log(`  Signatur: versionCode ${vc} noch nicht in Play – Prüfung nach dem Einreichen`); return null; }
    log(`  Signatur: nicht abrufbar (${clean(e)}) – bitte in der Console unter App-Integrität → App-Signatur prüfen`); return null;
  }
  if (!ist.length) {
    log(vorCommit ? `  Signatur: versionCode ${vc} noch nicht in Play – Prüfung nach dem Einreichen`
      : `  Signatur: Play meldet für versionCode ${vc} noch keine erzeugten APKs – später mit „status“ prüfen`);
    return null;
  }
  const fremd = ist.find(h => fp(h) !== fp(soll));
  if (fremd) throw new UsageError(`SIGNATUR FALSCH: Play liefert versionCode ${vc} mit ${fremd} aus, erwartet ${soll} (store/play/signatur-sha256.txt).\n`
    + 'Play-Version und GitHub-APK sind dann nicht gegenseitig aktualisierbar. Siehe store/play-api-einrichten.md Abschnitt 2.');
  log(`  Signatur: Play liefert versionCode ${vc} mit dem erwarteten Zertifikat aus ✔`);
  return true;
}

function describeTrack(t) {
  const rel = t?.releases || [];
  if (!rel.length) return ['    (leer)'];
  return rel.map(r => `    ${String(r.name || '-').padEnd(10)} versionCode ${(r.versionCodes || []).join(', ') || '-'}  ${r.status}${r.userFraction ? ` ${Math.round(r.userFraction * 100)} %` : ''}`);
}

// ---------- status ----------
export async function status(api, { root = ROOT, log = console.log } = {}) {
  const packageName = packageOf(root);
  const editId = (await api.edits.insert({ packageName })).data.id;
  try {
    const tracks = (await api.edits.tracks.list({ packageName, editId })).data.tracks || [];
    log(`Play: ${packageName}`);
    for (const t of tracks) { log(`  Track ${t.track}`); describeTrack(t).forEach(l => log(l)); }
    const bundles = (await api.edits.bundles.list({ packageName, editId })).data.bundles || [];
    log(`  Bundles in Play: ${bundles.map(b => b.versionCode).sort((a, b) => a - b).join(', ') || '-'}`);
    if (bundles.length) {
      try { await bestandPruefen(api, packageName, bundles, altSigniert(root), signaturSoll(root), log); }
      catch (e) { if (e instanceof UsageError) log('  ' + e.message.replace(/\n/g, '\n  ')); else throw e; }
    }
  } finally {
    await api.edits.delete({ packageName, editId });
  }
}

// ---------- upload / listing / images (Trockenlauf oder --commit) ----------
export async function upload(api, o, { root = ROOT, log = console.log } = {}) {
  const packageName = packageOf(root);
  const version = o.version || JSON.parse(fs.readFileSync(path.join(root, 'app', 'package.json'), 'utf8')).version;
  const release = o.cmd === 'upload' || o.cmd === undefined;   // nur „upload“ fasst Bundle und Track an
  const track = TRACKS[o.track];
  const commit = o.commit === true;
  const vcWanted = versionCode(version);
  log(`${commit ? 'EINREICHEN' : 'TROCKENLAUF (nichts wird eingereicht)'}: AgrarOpen ${version}${release ? ` → Track ${track}` : ` – nur ${o.listing ? 'Store-Texte' : ''}${o.listing && o.images ? ' und ' : ''}${o.images ? 'Bilder' : ''}`}`);

  // alles Lokale vorher prüfen – ein Fehler hier legt gar keine Bearbeitung an
  const notes = release && o.notes ? readNotes(path.join(root, 'store', 'play', 'versionshinweise', `${version}.txt`)) : null;
  const listings = o.listing ? Object.keys(LANGS).map(l => readListing(root, l)) : [];
  const aab = path.join(root, 'build', `AgrarOpen-${version}.aab`);
  if (release && o.bundle && !fs.existsSync(aab)) throw new UsageError(`App Bundle fehlt: build/AgrarOpen-${version}.aab (zuerst node tools/build-android.mjs)`);
  const soll = release ? signaturSoll(root) : null;
  const alt = release ? altSigniert(root) : [];

  const editId = (await api.edits.insert({ packageName })).data.id;
  // signatur: Ergebnis der Prüfungen; nachPruefen: vc, dessen Zertifikat erst nach dem Einreichen feststeht
  let committed = false, vc, signatur = null, nachPruefen = false;
  try {
    const P = { packageName, editId };
    if (release) {
      // App Bundle: liegt dasselbe schon in Play (gleiche SHA-256), wird es nur verwendet
      const bundles = (await api.edits.bundles.list(P)).data.bundles || [];
      // Signatur: liefert Play die bisherigen Bundles mit dem erwarteten Zertifikat aus? Sonst nichts einreichen.
      if (bundles.length) signatur = await bestandPruefen(api, packageName, bundles, alt, soll, log);
      else if (o.bundle) {
        log('  ACHTUNG: erstes Bundle dieser App – damit legt Play den App-Signaturschlüssel fest (store/play-api-einrichten.md Abschnitt 2).');
        if (commit && !o.erstesBundle) throw new UsageError('Erstes Bundle: zuerst Abschnitt 2 in store/play-api-einrichten.md erledigen und in der Console prüfen,\n'
          + `dass beim App-Signaturschlüssel ${soll} steht. Dann mit --erstes-bundle einreichen. Nichts eingereicht.`);
      }
      if (o.bundle) {
        const sum = sha256(aab);
        const same = bundles.find(b => b.sha256 === sum);
        if (same) { vc = same.versionCode; log(`  Bundle: schon in Play (versionCode ${vc}, gleiche SHA-256) – kein neuer Upload`); }
        else {
          if (bundles.some(b => b.versionCode === vcWanted)) throw new UsageError(`versionCode ${vcWanted} ist in Play schon mit einem ANDEREN Bundle belegt – Version erhöhen`);
          vc = (await api.edits.bundles.upload({ ...P, media: { mimeType: 'application/octet-stream', body: fs.createReadStream(aab) } })).data.versionCode;
          log(`  Bundle: hochgeladen → versionCode ${vc}`);
          // neues Bundle vor dem Einreichen prüfen: falscher Schlüssel → Fehler, Bearbeitung wird verworfen
          // (Play kennt ein Bundle meist erst nach dem Einreichen – dann wird es danach geprüft)
          const neuGeprueft = await signaturPruefen(api, packageName, vc, soll, log, { vorCommit: true });
          if (neuGeprueft === null) nachPruefen = true; else signatur = neuGeprueft;
        }
      } else {
        vc = vcWanted;
        if (!bundles.some(b => b.versionCode === vc)) throw new UsageError(`--no-bundle: versionCode ${vc} ist noch nicht in Play`);
        log(`  Bundle: vorhandenes versionCode ${vc}`);
      }
      if (vc !== vcWanted) throw new UsageError(`Bundle hat versionCode ${vc}, erwartet ${vcWanted} für ${version}`);
      if (alt.includes(vc)) throw new UsageError(`versionCode ${vc} ist alt-signiert (store/play/alt-signiert.txt), Play liefert ihn mit dem alten Schlüssel aus – Version erhöhen`);

      let cur = {};
      try { cur = (await api.edits.tracks.get({ ...P, track })).data; } catch { /* Track leer */ }
      log(`  Track ${track} jetzt:`); describeTrack(cur).forEach(l => log(l));
      const rel = { name: version, versionCodes: [String(vc)], status: o.draft ? 'draft' : o.rollout ? 'inProgress' : 'completed' };
      if (o.rollout) rel.userFraction = o.rollout / 100;
      if (notes) rel.releaseNotes = notes;
      else { const old = (cur.releases || []).find(r => r.releaseNotes); if (old) rel.releaseNotes = old.releaseNotes; }
      await api.edits.tracks.update({ ...P, track, requestBody: { track, releases: [rel] } });
      log(`  Track ${track} danach:`); describeTrack({ releases: [rel] }).forEach(l => log(l));
      if (notes) notes.forEach(n => log(`  Versionshinweise ${n.language}: ${chars(n.text)}/${LIMIT.notes}`));
    }

    for (const neu of listings) {
      let alt = {};
      try { alt = (await api.edits.listings.get({ ...P, language: neu.language })).data || {}; } catch { /* Sprache noch nicht angelegt */ }
      for (const k of ['title', 'shortDescription', 'fullDescription'])
        log(`  Store-Eintrag ${neu.language} ${k.padEnd(16)} ${(alt[k] || '').trim() === neu[k] ? 'gleich' : 'ÄNDERT SICH'}  (${chars(neu[k])}/${LIMIT[k]})`);
      await api.edits.listings.update({ ...P, language: neu.language, requestBody: neu });
    }

    if (o.images) for (const [l, language] of Object.entries(LANGS)) {
      for (const [imageType, files] of Object.entries(imageSets(root, l))) {
        if (!files.length) { log(`  Bilder ${language} ${imageType}: keine Dateien – unverändert`); continue; }
        const alt = ((await api.edits.images.list({ ...P, language, imageType })).data.images || []).map(i => i.sha256);
        const neu = files.map(sha256);
        if (alt.join() === neu.join()) { log(`  Bilder ${language} ${imageType}: gleich (${neu.length})`); continue; }
        log(`  Bilder ${language} ${imageType}: ÄNDERT SICH (alt ${alt.length}, neu ${neu.length})`);
        await api.edits.images.deleteall({ ...P, language, imageType });
        for (const f of files) await api.edits.images.upload({ ...P, language, imageType, media: { mimeType: 'image/png', body: fs.createReadStream(f) } });
      }
    }

    // Dürfen Änderungen nicht automatisch zur Prüfung (z. B. nach einer Ablehnung), lehnt Play edits.validate immer ab,
    // und validate kennt changesNotSentForReview nicht. Mit --no-review-yet prüft Play erst beim Commit (alles oder nichts).
    if (o.noReviewYet) log('  Google-Prüfung (edits.validate): übersprungen wegen --no-review-yet – Play prüft beim Einreichen');
    else { await api.edits.validate(P); log('  Google-Prüfung (edits.validate): ok'); }

    if (commit) {
      await api.edits.commit({ ...P, ...(o.noReviewYet ? { changesNotSentForReview: true } : {}) });
      committed = true;
      log(o.noReviewYet ? 'EINGEREICHT ohne Prüfung (changesNotSentForReview) – in der Console „Zur Überprüfung senden“.' : 'EINGEREICHT.');
      // neues Bundle vorher nicht prüfbar (oder bisher gar nichts geprüft): sofort nachsehen (Rückgängig geht nicht mehr, aber es fällt auf)
      if (release && (nachPruefen || signatur === null)) {
        try { signatur = await signaturPruefen(api, packageName, vc, soll, log); }
        catch (e) { if (!(e instanceof UsageError)) throw e; signatur = false; log('ACHTUNG – schon eingereicht, aber: ' + e.message); }
      }
    } else {
      log('Trockenlauf fertig: nichts eingereicht, Bearbeitung wird verworfen. Einreichen nur mit --commit.');
    }
  } finally {
    if (!committed) { try { await api.edits.delete({ packageName, editId }); } catch { /* schon verfallen */ } }
  }
  return { committed, signatur };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  try {
    const o = parseArgs(argv);
    const api = await realApi(keyPath(env));
    if (o.cmd === 'status') await status(api);
    else if ((await upload(api, o)).signatur === false) return 1;
    return 0;
  } catch (e) {
    console.error(e instanceof UsageError ? e.message : 'Fehler von Google Play: ' + clean(e));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main();
