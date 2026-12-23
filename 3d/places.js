// More places in one stage, only one of them is there at a time. Changing them is quick: the player, weapons and figures stay as they are.
//   const yard = await createPlace({ light: [0, 1.6, 0], look: { exposure: 1.1 }, build(s) { s.scene.add(...); s.person.solid(...); } });
//   await stage.visit(yard);      in build() of the stage for the first one, later at any time
// It is made aside and nothing is seen of it before the visit. A place that was left is kept, coming back to it costs next to nothing
import { Scene } from 'three';
import { createPerson } from './person.js';

// build(s) fills s.scene, its fog, background and environmentIntensity count too, and s.person.solid(...). Nothing else of a stage is there. May be async
// light, look = as in createStage3d. More options stay on the place
export async function createPlace({ build, light = [0, 1.6, 0], look = {}, ...more }) {
  const place = { ...more, light, look, scene: new Scene(), walls: null, surroundings: null }, person = createPerson();
  place.walls = person.walls;
  place.made = await build({ scene: place.scene, person });   // what build() returned
  place.scene.updateMatrixWorld(true);
  return place;
}
