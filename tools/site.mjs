// Puts the page for players into a folder, for a server of plain files such as GitHub Pages: node tools/site.mjs <folder of the project> <new folder>
// It is the same page with the developer mode off (lib/dev.js)
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pageFiles } from './list.mjs';

const [from, to] = process.argv.slice(2).map(p => resolve(p));
if (!from || !to) throw new Error('Usage: node tools/site.mjs <folder of the project> <new folder>');
if (existsSync(to)) throw new Error(to + ' already exists');
if (!existsSync(join(from, 'engine', 'engine.js')) && !existsSync(join(from, 'engine.js'))) throw new Error('The engine is missing, run: git submodule update --init');
const files = pageFiles(from), page = readFileSync(join(from, 'index.html'), 'utf8');
if (!page.includes('<html')) throw new Error('index.html has no <html> element');
for (const f of files) {
  const out = join(to, f.as);
  mkdirSync(dirname(out), { recursive: true });
  copyFileSync(f.path, out);
}
writeFileSync(join(to, 'index.html'), page.replace('<html', '<html data-dev="off"'));
console.log(`${files.length} files in ${to}`);
