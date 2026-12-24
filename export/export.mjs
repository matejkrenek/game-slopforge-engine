// Exports a game: node engine/export/export.mjs <folder of the game> <format> [more formats | all] [--option=value]
// Without a format it lists them and says what the game lacks for each. Every file in formats/ is one format, what it looks like is described in README.md, Export
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { settingsOf } from './settings.mjs';
import { createTools } from './tools.mjs';

const MB = 2 ** 20, FORMATS = fileURLToPath(new URL('formats/', import.meta.url));
const words = process.argv.slice(2), [folder, ...asked] = words.filter(w => !w.startsWith('--'));
const options = Object.fromEntries(words.filter(w => w.startsWith('--')).map(w => { const [, key, value] = w.match(/^--([^=]+)(?:=(.*))?$/s) ?? []; if (!key) throw new Error('Not an option: ' + w); return [key, value ?? true]; }));
if (!folder) stop('Usage: node engine/export/export.mjs <folder of the game> [format …] [--option=value]');

const root = resolve(folder), formats = new Map();
for (const f of readdirSync(FORMATS).filter(f => f.endsWith('.mjs')).sort()) formats.set(f.slice(0, -4), (await import(pathToFileURL(join(FORMATS, f)))).default);
const wrong = asked.filter(id => id !== 'all' && !formats.has(id));
if (wrong.length) stop(`There is no format ${wrong.join(', ')}, only ${[...formats.keys()].join(', ')}`);
const known = new Set([...formats.values()].flatMap(f => Object.keys(f.options ?? {}))), odd = Object.keys(options).filter(k => !known.has(k));
if (odd.length) stop(`There is no option --${odd.join(', --')}`);

let game;
try { game = settingsOf(root); } catch (e) { stop(e.message); }
const lacks = id => formats.get(id).lacks?.({ root, game, options }) || '';
if (!asked.length) {
  console.log(`${game.name} ${game.version}\n`);
  for (const [id, f] of formats) {
    console.log(`${id.padEnd(10)}${f.about}`);
    for (const [key, text] of Object.entries(f.options ?? {})) console.log(`${' '.repeat(12)}--${key}  ${text}`);
    if (lacks(id)) console.log(`${' '.repeat(12)}Not ready: ${lacks(id)}`);
  }
  process.exit();
}

// What is asked for by name has to be made, `all` leaves out what is not ready
const chosen = asked.includes('all') ? [...formats.keys()].filter(id => asked.includes(id) || !lacks(id) || console.log(`${id} left out: ${lacks(id)}`)) : [...new Set(asked)];
for (const id of chosen) if (lacks(id)) stop(`${id}: ${lacks(id)}`);

const dist = join(root, 'dist'), tools = createTools({ root, game }), failed = [];
mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, '.gitignore'), '*\n');
try {
  for (const id of chosen) {
    const out = join(dist, id);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out);
    console.log(`\n--- ${id} ---`);
    try {
      await formats.get(id).make({ root, game, options, out, file: end => join(out, `${game.program}-${game.version}-${end}`), ...tools });
      const made = readdirSync(out);
      if (!made.length) throw new Error('Nothing was made');
      for (const name of made) console.log(`${relative(process.cwd(), join(out, name)) || name}  ${(sizeOf(join(out, name)) / MB).toFixed(1)} MB`);
    } catch (e) {
      // One format that fails does not take the others with it, and leaves nothing half made
      console.error(e);
      rmSync(out, { recursive: true, force: true });
      failed.push(id);
    }
  }
} finally { tools.clean(); }
if (failed.length) stop('Failed: ' + failed.join(', '));

function sizeOf(path) {
  const stat = statSync(path);
  return stat.isDirectory() ? readdirSync(path, { withFileTypes: true }).reduce((sum, e) => sum + (e.isSymbolicLink() ? 0 : sizeOf(join(path, e.name))), 0) : stat.size;
}
function stop(text) { console.error(text); process.exit(1); }
