// The largest things of the world are drawn twice: first only how far they are, then as they look. The second time the graphics card already knows what is hidden
// and computes light only for the pixels that stay. Things merged by material can not be sorted from the nearest, so without this a place is lit several times over.
//   const depth = createDepth(renderer);   depth.gather(object) for everything in the scene, depth.draw(camera) into the target of the world, right after it was cleared
import * as THREE from 'three';

const LARGE = 0.12;   // radius against the distance from which a thing hides enough to be worth it

export function createDepth(renderer) {
  // A little further than the thing really is, so that the same pixel computed by another shader is never behind itself. A face right across the view has no slope, there only the units help:
  // they have to be more than what rounding makes, or the face is black
  const make = side => new THREE.ShaderMaterial({
    side, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 24, toneMapped: false,
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() {}'
  });
  const materials = { [THREE.FrontSide]: make(THREE.FrontSide), [THREE.BackSide]: make(THREE.BackSide), [THREE.DoubleSide]: make(THREE.DoubleSide) };
  // Branches and leaves cut out of a picture lie over each other the most. The first drawing cuts them out by the same picture
  const cut = new Map();
  const cutout = m => {
    let c = cut.get(m);
    if (!c) {
      cut.set(m, c = make(m.side));
      c.vertexShader = 'uniform mat3 turn; varying vec2 at; void main() { at = (turn * vec3(uv, 1.0)).xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
      c.fragmentShader = 'uniform sampler2D map; uniform float least; varying vec2 at; void main() { if (texture2D(map, at).a < least) discard; }';
      c.uniforms = { map: { value: m.map }, turn: { value: m.map.matrix }, least: { value: m.alphaTest } };
      m.addEventListener('dispose', function gone() { m.removeEventListener('dispose', gone); cut.delete(m); c.dispose(); });
    }
    c.uniforms.map.value = m.map; c.uniforms.turn.value = m.map.matrix; c.uniforms.least.value = m.alphaTest / m.opacity;
    return c;
  };
  const drawnBy = m => m.userData.holes ? m.userData.holes.depthOf(m.side) : m.alphaTest ? cutout(m) : materials[m.side];   // with holes of bullets in it, see holes.js
  const list = [], near = new Float64Array(1024), order = [], frustum = new THREE.Frustum(), both = new THREE.Matrix4(), sphere = new THREE.Sphere(), byDistance = (a, b) => near[a] - near[b];
  let count = 0;
  const hides = m => m.userData.holes || m.isMeshStandardMaterial && !m.transparent && (!m.alphaTest || m.map && !m.map.channel && !m.alphaToCoverage) && !m.alphaMap && !m.displacementMap && m.depthWrite && m.depthTest && m.visible && !(m.polygonOffset && m.polygonOffsetFactor < 0);
  const fits = object => object.isMesh && !object.isSkinnedMesh && !object.isInstancedMesh && !object.morphTargetInfluences?.length && object.layers.mask & 1 && !Array.isArray(object.material) && hides(object.material);
  return {
    // Materials that will be needed for these meshes, see ready.js
    pairs(meshes) { return meshes.filter(fits).map(o => [o, drawnBy(o.material)]); },
    clear() { count = 0; },
    gather(object) { if (fits(object)) list[count++] = object; },
    // only = nothing but things with holes, those are never drawn without this
    draw(camera, only = false) {
      list.length = count;
      frustum.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const e = camera.matrixWorld.elements;
      order.length = 0;
      for (let i = 0; i < count && i < near.length; i++) {
        const { geometry, matrixWorld } = list[i];
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        const { center: c, radius } = sphere.copy(geometry.boundingSphere).applyMatrix4(matrixWorld), away = Math.hypot(c.x - e[12], c.y - e[13], c.z - e[14]);
        if (radius < LARGE * away && !list[i].material.userData.holes || only && !list[i].material.userData.holes || !frustum.intersectsSphere(sphere)) continue;
        let seen = true;
        for (let o = list[i]; o; o = o.parent) if (!o.visible) { seen = false; break; }
        if (!seen) continue;
        near[i] = Math.max(0, away - radius) + (list[i].material.alphaTest ? 1e6 : 0); order.push(i);
      }
      order.sort(byDistance);
      for (const i of order) {
        const o = list[i];
        o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
        renderer.renderBufferDirect(camera, null, o.geometry, drawnBy(o.material), o, null);
      }
      renderer.state.buffers.color.setMask(true);
    },
    dispose() { for (const k in materials) materials[k].dispose(); for (const c of cut.values()) c.dispose(); cut.clear(); }
  };
}
