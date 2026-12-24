// Lists the files to publish like files.mjs, with the whole engine joined into one script and one stylesheet: node tools/pack.mjs <folder of the game>
// For games with more files than an artifact can hold (512). The code is only joined, names and comments of modules stay. What modules load by themselves is laid next to the script
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pageFiles } from './list.mjs';

const root = resolve(process.argv[2] ?? '.'), engine = join(root, 'engine'), out = join(root, 'node_modules', '.engine');   // inside the project, publishing takes no files from the folder for temporary ones
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, '.gitignore'), '*\n');
const joined = (file, ...more) => execFileSync('npx', ['--yes', 'esbuild@0.25.0', join(engine, file), '--bundle', '--charset=utf8', '--log-level=error', '--outfile=' + join(out, file), ...more], { stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' });
joined('engine.js', '--format=esm', '--external:three', '--external:three/addons/*');
joined('engine.css');

const files = pageFiles(root), extra = new Map();
for (const f of files) {
  if (!f.as.startsWith('engine/') || !f.as.endsWith('.js')) continue;
  const code = readFileSync(f.path, 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const [, name] of code.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g)) {
    const from = join(dirname(f.path), name), as = basename(name);
    if (!name.startsWith('./') || name.slice(2) !== as || extra.has(as) && extra.get(as) !== from) throw new Error(`${f.as} loads ${name}, which cannot be laid next to the joined script`);
    extra.set(as, from);
  }
}
// Modules of the engine that the game imports by their own path, such as those its tests run in Node, stay files of their own with all they import
const own = new Set(), importsOf = f => [...readFileSync(f.path, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)].map(m => join(dirname(f.as), m[1]).replaceAll('\\', '/')), keep = name => { const f = files.find(x => x.as === name); if (!f || own.has(f)) return; own.add(f); importsOf(f).forEach(keep); };
for (const f of files) if (!f.as.startsWith('engine/') && f.as.endsWith('.js')) importsOf(f).filter(name => name.startsWith('engine/') && name !== 'engine/engine.js').forEach(keep);
for (const [, name] of readFileSync(join(root, 'index.html'), 'utf8').matchAll(/<script src="(?:\.\/)?(engine\/[^"]+)"/g)) keep(name);   // plain scripts of the page
for (const [as, from] of extra) copyFileSync(from, join(out, as));
console.log(JSON.stringify([...files.filter(f => !f.as.startsWith('engine/') || own.has(f)), ...['engine.js', 'engine.css', ...extra.keys()].map(name => ({ as: 'engine/' + name, path: join(out, name) }))], null, 1));
