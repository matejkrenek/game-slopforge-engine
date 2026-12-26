// Panes of toughened glass, such as shop windows and balustrades: a bullet, a kick or somebody who runs into one breaks all of it at once into small pieces, which fall down and stay lying. Until then it stops people, never bullets or looks.
//   const panes = createPanes(scene, { walls: person.walls });
//   panes.add({ mesh, from, count, size: [2, 2.4, 0.012], frame, target, wall })      from, count = its corners in a merged mesh, frame = Matrix4 of its middle, target = what bullets hit, wall = the box that stops people
//   gun.target(target, 'glass', { through: 0.96, mark: panes.hit });   panes.meet([person, ...], dt) in every frame before they move;   panes.update(dt) after it;   panes.clear() = all of them whole again
//   panes.blast(at, reach, gun) breaks all that are near an explosion
//   panes.burst(id, bite) breaks one, with its pieces and sound. A broken pane and its pieces stay until clear()
//   panes.now = 12.5; panes.rewind(9); ... panes.resume();      now = any number that grows. Between rewind() and resume() only what broke before is broken, and what breaks then is whole again after it, for a replay
//   panes.onBreak = bite => send(bite);   panes.apply(bite)      the same in the game of somebody else. panes.onBurst = ({ id, point, area }) => sound
import * as THREE from 'three';
import { throughPane } from './pane.js';

const { min, max, abs, sqrt, random, PI, floor, round } = Math, G = 9.81;
const MOST = 4000, PIECES = 34, LEAST = 60, WHOLE = 230;   // pieces lying around at once, how many of a square metre, of one pane at least and at most
const AWAY = -100;                                         // m, where the box of a broken pane waits, under everything

export function createPanes(scene, { walls = [] } = {}) {
  const list = [], ids = new Map(), pieces = [], o = new THREE.Object3D(), v = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Quaternion();
  let mesh = null, next = 0, moving = false, kept = null;

  function ready() {
    if (mesh) return;
    // A flat crumb with uneven corners, glass is green at its edges
    const g = new THREE.CylinderGeometry(0.5, 0.42, 0.3, 5, 1), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)), k = 1 + 0.28 * Math.sin(a * 2 + 1) + 0.14 * Math.sin(a * 3); P.setXYZ(i, P.getX(i) * k, P.getY(i), P.getZ(i) * k); }
    g.computeVertexNormals();
    mesh = new THREE.InstancedMesh(g.toNonIndexed(), new THREE.MeshStandardMaterial({ color: '#cfe6df', roughness: 0.12, metalness: 0.25, envMapIntensity: 1.6 }), MOST);
    mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.raycast = () => {}; mesh.name = 'broken glass';
    scene.add(mesh);
  }
  // What a piece comes to lie on: the highest thing under it
  function under(x, y, z) { let h = 0; for (const { min: a, max: b } of walls) if (b.y > h && b.y <= y && x > a.x && x < b.x && z > a.z && z < b.z) h = b.y; return h; }
  function vanish(p, when = panes.now) {
    p.broken = true; p.when = when;
    p.box ??= p.wall.clone();
    p.wall.min.y = AWAY - 1; p.wall.max.y = AWAY;
    p.target.layers.disableAll();
    if (p.mesh) { const P = p.mesh.geometry.attributes.position; p.kept ??= P.array.slice(p.from * 3, (p.from + p.count) * 3); P.array.fill(0, p.from * 3, (p.from + p.count) * 3); P.addUpdateRange(p.from * 3, p.count * 3); P.needsUpdate = true; }
  }
  function mend(p) {
    if (!p.broken) return;
    p.broken = false;
    p.wall.copy(p.box); p.target.layers.set(0);
    if (p.mesh) { const P = p.mesh.geometry.attributes.position; P.array.set(p.kept, p.from * 3); P.addUpdateRange(p.from * 3, p.count * 3); P.needsUpdate = true; }
  }
  // at = where it was hit in the pane, way = where that went, strong = m/s the pieces nearby get
  function scatter({ size: [a, b, c], frame }, { p, w: way, k: strong }) {
    const flat = c <= a, many = floor(max(LEAST, min(WHOLE, (flat ? a : c) * b * PIECES)));
    turn.setFromRotationMatrix(frame);
    for (let i = 0; i < many; i++) {
      const q = pieces[next] = { at: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Quaternion(), axis: new THREE.Vector3(), spin: 0, size: 0, low: 0, still: false, hops: 0, born: panes.now };
      next = (next + 1) % MOST;
      q.at.set((random() - 0.5) * a, (random() - 0.5) * b, (random() - 0.5) * c).applyMatrix4(frame);
      const far = v.set(...p).distanceTo(q.at), near = Math.exp(-far * 1.7), push = strong * near * (0.4 + 0.8 * random());
      q.v.set(way[0], way[1] * 0.4, way[2]).multiplyScalar(push + 0.25 * random()).add(w.set(random() - 0.5, random() * 0.5, random() - 0.5).multiplyScalar(0.7 + 1.6 * near));
      q.wait = min(0.09, far * 0.028);   // the cracks run through it from there
      q.size = 0.012 + 0.03 * random() ** 2.2;
      q.axis.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize(); q.spin = (random() - 0.5) * 24;
      q.turn.setFromAxisAngle(w.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), random() * 6);
      // It lands about here
      const drop = sqrt(2 * max(0.05, q.at.y) / G) * 0.8;
      q.low = under(q.at.x + q.v.x * drop, q.at.y, q.at.z + q.v.z * drop) + q.size * 0.16;
    }
    mesh.count = min(MOST, pieces.length);
    moving = true;
  }
  // Only what changed goes to the graphics card
  function changed(from, to) { mesh.instanceMatrix.addUpdateRange(from * 16, (to - from) * 16); mesh.instanceMatrix.needsUpdate = true; }
  // Other pieces than now, all at once
  function lay(all, at) {
    pieces.splice(0, Infinity, ...all); next = at; moving = true;
    if (!mesh) return;
    mesh.count = pieces.length;
    if (pieces.length) { pieces.forEach(place); changed(0, pieces.length); }
  }
  const place = (q, i) => { o.position.copy(q.at); o.quaternion.copy(q.turn); o.scale.setScalar(q.size); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); };

  const panes = {
    list, now: 0, onBreak: null, onBurst: null,
    counts: () => true,      // counts(gun or person) = false: what it breaks is told by somebody else, apply() does it
    get mesh() { return mesh; },
    get broken() { return list.flatMap((p, i) => p.broken ? [i] : []); },
    add(p) {
      ready();
      list.push(Object.assign(p, { broken: false }));
      ids.set(p.target, list.length - 1);
    },
    // For `mark` of gun.target()
    hit({ object, point, way, speed }, gun) {
      const id = ids.get(object);
      if (id !== undefined && panes.counts(gun)) smash(id, point.toArray(), way.toArray(), min(7, 1.5 + speed / 90));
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
      vanish(p); scatter(p, bite);
      panes.onBurst?.({ id, point: v.set(...bite.p).clone(), area: max(p.size[0], p.size[2]) * p.size[1] });
    },
    // { i: number of the pane, p: place, w: way, k: m/s }
    apply(bite) { panes.burst(bite.i, bite); },
    rewind(t) {
      panes.resume();
      kept = { pieces: [...pieces], next, broken: list.map(p => p.broken ? p.when : null) };
      for (const p of list) if (p.when > t) mend(p);
      const old = [...pieces.slice(next), ...pieces.slice(0, next)].filter(q => q.born <= t);   // the oldest one first, it is the first to go
      lay(old, old.length % MOST);
    },
    resume() {
      if (!kept) return;
      const { pieces: all, next: at, broken } = kept;
      kept = null;
      list.forEach((p, i) => { mend(p); if (broken[i] !== null) vanish(p, broken[i]); });
      lay(all, at);
    },
    clear() { kept = null; list.forEach(mend); lay([], 0); },
    update(dt) {
      if (!moving || !dt) return;
      moving = false;
      let from = MOST, to = 0;
      pieces.forEach((q, i) => {
        if (q.still) return;
        moving = true; from = min(from, i); to = i + 1;
        if ((q.wait -= dt) > 0) { place(q, i); return; }
        q.v.y -= G * dt; q.v.multiplyScalar(1 - 0.25 * dt);
        q.at.addScaledVector(q.v, dt);
        q.turn.premultiply(turn.setFromAxisAngle(q.axis, q.spin * dt));
        if (q.at.y <= q.low) {
          q.at.y = q.low;
          if (++q.hops > 3 || abs(q.v.y) < 0.6) { q.still = true; q.turn.setFromAxisAngle(n.set(0, 1, 0), random() * 2 * PI); } else { q.v.set(q.v.x * 0.55, -q.v.y * (0.12 + 0.2 * random()), q.v.z * 0.55); q.spin *= 0.6; }
        }
        place(q, i);
      });
      if (to) changed(from, to);
    }
  };
  const short = l => l.map(x => round(x * 1e3) / 1e3);
  function smash(i, p, way, strong) { const bite = { i, p: short(p), w: short(way), k: round(strong * 100) / 100 }; panes.apply(bite); panes.onBreak?.(bite); }
  return panes;
}
