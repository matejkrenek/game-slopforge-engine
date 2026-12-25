// Is a bullet stopped by just what is seen? Looks around from many places and compares both. For editors.
//   const seen = seenIn(scene, { without: targets nobody sees }); seen.first(from, way, 50) = what the eye meets
//   const work = compare({ seen, targets, spots, area }); for (;;) { const { done, value } = work.next(); ... }     value = how far it is, 0 to 1, in the end the list
import * as THREE from 'three';
import { twin } from './hitboxes.js';
import { quicken } from './triangles.js';

const NEAR = 0.08, FAR = 30, HIGH = 3.2, EYES = [1.55, 0.7], WAYS = 90, CELL = 1.5, SPOTS = 70;   // m that do not matter, m, m above which nobody looks, heights of the eyes, rays from each of them, m that are one finding, places
const ray = new THREE.Raycaster();

const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
// What only lies on something else, or has holes in its picture: it is seen, but nobody wonders when a bullet does not stop there
const soft = m => m.transparent || m.alphaTest > 0 || m.polygonOffset || !m.isMeshStandardMaterial;

// Everything that is seen in a scene, also what does not answer to rays itself. materialOf(mesh) = its own material when another one is on it now
export function seenIn(scene, { without = null, materialOf = o => o.material } = {}) {
  const list = [];
  scene.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || !o.geometry.attributes.position || Array.isArray(materialOf(o)) || o.userData.of) return;
    const m = materialOf(o);
    if (!m.visible || m.colorWrite === false || !shown(o) || without?.(o) || o.isInstancedMesh && !o.count) return;
    const t = twin(o, m);
    if (o.isInstancedMesh) t.computeBoundingSphere();
    list.push(quicken(t));
  });
  const all = (from, way, far) => { ray.set(from, way); ray.near = 0; ray.far = far; return ray.intersectObjects(list, false); };
  return {
    list, all,
    first(from, way, far = 200, solid = false) { return all(from, way, far).find(h => !solid || !soft(h.object.material)) ?? null; }
  };
}

export function* compare({ seen, targets, spots, area = null }) {
  const found = new Map(), way = new THREE.Vector3(), from = new THREE.Vector3(), step = Math.max(1, spots.length / SPOTS), places = [];
  for (let i = 0; i < spots.length; i += step) places.push(spots[Math.floor(i)]);
  const inside = p => !area || p.x > area.min[0] - 0.5 && p.x < area.max[0] + 0.5 && p.z > area.min[1] - 0.5 && p.z < area.max[1] + 0.5 && p.y < HIGH;
  function note(kind, hit, gap) {
    // Shapes for bullets are one for each thing, but what is seen is often one mesh for all of a material
    const { point } = hit, key = kind + (hit.object.userData.of ?? hit.object).id + (kind === 'open' ? [point.x, point.z].map(v => Math.round(v / CELL)).join() : '');
    const one = found.get(key) ?? { kind, point: point.clone(), from: from.clone(), gap: 0, times: 0, object: hit.object.userData.of ?? hit.object };
    one.times++;
    if (gap > one.gap) { one.gap = gap; one.point.copy(point); one.from.copy(from); }
    found.set(key, one);
  }
  for (const [n, [x, z]] of places.entries()) {
    yield n / places.length;
    for (const y of EYES) for (let i = 0; i < WAYS; i++) {
      const up = 1 - 2 * (i + 0.5) / WAYS, round = Math.sqrt(1 - up * up), turn = i * 2.39996 + n;
      from.set(x, y, z); way.set(Math.cos(turn) * round, up, Math.sin(turn) * round);
      const eyes = seen.all(from, way, FAR), eye = eyes.find(h => !soft(h.object.material));
      ray.set(from, way); ray.near = 0; ray.far = FAR;
      const bullet = ray.intersectObjects(targets, false)[0];
      // How far apart they are across the surface, not along the ray, else everything seen from a small angle would be wrong
      const apart = (a, b) => (b?.distance ?? FAR) - a.distance, across = hit => Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(way));
      if (eye && inside(eye.point) && apart(eye, bullet) * across(eye) > NEAR) note('open', eye, apart(eye, bullet));
      else if (bullet && inside(bullet.point) && !eyes.some(h => Math.abs(h.distance - bullet.distance) * across(bullet) < NEAR) && apart(bullet, eyes[0]) * across(bullet) > NEAR && !(eyes[0]?.distance < bullet.distance)) note('air', bullet, apart(bullet, eyes[0]));
    }
  }
  return [...found.values()].filter(f => f.times > 1).sort((a, b) => b.times - a.times);
}
