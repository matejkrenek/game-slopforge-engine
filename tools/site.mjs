// Puts the page for players into a folder, for a server of plain files such as GitHub Pages: node tools/site.mjs <folder of the project> <new folder>
// It is the same page with the developer mode off (lib/dev.js). It also names all modules it needs, so that a browser asks for them together: otherwise it finds out about each only after it has read the one before. Libraries from a CDN are laid next to it (needs npm), so that the game starts whenever its own server answers
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { pageFiles } from './list.mjs';
import { libraries } from './offline.mjs';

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
const modules = modulesOf(page);
writeFileSync(join(to, 'index.html'), page.replace('<html', '<html data-dev="off"').replace('</head>', () => modules.map(m => `<link rel="modulepreload" href="${m}"${m.includes('://') ? ' crossorigin' : ''}>\n`).join('') + '</head>'));
libraries(to);
console.log(`${files.length} files in ${to}, ${modules.length} modules ahead`);

// Every module that begins to load with the page: from what index.html imports through all `import` and `export ... from` at the top of files. Those that are loaded later by import() are left out, except for the view of the players
function modulesOf(page) {
  const { imports = {} } = JSON.parse(page.match(/<script type="importmap">([^]*?)<\/script>/)?.[1] ?? '{}'), found = new Set(), own = new Set(files.map(f => f.as)), clean = url => url.replace(/^\.\//, '');
  function add(name, by) {
    const folder = Object.keys(imports).filter(k => k.endsWith('/') && name.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    const url = imports[name] ?? (folder ? imports[folder] + name.slice(folder.length) : name), as = url.includes('://') ? url : url.startsWith('.') ? join(imports[name] || folder ? '.' : dirname(by), url).split(sep).join('/') : null;
    if (!as || found.has(as) || !as.includes('://') && !own.has(as)) return;
    found.add(as);
    if (as.includes('://')) return;
    const text = readFileSync(join(from, as), 'utf8');
    for (const m of text.matchAll(/^\s*(?:import|export)\b[^'"`;()]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)) add(m[1] ?? m[2], as);
    // The view that players start in: start({ play: 'game' }) and { id: 'game', load: () => import('./game/view.js') }
    const play = text.match(/\bstart\(\{[^}]*\bplay:\s*'([\w-]+)'/)?.[1], view = play && text.match(new RegExp(`id: '${play}'[^}]*?import\\('([^']+)'\\)`))?.[1];
    if (view) add(view, as);
  }
  for (const m of page.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)|<script type="module" src="([^"]+)"/g)) add(m[1] ?? m[2], 'index.html');
  return [...found].map(clean);
}
