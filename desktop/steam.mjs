// Prepares apps made by build.mjs for Steam: node engine/desktop/steam.mjs <folder of the game> [--branch=beta] [--preview]
// It makes one folder that can be copied to any computer: the files of every depot, the script of the build, programs that upload it and STEAM.md, what to set in Steamworks for this game
// Ids are in desktop/desktop.json of the game: "steam": { "app": 480, "depots": { "win32": 481, "linux": 482 } }. A depot without an id is not sent, and without any the folder has only the files and STEAM.md
// With STEAM_USER in the environment it is also uploaded by steamcmd (its path in STEAMCMD, or it is on the PATH), where that account has to be signed in already: steamcmd +login <name>
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SYSTEMS = { win32: 'Windows', linux: 'Linux' };
const isId = id => Number.isInteger(id) && id > 0;
const vdf = (o, tab = '') => Object.entries(o).map(([k, v]) => typeof v === 'object' ? `${tab}"${k}"\n${tab}{\n${vdf(v, tab + '\t')}${tab}}\n` : `${tab}"${k}" "${v}"\n`).join('');

// game: desktop.json, apps: { win32: folder, linux: folder }, out: the new folder. Returns { script, missing }: the script of the build, or null, and what has to be filled in before uploading
export function steam({ game, version, apps, out, branch = '', preview = false, note = '' }) {
  const { app, depots = {} } = game.steam ?? {}, platforms = Object.keys(apps), sent = platforms.filter(p => depots[p]);
  for (const [what, id] of [['app', app], ...Object.entries(depots)]) if (id && !isId(id)) throw new Error(`The id of Steam for ${what} has to be a whole number, not ${JSON.stringify(id)}`);
  if (new Set(sent.map(p => depots[p])).size < sent.length) throw new Error('Every system needs a depot of its own');
  if (branch === 'default') throw new Error('Steam lets only a person make a build public, at partner.steamgames.com');
  if (!/^[\w.-]*$/.test(branch)) throw new Error('Not a name of a branch: ' + branch);
  if (!platforms.length) throw new Error('There is no app to send');
  for (const p of platforms) if (!existsSync(join(apps[p], fileOf(game, p)))) throw new Error(`There is no app for ${p} in ${apps[p]}, run build.mjs first`);
  const missing = [...(app ? [] : ['app']), ...platforms.filter(p => !depots[p]).map(p => 'depots.' + p)];

  rmSync(out, { recursive: true, force: true });
  for (const p of platforms) cpSync(apps[p], join(out, 'content', p), { recursive: true, verbatimSymlinks: true });
  // A download from GitHub forgets which files are programs, and Steam gives players what it was sent
  if (apps.linux) for (const f of [game.program, 'chrome_crashpad_handler', 'chrome-sandbox']) if (existsSync(join(out, 'content', 'linux', f))) chmodSync(join(out, 'content', 'linux', f), 0o755);
  writeFileSync(join(out, 'STEAM.md'), guide({ game, platforms, missing }));
  if (!app || !sent.length) return { script: null, missing };

  // Paths are relative to the script, so the folder can move
  const script = join(out, 'scripts', 'app_build.vdf');
  mkdirSync(join(out, 'scripts'));
  mkdirSync(join(out, 'output'));
  writeFileSync(script, vdf({ AppBuild: {
    AppID: app, Desc: `${version} ${note}`.trim().replace(/["\\\r\n]/g, ' '), Preview: preview ? 1 : 0, ...(branch && { SetLive: branch }), ContentRoot: '../content', BuildOutput: '../output',
    Depots: Object.fromEntries(sent.map(p => [depots[p], { FileMapping: { LocalPath: p + '/*', DepotPath: '.', Recursive: 1 } }]))
  } }));
  writeFileSync(join(out, 'upload.sh'), `#!/bin/sh
# ./upload.sh <account of Steamworks>. The first time steamcmd asks for the password and the code of Steam Guard
[ -n "$1" ] || { echo "Usage: ./upload.sh <account>"; exit 1; }
cd "$(dirname "$0")" && exec "\${STEAMCMD:-steamcmd}" +login "$1" +run_app_build "$PWD/scripts/app_build.vdf" +quit
`, { mode: 0o755 });
  writeFileSync(join(out, 'upload.bat'), `@echo off
rem upload.bat <account of Steamworks>. The first time steamcmd asks for the password and the code of Steam Guard
if "%~1"=="" (echo Usage: upload.bat ^<account^>& exit /b 1)
if not defined STEAMCMD set "STEAMCMD=steamcmd"
"%STEAMCMD%" +login "%~1" +run_app_build "%~dp0scripts\\app_build.vdf" +quit
`.replace(/\n/g, '\r\n'));
  return { script, missing };
}

const fileOf = (game, platform) => game.program + (platform === 'win32' ? '.exe' : '');

// Saves are in the folders of main.mjs
function guide({ game, platforms, missing }) {
  const both = platforms.length > 1, linux = platforms.includes('linux'), windows = platforms.includes('win32');
  return `# ${game.name} on Steam
${missing.length ? `\n**Not ready to upload everything.** Fill in \`steam.${missing.join('`, `steam.')}\` in \`desktop/desktop.json\` of the game and export again. The numbers are in Steamworks: the app on its page, depots under SteamPipe, Depots.\n` : ''}
Everything here is set once at https://partner.steamgames.com, on the page of the app. After every change: Publish.

## Depots
SteamPipe, Depots: one for each system, with that system chosen as its operating system. Add them to the package of the game too, otherwise players do not get them.
${platforms.map(p => `- ${SYSTEMS[p]}: ${game.steam?.depots?.[p] || 'no id yet'}, files in \`content/${p}\``).join('\n')}

## Launch options
Installation, General Installation:
${platforms.map(p => `- ${SYSTEMS[p]}: executable \`${fileOf(game, p)}\`${p === 'linux' ? ', arguments `--no-sandbox` (Steam cannot install the helper of the sandbox of Chromium, which has to belong to root)' : ''}`).join('\n')}

## Saved games
Steam Cloud. Set the quota (100 MB and 100 files are plenty) and under Auto-Cloud:
- Root \`${windows ? 'WinAppDataRoaming' : 'LinuxXdgDataHome'}\`, subdirectory \`${game.name}/saves\`, pattern \`*.json\`, OS ${both ? 'All OSes' : SYSTEMS[platforms[0]]}${both ? '\n- Root override: original root `WinAppDataRoaming`, OS Linux, new root `LinuxXdgDataHome`, no path' : ''}

## Uploading
${missing.includes('app') || platforms.every(p => missing.includes('depots.' + p)) ? 'Possible once the numbers are filled in.' : `Install steamcmd (it is in the Steamworks SDK, \`tools/ContentBuilder\`), then \`./upload.sh <account>\`${windows ? ' or on Windows `upload.bat <account>`' : ''}. A path to steamcmd can be in \`STEAMCMD\`.${linux ? ' Send the Linux app from Linux (WSL is enough): Windows does not know which files are programs.' : ''}
A branch such as \`beta\` has to exist in SteamPipe, Builds before a build can be sent to it. Only a person can make a build public, on the same page.`}

## Before the release
- Content Survey: say what players see or hear that was made by AI
- Try the installed game from Steam: that it starts, saves, and that Shift + Tab opens the overlay
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const words = process.argv.slice(2), root = resolve(words.find(w => !w.startsWith('--')) ?? '.'), made = join(root, 'node_modules', '.desktop'), out = join(made, 'steam');
  const read = (...path) => JSON.parse(readFileSync(join(root, ...path), 'utf8')), game = read('desktop', 'desktop.json'), ids = game.steam?.depots ?? {};
  const all = Object.keys(SYSTEMS).filter(p => existsSync(join(made, p)));
  for (const p of Object.keys(ids)) if (ids[p] && !all.includes(p)) throw new Error(`There is no app for ${p}, run build.mjs first`);
  const { script, missing } = steam({
    game, version: read('package.json').version, apps: Object.fromEntries(all.map(p => [p, join(made, p)])), out,
    branch: words.find(w => w.startsWith('--branch='))?.slice(9), preview: words.includes('--preview'), note: process.env.GITHUB_SHA?.slice(0, 7)
  });
  console.log(out + (missing.length ? `\nMissing in desktop/desktop.json: ${missing.map(m => 'steam.' + m).join(', ')}` : ''));
  if (process.env.STEAM_USER) {
    if (!script) throw new Error('Without ids of Steam nothing can be uploaded');
    execFileSync(process.env.STEAMCMD || 'steamcmd', ['+login', process.env.STEAM_USER, '+run_app_build', script, '+quit'], { stdio: 'inherit' });
  }
}
