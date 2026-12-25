// Lists the files to publish like files.mjs, with the whole engine joined into one script and one stylesheet and pictures of models inside of them: node tools/pack.mjs <folder of the game>
// For games with more files than an artifact can hold (512). The code is only joined, names and comments of modules stay. What modules load by themselves is laid next to the script.
// A picture goes into its model when no other model and no code asks for it, and geometry of models gets smaller (3d/slim.js). Files in the project stay as they are
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pageFiles } from './list.mjs';
import { slim } from './slim-model.mjs';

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

// --- Models
const TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }, models = files.filter(f => !f.as.startsWith('engine/') && f.as.endsWith('.gltf.json')).map(f => ({ ...f, gltf: JSON.parse(readFileSync(f.path, 'utf8')) }));
const users = new Map(), code = files.filter(f => /\.(js|css|html)$/.test(f.as)).map(f => readFileSync(f.path, 'utf8')).join('\n'), pictureOf = (f, { uri }) => uri && !uri.startsWith('data:') ? join(dirname(f.path), decodeURIComponent(uri)) : null;
for (const f of models) for (const path of new Set((f.gltf.images ?? []).map(i => pictureOf(f, i)))) if (path) users.set(path, (users.get(path) ?? 0) + 1);
const inside = new Set(files.filter(f => users.get(f.path) === 1 && TYPES[extname(f.path)] && !code.includes(basename(f.path))).map(f => f.path)), packed = new Map();
for (const f of models) {
  const { gltf } = f, images = gltf.images?.map(i => { const path = pictureOf(f, i); return inside.has(path) ? { ...i, uri: `data:${TYPES[extname(path)]};base64,${readFileSync(path).toString('base64')}` } : i; });
  const path = join(out, 'packed', f.as), smaller = slim(gltf, { deflate: true }) ?? gltf;
  if (smaller === gltf && !images?.some((i, n) => i !== gltf.images[n])) continue;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(images ? { ...smaller, images } : smaller));
  packed.set(f.path, path);
}
console.log(JSON.stringify([...files.filter(f => !f.as.startsWith('engine/') || own.has(f)).filter(f => !inside.has(f.path)).map(f => ({ as: f.as, path: packed.get(f.path) ?? f.path })), ...['engine.js', 'engine.css', ...extra.keys()].map(name => ({ as: 'engine/' + name, path: join(out, name) }))], null, 1));
