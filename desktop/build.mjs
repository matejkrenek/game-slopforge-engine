// Makes an app from a game: node engine/desktop/build.mjs <folder of the game> [win32] [linux]
// or starts it right away, without packing: node engine/desktop/build.mjs <folder of the game> --run
// Once before it: npm ci --prefix engine/desktop. Works on Windows and Linux, for both systems from either. What it needs from the game is in its desktop/desktop.json, see README.md
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { offline } from '../tools/offline.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url)), PLATFORMS = ['win32', 'linux'];
const words = process.argv.slice(2), run = words.includes('--run'), [folder, ...asked] = words.filter(w => w !== '--run');
if (!folder || asked.some(p => !PLATFORMS.includes(p))) throw new Error('Usage: node engine/desktop/build.mjs <folder of the game> [win32] [linux] | --run');
const root = resolve(folder), out = join(root, 'node_modules', '.desktop'), app = join(out, 'app'), site = join(app, 'site');   // inside the project, but never published
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), { steam, ...game } = JSON.parse(readFileSync(join(root, 'desktop', 'desktop.json'), 'utf8')), icon = join(root, 'desktop', 'icon.png');

rmSync(app, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
execFileSync(process.execPath, [join(HERE, '..', 'tools', 'site.mjs'), root, site], { stdio: 'inherit' });
offline(site);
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

// Windows wants an .ico, which can hold a PNG of 256 x 256
function icoOf(png) {
  if (png.readUInt32BE(16) !== 256 || png.readUInt32BE(20) !== 256) throw new Error(relative(root, icon) + ' has to be 256 x 256');
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}
