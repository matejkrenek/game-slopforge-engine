// The package for itch.io, a game played on its page. Pages of all authors share the storage of the browser there and the address changes with every upload, so saved games are kept under the name of the project
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MB = 2 ** 20, MOST = { files: 1000, path: 240, file: 200 * MB, all: 500 * MB };   // what itch.io takes, https://itch.io/docs/creators/html5

const guide = (game, zip) => `# ${game.name} ${game.version} for itch.io

## The first time

Open https://itch.io/game/new

1. Kind of project: HTML
2. Uploads: ${zip}, then tick "This file will be played in the browser"
3. Embed options: Embed in page, 1280 x 720, tick "Fullscreen button"
4. Save it as Draft, play it on its page, and only then make it Public

## A new version

Edit game, delete the old .zip, upload the new one and tick "This file will be played in the browser" again. Players keep their saved games.

Never change "name" in package.json (${game.id}) after a release, saved games are kept under it.
`;

export default {
  about: 'The package for itch.io, a game played on its page',
  make({ game, out, site, zip, file }) {
    const from = site({ home: true }), to = file('itch.zip');
    const files = readdirSync(from, { recursive: true }).map(as => ({ as, stat: statSync(join(from, as)) })).filter(f => f.stat.isFile()), all = files.reduce((sum, f) => sum + f.stat.size, 0);
    if (files.length > MOST.files || all > MOST.all) throw new Error(`${files.length} files and ${Math.round(all / MB)} MB, itch.io takes ${MOST.files} files and ${MOST.all / MB} MB`);
    for (const f of files) if (f.as.length > MOST.path || f.stat.size > MOST.file) throw new Error(`${f.as} is larger than ${MOST.file / MB} MB or its path longer than ${MOST.path} letters, itch.io does not take it`);
    zip(from, to);
    writeFileSync(join(out, 'ITCH.md'), guide(game, `${game.program}-${game.version}-itch.zip`));
    console.log(`${files.length} files, ${Math.round(all / MB)} MB unpacked`);
  }
};
