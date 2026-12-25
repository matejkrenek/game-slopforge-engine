// All moves of a person on their feet, from the lowest layer up: each one changes what those before it made, see body.js. A new move = a file and a line here
import { stand } from './stand.js';
import { walk } from './walk.js';
import { run } from './run.js';
import { rush } from './rush.js';
import { crouch } from './crouch.js';
import { lean } from './lean.js';
import { aim } from './aim.js';
import { jump } from './jump.js';
import { wallrun } from './wallrun.js';
import { dodge } from './dodge.js';
import { shove } from './shove.js';
import { slide } from './slide.js';
import { stagger } from './stagger.js';
import { kick } from './kick.js';
import { stunt } from './stunt.js';
import { lie } from './lie.js';
import { floor } from './floor.js';
import { vault } from './vault.js';
import { climb } from './climb.js';

export const MOVES = [stand, walk, run, rush, crouch, lean, aim, jump, wallrun, dodge, slide, stagger, shove, kick, vault, climb, stunt, lie, floor];
