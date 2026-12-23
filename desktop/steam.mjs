// Sends apps made by build.mjs to Steam: node engine/desktop/steam.mjs <folder of the game> [--branch=beta] [--preview]
// Ids are in desktop/desktop.json of the game: "steam": { "app": 480, "depots": { "win32": 481, "linux": 482 } }. A depot without an id is not sent
// Without STEAM_USER in the environment it only writes the scripts. With it steamcmd is run (its path in STEAMCMD, or it is on the PATH), that account has to be signed in to steamcmd already: steamcmd +login <name>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const words = process.argv.slice(2), root = resolve(words.find(w => !w.startsWith('--')) ?? '.'), branch = words.find(w => w.startsWith('--branch='))?.slice(9) ?? '', preview = words.includes('--preview');
const out = join(root, 'node_modules', '.desktop'), { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), { steam } = JSON.parse(readFileSync(join(root, 'desktop', 'desktop.json'), 'utf8'));
const depots = Object.entries(steam?.depots ?? {}).filter(([, id]) => id);
if (!steam?.app || !depots.length) throw new Error('desktop/desktop.json has no ids of Steam yet: "steam": { "app": …, "depots": { "win32": … } }');
if (branch === 'default') throw new Error('Steam lets only a person make a build public, at partner.steamgames.com');
for (const [platform] of depots) if (!existsSync(join(out, platform))) throw new Error(`There is no app for ${platform}, run build.mjs first`);

const vdf = (o, tab = '') => Object.entries(o).map(([k, v]) => typeof v === 'object' ? `${tab}"${k}"\n${tab}{\n${vdf(v, tab + '\t')}${tab}}\n` : `${tab}"${k}" "${v}"\n`).join('');
const folder = join(out, 'steam'), script = join(folder, 'app_build.vdf');
mkdirSync(join(folder, 'output'), { recursive: true });
writeFileSync(script, vdf({ AppBuild: {
  AppID: steam.app, Desc: `${version} ${process.env.GITHUB_SHA?.slice(0, 7) ?? ''}`.trim(), Preview: preview ? 1 : 0, ...(branch && { SetLive: branch }), ContentRoot: out, BuildOutput: join(folder, 'output'),
  Depots: Object.fromEntries(depots.map(([platform, id]) => [id, { FileMapping: { LocalPath: `${platform}/*`, DepotPath: '.', Recursive: 1 } }]))
} }));
console.log(script);
if (process.env.STEAM_USER) execFileSync(process.env.STEAMCMD || 'steamcmd', ['+login', process.env.STEAM_USER, '+run_app_build', script, '+quit'], { stdio: 'inherit' });
