// Things from the world (trees, rocks, buildings) as models. The shapes are in world/things.js, a new thing shows up here by itself
import * as THREE from 'three';
import { KINDS, BUILDINGS, BUILDING_NAMES } from '../world/things.js';
import { SHAPES, flat } from '../world/shapes.js';

const { sin, max } = Math, GROUPS = { trees: 'Trees', rocks: 'Rocks', plants: 'Plants', relics: 'Graves and masonry' };

// Builds a thing into a bone; equal shapes and colours share material and geometry
function put(kit, bone, kind, [x, z, rot] = [0, 0, 0], store = {}) {
  const box = kit.group(bone, x, 0, z);
  box.rotation.y = rot;
  for (const [shape, color, at, size, turn, light, extra] of KINDS[kind].parts) {
    const c = KINDS[kind].tint ? new THREE.Color(color).multiply(new THREE.Color('#8fbf5a')) : new THREE.Color(color), id = c.getHexString() + !!light;
    const geo = store[shape + extra] ??= flat(SHAPES[shape](extra));
    kit.add(box, geo, store[id] ??= light ? new THREE.MeshBasicMaterial({ color: c }) : Object.assign(kit.mat(c, 0.9), { flatShading: true }), at, size, turn);
  }
}
const height = kind => max(...KINDS[kind].parts.map(([, , at, size]) => at[1] + size[1] / 2));
const model = (id, name, kind, tall, wide, build, sway) => ({
  id, name, kind, type: 'prop',
  build(kit) { build(kit, kit.bone(kit.root, 'thing')); return { rootBone: 'thing' }; },
  anims: {
    'Idle': () => ({}),
    ...(sway ? { 'In the wind': t => ({ thing: [sin(t * 1.3) * 0.03, 0, sin(t * 1.7) * 0.05] }) } : {}),
    'Turns': t => ({ thing: [0, t * 0.5, 0] })
  },
  labels: { thing: 'Whole thing' },
  view: { cam: [wide * 0.8, tall * 0.75 + wide * 0.75, wide * 1.5], target: [0, tall * 0.45, 0] }
});

export default [
  ...Object.entries(KINDS).map(([id, k]) => { const h = height(id); return model('thing-' + id, k.name, GROUPS[k.group], h, max(1.6, h) * 1.25, (kit, bone) => put(kit, bone, id), k.sway); }),
  ...Object.entries(BUILDINGS).map(([id, plan]) => model('building-' + id, BUILDING_NAMES[id] ?? id, 'Buildings', 3.5, 10, (kit, bone) => { const store = {}; for (const [kind, x, z, rot = 0] of plan) put(kit, bone, kind, [x, z, rot], store); }))
];
