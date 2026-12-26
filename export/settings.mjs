// What a game says about its exports: export/export.json of the game. Everything in it can be left out, what is missing is made up here
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function settingsOf(root) {
  const read = (...path) => { try { return JSON.parse(readFileSync(join(root, ...path), 'utf8')); } catch (e) { throw new Error(`${path.join('/')} can not be read: ${e.message}`); } };
  if (!existsSync(join(root, 'index.html'))) throw new Error(root + ' is not a folder of a game, it has no index.html');
  if (!existsSync(join(root, 'project.js'))) throw new Error(root + ' has no project.js');
  if (!existsSync(join(root, 'engine', 'engine.js')) && !existsSync(join(root, 'engine.js'))) throw new Error('The engine is missing, run: git submodule update --init');
  const { name: id, version } = read('package.json'), own = existsSync(join(root, 'export', 'export.json')) ? read('export', 'export.json') : {};
  const title = readFileSync(join(root, 'index.html'), 'utf8').match(/<title>([^<]+)<\/title>/)?.[1].trim(), icon = join(root, 'export', 'icon.png'), ico = join(root, 'export', 'icon.ico');
  const game = { name: title || id, description: '', url: '', copyright: '', background: '#000000', ...own, id, version, icon: existsSync(icon) ? icon : fileURLToPath(new URL('icon.png', import.meta.url)), ico: existsSync(ico) ? ico : null };
  game.company ||= game.name;   // Windows wants somebody
  game.program ??= game.name.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '') || 'Game';
  game.folder ??= game.name;
  // All three become names of folders or files, on every system
  if (!/^[^<>:"/\\|?*\x00-\x1f]*[^<>:"/\\|?*\x00-\x1f. ]$/.test(game.name)) throw new Error(`"name" can not be the name of a folder: ${game.name}`);
  if (!/^[^<>:"/\\|?*\x00-\x1f]*[^<>:"/\\|?*\x00-\x1f. ]$/.test(game.folder)) throw new Error(`"folder" can not be the name of a folder: ${game.folder}`);
  if (!/^[A-Za-z0-9][\w-]*$/.test(game.program)) throw new Error(`"program" may have only letters without accents, digits, _ and -: ${game.program}`);
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error(`"version" in package.json has to be three numbers, such as 1.0.0: ${version}`);
  if (!/\bstart\(\{[^}]*\bplay:\s*['"]/.test(readFileSync(join(root, 'project.js'), 'utf8'))) throw new Error("project.js does not say which view is the game, start({ play: 'game' }). Without it players would get the editors");
  return game;
}
