// The machine a weapon needs, by what is in its data
import { createPistol } from './pistol.js';
import { createRevolver } from './revolver.js';

export const createWeapon = (spec, options) => (spec.cylinder ? createRevolver : createPistol)(spec, options);
