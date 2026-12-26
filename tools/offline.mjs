import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';

// The page takes libraries from a CDN and fonts from Google. A game that runs without the internet (an app, desktop/build.mjs) or on somebody else's page (export/formats/itch.mjs) has both laid next to it
export function offline(site) {
  libraries(site);
  fonts(site);
  if (/(?:src|href)="https?:/.test(readFileSync(join(site, 'index.html'), 'utf8'))) throw new Error('index.html still loads something from the internet');
}

// A font as Google writes it: { name, files: how Fontsource calls its weights, 500 or 800-italic }
export function fontOf(family) {
  const [, name, upright, both] = family.match(/^([\w ]+)(?::(?:wght@(\d+(?:;\d+)*)|ital,wght@([01],\d+(?:;[01],\d+)*)))?$/) ?? [];
  if (!name) throw new Error(`The font ${family} cannot be laid next to the page, only name:wght@400;700 and name:ital,wght@0,400;1,700 can`);
  return { name, files: both ? both.split(';').map(one => one.slice(2) + (one[0] === '1' ? '-italic' : '')) : (upright ?? '400').split(';') };
}

// Lays the fonts that the page takes from Google next to it, from the same fonts in npm (Fontsource) with their licenses. The page may ask for weights, family=Barlow+Condensed:wght@500;600, and for italics too, family=Jost:ital,wght@0,500;1,800
export function fonts(site) {
  const path = join(site, 'index.html'), page = readFileSync(path, 'utf8'), LINK = /<link[^>]*href="(https:\/\/fonts\.googleapis\.com[^"]*)"[^>]*>\n?/g, wanted = new Map();
  for (const [, url] of page.matchAll(LINK)) for (const family of new URL(url.replaceAll('&amp;', '&')).searchParams.getAll('family')) {
    const { name, files } = fontOf(family), id = name.toLowerCase().replaceAll(' ', '-');
    wanted.set(id, new Set([...wanted.get(id) ?? [], ...files]));
  }
  let css = '';
  if (wanted.size) unpacked([...wanted.keys()].map(id => `@fontsource/${id}@5`), folders => [...wanted].forEach(([id, files], i) => {
    const to = join(site, 'vendor', 'fonts', id);
    mkdirSync(to, { recursive: true });
    copyFileSync(join(folders[i], 'LICENSE'), join(to, 'LICENSE'));
    for (const name of files) css += readFileSync(join(folders[i], name + '.css'), 'utf8').replace(/url\(\.\/files\/([\w.-]+\.woff2)\) format\('woff2'\)[^;]*/g, (all, file) => {
      copyFileSync(join(folders[i], 'files', file), join(to, file));
      return `url(./${id}/${file}) format('woff2')`;
    }) + '\n';
  }));
  if (css) writeFileSync(join(site, 'vendor', 'fonts', 'fonts.css'), css);
  let first = true;
  writeFileSync(path, page.replace(LINK, () => { const link = first && css ? '<link rel="stylesheet" href="./vendor/fonts/fonts.css">\n' : ''; first = false; return link; }).replace(/<link[^>]*href="https:\/\/fonts\.gstatic\.com[^>]*>\n?/g, ''));
}

// Downloads packages from npm into a folder for the time of use(folders)
function unpacked(names, use) {
  const temp = mkdtempSync(join(tmpdir(), 'vendor-'));
  try {
    use(names.map((name, i) => {
      const to = join(temp, String(i));
      mkdirSync(to);
      const [{ filename }] = JSON.parse(execFileSync('npm', ['pack', name, '--json', '--silent', '--pack-destination', to], { encoding: 'utf8', shell: process.platform === 'win32' }));
      execFileSync('tar', ['-xzf', filename], { cwd: to });
      return join(to, 'package');
    }));
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

// Lays the libraries of the page next to it, in the version the page asks for. One module that a CDN does not give is enough for the whole game not to start
export function libraries(site) {
  const path = join(site, 'index.html'), CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[\w.-]+\/)?[\w.-]+)@([\w.-]+)\/([\w./-]*)/g;
  let page = readFileSync(path, 'utf8');
  const { imports = {} } = JSON.parse(page.match(/<script type="importmap">([^]*?)<\/script>/)?.[1] ?? '{}'), packages = new Map(), wanted = new Set();
  const local = (all, name, version, file) => {
    if (packages.has(name) && packages.get(name) !== version) throw new Error(`Two versions of ${name}`);
    packages.set(name, version);
    return `./vendor/${name}/${file}`;
  };
  // What the page and the game import from them by name
  const texts = readdirSync(site, { recursive: true }).filter(f => f.endsWith('.js')).map(f => readFileSync(join(site, f), 'utf8'));
  for (const [key, url] of Object.entries(imports)) {
    const at = url.replace(CDN, local);
    if (at === url) continue;
    if (!key.endsWith('/')) { wanted.add(at.slice(2)); continue; }
    for (const text of texts) for (const [, name] of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) if (name.startsWith(key)) wanted.add(at.slice(2) + name.slice(key.length));
  }
  page = page.replace(CDN, local);
  writeFileSync(path, page);
  if (!packages.size) return;
  unpacked([...packages].map(([name, version]) => `${name}@${version}`), folders => {
    const names = [...packages.keys()];
    // A Set also goes through what is added on the way
    for (const as of wanted) {
      const name = names.find(n => as.startsWith(`vendor/${n}/`)), folder = folders[names.indexOf(name)], from = join(folder, as.slice(`vendor/${name}/`.length)), to = join(site, as);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
      for (const [, next] of readFileSync(from, 'utf8').matchAll(/\bfrom\s*['"](\.[^'"]+)['"]/g)) wanted.add(posix.join(posix.dirname(as), next));
      const license = join(folder, 'LICENSE');
      if (existsSync(license)) copyFileSync(license, join(site, 'vendor', name, 'LICENSE'));
    }
  });
  console.log(`${wanted.size} files of libraries inside`);
}
