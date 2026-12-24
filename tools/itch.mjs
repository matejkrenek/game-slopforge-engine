// Packs the page for players for itch.io: node tools/itch.mjs <folder of the project> <new file.zip>
// Needs npm and zip. It is the page of site.mjs with libraries next to it and the developer mode off for good. Pages of all authors share the storage of the browser there and the address changes with every upload, so saved games are kept under the name of the project: never change `name` in its package.json after a release
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { offline } from './offline.mjs';

const MB = 2 ** 20, MOST = { files: 1000, path: 240, file: 200 * MB, all: 500 * MB };   // what itch.io takes, https://itch.io/docs/creators/html5
const [from, to] = process.argv.slice(2).map(p => resolve(p));
if (!from || !to?.endsWith('.zip')) throw new Error('Usage: node tools/itch.mjs <folder of the project> <new file.zip>');
if (existsSync(to)) throw new Error(to + ' already exists');
// Without it (or with an engine that does not know it) players would get the editors
const project = join(from, 'project.js');
if (!existsSync(project) || !/\bstart\(\{[^}]*\bplay:/.test(readFileSync(project, 'utf8'))) throw new Error("The project does not say which view is the game: start({ play: 'game' }) in project.js");
const temp = mkdtempSync(join(tmpdir(), 'itch-')), site = join(temp, 'site'), page = join(site, 'index.html');
try {
  execFileSync(process.execPath, [fileURLToPath(new URL('site.mjs', import.meta.url)), from, site], { stdio: 'inherit' });
  offline(site);
  const { name } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
  writeFileSync(page, readFileSync(page, 'utf8').replace('<html', () => `<html data-home="${name}"`));
  const files = readdirSync(site, { recursive: true }).map(as => ({ as, stat: statSync(join(site, as)) })).filter(f => f.stat.isFile()), all = files.reduce((sum, f) => sum + f.stat.size, 0);
  if (files.length > MOST.files || all > MOST.all) throw new Error(`${files.length} files and ${Math.round(all / MB)} MB are more than itch.io takes`);
  for (const f of files) if (f.as.length > MOST.path || f.stat.size > MOST.file) throw new Error(f.as + ' is too large or its path too long for itch.io');
  execFileSync('zip', ['-q', '-r', '-X', '-D', to, '.'], { cwd: site });
  console.log(`${to}: ${files.length} files, ${Math.round(all / MB)} MB, packed ${Math.round(statSync(to).size / MB)} MB`);
} finally { rmSync(temp, { recursive: true, force: true }); }
