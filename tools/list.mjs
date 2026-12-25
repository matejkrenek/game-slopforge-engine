// Which files belong to the page of a project: [{ as, path }], `as` is the path on the page, `path` the file on disk. A game gets the engine included under engine/
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SERVED = /^LICENSE\.txt$|\.(html|js|css|ogg|mp3|wav|mp4|glb|gltf\.json|png|jpe?g|webp|bin)$/, SKIPPED = /^(\.git|tools|desktop|export|dist|node_modules)$/;
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  if (SKIPPED.test(e.name)) return [];
  const path = join(dir, e.name);
  return e.isDirectory() ? walk(path) : SERVED.test(e.name) ? [path] : [];
});
// x.players.js stands in for x.js on the page for players only (site.mjs)
export const pageFiles = root => walk(root).map(path => ({ as: relative(root, path).split(sep).join('/'), path })).filter(f => !/^engine\/(demo\/|index\.html)|\.players\.js$/.test(f.as));
