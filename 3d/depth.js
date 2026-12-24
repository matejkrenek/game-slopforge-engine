// The largest things of the world are drawn twice: first only how far they are, then as they look. The second time the graphics card already knows what is hidden
// and computes light only for the pixels that stay. Things merged by material can not be sorted from the nearest, so without this a place is lit several times over.
//   const depth = createDepth(renderer);   depth.gather(object) for everything in the scene, depth.draw(camera) into the target of the world, right after it was cleared
import * as THREE from 'three';

const LARGE = 0.12;   // radius against the distance from which a thing hides enough to be worth it

export function createDepth(renderer) {
  // A little further than the thing really is, so that the same pixel computed by another shader is never behind itself
  const make = side => new THREE.ShaderMaterial({
    side, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, toneMapped: false,
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() {}'
  });
  const materials = { [THREE.FrontSide]: make(THREE.FrontSide), [THREE.BackSide]: make(THREE.BackSide), [THREE.DoubleSide]: make(THREE.DoubleSide) };
  const list = [], near = new Float64Array(1024), order = [], frustum = new THREE.Frustum(), both = new THREE.Matrix4(), sphere = new THREE.Sphere(), byDistance = (a, b) => near[a] - near[b];
  let count = 0;
  const hides = m => m.isMeshStandardMaterial && !m.transparent && !m.alphaTest && !m.alphaMap && !m.displacementMap && m.depthWrite && m.depthTest && m.visible && !(m.polygonOffset && m.polygonOffsetFactor < 0);
  return {
    clear() { count = 0; },
    gather(object) { if (object.isMesh && !object.isSkinnedMesh && !object.isInstancedMesh && !object.morphTargetInfluences?.length && object.layers.mask & 1 && !Array.isArray(object.material) && hides(object.material)) list[count++] = object; },
    draw(camera) {
      list.length = count;
      frustum.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const e = camera.matrixWorld.elements;
      order.length = 0;
      for (let i = 0; i < count && i < near.length; i++) {
        const { geometry, matrixWorld } = list[i];
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        const { center: c, radius } = sphere.copy(geometry.boundingSphere).applyMatrix4(matrixWorld), away = Math.hypot(c.x - e[12], c.y - e[13], c.z - e[14]);
        if (radius < LARGE * away || !frustum.intersectsSphere(sphere)) continue;
        let seen = true;
        for (let o = list[i]; o; o = o.parent) if (!o.visible) { seen = false; break; }
        if (!seen) continue;
        near[i] = Math.max(0, away - radius); order.push(i);
      }
      order.sort(byDistance);
      for (const i of order) {
        const o = list[i];
        o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
        renderer.renderBufferDirect(camera, null, o.geometry, materials[o.material.side], o, null);
      }
      renderer.state.buffers.color.setMask(true);
    },
    dispose() { for (const k in materials) materials[k].dispose(); }
  };
}
