// Makes an app from a game: node engine/desktop/build.mjs <folder of the game> [win32] [linux]
// or starts it right away, without packing: node engine/desktop/build.mjs <folder of the game> --run
// Once before it: npm ci --prefix engine/desktop. Works on Windows and Linux, for both systems from either. What it needs from the game is in its export/export.json, see README.md
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { offline } from '../tools/offline.mjs';
import { settingsOf } from '../export/settings.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url)), PLATFORMS = ['win32', 'linux'];
export const ELECTRON = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).devDependencies.electron;

// Makes the apps and returns their folders by platform. With run it starts the game right away instead
export async function build(from, platforms = PLATFORMS, { run = false } = {}) {
  const root = resolve(from), out = join(root, 'node_modules', '.desktop'), app = join(out, 'app'), site = join(app, 'site');   // inside the project, but never published
  const { name, folder, program, company, copyright, background, version, icon, ico: small, id } = settingsOf(root), made = {};

  rmSync(app, { recursive: true, force: true });
  mkdirSync(app, { recursive: true });
  execFileSync(process.execPath, [join(HERE, '..', 'tools', 'site.mjs'), root, site], { stdio: 'inherit' });
  offline(site);
  for (const f of ['main.mjs', 'files.mjs', 'preload.cjs']) copyFileSync(join(HERE, f), join(app, f));
  copyFileSync(icon, join(app, 'icon.png'));
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: program.toLowerCase(), productName: name, version, type: 'module', main: 'main.mjs', desktopName: program + '.desktop', desktop: { name, folder, program, company, copyright, background, id: idOf({ id }) } }, null, 2));

  if (run) {
    const { default: electron } = await import('electron');
    process.exit(spawnSync(electron, [app], { stdio: 'inherit' }).status ?? 1);
  }
  const { packager } = await import('@electron/packager'), { flipFuses, FuseV1Options: F, FuseVersion } = await import('@electron/fuses');
  const ico = join(out, 'icon.ico');
  writeFileSync(ico, icoOf({ icon, ico: small }));
  for (const platform of platforms) {
    const [packed] = await packager({
      dir: app, out: join(out, 'packed'), overwrite: true, platform, arch: 'x64', electronVersion: ELECTRON, asar: true, prune: false, quiet: true, icon: ico, name, executableName: program, appVersion: version, appCopyright: copyright,
      win32metadata: { CompanyName: company, FileDescription: name, ProductName: name, InternalName: program, OriginalFilename: program + '.exe' }
    });
    // The program runs only the game: it cannot be used as Node or opened by a debugger
    await flipFuses(join(packed, program + (platform === 'win32' ? '.exe' : '')), { version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false, [F.OnlyLoadAppFromAsar]: true });
    const to = made[platform] = join(out, platform);
    rmSync(to, { recursive: true, force: true });
    cpSync(packed, to, { recursive: true, verbatimSymlinks: true });
    rmSync(packed, { recursive: true });
    console.log(`${platform}: ${to}`);
  }
  return made;
}

// What Windows knows the program by: an update finds the old version by it, and its shortcut and window are one icon on the taskbar
export const idOf = ({ id }) => 'slopforge.' + id.replace(/[^\w-]+/g, '-').replace(/^-/, '');

// Windows wants an .ico: the one of the game with small sizes drawn for themselves, or one made of the PNG of 256 x 256
export function icoOf({ icon, ico }) {
  if (ico) {
    const own = readFileSync(ico), sizes = Array.from({ length: own.readUInt16LE(4) }, (_, i) => own[6 + 16 * i] || 256);
    if (own.readUInt32LE(0) !== 0x10000 || !sizes.includes(256)) throw new Error(ico + ' has to be an .ico with a picture of 256 x 256');
    return own;
  }
  const png = readFileSync(icon);
  if (png.readUInt32BE(16) !== 256 || png.readUInt32BE(20) !== 256) throw new Error(icon + ' has to be 256 x 256');
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const words = process.argv.slice(2), run = words.includes('--run'), [folder, ...asked] = words.filter(w => w !== '--run');
  if (!folder || asked.some(p => !PLATFORMS.includes(p))) throw new Error('Usage: node engine/desktop/build.mjs <folder of the game> [win32] [linux] | --run');
  await build(folder, asked.length ? asked : PLATFORMS, { run });
}
