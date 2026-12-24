// Lays the code of earlier versions of the game next to the new one, for players who had the page open when a new version came out: what their version loads only later (a map, a mode) is still there.
// node tools/keep.mjs <folder made by site.mjs> <folder that stays from one publishing to the next>
// Names of files in code/ carry a hash of the content, so files of more versions can lie in one folder. A file stays for DAYS after the last version that had it, less only when all would take more than MAX
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DAYS = 3, MAX = 150 * 2 ** 20;
const [site, store] = process.argv.slice(2).map(p => resolve(p));
if (!site || !store) throw new Error('Usage: node tools/keep.mjs <folder made by site.mjs> <folder that stays>');
const code = join(site, 'code'), list = join(store, 'list.json'), now = Date.now();
mkdirSync(store, { recursive: true });
const last = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {};   // file: when it was last a part of the newest version
const fresh = new Set(readdirSync(code).filter(f => /-[A-Z0-9]{8}\.\w+$/.test(f)));
for (const f of Object.keys(last)) if (!existsSync(join(store, f))) delete last[f]; else if (!fresh.has(f)) last[f] = Math.min(last[f], now);
for (const f of fresh) { copyFileSync(join(code, f), join(store, f)); last[f] = now; }
let size = 0, old = 0;
for (const f of Object.keys(last).sort((a, b) => fresh.has(b) - fresh.has(a) || last[b] - last[a])) {
  size += statSync(join(store, f)).size;
  if (fresh.has(f)) continue;
  if (now - last[f] > DAYS * 864e5 || size > MAX) { rmSync(join(store, f)); delete last[f]; continue; }
  copyFileSync(join(store, f), join(code, f));
  old++;
}
writeFileSync(list, JSON.stringify(last));
console.log(`${old} files of earlier versions kept next to ${fresh.size} of this one`);
