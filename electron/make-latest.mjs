// Writes latest.yml, the index the installed app reads to find a new version.
// Usage: node make-latest.mjs <version> <installer.exe>
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
const [,, version, exe] = process.argv;
const data = fs.readFileSync(exe);
const sha512 = crypto.createHash('sha512').update(data).digest('base64');
const name = path.basename(exe);
const yml = `version: ${version}
files:
  - url: ${name}
    sha512: ${sha512}
    size: ${data.length}
path: ${name}
sha512: ${sha512}
releaseDate: '${new Date().toISOString()}'
`;
fs.writeFileSync('latest.yml', yml);
console.log(yml);
