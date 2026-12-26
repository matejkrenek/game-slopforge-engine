// Bullets that really fly: speed, drop and drag of the air, through thin things and into what stops them.
// How thick a thing is on the way of the bullet is measured on its shape, how much of the speed is left behind it says matter.js.
//   const bullets = createBallistics({ onHit(hit) {} }); bullets.target(mesh, 'paper');
//   bullets.fire(aimed(from, sightLine, { speed: 332, zero: 10 }), 332); bullets.update(dt);
import * as THREE from 'three';
import { MATTER, passes } from './matter.js';
import { quicken } from './triangles.js';

export const GRAVITY = 9.81;
const ray = new THREE.Raycaster(), step = new THREE.Vector3(), dir = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

// Direction from the muzzle that crosses the line of sight at the distance `zero`, metres. sight = { from, way }
export function aimed(from, sight, { speed, zero = 10, drag = 0 }) {
  const at = sight.from.clone().addScaledVector(sight.way, zero), d = at.distanceTo(from), t = drag ? (Math.exp(drag * d) - 1) / (drag * speed) : d / speed;
  at.y += GRAVITY * t * t / 2;
  return at.sub(from).normalize();
}

// drag = share of the speed lost per metre, bullet = { mass in kg, radius in m }, look = object shown in place of a bullet when the time is slow enough to see it
// bullet.stays = true: it goes through nothing, the first thing it meets stops it, bullet.seen = true: it is large and slow enough to be seen at any time, such as a grenade
export function createBallistics({ drag = 0.0029, bullet = { mass: 0.008, radius: 0.0045 }, reach = 200, onHit = () => {}, look = null, parent = null, random = Math.random } = {}) {
  const targets = [], live = [], info = new Map(), spare = [];
  const bullets = {
    live,
    // through = share of the speed left behind it, or () => share, 0 = it stops the bullet, none = by its material and how thick it is. hollow = m, there is nothing in it, only walls so thick
    // onHit gets { point, normal, way, surface, speed, object, distance, late, out, hole }, out = { point, normal, speed, thick } where the bullet left it, null = it stopped there, hole = its material let it through. What is hollow is hit twice, the second time from the inside
    target(object, surface, { through = null, hollow = 0, onHit: own = null } = {}) { quicken(object); targets.push(object); info.set(object, { surface, through, hollow, onHit: own }); return object; },
    forget(objects) { const gone = new Set(objects); for (const o of gone) info.delete(o); targets.splice(0, Infinity, ...targets.filter(o => !gone.has(o))); },   // they are no targets any more
    set look(o) { look = o; },
    // The first thing on the way from one place to another, null = nothing
    between(from, to) { step.subVectors(to, from); const long = step.length(); return long > 1e-6 ? first(from, step, long) : null; },
    // The same for a ray of light, clear = it is glass
    along(from, way, far) { const hit = first(from, way, far); return hit && { point: hit.point, distance: hit.distance, clear: info.get(hit.object).surface === 'glass' }; },
    // way = unit vector, spread = radians of chance, off = [right, up] radians aside for certain, see scatter, late = how long ago it left the barrel, s
    // itself = the body of the one who shoots is in the way: { find(from, way, far) => { point, normal, distance, ... } or null, far, through, onHit(hit) }, asked once, before it flies on
    fire(from, way, speed, { spread = 0, off = null, late = 0, itself = null } = {}) {
      const v = way.clone();
      if (off) { const right = v.clone().cross(UP).normalize(), up = right.clone().cross(v); v.addScaledVector(right, off[0]).addScaledVector(up, off[1]).normalize(); }
      if (spread) { const r = spread * Math.sqrt(-2 * Math.log(1 - random())), a = random() * Math.PI * 2, side = new THREE.Vector3(0, 1, 0).cross(v).normalize(), up = v.clone().cross(side); v.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize(); }
      const b = { position: from.clone(), velocity: v.multiplyScalar(speed), gone: 0, age: 0, object: null, way: v.clone().divideScalar(speed) };
      const own = itself?.find(from, b.way, itself.far);
      if (own && !first(from, b.way, own.distance)) {
        itself.onHit({ ...own, way: b.way.clone(), speed, late });
        if (!itself.through) return b;
        b.velocity.multiplyScalar(itself.through); b.position.copy(own.point).addScaledVector(b.way, 0.001);
      }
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
      const long = step.length(), hit = first(b.position, step, long), { inside } = b;
      // The far wall of something hollow comes before anything else
      if (inside && inside.far <= (hit ? hit.distance : long)) {
        b.inside = null;
        dt -= h * inside.far / long;
        strike(b, { point: b.position.clone().addScaledVector(dir.copy(step).normalize(), inside.far), distance: inside.far, normal: inside.normal, object: inside.object }, speed, rest + dt, { far: inside.hollow, normal: inside.normal.clone().negate() });
        continue;
      }
      if (hit) {
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        if (normal.dot(step) > 0) normal.negate();
        if (inside) inside.far -= hit.distance;
        dt -= h * hit.distance / long;
        strike(b, { point: hit.point, distance: hit.distance, normal, uv: hit.uv, face: hit.faceIndex, object: hit.object }, speed, rest + dt);
        continue;
      }
      if (inside) inside.far -= long;
      b.position.add(step);
      b.gone += long;
      b.velocity.multiplyScalar(Math.exp(-drag * long));
      b.velocity.y -= GRAVITY * h;
      dt -= h;
      if (b.gone > reach) b.dead = true;
    }
    b.age += all;
    // At the real speed nobody sees a bullet
    const seen = look && parent && !b.dead && (bullet.seen || b.gone - before < 0.7);
    if (!seen) { hide(b); return; }
    b.object ??= spare.pop() ?? parent.add(look.clone(true)).children.at(-1);
    b.object.visible = true;
    b.object.position.copy(b.position);
    b.object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), step.copy(b.velocity).normalize());
  }
  // The bullet meets a wall, `end` = where that wall ends when it is known already
  function strike(b, { point, distance, normal, uv, face = null, object }, speed, late, end = null) {
    const { surface, through, hollow, onHit: own } = info.get(object), way = step.clone().normalize(), matter = MATTER[surface], known = !!end;
    b.gone += distance;
    let left = 0, back = null;
    if (bullet.stays) left = 0;
    else if (through !== null) left = speed * (typeof through === 'function' ? through() : through);
    else if (matter) {
      back = end ?? behind(object, point, way, hollow ? Infinity : matter.most);
      if (hollow && !known) end = { far: hollow / Math.max(0.2, -normal.dot(way)), normal: normal.clone().negate() };
      else end = back;
      if (end) {
        // Something else may stand in it, then the bullet goes only as far as that
        const next = first(b.position.copy(point).addScaledVector(way, 0.0005), way, end.far);
        if (next) end = { far: Math.max(0, next.distance - 0.001), normal: end.normal };
        left = passes(matter, end.far, speed, bullet);
      }
    }
    const thick = end?.far ?? 0, out = left > 0 ? { point: point.clone().addScaledVector(way, thick), normal: end?.normal ?? normal.clone().negate(), speed: left, thick } : null;
    const e = { point: point.clone(), normal, uv, face, object, surface, speed, way, distance: b.gone, through: !!out, hole: !!out && through === null, out, late };
    if (out) {
      b.velocity.multiplyScalar(left / speed);
      b.position.copy(out.point).addScaledVector(way, 0.0006);
      if (hollow && !known && back && back.far > thick + hollow) b.inside = { object, hollow, far: back.far - thick - hollow, normal: back.normal.clone().negate() };
    } else { b.position.copy(point); b.dead = true; }
    own?.(e);
    onHit(e);
  }
  // Where a way that has just come into a thing leaves it: { far, normal }, a sheet with one side ends where it begins, null = further than `most`
  function behind(object, point, way, most) {
    const { material } = object, { side } = material, { thin } = MATTER[info.get(object).surface];
    if (side === THREE.DoubleSide) return { far: thin, normal: way.clone() };
    ray.set(dir.copy(point).addScaledVector(way, 1e-5), way);
    ray.near = 0; ray.far = most === Infinity ? 100 : most;
    material.side = THREE.BackSide;   // only for the moment
    let hit;
    try { hit = ray.intersectObject(object, false)[0]; } finally { material.side = side; }
    return hit ? { far: hit.distance, normal: hit.face.normal.clone().transformDirection(object.matrixWorld) } : null;
  }
  function first(from, way, far) {
    ray.set(from, way.clone().normalize());
    ray.near = 0; ray.far = far;
    return ray.intersectObjects(targets, false)[0] ?? null;
  }
  return bullets;
}
