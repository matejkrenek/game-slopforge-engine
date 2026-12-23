// Light from all around: what the scene looks like from one place becomes the light and the reflections of everything in it.
// Metal looks like metal only when it has something to reflect. Call again after a large change of the scene, it takes a few frames' time.
import * as THREE from 'three';
import { breath } from './surfaces.js';

const SIZE = 256, tools = new WeakMap();   // of a renderer: { pmrem, dark }
function toolsOf(renderer) {
  if (!tools.has(renderer)) {
    const pmrem = new THREE.PMREMGenerator(renderer), night = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType });
    renderer.initRenderTarget(night);
    tools.set(renderer, { pmrem, dark: pmrem.fromCubemap(night.texture) });
    night.dispose();
  }
  return tools.get(renderer);
}
// Surroundings without any light. Materials are the same programs with them as with real ones, so they can be prepared before there is anything to see
export const darkness = renderer => toolsOf(renderer).dark.texture;

function* steps(renderer, scene, at, { bounces = 2, size = SIZE, near = 0.05, far = 200 } = {}) {
  const { pmrem, dark } = toolsOf(renderer), old = scene.userData.surroundings;
  let kept = null;
  scene.environment = dark.texture;
  for (let i = 0; i < bounces; i++) {
    const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }), eye = new THREE.CubeCamera(near, far, cube);
    eye.position.set(...at);
    renderer.shadowMap.needsUpdate = true;
    eye.update(renderer, scene);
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
// The same with a picture of the page between the bounces
export async function lightGradually(...args) { const work = steps(...args); for (;;) { const { done, value } = work.next(); if (done) return value; await breath(); } }
