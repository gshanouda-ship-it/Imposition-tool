// Offline license check (8.1.8).
// A license file is JSON: { "data": { product, licensee, id, issued, expires? }, "sig": "<base64 Ed25519 signature of the data>" }.
// The program holds only the PUBLIC key below. Only the seller's private key can make a license that passes.
// Nothing here talks to the internet.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// Set by electron/license-tools/keygen.mjs. Empty means licensing is off in this build.
const PUBLIC_KEY_B64 = '';
const PRODUCT = 'imposition-tool';
const TRIAL_DAYS = 30;
const DAY = 86400000;

// the same text is produced on every machine, so a signature made on one PC checks on another
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

// The Machine ID identifies this computer. It is a hash of the Windows MachineGuid, so the GUID itself is never shown.
// If the registry cannot be read, a random ID is kept in the fallback file.
function parseGuid(text) {
  const m = /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{36})/.exec(String(text || ''));
  return m ? m[1] : '';
}
function formatId(hex) { return hex.slice(0, 16).toUpperCase().match(/.{4}/g).join('-'); }
function normId(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function machineId(fallbackFile) {
  let guid = '';
  try {
    guid = parseGuid(execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true, timeout: 5000 }));
  } catch (e) { guid = ''; }
  if (!guid && fallbackFile) {
    try { guid = fs.readFileSync(fallbackFile, 'utf8').trim(); } catch (e) { guid = ''; }
    if (!guid) {
      guid = crypto.randomUUID();
      try { fs.mkdirSync(path.dirname(fallbackFile), { recursive: true }); fs.writeFileSync(fallbackFile, guid); } catch (e) {}
    }
  }
  if (!guid) guid = os.hostname();
  return formatId(crypto.createHash('sha256').update('imposition-machine:' + guid).digest('hex'));
}

function verify(text, opts = {}) {
  const pub = opts.publicKey !== undefined ? opts.publicKey : PUBLIC_KEY_B64;
  const now = opts.now !== undefined ? opts.now : Date.now();
  if (!pub) return { ok: false, reason: 'This build has no license key.' };
  let obj;
  try { obj = JSON.parse(text); } catch (e) { return { ok: false, reason: 'The file is not a license file.' }; }
  if (!obj || typeof obj !== 'object' || !obj.data || typeof obj.data !== 'object' || typeof obj.sig !== 'string') {
    return { ok: false, reason: 'The file is not a license file.' };
  }
  let good = false;
  try {
    const key = crypto.createPublicKey({ key: Buffer.from(pub, 'base64'), format: 'der', type: 'spki' });
    good = crypto.verify(null, Buffer.from(canonical(obj.data)), key, Buffer.from(obj.sig, 'base64'));
  } catch (e) { good = false; }
  if (!good) return { ok: false, reason: 'The signature does not match. The file was changed, or it was made for another program.' };
  const d = obj.data;
  if (d.product !== PRODUCT) return { ok: false, reason: 'This license is for another product.' };
  if (d.machine && normId(d.machine) !== normId(opts.machineId)) {
    return { ok: false, reason: 'This license is for another computer. Send this computer\'s Machine ID to get a license for it.' };
  }
  if (d.expires) {
    // valid through the expiry date, inclusive
    const end = Date.parse(d.expires) + DAY;
    if (!(now < end)) return { ok: false, reason: 'This license expired on ' + d.expires + '.' };
  }
  return { ok: true, data: d };
}

// state: 'unenforced' (no key in this build), 'licensed', 'trial' (daysLeft), or 'expired' (reason)
function status({ licenseFile, trialFile, now = Date.now(), publicKey, machineId } = {}) {
  const pub = publicKey !== undefined ? publicKey : PUBLIC_KEY_B64;
  if (!pub) return { state: 'unenforced' };
  let licenseReason = '';
  if (licenseFile && fs.existsSync(licenseFile)) {
    let text = '';
    try { text = fs.readFileSync(licenseFile, 'utf8'); } catch (e) { text = ''; }
    const v = verify(text, { now, publicKey: pub, machineId });
    if (v.ok) return { state: 'licensed', licensee: v.data.licensee, expires: v.data.expires || null };
    licenseReason = v.reason;
  }
  let started = null;
  try { started = JSON.parse(fs.readFileSync(trialFile, 'utf8')).started || null; } catch (e) { started = null; }
  if (!started || isNaN(Date.parse(started))) {
    started = new Date(now).toISOString();
    try { fs.mkdirSync(path.dirname(trialFile), { recursive: true }); fs.writeFileSync(trialFile, JSON.stringify({ started })); } catch (e) {}
  }
  const daysLeft = TRIAL_DAYS - Math.floor((now - Date.parse(started)) / DAY);
  if (daysLeft > 0) return { state: 'trial', daysLeft };
  return { state: 'expired', reason: licenseReason || 'The ' + TRIAL_DAYS + '-day trial has ended.' };
}

module.exports = { verify, status, canonical, machineId, parseGuid, formatId, PRODUCT, TRIAL_DAYS };
