// Lists the files to publish as JSON [{ as, path }]: node tools/files.mjs [folder of the project]
import { resolve } from 'node:path';
import { pageFiles } from './list.mjs';

console.log(JSON.stringify(pageFiles(resolve(process.argv[2] ?? '.')), null, 1));
