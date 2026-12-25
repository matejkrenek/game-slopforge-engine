// Where exactly bullets hit and whether it is where the eye sees something, for tuning of shapes that bullets meet. For editors and debug menus, the game itself never needs it.
//   const impacts = createImpacts(scene, { place: () => ({ scene, targets }), figures: () => [figure] });     place = what stands still, targets = everything in it that stops bullets
//   gun.onStruck = hit => impacts.add(hit, { main: true, own: figure of who shoots });     impacts.frame(camera) in every frame;     impacts.moved() after another place came
// Each one is { kind, point, from, gap, surface, part, thick }: kind = 'exact', 'near' (up to 8 cm), 'off' = the bullet met a shape where nothing is seen, 'missed' = it flew through something that is seen there.
//   gap = m from the shape to what is seen, across the surface, above zero = the shape is in front of it, null = nothing is seen near. part = of a figure
import * as THREE from 'three';
import { seenIn } from './compare.js';
import { twin } from './hitboxes.js';
import { createPierce } from './pierce.js';

export const KINDS = { exact: '#62ff57', near: '#ffd23e', off: '#ff3b30', missed: '#ff4fd8' };
const EXACT = 0.03, NEAR = 0.08, WIDE = 0.6, SKIN = 0.2;                 // m between the shape and what is seen, m around the hit where it is looked for in a place and on a body
const MOST = 60, SIZE = 0.0045, LEAST = 0.007, LONG = 6, BODY = 1.3;      // marks at once, radius of a mark for a metre of distance, the least one in m, s the shape that was hit is shown, m around the middle of a body
const ray = new THREE.Raycaster(), v = new THREE.Vector3(), w = new THREE.Vector3(), m4 = new THREE.Matrix4(), color = new THREE.Color();

const kindOf = gap => gap === null || Math.abs(gap) > NEAR ? 'off' : Math.abs(gap) > EXACT ? 'near' : 'exact';
const drawn = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
// The part of a body where a bone of its clothes or hands is
const partOf = bone => {
  const [, side, name] = bone.match(/^(Left|Right)?(.*)$/), part = { Foot: 'foot', ToeBase: 'foot', Leg: 'shin', UpLeg: 'thigh', Hips: 'pelvis', Head: 'head', Neck: 'neck', Arm: 'arm', ForeArm: 'fore', ForeArmRoll: 'fore' }[name] ?? (/^(Spine|Shoulder)/.test(name) ? 'chest' : 'hand');
  return side ? part + '_' + side[0] : part;
};
const flat = more => new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, ...more });

export function createImpacts(scene, { place, figures }) {
  const root = new THREE.Group(), list = [], bodies = new WeakMap();
  const marks = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), flat({ opacity: 0.95 }), MOST);
  const cores = new THREE.InstancedMesh(marks.geometry, flat({ opacity: 0.95 }), MOST);   // white in the middle, a mark is seen on its own shape too
  const paths = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  let seen = null, shapes = [], left = 0, changed = false;
  root.name = 'impacts';
  marks.setColorAt(0, color); marks.count = cores.count = 0;
  for (const name of ['position', 'color']) paths.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MOST * 6), 3));
  paths.geometry.setDrawRange(0, 0);
  for (const [o, order] of [[paths, 901], [marks, 902], [cores, 903]]) { o.frustumCulled = false; o.renderOrder = order; o.raycast = () => {}; root.add(o); }
  scene.add(root);

  // --- What is seen
  // Clothes and hands of a figure as they are bent now
  function skinOf(figure) {
    if (!bodies.has(figure)) bodies.set(figure, createPierce(() => {
      const all = [];   // clothes and weapons with other hands may have changed since the last hit
      for (const root of new Set([figure.body.root, figure.arms?.root])) if (root && drawn(root)) root.traverse(o => { if (o.isSkinnedMesh && drawn(o)) all.push(o); });
      return all;
    }));
    return bodies.get(figure);
  }
  const across = (normal, way) => Math.abs(normal.dot(way));
  const faceOf = h => v.copy(h.face.normal).transformDirection(h.object.matrixWorld);
  // The nearest of all places where the way of the bullet meets the clothes
  function gapOnBody(figure, { point, way, normal }) {
    const skin = skinOf(figure), at = new THREE.Vector3();
    let best = null;
    skin.moved();
    for (let d = -SKIN; d < SKIN;) {
      const hit = skin.find(at.copy(point).addScaledVector(way, d), way, SKIN - d);
      if (!hit) break;
      d += hit.distance;
      if (best === null || Math.abs(d) < Math.abs(best)) best = d;
      d += 0.002;
    }
    return best === null ? null : best * across(normal, way);
  }
  function gapInPlace({ point, way, normal }) {
    let best = null;
    for (const { distance } of seen.all(w.copy(point).addScaledVector(way, -WIDE).clone(), way, 2 * WIDE)) if (best === null || Math.abs(distance - WIDE) < Math.abs(best)) best = distance - WIDE;
    return best === null ? null : best * across(normal, way);
  }

  // --- What it flew through before: seen, but no shape for bullets is there
  const targetsOn = (targets, from, way, far) => { ray.set(from, way); ray.near = 0; ray.far = far; return ray.intersectObjects(targets, false); };
  function* missed(from, way, far, own) {
    const start = 0.15, at = from.clone().addScaledVector(way, start), long = far - start;
    if (long <= NEAR) return;
    const shapes = targetsOn(place().targets, at, way, far + WIDE);
    let hidden = 0;
    while (hidden < long) {   // one after another
      const next = seen.first(v.copy(at).addScaledVector(way, hidden).clone(), way, long - hidden, true);
      if (!next) break;
      const d = hidden + next.distance, k = across(faceOf(next), way);
      if ((long - d) * k > NEAR && !shapes.some(t => Math.abs(t.distance - d) * k < NEAR)) { yield { point: next.point.clone(), object: next.object.userData.of }; break; }
      hidden = d + 0.01;
    }
    for (const figure of figures()) {
      if (figure === own || !drawn(figure.body.root)) continue;
      const middle = v.setFromMatrixPosition(figure.targets[0].matrixWorld), along = Math.max(0, Math.min(far, w.copy(middle).sub(from).dot(way)));
      if (w.copy(from).addScaledVector(way, along).distanceTo(middle) > BODY || targetsOn(figure.targets, from, way, far + WIDE).length) continue;
      const skin = skinOf(figure);
      skin.moved();
      const enter = skin.find(at, way, long);
      if (!enter) continue;
      const leave = skin.find(v.copy(enter.point).addScaledVector(way, 0.002).clone(), way, 1);
      yield { point: enter.point, figure, part: partOf(enter.bone), thick: leave ? leave.distance + 0.002 : 0 };
    }
  }

  // --- What is drawn
  function put(one) {
    list.push(one);
    if (list.length > MOST) list.shift();
    changed = true;
    return one;
  }
  // The shape itself as it stood when it was hit, the other parts of a body fainter
  function frame(object, figure, kind) {
    bare();
    const add = (mesh, material) => { const o = twin(mesh, material); o.raycast = () => {}; o.frustumCulled = false; o.renderOrder = 900; shapes.push(o); root.add(o); };
    if (!figure) { if (object) add(object, flat({ color: KINDS[kind], wireframe: true, opacity: 0.4 })); left = LONG; return; }
    // A body has so many triangles that lines alone would cover it
    const paint = (color, k) => [flat({ color, opacity: 0.3 * k }), flat({ color, opacity: 0.12 * k, wireframe: true })], hit = paint(KINDS[kind], 1), rest = paint('#ffffff', 0.16);
    for (const mesh of figure.targets) for (const m of mesh === object ? hit : rest) add(mesh, m);
    left = LONG;
  }
  function bare() { for (const m of new Set(shapes.map(o => o.material))) m.dispose(); for (const o of shapes) o.removeFromParent(); shapes = []; }
  function redraw() {
    const { position, color: tint } = paths.geometry.attributes;
    list.forEach((one, i) => {
      color.set(KINDS[one.kind]); marks.setColorAt(i, color);
      one.from.toArray(position.array, i * 6); one.point.toArray(position.array, i * 6 + 3);
      for (const n of [0, 3]) color.toArray(tint.array, i * 6 + n);
    });
    position.needsUpdate = tint.needsUpdate = marks.instanceColor.needsUpdate = true;
    paths.geometry.setDrawRange(0, list.length * 2); marks.count = cores.count = list.length;
    changed = false;
  }

  const impacts = {
    root, list,
    // main = its shape is shown. own = the figure of who shoots, bullets begin in its hands. Gives everything new: first what the bullet flew through, then the hit
    add(hit, { main = false, own = null, ...more } = {}) {
      seen ??= seenIn(place().scene);
      const { object, surface, point, way, distance, out } = hit, from = point.clone().addScaledVector(way, -distance), figure = figures().find(f => f.targets.includes(object)) ?? null, fresh = [];
      for (const one of missed(from, way, distance, own)) {
        if (list.some(o => o.kind === 'missed' && o.point.distanceTo(one.point) < 0.01)) continue;   // the same bullet told about it when it met something before
        fresh.push(put({ kind: 'missed', from, gap: null, surface: null, part: null, thick: 0, main, ...one, ...more }));
      }
      const gap = figure ? gapOnBody(figure, hit) : gapInPlace(hit);
      fresh.push(put({ kind: kindOf(gap), point: point.clone(), from, gap, surface, part: figure ? object.userData.part : null, thick: out ? out.thick : 0, through: !!out, object, figure, main, ...more }));
      const worst = fresh.find(o => o.figure) ?? fresh.at(-1);
      if (main) frame(worst.kind === 'missed' ? null : worst.object, worst.figure, worst.kind);
      return fresh;
    },
    // Marks are of the same size on the screen from everywhere
    frame(camera, dt) {
      if (changed) redraw();
      if (shapes.length && (left -= dt) <= 0) bare();
      const eye = v.setFromMatrixPosition(camera.matrixWorld);
      list.forEach((one, i) => { const r = Math.max(LEAST, eye.distanceTo(one.point) * SIZE); marks.setMatrixAt(i, m4.makeScale(r, r, r).setPosition(one.point)); cores.setMatrixAt(i, m4.makeScale(r * 0.5, r * 0.5, r * 0.5).setPosition(one.point)); });
      marks.instanceMatrix.needsUpdate = cores.instanceMatrix.needsUpdate = true;
    },
    clear() { list.length = 0; bare(); changed = true; },
    // Something else stands there now
    moved() { seen = null; impacts.clear(); },
    dispose() { bare(); root.removeFromParent(); for (const o of [marks, cores, paths]) { o.geometry.dispose(); o.material.dispose(); } marks.dispose(); cores.dispose(); }
  };
  return impacts;
}
