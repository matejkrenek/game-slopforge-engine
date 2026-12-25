// Joins the code of a page into a few small files, so that a browser asks for tens of files and not hundreds. Used by site.mjs, needs npm for esbuild
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';

const OUT = 'code';   // all joined files lie in this one folder, so ../ is always the page
const WORKER = /new URL\(\s*(['"])(\.[^'"]+\.js)\1\s*,\s*import\.meta\.url\s*\)/g;   // a module that runs on its own: a worker or a worklet
const LATER = /\bimport\(\s*(['"])([^'"]+)\1\s*\)/g;   // code that is loaded only when it is wanted
const PICTURES = ['woff2', 'woff', 'ttf', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'];

// site = folder with a finished page, whose libraries are already next to it. Returns { page: new text of index.html, ahead: files to load with the page, kept: modules left as they were, joined: modules that are inside }
// Code is split where the game loads it by import(), so what players do not open is not downloaded. Names carry a hash of the content: a browser never mixes files of two versions
export function joinCode(site, page) {
  const out = join(site, OUT);
  if (existsSync(out)) throw new Error(`The project has a folder ${OUT}, which the joined code needs`);
  const name = path => relative(site, path).split(sep).join('/'), scripts = readdirSync(site, { recursive: true }).filter(f => f.endsWith('.js')).map(f => join(site, f));
  const { imports = {} } = JSON.parse(page.match(/<script type="importmap">([^]*?)<\/script>/)?.[1] ?? '{}');
  const outside = Object.values(imports).find(url => url.includes('://'));
  if (outside) throw new Error(`${outside} is not next to the page`);
  const aliases = Object.entries(imports).map(([key, url]) => `--alias:${key.replace(/\/$/, '')}=${join(site, url).replace(/[\\/]$/, '')}`);
  function esbuild(entries, ...more) {
    const meta = join(site, 'meta.json');
    execFileSync('npx', ['--yes', 'esbuild@0.25.0', ...entries, '--bundle', '--charset=utf8', '--log-level=error', '--outdir=' + out, '--entry-names=[name]-[hash]', '--asset-names=[name]-[hash]', '--chunk-names=[name]-[hash]', '--metafile=' + meta, ...more], { cwd: site, stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' });
    const { inputs, outputs } = JSON.parse(readFileSync(meta, 'utf8'));
    rmSync(meta);
    return { inputs: Object.keys(inputs), outputs, of: entry => Object.keys(outputs).find(o => outputs[o].entryPoint === entry) };
  }

  // Code moves, but sounds, pictures and models stay, so every module says where it was
  const workers = new Map(), waiting = new Map();   // workers: path => its joined file
  for (const path of scripts) {
    const text = readFileSync(path, 'utf8');
    if (!text.includes('import.meta.url')) continue;
    const parts = [];
    let from = 0;
    const moved = s => s.replaceAll('import.meta.url', `new URL('../${name(path)}', import.meta.url).href`);
    for (const m of text.matchAll(WORKER)) {
      const file = join(dirname(path), m[2]);
      if (!existsSync(file)) continue;
      workers.set(file, '');
      parts.push(moved(text.slice(from, m.index)), { file });
      from = m.index + m[0].length;
    }
    parts.push(moved(text.slice(from)));
    writeFileSync(path, parts.map(p => p.file ? `new URL('worker:${name(p.file)}', import.meta.url)` : p).join(''));
    if (parts.length > 1) waiting.set(path, parts);
  }
  const joined = new Set();
  if (workers.size) {
    // Not minified: Windows Defender took a minified worklet full of sound maths for an obfuscated script and blocked it
    const made = esbuild([...workers.keys()].map(name), '--format=esm', ...aliases);
    for (const file of workers.keys()) {
      workers.set(file, made.of(name(file)));
      if (readFileSync(join(site, workers.get(file)), 'utf8').includes('worker:')) throw new Error(`${name(file)} runs on its own and starts another such module, which cannot be joined`);
    }
    made.inputs.forEach(f => joined.add(f));
  }
  for (const [path, parts] of waiting) writeFileSync(path, parts.map(p => p.file ? `new URL('./${posix.basename(workers.get(p.file))}', import.meta.url)` : p).join(''));

  // By the time it is wanted a newer version may be out and the file gone: the page knows what to do then (laterCode in site.mjs)
  for (const path of scripts) {
    const text = readFileSync(path, 'utf8'), asked = text.replace(LATER, all => `(globalThis.laterCode??(f=>f()))(()=>${all})`);
    if (asked !== text) writeFileSync(path, asked);
  }

  // What the page itself starts
  const START = /(import\(\s*|<script type="module" src=)(['"])(?:\.\/)?([^'":]+\.js)\2/g, entries = [...new Set([...page.matchAll(START)].map(m => posix.normalize(m[3])))];
  if (!entries.length) throw new Error('index.html starts no module of the project');
  const main = esbuild(entries, '--minify', '--format=esm', '--splitting', ...aliases);
  main.inputs.forEach(f => joined.add(f));
  page = page.replace(START, (all, before, quote, file) => `${before}${quote}./${main.of(posix.normalize(file))}${quote}`).replace(/<script type="importmap">[^]*?<\/script>\n?/, '');

  // Everything that loads at the start: the entries, the view of the players ({ id: 'game', load: () => import('./game/view.js') } of start({ play: 'game' })) and what they import
  const ahead = new Set(), add = o => { if (!o || ahead.has(o)) return; ahead.add(o); for (const i of main.outputs[o].imports) if (i.kind === 'import-statement') add(i.path); };
  for (const entry of entries) {
    add(main.of(entry));
    const text = readFileSync(join(site, entry), 'utf8'), play = text.match(/\bstart\(\{[^}]*\bplay:\s*'([\w-]+)'/)?.[1], view = play && text.match(new RegExp(`id: '${play}'[^}]*?import\\('([^']+)'\\)`))?.[1];
    if (view) add(main.of(posix.join(posix.dirname(entry), view)));
  }

  // Styles in the order of the page
  const LINK = /<link\b[^>]*rel="stylesheet"[^>]*href="(?!https?:)([^"]+)"[^>]*>\n?/g, styles = [...page.matchAll(LINK)].map(m => posix.normalize(m[1]));
  if (styles.length) {
    const all = join(site, 'page.css');
    if (existsSync(all)) throw new Error('page.css is a name for the joined styles');
    writeFileSync(all, styles.map(s => `@import "./${s}";\n`).join(''));
    const made = esbuild(['page.css'], '--minify', ...PICTURES.map(x => `--loader:.${x}=file`));
    made.inputs.forEach(f => joined.add(f));
    let first = true;
    page = page.replace(LINK, () => first ? (first = false, `<link rel="stylesheet" href="${made.of('page.css')}">\n`) : '');
  }

  // The originals are not needed any more. Modules of the game that nothing imports by name may be loaded by an address, so they stay
  const kept = [];
  for (const path of scripts) if (joined.has(name(path)) || /^(engine|vendor)\//.test(name(path))) rmSync(path); else kept.push(name(path));
  for (const f of joined) if (f.endsWith('.css') || /^vendor\/.*\.woff2$/.test(f)) rmSync(resolve(site, f), { force: true });   // fonts from the styles lie in code/ too
  return { page, ahead: [...ahead], kept, joined };
}
