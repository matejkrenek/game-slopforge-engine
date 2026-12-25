// The machine a weapon needs, by what is in its data
import { createPistol, feelOf } from './pistol.js';
import { createRevolver, feelRevolver } from './revolver.js';

export const createWeapon = (spec, options) => (spec.cylinder ? createRevolver : createPistol)(spec, options);
// What a hand feels in a state of it, for lasting sounds
export const feelIn = (spec, state) => (spec.cylinder ? feelRevolver : feelOf)(spec, state);
