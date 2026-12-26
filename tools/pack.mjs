// Lists the files to publish like files.mjs, with the whole engine joined into one script and one stylesheet and pictures of models inside of them: node tools/pack.mjs <folder of the game>
// --code joins the modules of the game too, into the folder code: with fewer files fewer pictures have to go into models
// --parts sound/takes puts all files of that folder one after another into a few large ones, sampler.js cuts them out again. Only for sounds that the sampler loads
// --lean <folder> takes smaller copies of pictures from there, made by lean-pictures.py. They keep their names, a browser knows a picture by what is in it
// For games with more files than an artifact can hold (512). The code is only joined, names and comments of modules stay. What modules load by themselves is laid next to the script.
// A picture goes into its model when no other model and no code asks for it and there are too many files, and geometry of models gets smaller (3d/slim.js). Files in the project stay as they are
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, posix, relative, resolve } from 'node:path';
import { pageFiles } from './list.mjs';
import { modelFile } from './picture-file.mjs';
import { toSlim } from '../3d/slim.js';

const MOST = 504, { max } = Math;   // files of one artifact, some of the 512 stay free for a change that comes in more uploads
const args = process.argv.slice(2), root = resolve(args.find((a, i) => !a.startsWith('--') && !['--parts', '--lean'].includes(args[i - 1])) ?? '.'), engine = join(root, 'engine'), out = join(root, 'node_modules', '.engine');   // inside the project, publishing takes no files from the folder for temporary ones
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, '.gitignore'), '*\n');
const bundle = (...more) => execFileSync('npx', ['--yes', 'esbuild@0.25.0', '--bundle', '--charset=utf8', '--log-level=error', ...more], { stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' });
const joined = (file, ...more) => bundle(join(engine, file), '--outfile=' + join(out, file), ...more);
joined('engine.css');

let files = pageFiles(root);
const extra = new Map();
for (const f of files) {
  if (!f.as.startsWith('engine/') || !f.as.endsWith('.js')) continue;
  const code = readFileSync(f.path, 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const [, name] of code.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g)) {
    const from = join(dirname(f.path), name), as = basename(name);
    if (!name.startsWith('./') || name.slice(2) !== as || extra.has(as) && extra.get(as) !== from) throw new Error(`${f.as} loads ${name}, which cannot be laid next to the joined script`);
    extra.set(as, from);
  }
}
// Modules of the engine that the game imports by their own path, such as those its tests run in Node, go into the joined script too with --code, so there is one copy of them and of what they keep.
// Without it they stay files of their own with all they import
const own = new Set(), importsOf = f => [...readFileSync(f.path, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)].map(m => join(dirname(f.as), m[1]).replaceAll('\\', '/')), keep = name => { const f = files.find(x => x.as === name); if (!f || own.has(f)) return; own.add(f); importsOf(f).forEach(keep); };
const asked = [...new Set(files.filter(f => !f.as.startsWith('engine/') && f.as.endsWith('.js')).flatMap(importsOf).filter(name => name.startsWith('engine/') && name !== 'engine/engine.js'))].sort();
if (!args.includes('--code')) asked.forEach(keep);
for (const [, name] of readFileSync(join(root, 'index.html'), 'utf8').matchAll(/<script src="(?:\.\/)?(engine\/[^"]+)"/g)) keep(name);   // plain scripts of the page
for (const [as, from] of extra) copyFileSync(from, join(out, as));

const FORMAT = ['--format=esm', '--external:three', '--external:three/addons/*'], doors = new Map();   // module of the engine: a module for the game with the same exports, taken from the joined script
if (args.includes('--code') && asked.length) {
  const meta = join(out, 'asked.json'), entry = join(out, 'entry.js'), from = file => JSON.stringify(join(engine, file).replaceAll('\\', '/'));
  bundle(...asked.map(name => join(root, name)), ...FORMAT, '--outdir=' + join(out, 'asked'), '--outbase=' + root, '--metafile=' + meta);
  const exportsOf = new Map(Object.values(JSON.parse(readFileSync(meta, 'utf8')).outputs).map(o => [relative(root, resolve(o.entryPoint)).replaceAll('\\', '/'), o.exports]));
  const lines = asked.map((name, i) => {
    const names = exportsOf.get(name);
    doors.set(name, `export { ${names.map(x => `${x}$${i} as ${x}`).join(', ')} } from 'engine';\n`);
    return `export { ${names.map(x => `${x} as ${x}$${i}`).join(', ')} } from ${from(name.slice('engine/'.length))};`;
  });
  writeFileSync(entry, [`export * from ${from('engine.js')};`, ...lines].join('\n'));
  bundle(entry, '--outfile=' + join(out, 'engine.js'), ...FORMAT);
} else joined('engine.js', ...FORMAT);

// --- Code of the game
// Sounds, pictures and models stay where they were, so every module says where it was. The engine stays outside: both have to share one copy of it
function joinGame() {
  const src = join(out, 'src'), inGame = files.filter(f => f.as.endsWith('.js') && !f.as.startsWith('engine/')), page = files.find(f => f.as === 'index.html');
  const START = /(import\(\s*|<script type="module" src=)(['"])(?:\.\/)?([^'":]+\.js)\2/g, html = readFileSync(page.path, 'utf8'), entries = [...new Set([...html.matchAll(START)].map(m => m[3]))];
  if (!entries.length) throw new Error('index.html starts no module of the project');
  for (const { as, path } of inGame) {
    const text = readFileSync(path, 'utf8').replace(/((?:\bfrom|\bimport)\s*\(?\s*)(['"])(\.[^'"]+)\2/g, (all, before, quote, name) => { const to = posix.join(posix.dirname(as), name); return !to.startsWith('engine/') ? all : `${before}${quote}${doors.has(to) ? posix.relative(posix.dirname(as), '.doors/' + to).replace(/^(?!\.\.?\/)/, './') : '../' + to}${quote}`; });
    mkdirSync(dirname(join(src, as)), { recursive: true });
    writeFileSync(join(src, as), text.replaceAll('import.meta.url', `new URL('../${as}', import.meta.url).href`));
  }
  for (const [name, text] of doors) {
    mkdirSync(dirname(join(src, '.doors', name)), { recursive: true });
    writeFileSync(join(src, '.doors', name), text);
  }
  const meta = join(out, 'meta.json');
  bundle(...entries.map(e => join(src, e)), '--format=esm', '--splitting', '--outdir=' + join(out, 'code'), '--entry-names=[name]', '--chunk-names=[name]-[hash]', '--metafile=' + meta, '--external:engine', '--external:three', '--external:three/addons/*', '--external:../engine/*');
  const { inputs, outputs } = JSON.parse(readFileSync(meta, 'utf8')), inside = new Set(Object.keys(inputs).map(i => resolve(i))), left = inGame.filter(f => !inside.has(join(src, f.as)));
  for (const f of left) importsOf(f).filter(name => doors.has(name)).forEach(keep);
  for (const f of left) if (importsOf(f).some(name => inside.has(join(src, name)))) throw new Error(`${f.as} is loaded by its address and shares modules with the game, which would then run twice`);
  writeFileSync(join(out, 'index.html'), html.replace(START, (all, before, quote, file) => `${before}${quote}./code/${basename(file)}${quote}`));
  return [...files.filter(f => f !== page && (!inGame.includes(f) || left.includes(f))), { as: 'index.html', path: join(out, 'index.html') }, ...Object.keys(outputs).map(o => ({ as: 'code/' + basename(o), path: resolve(o) }))];
}
if (args.includes('--code')) files = joinGame();

// --- Small files in large ones
const PART = 2 ** 21;   // bytes, about: after a change only one of them is sent again
function joinParts(folder) {
  const page = files.find(f => f.as === 'index.html'), small = files.filter(f => f.as.startsWith(folder + '/')), type = extname(small[0].as), where = {}, large = [];
  if (small.some(f => extname(f.as) !== type)) throw new Error(`${folder} has files of more kinds`);
  for (const f of small) {
    const data = readFileSync(f.path);
    if (!large.length || large.at(-1).size > PART) large.push({ as: `${folder}/all-${large.length + 1}${type}`, size: 0, list: [] });
    const to = large.at(-1);
    where[f.as] = [to.as, to.size, to.size + data.length]; to.list.push(data); to.size += data.length;
  }
  mkdirSync(join(out, folder), { recursive: true });
  for (const { as, list } of large) writeFileSync(join(out, as), Buffer.concat(list));
  const html = readFileSync(page.path, 'utf8'), path = join(out, 'index.html');
  if (!html.includes('</head>')) throw new Error('index.html has no head for the list of parts');
  writeFileSync(path, html.replace('</head>', () => `<script type="application/json" id="parts">${JSON.stringify(where)}</script>\n</head>`));
  return [...files.filter(f => !small.includes(f) && f !== page), { as: 'index.html', path }, ...large.map(({ as }) => ({ as, path: join(out, as) }))];
}
if (args.includes('--parts')) files = joinParts(args[args.indexOf('--parts') + 1]);

// --- Pictures
const lean = args.includes('--lean') && resolve(args[args.indexOf('--lean') + 1]), leaner = new Map();
if (lean) for (const f of files) if (!f.as.startsWith('engine/') && f.as.endsWith('.webp')) {
  const copy = join(lean, createHash('sha1').update(readFileSync(f.path)).digest('hex'));
  if (existsSync(copy) && statSync(copy).size) leaner.set(f.path, copy);
}
const pictureAt = path => leaner.get(path) ?? path;

// --- Models
const TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }, models = files.filter(f => !f.as.startsWith('engine/') && f.as.endsWith('.gltf.json')).map(f => ({ ...f, gltf: JSON.parse(readFileSync(f.path, 'utf8')) }));
const users = new Map(), code = files.filter(f => /\.(js|css|html)$/.test(f.as)).map(f => readFileSync(f.path, 'utf8')).join('\n'), pictureOf = (f, { uri }) => uri && !uri.startsWith('data:') ? join(dirname(f.path), decodeURIComponent(uri)) : null;
for (const f of models) for (const path of new Set((f.gltf.images ?? []).map(i => pictureOf(f, i)))) if (path) users.set(path, (users.get(path) ?? 0) + 1);
// A picture inside comes only with the whole model, so only as many go in as the number of files needs, the smallest first. The rest stay beside their models
const able = files.filter(f => users.get(f.path) === 1 && TYPES[extname(f.path)] && !code.includes(basename(f.path))).map(f => ({ path: f.path, size: statSync(pictureAt(f.path)).size })).sort((a, b) => a.size - b.size || (a.path < b.path ? -1 : 1));
const over = files.filter(f => !f.as.startsWith('engine/') || own.has(f)).length + 2 + extra.size - MOST, inside = new Set(able.slice(0, max(0, over)).map(f => f.path)), packed = new Map();
// Every model becomes one picture file, a quarter smaller than the same in base64, and all code asks for it by that name
for (const f of models) {
  const { gltf } = f, uri = gltf.buffers?.length === 1 && gltf.buffers[0].uri, bin = uri && uri.startsWith('data:') ? Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64') : null, small = bin && toSlim(gltf, bin);
  const pictures = gltf.images?.map(i => { const path = pictureOf(f, i); return inside.has(path) ? { type: leaner.has(path) ? 'image/avif' : TYPES[extname(path)], data: readFileSync(pictureAt(path)) } : null; }), { bytes, ...slim } = small ?? {};
  f.as = f.as.replace(/json$/, 'png'); f.to = join(out, 'packed', f.as);
  mkdirSync(dirname(f.to), { recursive: true });
  writeFileSync(f.to, modelFile(small ? { ...gltf, slim } : gltf, small ? bytes : bin, pictures));
  packed.set(f.path, f);
}
const kept = new Set([...own].map(f => f.as)), renamed = path => { const text = readFileSync(path, 'utf8'); return text.includes('.gltf.json') && text.replaceAll('.gltf.json', '.gltf.png'); };
files = files.map(f => {
  const text = /\.(js|html)$/.test(f.as) && renamed(f.path), path = join(out, 'renamed', f.as);
  if (!text) return f;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return { ...f, path };
});
for (const name of ['engine.js', ...extra.keys()]) { const text = name.endsWith('.js') && renamed(join(out, name)); if (text) writeFileSync(join(out, name), text); }
console.log(JSON.stringify([...files.filter(f => !f.as.startsWith('engine/') || kept.has(f.as)).filter(f => !inside.has(f.path)).map(f => ({ as: packed.get(f.path)?.as ?? f.as, path: packed.get(f.path)?.to ?? pictureAt(f.path) })), ...['engine.js', 'engine.css', ...extra.keys()].map(name => ({ as: 'engine/' + name, path: join(out, name) }))], null, 1));
