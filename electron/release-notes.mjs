// Reads the "What's new" list in web/src.html and prints JSON: { "7.16.1": "• Name: text", ... }.
// The release workflow uses it to fill in each GitHub release's notes, and the app shows them in the update pop-up.
import fs from 'fs';
const html = fs.readFileSync(process.argv[2] || '../web/src.html', 'utf8');
const groups = {};
const re = /<li><b>([^<]*?) \((\d+\.\d+\.\d+)\):<\/b>\s*([\s\S]*?)<\/li>/g;
let m;
while ((m = re.exec(html))) {
  const text = m[3].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  (groups[m[2]] ||= []).push(`• ${m[1]}${text ? ': ' + text : ''}`);
}
const out = {};
for (const [v, list] of Object.entries(groups)) out[v] = list.join('\n');
process.stdout.write(JSON.stringify(out));
