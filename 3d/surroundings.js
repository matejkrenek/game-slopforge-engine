// Light from all around: what the scene looks like from one place becomes the light and the reflections of everything in it.
// Metal looks like metal only when it has something to reflect. Call again after a large change of the scene, it takes a few frames' time.
import * as THREE from 'three';
import { breath } from './surfaces.js';

const SIZE = 256, tools = new WeakMap();   // of a renderer: { pmrem, dark }
function toolsOf(renderer, pmrem = null) {
  if (!tools.has(renderer)) {
    pmrem ??= new THREE.PMREMGenerator(renderer);
    const night = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType });
    renderer.initRenderTarget(night);
    tools.set(renderer, { pmrem, dark: pmrem.fromCubemap(night.texture) });
    night.dispose();
  }
  return tools.get(renderer);
}
// Surroundings without any light. Materials are the same programs with them as with real ones, so they can be prepared before there is anything to see
export const darkness = renderer => toolsOf(renderer).dark.texture;

// Its own programs, made in the background before it is needed: await readyForLight(picture)
export async function readyForLight({ renderer, programs }) {
  if (tools.has(renderer)) return;
  const pmrem = new THREE.PMREMGenerator(renderer), into = new THREE.WebGLRenderTarget(1, 1), camera = new THREE.OrthographicCamera(), mesh = new THREE.Mesh();
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(into);
  pmrem.compileCubemapShader();
  pmrem._setSize(SIZE); pmrem._allocateTargets().dispose();   // the second program belongs to the size, three.js has no public way to it
  renderer.setRenderTarget(before);
  await programs([[mesh, pmrem._cubemapMaterial], [mesh, pmrem._blurMaterial]], camera, new THREE.Scene(), into);
  into.dispose();
  toolsOf(renderer, pmrem);
}

function* steps(renderer, scene, at, { bounces = 2, size = SIZE, near = 0.05, far = 200 } = {}) {
  const { pmrem, dark } = toolsOf(renderer), old = scene.userData.surroundings;
  let kept = null;
  const lamps = [];
  scene.traverse(o => { if (o.userData.lamps && o.visible) lamps.push(o.userData.lamps); });
  for (const l of lamps) yield* l.draw(renderer);   // shadows of small lamps, see lamps.js, belong to the light that is taken here
  scene.environment = dark.texture;
  for (let i = 0; i < bounces; i++) {
    const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }), eye = new THREE.CubeCamera(near, far, cube);
    eye.position.set(...at);
    eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); eye.updateMatrixWorld();
    for (let side = 0; side < 6; side++) {   // one side at a time, each of them draws the whole scene
      const before = renderer.getRenderTarget();
      renderer.shadowMap.needsUpdate = !side;
      renderer.setRenderTarget(cube, side);
      renderer.render(scene, eye.children[side]);
      renderer.setRenderTarget(before);
      if (side < 5) yield;
    }
    cube.texture.needsPMREMUpdate = true;
    const next = pmrem.fromCubemap(cube.texture);
    scene.environment = next.texture;
    cube.dispose();
    kept?.dispose();
    kept = next;
    yield;
  }
  old?.dispose();
  scene.userData.surroundings = kept;
  return kept.texture;
}
// at = [x, y, z] where it is seen from. bounces = how many times light goes around, 2 is enough for a room
export function lightFromScene(...args) { const work = steps(...args); for (;;) { const { done, value } = work.next(); if (done) return value; } }
// The same with pictures of the page meanwhile
export async function lightGradually(...args) { const work = steps(...args); for (;;) { const { done, value } = work.next(); if (done) return value; await breath(); } }
