import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';

// The page takes libraries from a CDN and fonts of the editors from Google. A game that runs without the internet (an app, desktop/build.mjs) or on somebody else's page (tools/itch.mjs) has libraries laid next to it, without those fonts and with the developer mode off for good
export function offline(site) {
  libraries(site);
  const path = join(site, 'index.html'), page = readFileSync(path, 'utf8').replace(/<link[^>]*href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/g, '').replace('data-dev="off"', 'data-dev="locked"');
  if (/(?:src|href)="https?:/.test(page)) throw new Error('index.html still loads something from the internet');
  writeFileSync(path, page);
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
  const temp = mkdtempSync(join(tmpdir(), 'vendor-'));
  for (const [name, version] of packages) {
    const to = join(temp, name);
    mkdirSync(to, { recursive: true });
    const [{ filename }] = JSON.parse(execFileSync('npm', ['pack', `${name}@${version}`, '--json', '--silent', '--pack-destination', to], { encoding: 'utf8', shell: process.platform === 'win32' }));
    execFileSync('tar', ['-xzf', filename], { cwd: to });
  }
  // A Set also goes through what is added on the way
  for (const as of wanted) {
    const name = [...packages.keys()].find(n => as.startsWith(`vendor/${n}/`)), inside = as.slice(`vendor/${name}/`.length), from = join(temp, name, 'package', inside), to = join(site, as);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    for (const [, next] of readFileSync(from, 'utf8').matchAll(/\bfrom\s*['"](\.[^'"]+)['"]/g)) wanted.add(posix.join(posix.dirname(as), next));
    const license = join(temp, name, 'package', 'LICENSE');
    if (existsSync(license)) copyFileSync(license, join(site, 'vendor', name, 'LICENSE'));
  }
  rmSync(temp, { recursive: true });
  console.log(`${wanted.size} files of libraries inside`);
}
