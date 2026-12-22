// List of models in the library. New model: add a file and a line here. Game models are added by extend() from extend.js
import sheep from './sheep.js';
import knot from './knot.js';
import crates from './crates.js';
import world from './world.js';
import { complete } from '../lib/types.js';

export default [sheep, knot, ...crates, ...world].map(complete);
