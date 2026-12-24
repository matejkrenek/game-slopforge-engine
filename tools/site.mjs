// Puts the page for players into a folder, for a server of plain files such as GitHub Pages: node tools/site.mjs <folder of the project> <new folder>
// Players get only the game: every x.players.js of the engine and the game takes the place of its x.js, which turns off the developer mode for good and leaves the editors out, and of the views in project.js only the game itself stays. Its code is joined into a few small files (tools/join.mjs), libraries from a CDN and fonts from Google are inside (all of it needs npm), so that the game starts whenever its own server answers
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { joinCode } from './join.mjs';
import { pageFiles } from './list.mjs';
import { fonts, libraries } from './offline.mjs';
import { slim } from './slim-model.mjs';
import { settingsOf } from '../export/settings.mjs';

const BAR = /<script src="(?:\.\/)?engine\/lib\/loading-bar\.js"><\/script>/;
const [from, to] = process.argv.slice(2).map(p => resolve(p));
if (!from || !to) throw new Error('Usage: node tools/site.mjs <folder of the project> <new folder>');
if (existsSync(to)) throw new Error(to + ' already exists');
const game = settingsOf(from), files = pageFiles(from);
for (const f of files) {
  const out = join(to, f.as);
  mkdirSync(dirname(out), { recursive: true });
  const model = f.path.endsWith('.gltf.json') && slim(JSON.parse(readFileSync(f.path, 'utf8')));
  const forPlayers = f.path.replace(/\.js$/, '.players.js');
  if (model) writeFileSync(out, JSON.stringify(model)); else copyFileSync(f.path !== forPlayers && existsSync(forPlayers) ? forPlayers : f.path, out);
}
const editors = [...editorsOfEngine(), ...onlyGame()];
libraries(to);
fonts(to);
const made = joinCode(to, readFileSync(join(to, 'index.html'), 'utf8'));
writeFileSync(join(to, 'index.html'), withLoading(aboutGame(made.page)).replace('</head>', () => made.ahead.map(m => `<link rel="modulepreload" href="${m}">\n`).join('') + '</head>'));
const inside = editors.filter(f => made.joined.has(f));
if (inside.length) throw new Error(`The game itself imports an editor, players would get it: ${inside.join(', ')}`);
const gone = left(made.kept);
made.kept = made.kept.filter(f => !gone.has(f));
if (made.kept.length) console.log(`Not imported by anything, left as they are: ${made.kept.join(', ')}`);
const all = readdirSync(to, { recursive: true }).map(f => statSync(join(to, f))).filter(s => s.isFile());
console.log(`${all.length} files in ${to}, ${(all.reduce((sum, s) => sum + s.size, 0) / 2 ** 20).toFixed(1)} MB, ${made.ahead.length} of code at the start`);

// Modules of the views that players do not get
function editorsOfEngine() {
  return [...readFileSync(new URL('../lib/editors.js', import.meta.url), 'utf8').matchAll(/\bimport\('([^']+)'\)/g)].map(m => posix.join('engine/lib', m[1]));
}
// Takes all views but the game out of project.js. Each has to be on a line of its own, otherwise they cannot be told apart
function onlyGame() {
  const path = join(to, 'project.js'), text = readFileSync(path, 'utf8'), play = text.match(/\bstart\(\{[^}]*\bplay:\s*['"]([\w-]+)/)[1], out = [];
  const rest = text.replace(/^[ \t]*\{ id: '([\w-]+)',.*\bload: \(\) => import\('([^']+)'\).*\n/gm, (line, id, file) => { if (id === play) return line; out.push(posix.normalize(file)); return ''; });
  const loads = [...rest.matchAll(/\bload\b.*\bimport\(/g)].length;
  if (loads !== 1) throw new Error(`project.js: write every view on a line of its own as { id: 'name', … load: () => import('./file.js')… }, so that players get only the view ${play}`);
  writeFileSync(path, rest);
  return out;
}
// The views that were taken out and what only they import. Nothing of the game asks for them, so they are not left lying next to it either
function left(kept) {
  const gone = new Set(), take = f => {
    if (gone.has(f) || !kept.includes(f)) return;
    gone.add(f);
    for (const [, next] of readFileSync(join(to, f), 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) take(posix.join(posix.dirname(f), next));
  };
  editors.forEach(take);
  gone.forEach(f => rmSync(join(to, f)));
  return gone;
}

// What the browser, search and links on social networks say about the game, from its export/export.json. A picture in a link needs the whole address, so it is there only with `url`
function aboutGame(page) {
  copyFileSync(game.icon, join(to, 'code', 'icon.png'));
  const meta = (key, name, value) => value ? `<meta ${key}="${name}" content="${escaped(value)}">\n` : '', at = game.url && game.url.replace(/\/?$/, '/');
  const head = '<link rel="icon" type="image/png" href="./code/icon.png">\n' + meta('name', 'theme-color', game.background) + meta('name', 'description', game.description) + meta('property', 'og:type', 'website') + meta('property', 'og:title', game.name) + meta('property', 'og:description', game.description) + meta('property', 'og:url', at) + meta('property', 'og:image', at && at + 'code/icon.png');
  return page.replace(/<meta name="claude:search"[^>]*>\n?/, '').replace('</head>', () => head + '</head>');
}
function escaped(text) { return text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`); }

// Until the first view is open (lib/loading.js) the page shows its own element #loading, or the name of the game when it has none. When its code does not come, the page loads again, twice at most: a browser remembers a module that failed, so asking for it again is not enough. Only then does the game learn about it
function withLoading(page) {
  const [r, g, b] = game.background.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)?.slice(1).map(x => parseInt(x, 16)) ?? [0, 0, 0], ink = r * 0.3 + g * 0.59 + b * 0.11 > 140 ? '#15181c' : '#e6e9ee';
  const style = `html{background:${game.background}}#loading{position:fixed;inset:0;z-index:9;display:grid;place-content:center;justify-items:center;gap:20px;padding:16px;text-align:center;background:${game.background};color:${ink};font:600 22px system-ui,sans-serif}#loading i{width:160px;height:3px;overflow:hidden;background:#8886}#loading i::after{content:"";display:block;width:40%;height:100%;background:currentColor;animation:loading 1.2s ease-in-out infinite alternate}@keyframes loading{to{transform:translateX(150%)}}`;
  const script = `const startGame = file => import(file).then(m => { try { sessionStorage.removeItem('loading'); } catch {} return m; }, e => {
  let tried = 2;
  try { tried = Number(sessionStorage.getItem('loading')) || 0; sessionStorage.setItem('loading', tried + 1); } catch {}
  if (tried < 2) return new Promise(() => setTimeout(() => location.reload(), 1500 * (tried + 1)));
  try { sessionStorage.removeItem('loading'); } catch {}   // the player may try again
  document.querySelector('#loading[data-plain]')?.remove();
  throw e;
});
// Code that is loaded later (every import() of the game, tools/join.mjs). When it does not come because a newer version is out, the page loads again and is the new one. Once for a version, so that it never goes round
window.laterCode = load => load().catch(async e => {
  const mine = ${JSON.stringify(made.ahead[0])}, page = await fetch(location.href, { cache: 'no-store' }).then(r => r.ok ? r.text() : '', () => '');
  let again = !page.includes('laterCode') || page.includes(mine);
  try { again ||= sessionStorage.getItem('left') === mine; if (!again) sessionStorage.setItem('left', mine); } catch { again = true; }
  if (again) throw e;
  location.reload();
  return new Promise(() => {});
});`;
  const own = /<[^>]*\bid="loading"/.test(page), size = made.ahead.reduce((sum, f) => sum + statSync(join(to, f)).size, 0);
  if (own) page = page.replace(/\bid="loading"/, all => `${all} data-code="${size}"`).replace(BAR, () => `<script>\n${readFileSync(new URL('../lib/loading-bar.js', import.meta.url), 'utf8')}</script>`);
  else page = page.replace('</head>', () => `<style>${style}</style>\n</head>`).replace(/<body[^>]*>/, all => `${all}\n<div id="loading" role="status" data-plain>${escaped(game.name)}<i></i></div>`);
  return page.replace('</head>', () => `<script>\n${script}\n</script>\n</head>`).replace(/\bimport\((?=\s*['"]\.\/code\/)/g, 'startGame(');
}
