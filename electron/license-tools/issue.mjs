// Makes one license file for a customer. Run on your own PC with your private key.
//   node issue.mjs --name "Shop name" --id 2027-001 --machine XXXX-XXXX-XXXX-XXXX [--expires 2027-12-31] [--key "C:\...\private.pem"] [--out folder]
// --machine is the Machine ID the customer copies from Help > Machine ID for activation. Leave it out for a license that works on any PC.
// Leave out --expires for a license that never ends. The customer gets the .json file and uses Help > Install license file.
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { canonical, PRODUCT } = require('../license.js');

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const name = arg('name');
const id = arg('id');
const expires = arg('expires');
const machine = arg('machine');
const keyFile = arg('key') || path.join(os.homedir(), 'imposition-license-keys', 'private.pem');
const outDir = arg('out') || process.cwd();

if (!name || !id) {
  console.error('Give --name "Shop name" and --id <your own reference, e.g. 2027-001>.');
  process.exit(1);
}
if (expires && isNaN(Date.parse(expires))) {
  console.error('--expires must be a date like 2027-12-31.');
  process.exit(1);
}
if (!fs.existsSync(keyFile)) {
  console.error('No private key at ' + keyFile + '. Run keygen.mjs first.');
  process.exit(1);
}

const data = { product: PRODUCT, licensee: name, id, issued: new Date().toISOString().slice(0, 10) };
if (expires) data.expires = expires;
if (machine) data.machine = machine.toUpperCase();
const privateKey = crypto.createPrivateKey(fs.readFileSync(keyFile, 'utf8'));
const sig = crypto.sign(null, Buffer.from(canonical(data)), privateKey).toString('base64');

fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'license-' + id.replace(/[^A-Za-z0-9_-]/g, '_') + '.json');
fs.writeFileSync(out, JSON.stringify({ data, sig }, null, 2) + '\n');
console.log('License written: ' + out);
