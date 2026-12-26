// Shows what is not drawn otherwise: boxes that stop people, shapes that bullets meet, parts of a body. For editors, the game itself never needs it.
//   const overlay = createOverlay(); scene.add(overlay.root);
//   overlay.boxes('walls', walls, '#4ea1ff'); overlay.shapes('wood', meshes, '#d9a05b'); overlay.show('walls', true); overlay.through = true;
//   const body = showBody(figure.targets, part => '#f00'); scene.add(body.root); body.follow();     in every frame, the parts move
import * as THREE from 'three';

// Colours of surfaces, the same in all lists and pictures
const KNOWN = { concrete: '#9aa3ad', wood: '#d9964a', metal: '#5aa9e6', glass: '#7ee0e8', plaster: '#e3d9c6', clay: '#d0694b', sand: '#e6cf7a', dirt: '#8f6a48', snow: '#f2f7ff', paper: '#f4efd9', cloth: '#c06fc9', plastic: '#ff7ab0', rubber: '#5d5f66', foam: '#b5e06a', leaves: '#5fbf5a', grass: '#7ccf4f', water: '#3f7fe0' };
const PALETTE = ['#ff5d5d', '#ffa23e', '#ffe14d', '#7ddc5a', '#3fd6b0', '#48b7ff', '#7b83ff', '#c56bff', '#ff6fc4', '#c9c9c9'];
export const paletteOf = i => PALETTE[i % PALETTE.length];
export function colorOf(name) {
  if (KNOWN[name]) return KNOWN[name];
  let sum = 0;
  for (const c of String(name)) sum = (sum * 31 + c.charCodeAt(0)) >>> 0;
  return paletteOf(sum);
}

const paint = (color, opacity, more) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, ...more });
const xyz = v => Array.isArray(v) ? v : [v.x, v.y, v.z];
const FACES = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5], EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

// All boxes as one geometry: { min, max } as vectors or [x, y, z]. order = FACES for sides, EDGES for lines
function boxesGeometry(boxes, order) {
  const points = new Float32Array(boxes.length * 24), index = new Uint32Array(boxes.length * order.length);
  boxes.forEach((b, i) => {
    const ends = [xyz(b.min), xyz(b.max)].map(e => e.map(v => Math.max(-200, Math.min(200, v))));   // some go on without end
    for (let k = 0; k < 8; k++) points.set([ends[k & 1][0], ends[k >> 1 & 1][1], ends[k >> 2][2]], (i * 8 + k) * 3);
    order.forEach((n, k) => { index[i * order.length + k] = i * 8 + n; });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(points, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// The same shape in the same place as another mesh, drawn by another material. What it is made of is shared, so a wall that was broken is seen broken
export function twin(mesh, material) {
  const o = mesh.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, material, 0) : new THREE.Mesh(mesh.geometry, material);
  if (mesh.isInstancedMesh) { o.instanceMatrix = mesh.instanceMatrix; o.count = mesh.count; }
  o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
  o.matrixWorld.copy(mesh.matrixWorld);
  o.frustumCulled = !mesh.isInstancedMesh;
  o.userData.of = mesh;
  return o;
}

export function createOverlay() {
  const root = new THREE.Group(), layers = new Map();   // name: { group, materials: [material, share of the opacity], own: [geometry] }
  let opacity = 0.28, through = false;
  root.name = 'overlay';
  function layer(name) {
    overlay.remove(name);
    const l = { group: new THREE.Group(), materials: [], own: [] };
    l.group.visible = false;
    root.add(l.group); layers.set(name, l);
    return l;
  }
  function add(l, object, share, order = 0) {
    object.raycast = () => {};
    object.renderOrder = 900 + order;
    if (!l.materials.some(([m]) => m === object.material)) l.materials.push([object.material, share]);
    l.group.add(object);
  }
  function refresh() {
    for (const { materials } of layers.values()) for (const [m, share] of materials) { m.opacity = Math.min(1, opacity * share); if (m.depthTest === through) { m.depthTest = !through; m.needsUpdate = true; } }
  }
  const lines = color => new THREE.LineBasicMaterial({ color, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const overlay = {
    root,
    has: name => layers.has(name),
    boxes(name, boxes, color) {
      const l = layer(name), sides = boxesGeometry(boxes, FACES), edges = boxesGeometry(boxes, EDGES);
      l.own.push(sides, edges);
      add(l, new THREE.Mesh(sides, paint(color, 1, { side: THREE.DoubleSide })), 1);
      add(l, new THREE.LineSegments(edges, lines(color)), 3.2, 1);
      refresh();
    },
    shapes(name, meshes, color) {
      const l = layer(name), skin = paint(color, 1), wire = paint(color, 1, { wireframe: true });
      for (const m of meshes) { add(l, twin(m, skin), 1); add(l, twin(m, wire), 1.4, 1); }
      refresh();
    },
    // Lines through points: [[x, y, z], ...], each one a list of its own
    paths(name, paths, color) {
      const l = layer(name), at = paths.flatMap(p => p.slice(1).flatMap((to, i) => [...p[i], ...to])), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      l.own.push(g);
      add(l, new THREE.LineSegments(g, lines(color)), 4, 1);
      refresh();
    },
    // The same small shape in many places
    marks(name, places, geometry, color, share = 2) {
      const l = layer(name), m = new THREE.InstancedMesh(geometry, paint(color, 1), Math.max(1, places.length)), place = new THREE.Matrix4();
      places.forEach((p, i) => m.setMatrixAt(i, place.makeTranslation(...p)));
      m.count = places.length; m.frustumCulled = false;
      l.own.push(geometry, m);
      add(l, m, share, 2);
      refresh();
    },
    // Puts one more object into a layer, or makes a new one of it
    put(name, object, share = 1) { const l = layers.get(name) ?? layer(name); l.own.push(object.geometry); add(l, object, share); refresh(); },
    show(name, on) { const l = layers.get(name); if (l) l.group.visible = on; },
    remove(name) {
      const l = layers.get(name);
      if (!l) return;
      l.group.removeFromParent();
      for (const g of l.own) g.dispose();
      for (const [m] of l.materials) m.dispose();
      layers.delete(name);
    },
    // Meshes that moved or have other shapes than when they were added
    refit() { root.traverse(o => { const of = o.userData.of; if (of) { o.geometry = of.geometry; o.matrixWorld.copy(of.matrixWorld); if (of.isInstancedMesh) o.count = of.count; } }); },
    get opacity() { return opacity; }, set opacity(v) { opacity = v; refresh(); },
    get through() { return through; }, set through(on) { through = on; refresh(); },   // seen through walls too
    clear() { for (const name of [...layers.keys()]) overlay.remove(name); }
  };
  return overlay;
}

// Parts of a body that bullets meet, in the colour that color(part) gives. follow() after the body has moved
export function showBody(targets, color) {
  const root = new THREE.Group(), materials = [], twins = [];
  for (const o of targets) {
    for (const [wireframe, opacity] of [[false, 0.38], [true, 0.5]]) {
      const m = paint(color(o.userData.part), opacity, { wireframe, depthTest: false }), t = twin(o, m);
      t.raycast = () => {}; t.renderOrder = 900 + wireframe; t.frustumCulled = false;
      materials.push(m); twins.push(t); root.add(t);
    }
  }
  return {
    root,
    follow() { for (const t of twins) { t.geometry = t.userData.of.geometry; t.matrixWorld.copy(t.userData.of.matrixWorld); } },
    dispose() { root.removeFromParent(); for (const m of materials) m.dispose(); }
  };
}
