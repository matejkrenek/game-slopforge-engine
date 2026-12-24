// Puts the page for players into a folder, for a server of plain files such as GitHub Pages: node tools/site.mjs <folder of the project> <new folder>
// It is the same page with the developer mode off (lib/dev.js). Its code is joined into a few small files (tools/join.mjs), libraries from a CDN and fonts from Google are inside (all of it needs npm), so that the game starts whenever its own server answers
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { joinCode } from './join.mjs';
import { pageFiles } from './list.mjs';
import { fonts, libraries } from './offline.mjs';
import { toSlim } from '../3d/slim.js';
import { settingsOf } from '../export/settings.mjs';

const BAR = /<script src="(?:\.\/)?engine\/lib\/loading-bar\.js"><\/script>/;
const [from, to] = process.argv.slice(2).map(p => resolve(p));
if (!from || !to) throw new Error('Usage: node tools/site.mjs <folder of the project> <new folder>');
if (existsSync(to)) throw new Error(to + ' already exists');
const game = settingsOf(from), files = pageFiles(from), page = readFileSync(join(from, 'index.html'), 'utf8');
if (!page.includes('<html')) throw new Error('index.html has no <html> element');
for (const f of files) {
  const out = join(to, f.as);
  mkdirSync(dirname(out), { recursive: true });
  if (!slim(f.path, out)) copyFileSync(f.path, out);
}
writeFileSync(join(to, 'index.html'), page.replace('<html', '<html data-dev="off"'));
libraries(to);
fonts(to);
const made = joinCode(to, readFileSync(join(to, 'index.html'), 'utf8'));
writeFileSync(join(to, 'index.html'), withLoading(aboutGame(made.page)).replace('</head>', () => made.ahead.map(m => `<link rel="modulepreload" href="${m}">\n`).join('') + '</head>'));
if (made.kept.length) console.log(`Not imported by anything, left as they are: ${made.kept.join(', ')}`);
const all = readdirSync(to, { recursive: true }).map(f => statSync(join(to, f))).filter(s => s.isFile());
console.log(`${all.length} files in ${to}, ${(all.reduce((sum, s) => sum + s.size, 0) / 2 ** 20).toFixed(1)} MB, ${made.ahead.length} of code at the start`);

// Geometry of models gets two or three times smaller (3d/slim.js). false = nothing to do
function slim(path, out) {
  if (!path.endsWith('.gltf.json')) return false;
  const gltf = JSON.parse(readFileSync(path, 'utf8')), uri = gltf.buffers?.length === 1 && gltf.buffers[0].uri;
  if (gltf.slim || !uri || !uri.startsWith('data:')) return false;
  const made = toSlim(gltf, Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64'));
  if (!made) return false;
  const { size, parts, bytes } = made;
  writeFileSync(out, JSON.stringify({ ...gltf, buffers: [{ byteLength: gltf.buffers[0].byteLength }], slim: { size, parts, data: Buffer.from(bytes).toString('base64') } }));
  return true;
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
});`;
  const own = /<[^>]*\bid="loading"/.test(page), size = made.ahead.reduce((sum, f) => sum + statSync(join(to, f)).size, 0);
  if (own) page = page.replace(/\bid="loading"/, all => `${all} data-code="${size}"`).replace(BAR, () => `<script>\n${readFileSync(new URL('../lib/loading-bar.js', import.meta.url), 'utf8')}</script>`);
  else page = page.replace('</head>', () => `<style>${style}</style>\n</head>`).replace(/<body[^>]*>/, all => `${all}\n<div id="loading" role="status" data-plain>${escaped(game.name)}<i></i></div>`);
  return page.replace('</head>', () => `<script>\n${script}\n</script>\n</head>`).replace(/\bimport\((?=\s*['"]\.\/code\/)/g, 'startGame(');
}
