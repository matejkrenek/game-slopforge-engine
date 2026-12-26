// Panes of glass, such as shop windows and balustrades. It comes apart into the pieces of one jigsaw: small ones around the hit, long ones away from it. They fall as a curtain, break once more on the ground and stay lying, and some teeth stay in the frame. Until then it stops people, never bullets or looks.
// A pane may hold a few bullets first, each one leaves a hole with cracks around it. A kick or somebody who runs into one breaks it always
//   const panes = createPanes(scene, { walls: person.walls });
//   panes.add({ mesh, from, count, size: [2, 2.4, 0.012], frame, target, wall, holds: 2, teeth: 'all' })
//     from, count = its corners in a merged mesh, frame = Matrix4 of its middle, target = what bullets hit, wall = the box that stops people, holds = bullets that only crack it, none unless asked, teeth = edges in a frame: 'all', 'bottom' or 'none'
//   panes.join(target, { mesh, from, count })     something on that pane, such as letters: it is gone with it
//   gun.target(target, 'glass', { through: 0.96, mark: panes.hit });   panes.meet([person, ...], dt) in every frame before they move;   panes.update(dt) after it;   panes.clear() = all of them whole again
//   panes.blast(at, reach, gun) breaks all that are near an explosion
//   panes.burst(id, bite) breaks one, or only cracks it when bite.c, with its pieces and sound. A broken pane and its pieces stay until clear()
//   panes.now = 12.5; panes.rewind(9); ... panes.resume();      now = any number that grows. Between rewind() and resume() only what broke before is broken, and what breaks then is whole again after it, for a replay
//   panes.onBreak = bite => send(bite);   panes.apply(bite)      the same in the game of somebody else. panes.onBurst = ({ id, point, area }) => sound
// How it falls apart is in shards.js, how glass looks in glass.js
import * as THREE from 'three';
import { clearGlass } from './glass.js';
import { throughPane } from './pane.js';
import { CORNERS, areaOf, cracked, middleOf, shatter, split } from './shards.js';

const { min, max, abs, sqrt, random, PI, floor, round, exp, hypot } = Math, G = 9.81;
const CRUMBS = 3000, SHARDS = 3600, HOLES = 60;            // lying around at once, then the oldest one goes
const PER = 18, LEAST = 24, WHOLE = 110;                   // crumbs of a square metre, of one pane at least and at most
const LINES = 110, V = CORNERS * 4, I = (CORNERS - 2) * 6 + CORNERS * 6;   // quads of the cracks around one hole, corners and indices of a shard: both sides and its rim
const AWAY = -100;                                         // m, where the box of a broken pane waits, under everything
const TOOTH = 0.17;                                        // m, how far a piece that stays in the frame may reach from it

// Things of which the oldest one makes place for a new one
function pool(most) {
  const p = { all: [], next: 0,
    add(q) { p.all[p.next] = q; q.slot = p.next; p.next = (p.next + 1) % most; return q; },
    lay(all, next) { p.all.splice(0, Infinity, ...all); p.all.forEach((q, i) => { q.slot = i; }); p.next = next ?? all.length % most; },
    // Those from before t, the oldest one first
    before(t) { return [...p.all.slice(p.next), ...p.all.slice(0, p.next)].filter(q => q.born <= t); } };
  return p;
}
const some = a => (random() - 0.5) * a;

export function createPanes(scene, { walls = [] } = {}) {
  const list = [], ids = new Map(), joined = new Map(), crumbs = pool(CRUMBS), shards = pool(SHARDS), holes = pool(HOLES);
  const o = new THREE.Object3D(), v = new THREE.Vector3(), w = new THREE.Vector3(), turn = new THREE.Quaternion(), spin = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), inverse = new THREE.Matrix4();
  let mesh = null, flat = null, lines = null, moving = false, kept = null;

  const still = (o, name) => { o.name = name; o.frustumCulled = false; o.castShadow = false; o.raycast = () => {}; o.matrixAutoUpdate = false; scene.add(o); return o; };
  function ready() {
    if (mesh) return;
    // A flat crumb with uneven corners, glass is green at its edges
    const g = new THREE.CylinderGeometry(0.5, 0.42, 0.3, 5, 1), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)), k = 1 + 0.28 * Math.sin(a * 2 + 1) + 0.14 * Math.sin(a * 3); P.setXYZ(i, P.getX(i) * k, P.getY(i), P.getZ(i) * k); }
    g.computeVertexNormals();
    mesh = still(new THREE.InstancedMesh(g.toNonIndexed(), new THREE.MeshStandardMaterial({ color: '#cfe6df', roughness: 0.12, metalness: 0.25, envMapIntensity: 1.6 }), CRUMBS), 'broken glass');
    mesh.count = 0; mesh.receiveShadow = true;
    // All shards are one mesh, each has the same number of corners. Its light comes from the way its sides face, so only places are sent to the graphics card
    const s = new THREE.BufferGeometry(), index = new Uint32Array(SHARDS * I), edge = new Float32Array(SHARDS * V);
    for (let i = 0; i < SHARDS; i++) {
      const at = i * V, C = CORNERS, face = [];
      for (let k = 1; k < C - 1; k++) face.push(at, at + k, at + k + 1, at + C, at + C + k + 1, at + C + k);
      for (let k = 0; k < C; k++) { const n = (k + 1) % C, f = at + 2 * C, b = at + 3 * C; face.push(f + k, b + k, b + n, f + k, b + n, f + n); }
      index.set(face, i * I); edge.fill(1, at + 2 * C, at + 4 * C);
    }
    s.setIndex(new THREE.BufferAttribute(index, 1)); s.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
    s.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SHARDS * V * 3), 3).setUsage(THREE.DynamicDrawUsage));
    s.setDrawRange(0, I);   // there is always something to draw, so that its shader is ready
    flat = still(new THREE.Mesh(s, clearGlass({ body: 0.05, edges: true, flatShading: true })), 'shards'); flat.renderOrder = 1;
    const c = new THREE.BufferGeometry(), quads = new Uint32Array(HOLES * LINES * 6);
    for (let i = 0; i < HOLES * LINES; i++) quads.set([0, 1, 2, 2, 1, 3].map(k => i * 4 + k), i * 6);
    c.setIndex(new THREE.BufferAttribute(quads, 1)); c.setAttribute('position', new THREE.BufferAttribute(new Float32Array(HOLES * LINES * 12), 3)); c.setAttribute('color', new THREE.BufferAttribute(new Float32Array(HOLES * LINES * 16), 4));
    c.setDrawRange(0, 6);
    lines = still(new THREE.Mesh(c, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, flatShading: true, roughness: 0.6 })), 'cracks in glass'); lines.renderOrder = 2;
    lines.material.forceSinglePass = true;
  }
  // The highest thing under a place
  function under(x, y, z) { let h = 0; for (const { min: a, max: b } of walls) if (b.y > h && b.y <= y && x > a.x && x < b.x && z > a.z && z < b.z) h = b.y; return h; }
  // It does not go into walls
  function stopped(x, y, z) { for (const { min: a, max: b } of walls) if (x > a.x && x < b.x && y > a.y && y < b.y - 0.02 && z > a.z && z < b.z) return true; return false; }

  const partsOf = p => [...p.mesh ? [p] : [], ...joined.get(p.target) ?? []];
  function vanish(p, when = panes.now) {
    p.broken = true; p.when = when;
    p.box ??= p.wall.clone();
    p.wall.min.y = AWAY - 1; p.wall.max.y = AWAY;
    p.target.layers.disableAll();
    for (const q of partsOf(p)) { const P = q.mesh.geometry.attributes.position; q.kept ??= P.array.slice(q.from * 3, (q.from + q.count) * 3); P.array.fill(0, q.from * 3, (q.from + q.count) * 3); P.addUpdateRange(q.from * 3, q.count * 3); P.needsUpdate = true; }
  }
  function mend(p) {
    if (!p.broken) return;
    p.broken = false;
    p.wall.copy(p.box); p.target.layers.set(0);
    for (const q of partsOf(p)) { const P = q.mesh.geometry.attributes.position; P.array.set(q.kept, q.from * 3); P.addUpdateRange(q.from * 3, q.count * 3); P.needsUpdate = true; }
  }

  // ---- A pane lies flat for shards.js: u along it, v up. Its middle is zero
  const along = p => p.size[2] <= p.size[0], wide = p => along(p) ? p.size[0] : p.size[2], thick = p => min(p.size[0], p.size[2]);
  const onto = (p, at) => { v.set(...at).applyMatrix4(inverse.copy(p.frame).invert()); const U = wide(p) / 2 - 0.001, H = p.size[1] / 2 - 0.001; return [max(-U, min(U, along(p) ? v.x : v.z)), max(-H, min(H, v.y))]; };
  const from = (p, [u, y], out = 0, to = new THREE.Vector3()) => (along(p) ? to.set(u, y, out) : to.set(out, y, u)).applyMatrix4(p.frame);
  // Turns what is drawn with x along, y up and z out of the pane into the world
  const stands = p => { const q = new THREE.Quaternion().setFromRotationMatrix(p.frame); return along(p) ? q : q.multiply(turn.setFromAxisAngle(UP, -PI / 2)); };

  function crack(id, { p: at }) {
    const p = list[id], hit = onto(p, at), made = cracked(wide(p), p.size[1], hit), q = holes.add({ id, hit, born: panes.now, points: new Float32Array(LINES * 12), colours: new Float32Array(LINES * 16) });
    let n = 0;
    const quad = (a, b, c, d, k, l) => { if (n >= LINES) return; [a, b, c, d].forEach((uv, i) => { from(p, uv, 0, v).toArray(q.points, (n * 4 + i) * 3); q.colours.set([0.86, 0.95, 0.92, i < 2 ? k : l], (n * 4 + i) * 4); }); n++; };
    // The crushed glass around the hole and the hole itself
    for (let i = 0; i < 12; i++) { const at = (a, r) => [hit[0] + Math.cos(a) * r, hit[1] + Math.sin(a) * r], a = i / 12 * 2 * PI, b = (i + 1) / 12 * 2 * PI, r = 0.013 + 0.012 * random(); quad(at(a, 0.0045), at(b, 0.0045), at(a, r), at(b, r), 0.95, 0.25); }
    for (const { points, thick } of made) for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, x = -(b[1] - a[1]) / l, y = (b[0] - a[0]) / l, k = 1 - i / points.length * 0.7, h = thick / 2 * k;
      quad([a[0] - x * h, a[1] - y * h], [a[0] + x * h, a[1] + y * h], [b[0] - x * h * 0.8, b[1] - y * h * 0.8], [b[0] + x * h * 0.8, b[1] + y * h * 0.8], 0.75 * k, 0.6 * k);
    }
    draw(q);
  }
  // The cracks of one hole, nothing once its pane is broken
  function draw(q) {
    const { position: P, color: C } = lines.geometry.attributes, a = q.slot * LINES * 12, c = q.slot * LINES * 16;
    if (list[q.id].broken) P.array.fill(0, a, a + LINES * 12); else P.array.set(q.points, a);
    C.array.set(q.colours, c);
    P.addUpdateRange(a, LINES * 12); C.addUpdateRange(c, LINES * 16); P.needsUpdate = C.needsUpdate = true;
    lines.geometry.setDrawRange(0, max(1, holes.all.length) * LINES * 6);
  }
  const holesOf = id => holes.all.filter(q => q.id === id);

  // at = where it was hit in the pane, way = where that went, strong = m/s the pieces nearby get
  function scatter(id, { p: at, w: way, k: strong }) {
    const p = list[id], W = wide(p), H = p.size[1], hit = onto(p, at), old = holesOf(id), t = min(0.012, max(0.004, thick(p))), q0 = stands(p), teeth = p.teeth ?? 'all';
    for (const l of shatter(W, H, [hit, ...old.map(q => q.hit)], random, teeth)) {
      const c = middleOf(l), far = hypot(c[0] - hit[0], c[1] - hit[1]), near = exp(-far * 2.2), r = max(...l.map(([a, b]) => hypot(a - c[0], b - c[1])));
      // Pieces that sit in the frame and do not reach far out of it
      const sits = far > 0.22 && (teeth !== 'none' && l.every(q => q[1] + H / 2 < TOOTH) && l.some(q => q[1] + H / 2 < 1e-4) || teeth === 'all' && ([-1, 1].some(s => l.every(q => W / 2 - s * q[0] < TOOTH) && l.some(q => W / 2 - s * q[0] < 1e-4)) || l.every(q => H / 2 - q[1] < TOOTH) && l.some(q => H / 2 - q[1] < 1e-4))) && random() < 0.55;
      const s = piece(l.map(([a, b]) => [a - c[0], b - c[1]]), t, from(p, c), q0.clone());
      s.turn.premultiply(turn.setFromAxisAngle(w.set(some(1), some(1), some(1)).normalize(), (sits ? 0.02 : 0.05) * random()));   // not one mirror any more
      if (sits) { s.still = true; place(s); continue; }
      const push = strong * near * (0.5 + 0.7 * random());
      s.v.set(way[0], way[1] * 0.4, way[2]).multiplyScalar(push).add(w.set(some(0.5), some(0.2), some(0.5)));
      if (hypot(way[0], way[2]) < 0.1) s.v.x += some(0.6);
      s.axis.set(some(1), some(0.5), some(1)).normalize(); s.spin = some(2.4 + 9 * near) / sqrt(max(0.08, r) * 6);
      s.wait = near > 0.45 ? 0.012 * random() : 0.03 + far * 0.055 + 0.13 * random() ** 2;   // the cracks run through it from there and then it comes down as a curtain
    }
    const many = floor(max(LEAST, min(WHOLE, W * H * PER)));
    for (let i = 0; i < many; i++) {
      const a = random() * 6.3, d = i % 3 ? random() ** 2 * 0.5 : random() * max(W, H) * 0.6, u = [hit[0] + Math.cos(a) * d, hit[1] + Math.sin(a) * d];
      if (abs(u[0]) > W / 2 || abs(u[1]) > H / 2) continue;
      const near = exp(-d * 1.7);
      crumb(from(p, u), w.set(way[0], way[1] * 0.4, way[2]).multiplyScalar(strong * near * (0.4 + 0.8 * random())).add(v.set(some(1), random() * 0.5, some(1)).multiplyScalar(0.7 + 1.6 * near)), min(0.12, d * 0.05));
    }
    moving = true;
  }
  function crumb(at, speed, wait = 0) {
    const q = crumbs.add({ at, v: speed.clone(), turn: new THREE.Quaternion().setFromAxisAngle(w.set(some(1), some(1), some(1)).normalize(), random() * 6), axis: new THREE.Vector3(some(1), some(1), some(1)).normalize(), spin: some(24), size: 0.005 + 0.015 * random() ** 2, low: 0, still: false, hops: 0, born: panes.now, wait });
    const drop = sqrt(2 * max(0.05, at.y) / G) * 0.8;   // it lands about here
    q.low = under(at.x + q.v.x * drop, at.y, at.z + q.v.z * drop) + q.size * 0.16;
    mesh.count = crumbs.all.length; moving = true;
  }
  // l = its corners around its middle, x along, y up
  function piece(l, t, at, q) {
    const s = shards.add({ l, t, at, turn: q, v: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), spin: 0, wait: 0, hops: 0, still: false, lies: null, born: panes.now, r: max(...l.map(([a, b]) => hypot(a, b))) });
    flat.geometry.setDrawRange(0, max(1, shards.all.length) * I); moving = true;
    return s;
  }
  // Writes the corners of a shard
  function place(s) {
    const P = flat.geometry.attributes.position.array, at = s.slot * V * 3, C = CORNERS;
    for (let k = 0; k < C; k++) {
      const [a, b] = s.l[min(k, s.l.length - 1)];
      for (const side of [0, 1]) { v.set(a, b, (side ? -1 : 1) * s.t / 2).applyQuaternion(s.turn).add(s.at); for (const row of [side, side + 2]) { const i = at + (row * C + k) * 3; P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; } }
    }
  }
  const put = q => { o.position.copy(q.at); o.quaternion.copy(q.turn); o.scale.setScalar(q.size); o.updateMatrix(); mesh.setMatrixAt(q.slot, o.matrix); };
  // Only what changed goes to the graphics card
  function changed(a, from, to, n) { if (to > from) { a.addUpdateRange(from * n, (to - from) * n); a.needsUpdate = true; } }

  // How far the lowest corner is under the middle
  function reach(s) { let low = 0; for (const [a, b] of s.l) low = min(low, v.set(a, b, 0).applyQuaternion(s.turn).y); return -low + s.t / 2; }
  function fall(s, dt) {
    s.v.y -= G * dt; s.v.multiplyScalar(1 - 0.35 * dt);
    const { x, z } = s.at;
    s.at.addScaledVector(s.v, dt);
    if (s.lies) {
      // It lies down and slides a little
      s.turn.slerp(s.lies, min(1, dt * 16)); s.at.y = max(s.at.y, s.low); s.v.x *= 1 - min(1, 9 * dt); s.v.z *= 1 - min(1, 9 * dt); s.v.y = max(0, s.v.y);
      if ((s.slides -= dt) <= 0) { s.at.y = s.low; s.turn.copy(s.lies); s.still = true; }
      return;
    }
    s.turn.premultiply(turn.setFromAxisAngle(s.axis, s.spin * dt));
    if ((s.look = (s.look ?? 0) - 1) < 0) { s.look = 3; if (stopped(s.at.x, s.at.y, s.at.z)) { s.at.x = x; s.at.z = z; s.v.x *= -0.25; s.v.z *= -0.25; } s.low = under(s.at.x, s.at.y + 0.1, s.at.z); }
    if (s.v.y > 0 || s.at.y - reach(s) > s.low) return;
    const speed = -s.v.y;
    // A large one breaks once more
    if (s.hops < 3 && (s.r > 0.085 && speed > 1.6 || s.r > 0.15 && speed > 0.5)) {
      const parts = split(s.l), { slot } = s;
      for (const [i, l] of parts.entries()) {
        const c = middleOf(l), at = v.set(c[0], c[1], 0).applyQuaternion(s.turn).add(s.at).clone(), own = l.map(([a, b]) => [a - c[0], b - c[1]]);
        let q = s;
        if (i) q = piece(own, s.t, at, s.turn.clone()); else { s.l = own; s.at.copy(at); s.r = max(...own.map(([a, b]) => hypot(a, b))); }
        q.born = s.born; q.hops = s.hops + 1; q.low = s.low;
        q.v.set(s.v.x * 0.5 + some(1.9), speed * (0.08 + 0.16 * random()), s.v.z * 0.5 + some(1.9));
        q.axis.set(some(1), some(0.3), some(1)).normalize(); q.spin = some(16);
        q.at.y = max(q.at.y, q.low + reach(q));
      }
      s.slot = slot;
      if (random() < 0.5) crumb(s.at.clone().setY(s.low + 0.02), w.set(some(2.4), 0.6 + random(), some(2.4)));
      return;
    }
    s.at.y = s.low + reach(s);
    if (++s.hops < 4 && speed > 1.1) { s.v.set(s.v.x * 0.6 + some(0.5), speed * (0.1 + 0.18 * random()), s.v.z * 0.6 + some(0.5)); s.spin *= -0.6; return; }
    // Flat on either side, turned any way
    const up = v.set(0, 0, 1).applyQuaternion(s.turn).y < 0 ? -1 : 1, to = w.set(some(0.05), up, some(0.05)).normalize();
    spin.setFromUnitVectors(v.set(0, 0, 1).applyQuaternion(s.turn), to);
    s.lies = spin.clone().multiply(s.turn).normalize(); s.low += s.t / 2 + 0.001 + 0.005 * random(); s.slides = 0.3; s.v.y = 0;
  }
  // Everything at once: other pieces than now
  function lay(old) {
    crumbs.lay(...old.crumbs); shards.lay(...old.shards); holes.lay(...old.holes);
    if (!mesh) return;   // a map without a pane
    moving = true;
    mesh.count = crumbs.all.length;
    crumbs.all.forEach(put); changed(mesh.instanceMatrix, 0, crumbs.all.length, 16);
    shards.all.forEach(place); changed(flat.geometry.attributes.position, 0, shards.all.length, V * 3); flat.geometry.setDrawRange(0, max(1, shards.all.length) * I);
    holes.all.forEach(draw);
    if (!shards.all.length) { flat.geometry.attributes.position.array.fill(0, 0, V * 3); changed(flat.geometry.attributes.position, 0, 1, V * 3); }
    if (!holes.all.length) { const P = lines.geometry.attributes.position; P.array.fill(0, 0, LINES * 12); changed(P, 0, 1, LINES * 12); lines.geometry.setDrawRange(0, 6); }
  }
  const NONE = { crumbs: [[]], shards: [[]], holes: [[]] };

  const panes = {
    list, now: 0, onBreak: null, onBurst: null,
    counts: () => true,      // counts(gun or person) = false: what it breaks is told by somebody else, apply() does it
    get mesh() { return mesh; },
    get broken() { return list.flatMap((p, i) => p.broken ? [i] : []); },
    get shards() { return shards.all; }, get holes() { return holes.all; },
    add(p) {
      ready();
      list.push(Object.assign(p, { broken: false }));
      ids.set(p.target, list.length - 1);
    },
    join(target, part) { if (!joined.has(target)) joined.set(target, []); joined.get(target).push(part); },
    // For `mark` of gun.target()
    hit({ object, point, way, speed }, gun) {
      const id = ids.get(object);
      if (id !== undefined && panes.counts(gun)) smash(id, point.toArray(), way.toArray(), min(7, 1.5 + speed / 90), holesOf(id).length < (list[id].holds ?? 0));
      return true;   // nothing is left to put a mark on
    },
    // Something exploded: every pane within `reach` m breaks. gun = as for counts()
    blast(at, reach, gun) {
      if (!panes.counts(gun)) return;
      list.forEach((p, id) => {
        if (p.broken) return;
        const near = new THREE.Vector3().copy(at).clamp(p.wall.min, p.wall.max), far = near.distanceTo(at);
        if (far < reach) smash(id, near.toArray(), near.clone().sub(at).normalize().toArray(), 7 - 5 * far / reach);
      });
    },
    // Whoever comes quickly goes through, and so does a foot
    meet(people, dt) {
      for (const person of people) {
        if (person.led || !panes.counts(person)) continue;
        const { x, y, z } = person.position, { vx, vz } = person.gait, blow = person.striking, foot = blow && blow.t > (blow.kind.lands ?? 0.2) * 0.9 && blow.t < (blow.kind.lands ?? 0.2) + 0.12;
        for (let id = 0; id < list.length; id++) {
          const p = list[id];
          if (p.broken) continue;
          const way = throughPane(p.wall, { x, y, z, vx, vz, height: person.height, yaw: person.yaw, kicks: foot }, dt);
          if (way) smash(id, [min(p.wall.max.x, max(p.wall.min.x, x)), min(p.wall.max.y, y + 1.1), min(p.wall.max.z, max(p.wall.min.z, z))], [way.x, 0, way.z], way.speed * 0.75);
        }
      }
    },
    burst(id, bite) {
      const p = list[id];
      if (!p || p.broken) return;
      if (bite.c) { crack(id, bite); return; }
      vanish(p); scatter(id, bite); holesOf(id).forEach(draw);
      panes.onBurst?.({ id, point: v.set(...bite.p).clone(), area: wide(p) * p.size[1] });
    },
    // { i: number of the pane, p: place, w: way, k: m/s, c: 1 = only a hole with cracks }
    apply(bite) { panes.burst(bite.i, bite); },
    rewind(t) {
      panes.resume();
      kept = { crumbs: [[...crumbs.all], crumbs.next], shards: [[...shards.all], shards.next], holes: [[...holes.all], holes.next], broken: list.map(p => p.broken ? p.when : null) };
      for (const p of list) if (p.when > t) mend(p);
      lay({ crumbs: [crumbs.before(t)], shards: [shards.before(t)], holes: [holes.before(t)] });
    },
    resume() {
      if (!kept) return;
      const { broken, ...old } = kept;
      kept = null;
      list.forEach((p, i) => { mend(p); if (broken[i] !== null) vanish(p, broken[i]); });
      lay(old);
    },
    clear() { kept = null; list.forEach(mend); lay(NONE); },
    update(dt) {
      if (!moving || !dt) return;
      moving = false;
      let a = CRUMBS, b = 0;
      for (const q of crumbs.all) {
        if (q.still) continue;
        moving = true; a = min(a, q.slot); b = max(b, q.slot + 1);
        if ((q.wait -= dt) > 0) { put(q); continue; }
        q.v.y -= G * dt; q.v.multiplyScalar(1 - 0.25 * dt);
        q.at.addScaledVector(q.v, dt);
        q.turn.premultiply(turn.setFromAxisAngle(q.axis, q.spin * dt));
        if (q.at.y <= q.low) {
          q.at.y = q.low;
          if (++q.hops > 3 || abs(q.v.y) < 0.6) { q.still = true; q.turn.setFromAxisAngle(UP, random() * 2 * PI); } else { q.v.set(q.v.x * 0.55, -q.v.y * (0.12 + 0.2 * random()), q.v.z * 0.55); q.spin *= 0.6; }
        }
        put(q);
      }
      if (b) changed(mesh.instanceMatrix, a, b, 16);
      let c = SHARDS, d = 0;
      for (const s of [...shards.all]) {
        if (s.still || shards.all[s.slot] !== s) { if (!s.drawn && s.still) { s.drawn = true; place(s); c = min(c, s.slot); d = max(d, s.slot + 1); } continue; }
        moving = true; c = min(c, s.slot); d = max(d, s.slot + 1);
        if ((s.wait -= dt) <= 0) fall(s, dt);
        place(s);
      }
      if (moving) for (const s of shards.all) if (!s.still && !s.seen) { s.seen = true; place(s); c = min(c, s.slot); d = max(d, s.slot + 1); }   // new ones of this moment
      changed(flat.geometry.attributes.position, c, d, V * 3);
    }
  };
  const short = l => l.map(x => round(x * 1e3) / 1e3);
  function smash(i, p, way, strong, only = false) { const bite = { i, p: short(p), w: short(way), k: round(strong * 100) / 100, ...only && { c: 1 } }; panes.apply(bite); panes.onBreak?.(bite); }
  return panes;
}
