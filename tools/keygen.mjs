// Einmalig: Schlüsselpaar zum Signieren der Updates erzeugen.  node tools/keygen.mjs
// Der GEHEIME Schlüssel bleibt nur auf diesem PC (%APPDATA%\AgrarOpen-Signierung) – nie ins Repo, unbedingt sichern!
// Der öffentliche Schlüssel kommt in server/release-key.ts; der Hof-Server nimmt nur Updates an, die dazu passen.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const keyDir = path.join(process.env.APPDATA ?? path.join(process.env.HOME ?? '.', '.config'), 'AgrarOpen-Signierung');
export const keyFile = path.join(keyDir, 'release-key.pem');

if (import.meta.url.endsWith(path.basename(process.argv[1] ?? ''))) {
  if (fs.existsSync(keyFile)) { console.error(`Es gibt schon einen Schlüssel: ${keyFile}\nNicht überschreiben – sonst nimmt kein Hof-Server mehr Updates an.`); process.exit(1); }
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(keyDir, { recursive:true });
  fs.writeFileSync(keyFile, privateKey.export({ type:'pkcs8', format:'pem' }), { mode:0o600 });
  const pub = publicKey.export({ type:'spki', format:'der' }).toString('base64');
  fs.writeFileSync(path.join(keyDir, 'release-key.pub.txt'), pub + '\n');
  console.log(`Geheimer Schlüssel: ${keyFile}  (sichern, z. B. auf USB-Stick!)\nÖffentlicher Schlüssel für server/release-key.ts:\n${pub}`);
}
