// Bullets that really fly: speed, drop and drag of the air, through paper and into what stops them.
//   const bullets = createBallistics({ onHit(hit) {} }); bullets.target(mesh, 'paper', { through: 0.98 });
//   bullets.fire(aimed(from, sightLine, { speed: 332, zero: 10 }), 332); bullets.update(dt);
import * as THREE from 'three';
import { quicken } from './triangles.js';

export const GRAVITY = 9.81;
const ray = new THREE.Raycaster(), step = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

// Direction from the muzzle that crosses the line of sight at the distance `zero`, metres. sight = { from, way }
export function aimed(from, sight, { speed, zero = 10, drag = 0 }) {
  const at = sight.from.clone().addScaledVector(sight.way, zero), d = at.distanceTo(from), t = drag ? (Math.exp(drag * d) - 1) / (drag * speed) : d / speed;
  at.y += GRAVITY * t * t / 2;
  return at.sub(from).normalize();
}

// drag = share of the speed lost per metre, look = object shown in place of a bullet when the time is slow enough to see it
export function createBallistics({ drag = 0.0029, reach = 200, onHit = () => {}, look = null, parent = null, random = Math.random } = {}) {
  const targets = [], self = [], live = [], info = new Map(), spare = [];
  const bullets = {
    live,
    // through = share of the speed left behind it, 0 = it stops the bullet. self = it is a part of the one who shoots: only bullets fired with `self` hit it
    target(object, surface, { through = 0, onHit: own = null, self: mine = false } = {}) { quicken(object); (mine ? self : targets).push(object); info.set(object, { surface, through, onHit: own }); return object; },
    forget(objects) { const gone = new Set(objects); for (const o of gone) info.delete(o); for (const list of [targets, self]) list.splice(0, Infinity, ...list.filter(o => !gone.has(o))); },   // they are no targets any more
    set look(o) { look = o; },
    // The first thing on the way from one place to another, null = nothing
    between(from, to) { step.subVectors(to, from); const long = step.length(); return long > 1e-6 ? first(from, step, long) : null; },
    // The first part of the one who shoots on the way, null = none, or something else is in front of it
    itself(from, way, far) { if (!self.length) return null; const hit = first(from, way, far, true); return hit && self.includes(hit.object) ? hit : null; },
    // way = unit vector, spread = radians of chance, off = [right, up] radians aside for certain, see scatter, late = how long ago it left the barrel, s
    fire(from, way, speed, { spread = 0, off = null, late = 0, self: mine = false } = {}) {
      const v = way.clone();
      if (off) { const right = v.clone().cross(UP).normalize(), up = right.clone().cross(v); v.addScaledVector(right, off[0]).addScaledVector(up, off[1]).normalize(); }
      if (spread) { const r = spread * Math.sqrt(-2 * Math.log(1 - random())), a = random() * Math.PI * 2, side = new THREE.Vector3(0, 1, 0).cross(v).normalize(), up = v.clone().cross(side); v.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize(); }
      const b = { position: from.clone(), velocity: v.multiplyScalar(speed), gone: 0, age: 0, object: null, self: mine, way: v.clone().divideScalar(speed) };
      live.push(b);
      move(b, late, 0);
      if (b.dead) live.splice(live.indexOf(b), 1);
      return b;
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) { move(live[i], dt, 0); if (live[i].dead) live.splice(i, 1); }
    },
    clear() { for (const b of live) hide(b); live.length = 0; }
  };
  function hide(b) { if (b.object) { b.object.visible = false; spare.push(b.object); b.object = null; } }
  function move(b, dt, rest) {
    const all = dt, before = b.gone;
    while (dt > 1e-9 && !b.dead) {
      const speed = b.velocity.length(), h = Math.min(dt, 1 / speed);   // at most a metre at once, so that the path bends
      step.copy(b.velocity).multiplyScalar(h);
      const long = step.length(), hit = first(b.position, step, long, b.self);
      if (hit) {
        const t = h * hit.distance / long, { surface, through, onHit: own } = info.get(hit.object), normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        if (normal.dot(step) > 0) normal.negate();
        b.gone += hit.distance;
        dt -= t;
        const e = { point: hit.point.clone(), normal, uv: hit.uv, object: hit.object, surface, speed, way: step.clone().normalize(), distance: b.gone, through: through > 0, late: rest + dt };
        b.velocity.multiplyScalar(through);
        if (through) b.position.copy(hit.point).addScaledVector(e.way, 0.001); else b.dead = true;
        own?.(e);
        onHit(e);
        continue;
      }
      b.position.add(step);
      b.gone += long;
      b.velocity.multiplyScalar(Math.exp(-drag * long));
      b.velocity.y -= GRAVITY * h;
      dt -= h;
      if (b.gone > reach) b.dead = true;
    }
    b.age += all;
    // At the real speed nobody sees a bullet
    const seen = look && parent && !b.dead && b.gone - before < 0.7;
    if (!seen) { hide(b); return; }
    b.object ??= spare.pop() ?? parent.add(look.clone(true)).children.at(-1);
    b.object.visible = true;
    b.object.position.copy(b.position);
    b.object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), step.copy(b.velocity).normalize());
  }
  function first(from, way, far, mine = false) {
    ray.set(from, way.clone().normalize());
    ray.near = 0; ray.far = far;
    const hits = ray.intersectObjects(targets, false);
    return (mine ? ray.intersectObjects(self, false, hits) : hits)[0] ?? null;   // sorted by three.js
  }
  return bullets;
}
