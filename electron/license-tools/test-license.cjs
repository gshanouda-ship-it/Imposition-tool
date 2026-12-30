// Tests the license check with a throwaway key pair. Run: node electron/license-tools/test-license.cjs
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { verify, status, canonical, PRODUCT, TRIAL_DAYS } = require('../license.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lic-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const other = crypto.generateKeyPairSync('ed25519');
const otherPub = other.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

function make(data, key = privateKey) {
  return JSON.stringify({ data, sig: crypto.sign(null, Buffer.from(canonical(data)), key).toString('base64') });
}
const base = { product: PRODUCT, licensee: 'Test Shop', id: 'T-1', issued: '2026-12-25' };
const now = Date.parse('2026-12-25T12:00:00Z');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('a correct license passes', () => {
  const r = verify(make(base), { publicKey: pub, now });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.data.licensee, 'Test Shop');
});
ok('a changed licensee fails the signature', () => {
  const t = JSON.parse(make(base)); t.data.licensee = 'Someone Else';
  assert.strictEqual(verify(JSON.stringify(t), { publicKey: pub, now }).ok, false);
});
ok('a license signed with another key fails', () => {
  assert.strictEqual(verify(make(base, other.privateKey), { publicKey: pub, now }).ok, false);
});
ok('a license for another product fails', () => {
  const d = Object.assign({}, base, { product: 'something-else' });
  const r = verify(make(d), { publicKey: pub, now });
  assert.strictEqual(r.ok, false); assert.match(r.reason, /another product/);
});
ok('an expiry date in the past fails; the expiry day itself passes', () => {
  const d = Object.assign({}, base, { expires: '2026-12-01' });
  assert.strictEqual(verify(make(d), { publicKey: pub, now }).ok, false);
  const e = Object.assign({}, base, { expires: '2026-12-25' });
  assert.strictEqual(verify(make(e), { publicKey: pub, now: Date.parse('2026-12-25T20:00:00Z') }).ok, true);
});
ok('garbage text is rejected', () => {
  assert.strictEqual(verify('not json', { publicKey: pub, now }).ok, false);
  assert.strictEqual(verify('{"x":1}', { publicKey: pub, now }).ok, false);
});
ok('a build with no key checks nothing', () => {
  assert.strictEqual(verify(make(base), { publicKey: '', now }).ok, false);
  assert.strictEqual(status({ licenseFile: path.join(tmp, 'none'), trialFile: path.join(tmp, 't0.json'), publicKey: '' }).state, 'unenforced');
});
ok('trial: 30 days from first run, then expired', () => {
  const trial = path.join(tmp, 'trial1.json');
  const lic = path.join(tmp, 'nolic.json');
  const first = status({ licenseFile: lic, trialFile: trial, now, publicKey: pub });
  assert.strictEqual(first.state, 'trial'); assert.strictEqual(first.daysLeft, TRIAL_DAYS);
  const day29 = status({ licenseFile: lic, trialFile: trial, now: now + 29 * 86400000, publicKey: pub });
  assert.strictEqual(day29.state, 'trial'); assert.strictEqual(day29.daysLeft, 1);
  const day31 = status({ licenseFile: lic, trialFile: trial, now: now + 31 * 86400000, publicKey: pub });
  assert.strictEqual(day31.state, 'expired');
});
ok('a valid license file overrides an expired trial', () => {
  const trial = path.join(tmp, 'trial2.json');
  fs.writeFileSync(trial, JSON.stringify({ started: '2026-01-01T00:00:00Z' }));
  const lic = path.join(tmp, 'good.json');
  fs.writeFileSync(lic, make(base));
  const s = status({ licenseFile: lic, trialFile: trial, now, publicKey: pub });
  assert.strictEqual(s.state, 'licensed'); assert.strictEqual(s.licensee, 'Test Shop');
});
ok('a bad license file with an expired trial reports why', () => {
  const trial = path.join(tmp, 'trial3.json');
  fs.writeFileSync(trial, JSON.stringify({ started: '2026-01-01T00:00:00Z' }));
  const lic = path.join(tmp, 'bad.json');
  fs.writeFileSync(lic, make(base, other.privateKey));
  const s = status({ licenseFile: lic, trialFile: trial, now, publicKey: pub });
  assert.strictEqual(s.state, 'expired'); assert.match(s.reason, /signature/);
});

ok('a shop license works on any computer, with no machine check', () => {
  assert.strictEqual(verify(make(base), { publicKey: pub, now }).ok, true);
  assert.strictEqual(verify(make(Object.assign({}, base, { machine: 'AB12-CD34-EF56-7890' })), { publicKey: pub, now }).ok, true);
});

// end to end through the real tools, with a key folder of our own
const keys = path.join(tmp, 'keys');
const tools = path.join(__dirname);
execFileSync(process.execPath, [path.join(tools, 'keygen.mjs'), keys], { stdio: 'pipe' });
assert.throws(() => execFileSync(process.execPath, [path.join(tools, 'keygen.mjs'), keys], { stdio: 'pipe' }));
ok('keygen refuses to overwrite an existing key', () => {});
const priv = crypto.createPrivateKey(fs.readFileSync(path.join(keys, 'private.pem'), 'utf8'));
const pubB64 = crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' }).toString('base64');
execFileSync(process.execPath, [path.join(tools, 'issue.mjs'), '--name', 'Demo Print', '--id', 'D-9', '--expires', '2027-12-31', '--key', path.join(keys, 'private.pem'), '--out', tmp], { stdio: 'pipe' });
ok('a license issued by the tools verifies with the matching public key', () => {
  const text = fs.readFileSync(path.join(tmp, 'license-D-9.json'), 'utf8');
  const r = verify(text, { publicKey: pubB64, now });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.data.expires, '2027-12-31');
  assert.strictEqual(r.data.machine, undefined);
  assert.strictEqual(verify(text, { publicKey: otherPub, now }).ok, false);
});

console.log('\n' + n + ' checks passed');
