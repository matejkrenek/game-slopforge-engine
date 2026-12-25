// Small cylinders thrown around: empty cases and rounds. They fly, bounce off boxes, roll, clink and stay lying.
//   const bodies = createBodies({ onHit(body, { surface, speed, late }) {}, onRest(body) {} }); bodies.solid(mesh, 'wood');
//   bodies.add({ position, quaternion, velocity, spin, radius: 0.0049, length: 0.019, mass: 0.004 }); bodies.update(dt);
// A body lies along its Z and its position is its middle. Solids are boxes along the axes of the world
//   bodies.now = 12.5; bodies.rewind(9); ... bodies.resume();      now = any number that grows, each new body gets it. Between rewind() and resume() only those from before are there, and what is added goes away again, for a replay
import * as THREE from 'three';

const { min, max, abs, exp } = Math, STEP = 1 / 600;
// bounce = share of the speed after a hit, grip = friction, roll = how quickly the surface brakes rolling, per second
export const SURFACES = {
  snow: { bounce: 0.04, grip: 0.95, roll: 24 },
  concrete: { bounce: 0.42, grip: 0.35, roll: 2.2 }, wood: { bounce: 0.36, grip: 0.32, roll: 2 }, rubber: { bounce: 0.2, grip: 0.7, roll: 6 },
  mat: { bounce: 0.15, grip: 0.8, roll: 9 }, metal: { bounce: 0.5, grip: 0.25, roll: 1.4 }, foam: { bounce: 0.08, grip: 0.8, roll: 14 }, paper: { bounce: 0.05, grip: 0.4, roll: 8 },
  sand: { bounce: 0.06, grip: 0.95, roll: 18 }, clay: { bounce: 0.34, grip: 0.45, roll: 3 }, cloth: { bounce: 0.06, grip: 0.8, roll: 12 }
};
const a = new THREE.Vector3(), n = new THREE.Vector3(), rel = new THREE.Vector3(), p = new THREE.Vector3(), vel = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), j = new THREE.Vector3(), dq = new THREE.Quaternion();

export function createBodies({ most = 200, onHit = () => {}, onRest = () => {}, gravity = 9.81 } = {}) {
  const list = [], solids = [];
  let kept = null;
  // The inverse of the inertia of a cylinder, applied to a vector
  function turned(b, v) { const k = a.dot(v); return v.multiplyScalar(1 / b.across).addScaledVector(a, k * (1 / b.along - 1 / b.across)); }
  function push(b, impulse) { b.velocity.addScaledVector(impulse, 1 / b.mass); b.spin.add(turned(b, u.copy(rel).cross(impulse))); }
  const weight = (b, way) => 1 / b.mass + turned(b, u.copy(rel).cross(way)).cross(rel).dot(way);

  // It moves in hundreds of small steps and there are hundreds of boxes, so those too far away for all of the steps are left out at once
  function gather(b, dt) {
    const { x, y, z } = b.position, far = b.length + b.radius + 0.02 + (b.velocity.length() + b.spin.length() * b.length + gravity * dt) * dt * 1.5;
    const { near } = b;
    near.length = 0;
    for (let i = 0; i < solids.length; i++) { const { min: lo, max: hi } = solids[i]; if (x > lo.x - far && x < hi.x + far && y > lo.y - far && y < hi.y + far && z > lo.z - far && z < hi.z + far) near.push(solids[i]); }
  }
  function step(b, dt, late) {
    const { near } = b;
    b.velocity.y -= gravity * dt;
    b.position.addScaledVector(b.velocity, dt);
    dq.set(b.spin.x * dt / 2, b.spin.y * dt / 2, b.spin.z * dt / 2, 0).multiply(b.quaternion);
    b.quaternion.set(b.quaternion.x + dq.x, b.quaternion.y + dq.y, b.quaternion.z + dq.z, b.quaternion.w + dq.w).normalize();
    a.set(0, 0, 1).applyQuaternion(b.quaternion);
    const reach = b.length / 2 + b.radius, c = b.position;
    let touch = null, hard = 0;
    for (let i = 0; i < near.length; i++) {
      const { min: lo, max: hi, surface } = near[i];
      if (c.x < lo.x - reach || c.x > hi.x + reach || c.y < lo.y - reach || c.y > hi.y + reach || c.z < lo.z - reach || c.z > hi.z + reach) continue;
      // The side of the box the body is at
      let side = 0, far = c.x - hi.x;
      if (lo.x - c.x > far) { side = 1; far = lo.x - c.x; }
      if (c.y - hi.y > far) { side = 2; far = c.y - hi.y; }
      if (lo.y - c.y > far) { side = 3; far = lo.y - c.y; }
      if (c.z - hi.z > far) { side = 4; far = c.z - hi.z; }
      if (lo.z - c.z > far) side = 5;
      const axis = 'xyz'[side >> 1], sign = side & 1 ? -1 : 1;
      n.set(0, 0, 0)[axis] = sign;
      const s = SURFACES[surface] ?? SURFACES.concrete;
      for (let end = -0.5; end < 1; end++) {
        // The lowest point of the rim at this end
        rel.copy(a).multiplyScalar(end * b.length);
        t.copy(n).addScaledVector(a, -a.dot(n));
        const l = t.length();
        if (l > 1e-4) rel.addScaledVector(t, -b.radius / l);
        p.copy(c).add(rel);
        // An end that sticks out over an edge: the body lies on the edge itself, so it either tips over or stays, and does not rattle there
        let out = 0;
        for (const k of ['x', 'y', 'z']) if (k !== axis && abs(a[k]) > 0.05) out = max(out, end * a[k] > 0 ? (p[k] - hi[k]) / abs(a[k]) : (lo[k] - p[k]) / abs(a[k]));
        if (out > 0 && out < b.length) { rel.addScaledVector(a, end < 0 ? out + 1e-6 : -out - 1e-6); p.copy(c).add(rel); }
        const deep = sign > 0 ? hi[axis] - p[axis] : p[axis] - lo[axis];
        if (deep <= 0 || side > 1 && (p.x < lo.x || p.x > hi.x) || side >> 1 !== 1 && (p.y < lo.y || p.y > hi.y) || side < 4 && (p.z < lo.z || p.z > hi.z)) continue;
        touch = s; b.surface = surface;
        vel.copy(b.spin).cross(rel).add(b.velocity);
        const into = -vel.dot(n);
        if (into > 0) {
          hard = max(hard, into);
          const power = (1 + (into > 0.15 ? s.bounce * b.bounce : 0)) * into / weight(b, n);
          push(b, j.copy(n).multiplyScalar(power));
          vel.copy(b.spin).cross(rel).add(b.velocity);
          t.copy(vel).addScaledVector(n, -vel.dot(n));
          const slide = t.length();
          if (slide > 1e-5) { t.multiplyScalar(-1 / slide); push(b, j.copy(t).multiplyScalar(min(s.grip * power, slide / weight(b, t)))); }
        }
        b.position.addScaledVector(n, max(0, deep - 0.00005) * 0.5);
      }
    }
    if (touch) { b.spin.multiplyScalar(exp(-touch.roll * dt)); b.velocity.multiplyScalar(exp(-touch.roll * 0.3 * dt)); }
    b.age += dt;
    if (hard > 0.14 && b.age - b.last > 0.03) { b.last = b.age; b.hits++; onHit(b, { surface: b.surface, speed: hard, late }); }
    b.calm = touch && b.velocity.lengthSq() < 0.0016 && b.spin.lengthSq() < 9 ? b.calm + dt : 0;
    if (b.calm > 0.2) { b.asleep = true; b.velocity.set(0, 0, 0); b.spin.set(0, 0, 0); onRest(b); }
  }
  return {
    list, solids, now: 0,
    rewind(t) { this.resume(); kept = list.slice(); list.splice(0, Infinity, ...kept.filter(b => b.born <= t)); },
    resume() { if (kept) list.splice(0, Infinity, ...kept); kept = null; },
    // object = a mesh of the scene, its box is taken as it stands now, or { min, max } with vectors or [x, y, z]
    solid(object, surface = 'concrete') {
      const v = q => q.isVector3 ? q : new THREE.Vector3(...q), b = object.isObject3D ? new THREE.Box3().setFromObject(object) : { min: v(object.min), max: v(object.max) };
      solids.push({ min: b.min, max: b.max, surface });
      return object;
    },
    // The oldest one goes when there are more than `most`. Returns the body, anything else in the options stays on it
    add({ position, quaternion, velocity, spin, radius = 0.0049, length = 0.019, mass = 0.004, bounce = 1, late = 0, ...more }) {
      const b = { ...more, position: position.clone(), quaternion: quaternion.clone(), velocity: velocity.clone(), spin: spin.clone(), radius, length, mass, bounce, born: this.now, along: mass * radius * radius * 0.8, across: mass * (radius * radius * 0.4 + length * length / 12), age: 0, last: -1, hits: 0, calm: 0, asleep: false, surface: '', near: [] };   // near = solids it can reach now
      list.push(b);
      if (list.length > most) list.shift();
      this.move(b, late);
      return b;
    },
    move(b, dt) {
      if (b.asleep) return;
      gather(b, dt);
      while (dt > 1e-7 && !b.asleep) { const h = min(dt, STEP); dt -= h; step(b, h, dt); }
    },
    update(dt) { for (const b of list) if (!b.asleep) this.move(b, dt); else b.age += dt; },
    clear() { list.length = 0; kept = null; }
  };
}
