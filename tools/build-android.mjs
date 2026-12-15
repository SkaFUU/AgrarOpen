// Android-App bauen:  node tools/build-android.mjs   →  build/AgrarOpen-<version>.aab (Google Play) und build/AgrarOpen-<version>.apk (GitHub)
// Beide mit demselben Schlüssel und derselben versionCode; --nur-apk lässt das AAB weg.
// Braucht Java 21 und das Android SDK (%LOCALAPPDATA%\Android\Sdk, nur Kommandozeilen-Werkzeuge, kein Android Studio).
// Unterschrieben wird mit %APPDATA%\AgrarOpen-Signierung\android.jks – wird beim ersten Mal angelegt.
// Diesen Ordner sichern: Updates der App am Handy gehen nur mit demselben Schlüssel.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { root, version, step, run } from './bundle.mjs';

const app = path.join(root, 'app'), android = path.join(app, 'android');
const win = process.platform === 'win32';
const sh = (cmd, cwd, env) => win ? run(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', cmd], cwd, env) : run('sh', ['-c', cmd], cwd, env);

// Werkzeuge suchen
const javaHome = process.env.JAVA_HOME && fs.existsSync(process.env.JAVA_HOME) ? process.env.JAVA_HOME
  : (win ? fs.readdirSync('C:\\Program Files\\Java').filter(d => /^jdk-2\d/.test(d)).sort().map(d => 'C:\\Program Files\\Java\\' + d).pop() : undefined);
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), '.android'), 'Android', 'Sdk');
if (!javaHome) throw new Error('Java 21 fehlt (JAVA_HOME setzen).');
if (!fs.existsSync(path.join(sdk, 'platforms'))) throw new Error('Android SDK fehlt unter ' + sdk);
fs.writeFileSync(path.join(android, 'local.properties'), `sdk.dir=${sdk.replaceAll('\\', '\\\\').replace(':', '\\:')}\n`);

// Schlüssel zum Unterschreiben (nie ins Repo)
const keyDir = path.join(process.env.APPDATA ?? path.join(os.homedir(), '.config'), 'AgrarOpen-Signierung');
const jks = path.join(keyDir, 'android.jks'), passFile = path.join(keyDir, 'android-passwort.txt');
if (!fs.existsSync(jks)) {
  step('Neuer App-Schlüssel ' + jks + '  →  diesen Ordner sichern!');
  fs.mkdirSync(keyDir, { recursive:true });
  const pass = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(passFile, pass);
  run(path.join(javaHome, 'bin', win ? 'keytool.exe' : 'keytool'), ['-genkeypair', '-keystore', jks, '-storetype', 'PKCS12', '-alias', 'agraropen',
    '-keyalg', 'RSA', '-keysize', '4096', '-validity', '36500', '-dname', 'CN=AgrarOpen, O=AgrarOpen, C=AT', '-storepass', pass, '-keypass', pass]);
}
const pass = fs.readFileSync(passFile, 'utf8').trim();

const [a, b, c] = version.split('.').map(Number);
const env = { ...process.env, JAVA_HOME:javaHome, ANDROID_HOME:sdk, AGRAROPEN_VERSION:version, AGRAROPEN_VERSION_CODE:String(a * 10000 + b * 100 + c),
  AGRAROPEN_KEYSTORE:jks, AGRAROPEN_KEYSTORE_PASS:pass };
const gradle = task => sh(win ? `.\\gradlew.bat ${task} --console=plain -q` : `./gradlew ${task} --console=plain -q`, android, env);
const outDir = path.join(root, 'build');
fs.mkdirSync(outDir, { recursive:true });
const copy = (from, name) => {
  const out = path.join(outDir, name);
  fs.copyFileSync(from, out);
  console.log(`  → ${path.relative(root, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
  return out;
};
// Prüfung: die Play-Variante darf keinen APK-Download-Link enthalten, die GitHub-APK braucht ihn
const LINK = 'releases/download';
const prüfen = (file, prefix, soll) => {
  const n = zipTexte(file, prefix).filter(t => t.includes(LINK)).length;
  if (soll ? n === 0 : n > 0) throw new Error(`${path.basename(file)}: „${LINK}“ ${soll ? 'fehlt' : `${n}× enthalten`}`);
};

// 1) Google Play (AAB): Updates nur über Play, kein APK-Selbst-Update (AGRAROPEN_PLAY=1, siehe app/src/lib/native.ts)
if (!process.argv.includes('--nur-apk')) {
  step('App für Google Play bauen (ohne APK-Selbst-Update)');
  sh('npm run build', app, { ...process.env, AGRAROPEN_PLAY:'1' });
  sh('npx cap sync android', app);
  step(`AAB ${version} bauen (Gradle)`);
  gradle('bundleRelease');
  const aab = copy(path.join(android, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab'), `AgrarOpen-${version}.aab`);
  prüfen(aab, 'base/assets/public/', false);
}

// 2) GitHub (APK) mit Update-Hinweis
step('App bauen und in das Android-Projekt kopieren');
sh('npm run build', app, { ...process.env, AGRAROPEN_PLAY:'' });
sh('npx cap sync android', app);
step(`APK ${version} bauen (Gradle, beim ersten Mal dauert es)`);
gradle('assembleRelease');
const apk = copy(path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), `AgrarOpen-${version}.apk`);
prüfen(apk, 'assets/public/', true);

/** Texte (js/html) aus einem ZIP (APK/AAB) unter prefix */
function zipTexte(file, prefix) {
  const z = fs.readFileSync(file);
  let e = z.length - 22;
  while (e >= 0 && z.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error(file + ': kein ZIP');
  const texte = [];
  for (let p = z.readUInt32LE(e + 16), n = z.readUInt16LE(e + 10); n > 0; n--) {
    const meth = z.readUInt16LE(p + 10), size = z.readUInt32LE(p + 20), nl = z.readUInt16LE(p + 28), xl = z.readUInt16LE(p + 30), cl = z.readUInt16LE(p + 32);
    const name = z.toString('utf8', p + 46, p + 46 + nl), loc = z.readUInt32LE(p + 42);
    p += 46 + nl + xl + cl;
    if (!name.startsWith(prefix) || !/\.(js|html)$/.test(name)) continue;
    const start = loc + 30 + z.readUInt16LE(loc + 26) + z.readUInt16LE(loc + 28), raw = z.subarray(start, start + size);
    texte.push((meth === 8 ? zlib.inflateRawSync(raw) : raw).toString('utf8'));
  }
  if (!texte.length) throw new Error(`${path.basename(file)}: keine App-Dateien unter ${prefix}`);
  return texte;
}
