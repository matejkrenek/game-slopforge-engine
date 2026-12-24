// What formats share. Everything made on the way is in a temporary folder, which clean() removes
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { offline } from '../tools/offline.mjs';
import { build } from '../desktop/build.mjs';

const ENGINE = fileURLToPath(new URL('..', import.meta.url)), windows = process.platform === 'win32';

export function createTools({ root, game }) {
  const temp = mkdtempSync(join(tmpdir(), 'export-')), once = new Map();
  let n = 0;
  const keep = (key, make) => { if (!once.has(key)) once.set(key, make()); return once.get(key); };
  const run = (command, args, more = {}) => execFileSync(command, args, { stdio: 'inherit', ...more });
  const folder = () => join(temp, String(n++));
  // Packages from npm of a folder of the engine with its own package.json, installed when they are not there yet
  const packages = name => {
    const at = join(ENGINE, name);
    if (!existsSync(join(at, 'node_modules'))) run('npm', ['ci', '--no-audit', '--no-fund', '--prefix', at], { shell: windows });
  };

  return {
    run, packages,
    // An empty place for a new folder, it does not exist yet
    temp: folder,
    // The page for players in a folder of its own, which the format may change. { home: true } keeps saved games under the name of the project, for servers where pages of others share the storage of the browser
    site({ home = false } = {}) {
      const made = keep('site', () => { const to = folder(); run(process.execPath, [join(ENGINE, 'tools', 'site.mjs'), root, to]); offline(to); return to; }), to = folder();
      cpSync(made, to, { recursive: true });
      const page = join(to, 'index.html');
      if (home) writeFileSync(page, readFileSync(page, 'utf8').replace('<html', () => `<html data-home="${game.id}"`));
      return to;
    },
    // Folders with the program, { win32, linux }. Made once for all formats, so copy what you change
    async apps(platforms = ['win32', 'linux']) {
      const made = {};
      for (const platform of platforms) made[platform] = (await keep('app-' + platform, () => { packages('desktop'); return build(root, [platform]); }))[platform];
      return made;
    },
    // The inside of a folder as a .zip
    zip(from, to) {
      if (windows) run('tar', ['-a', '-c', '-f', to, '-C', from, '.']);   // tar of Windows can do it, zip is not there
      else run('zip', ['-q', '-r', '-X', '-D', '-y', to, '.'], { cwd: from });
    },
    clean: () => rmSync(temp, { recursive: true, force: true })
  };
}
