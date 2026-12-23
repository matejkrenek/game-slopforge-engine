// Light from all around: what the scene looks like from one place becomes the light and the reflections of everything in it.
// Metal looks like metal only when it has something to reflect. Call again after a large change of the scene, it takes a few frames' time.
import * as THREE from 'three';

// at = [x, y, z] where it is seen from. bounces = how many times light goes around, 2 is enough for a room
export function lightFromScene(renderer, scene, at, { bounces = 2, size = 256, near = 0.05, far = 200 } = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer), old = scene.userData.surroundings;
  let kept = null;
  scene.environment = null;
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
  }
  old?.dispose();
  scene.userData.surroundings = kept;
  pmrem.dispose();
  return kept.texture;
}
