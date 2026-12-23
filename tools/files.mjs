// Lists the files to publish as JSON [{ as, path }]: node tools/files.mjs [folder of the project]
// `as` is the path on the page, `path` the file on disk. A game gets the engine included under engine/
import { readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const SERVED = /\.(html|js|css|ogg|mp3|wav|glb|gltf\.json|png|jpe?g|webp)$/, SKIPPED = /^(\.git|tools|node_modules)$/;
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  if (SKIPPED.test(e.name)) return [];
  const path = join(dir, e.name);
  return e.isDirectory() ? walk(path) : SERVED.test(e.name) ? [path] : [];
});
const files = walk(root).map(path => ({ as: relative(root, path).split(sep).join('/'), path })).filter(f => !/^engine\/(demo\/|index\.html)/.test(f.as));
console.log(JSON.stringify(files, null, 1));
