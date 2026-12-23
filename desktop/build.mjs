// Makes an app from a game: node engine/desktop/build.mjs <folder of the game> [win32] [linux]
// or starts it right away, without packing: node engine/desktop/build.mjs <folder of the game> --run
// Once before it: npm ci --prefix engine/desktop. Works on Windows and Linux, for both systems from either. What it needs from the game is in its desktop/desktop.json, see README.md
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url)), PLATFORMS = ['win32', 'linux'];
const words = process.argv.slice(2), run = words.includes('--run'), [folder, ...asked] = words.filter(w => w !== '--run');
if (!folder || asked.some(p => !PLATFORMS.includes(p))) throw new Error('Usage: node engine/desktop/build.mjs <folder of the game> [win32] [linux] | --run');
const root = resolve(folder), out = join(root, 'node_modules', '.desktop'), app = join(out, 'app'), site = join(app, 'site');   // inside the project, but never published
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), { steam, ...game } = JSON.parse(readFileSync(join(root, 'desktop', 'desktop.json'), 'utf8')), icon = join(root, 'desktop', 'icon.png');

rmSync(app, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
execFileSync(process.execPath, [join(HERE, '..', 'tools', 'site.mjs'), root, site], { stdio: 'inherit' });
offline();
for (const f of ['main.mjs', 'preload.cjs']) copyFileSync(join(HERE, f), join(app, f));
copyFileSync(icon, join(app, 'icon.png'));
writeFileSync(join(app, 'package.json'), JSON.stringify({ name: game.program.toLowerCase(), productName: game.name, version, type: 'module', main: 'main.mjs', desktop: game }, null, 2));

const electron = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).devDependencies.electron;
if (run) {
  const { default: program } = await import('electron');
  process.exit(spawnSync(program, [app], { stdio: 'inherit' }).status ?? 1);
}
const { packager } = await import('@electron/packager'), { flipFuses, FuseV1Options: F, FuseVersion } = await import('@electron/fuses');
const ico = join(out, 'icon.ico');
writeFileSync(ico, icoOf(readFileSync(icon)));
for (const platform of asked.length ? asked : PLATFORMS) {
  const [made] = await packager({
    dir: app, out: join(out, 'packed'), overwrite: true, platform, arch: 'x64', electronVersion: electron, asar: true, prune: false, quiet: true, icon: ico, name: game.name, executableName: game.program, appVersion: version, appCopyright: game.copyright,
    win32metadata: { CompanyName: game.company, FileDescription: game.name, ProductName: game.name, InternalName: game.program, OriginalFilename: game.program + '.exe' }
  });
  // The program runs only the game: it cannot be used as Node or opened by a debugger
  await flipFuses(join(made, game.program + (platform === 'win32' ? '.exe' : '')), { version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false, [F.OnlyLoadAppFromAsar]: true });
  const to = join(out, platform);
  rmSync(to, { recursive: true, force: true });
  cpSync(made, to, { recursive: true, verbatimSymlinks: true });
  rmSync(made, { recursive: true });
  console.log(`${platform}: ${to}`);
}

// The page takes libraries from a CDN and fonts of the editors from Google. An app has to run without the internet, so libraries are laid next to it, in the version the page asks for, and those fonts are left out
function offline() {
  const path = join(site, 'index.html'), CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[\w.-]+\/)?[\w.-]+)@([\w.-]+)\/([\w./-]*)/g;
  let page = readFileSync(path, 'utf8');
  const { imports } = JSON.parse(page.match(/<script type="importmap">([^]*?)<\/script>/)[1]), packages = new Map(), wanted = new Set();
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
  page = page.replace(CDN, local).replace(/<link[^>]*href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/g, '').replace('data-dev="off"', 'data-dev="locked"');
  if (/(?:src|href)="https?:/.test(page)) throw new Error('index.html still loads something from the internet');
  writeFileSync(path, page);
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

// Windows wants an .ico, which can hold a PNG of 256 x 256
function icoOf(png) {
  if (png.readUInt32BE(16) !== 256 || png.readUInt32BE(20) !== 256) throw new Error(relative(root, icon) + ' has to be 256 x 256');
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}
