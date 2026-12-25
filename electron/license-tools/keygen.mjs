// Makes the signing key pair for licenses. Run once, on your own PC, and keep the private key secret.
//   node keygen.mjs                 (key goes to ~/imposition-license-keys)
//   node keygen.mjs "D:\my keys"    (or to a folder of your choice)
// The private key never goes into the repo or the program. The printed public key is pasted into electron/license.js.
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const dir = process.argv[2] || path.join(os.homedir(), 'imposition-license-keys');
fs.mkdirSync(dir, { recursive: true });
const priv = path.join(dir, 'private.pem');
if (fs.existsSync(priv)) {
  console.error('A key already exists at ' + priv + '. Keep it. Overwriting it would stop every license you have sold from checking.');
  process.exit(1);
}
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
fs.writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
console.log('Private key saved to: ' + priv + '  (back it up; keep it private)');
console.log('');
console.log('Public key. Paste this between the quotes of PUBLIC_KEY_B64 in electron/license.js:');
console.log(publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
