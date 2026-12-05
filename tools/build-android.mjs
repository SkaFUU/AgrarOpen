// Android-App (APK) bauen:  node tools/build-android.mjs   →  build/AgrarOpen-<version>.apk
// Braucht Java 21 und das Android SDK (%LOCALAPPDATA%\Android\Sdk, nur Kommandozeilen-Werkzeuge, kein Android Studio).
// Unterschrieben wird mit %APPDATA%\AgrarOpen-Signierung\android.jks – wird beim ersten Mal angelegt.
// Diesen Ordner sichern: Updates der App am Handy gehen nur mit demselben Schlüssel.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

step('App bauen und in das Android-Projekt kopieren');
sh('npm run build', app);
sh('npx cap sync android', app);

step(`APK ${version} bauen (Gradle, beim ersten Mal dauert es)`);
const [a, b, c] = version.split('.').map(Number);
const env = { ...process.env, JAVA_HOME:javaHome, ANDROID_HOME:sdk, AGRAROPEN_VERSION:version, AGRAROPEN_VERSION_CODE:String(a * 10000 + b * 100 + c),
  AGRAROPEN_KEYSTORE:jks, AGRAROPEN_KEYSTORE_PASS:pass };
sh(win ? '.\\gradlew.bat assembleRelease --console=plain -q' : './gradlew assembleRelease --console=plain -q', android, env);

const apk = path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const out = path.join(root, 'build', `AgrarOpen-${version}.apk`);
fs.mkdirSync(path.dirname(out), { recursive:true });
fs.copyFileSync(apk, out);
console.log(`  → ${path.relative(root, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
