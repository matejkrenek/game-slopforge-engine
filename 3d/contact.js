// The body is solid for its own arms: elbows and forearms lie on the chest, the belly and the thighs instead of going through them, and a weapon that would be in the body is moved out of it, never turned. Walls are solid for all of it, see the four below about walls.
//   const contact = createContact(); contact.measure(meshes, segments);             the shape is that of the clothes as they are worn. Again after other ones are put on
//   contact.place(name, position, turn, scale)                                     where a segment is now, in the world, for all of them in every frame
//   contact.arm('R', shoulder, elbow, wrist, dt, scale)                            moves `elbow` around the line from the shoulder to the wrist to where the arm is free, the hand stays
//   contact.push(points, dt, shoulder, to)                                         how far a weapon and hands have to move, points = [{ at, r, stock: the same `at` when it belongs to a weapon: that one may be in the `shoulder` }]. The head does not count, the cheek is on the stock
//   contact.part('R', points, hip, chest, names, turn, how, dt)                    a leg gives way to arms, in rolls and flips
//   contact.near(walls, at, floor, dt)                                             boxes { min, max } of the world a figure at `at` could touch, asked before the following three. What does not reach over the floor is no wall
//   contact.behind(point, r, from, away)                                           how deep a ball is behind the faces of walls that are seen from `from`, m, also when it went right through a thin one. `away` gets the way out
//   contact.free(points, from, to, flat)                                           how far all points have to move so that none is in a wall, flat = only aside
//   contact.knee('R', hip, knee, foot, dt, pelvis, over)                           moves `knee` around the line from the hip to the foot out of walls. pelvis = its turn, over(knee, front) = rad the hip would be over what it can do
// A segment = { name, bones: those whose clothes belong to it, at, turn: where it is in the pose of the model }, its +Y or -Y is its length, front: true = what is deep in it goes out at its -Z, head: true = a weapon may touch it. Its shape is kept as a radius for every height and angle, so that to ask costs next to nothing:
// a few hundred numbers for each and no triangles
import * as THREE from 'three';
import { glide } from './spring.js';

const { PI, min, max, abs, floor, hypot, sin, cos, atan2 } = Math, AROUND = 24, HIGH = 0.02, STEP = PI / 30, TURNS = 34;   // m of one ring, rad and number of steps in which a free place for an elbow is looked for
const SOFT = 0.012, POCKET = 0.28, MOST = 0.3, HEAVY = 3;   // m that clothes and flesh give way, m around the joint of the shoulder where a stock may be, m a weapon is moved at most, rad an elbow rather goes around than to be 1 m higher
const ROUND = 1.6, OVER = 0.03, KNEE = 0.065, SWING = 14;   // m around a figure where walls are looked for, m over the floor from which something is one, m half of a knee, rad/s it goes around at most
const LEG = 0.05, OPEN = 1.2;                              // s in which a leg gives way and rad how far
const v = new THREE.Vector3(), w = new THREE.Vector3(), u = new THREE.Vector3(), side = new THREE.Vector3(), axis = new THREE.Vector3(), middle = new THREE.Vector3(), tried = new THREE.Vector3(), q = new THREE.Quaternion(), aside = new THREE.Vector3();
// Where an arm is asked: share of the upper arm and of the forearm. Next to the shoulder it always touches the chest
const UPPER = [0.62, 0.82, 1], FORE = [0.3, 0.6, 0.85];

// `now` goes to `to`, `most` m at once, so nothing jumps
export function follow(now, to, most) { const x = to.x - now.x, y = to.y - now.y, z = to.z - now.z, far = hypot(x, y, z), k = far > most ? most / far : 1; now.x += x * k; now.y += y * k; now.z += z * k; return now; }

export function createContact() {
  const list = [], known = new Map(), arms = { R: { off: 0, w: glide(0.09) }, L: { off: 0, w: glide(0.09) } }, out = new THREE.Vector3(), given = [0, 1, 2].map(() => glide(0.11)), wide = { upper: 0.05, fore: 0.042 };
  const strain = { of: null };
  let under = -Infinity, haste = 1;
  // --- Walls
  const walls = [], asked = { x: Infinity, y: 0, z: 0, floor: 0, many: 0, left: 0 }, knees = { R: { on: false, pole: new THREE.Vector3() }, L: { on: false, pole: new THREE.Vector3() } };
  function near(all, at, floor, dt) {
    asked.left -= dt;
    if (asked.left > 0 && all.length === asked.many && hypot(at.x - asked.x, at.y - asked.y, at.z - asked.z) < 0.2 && abs(floor - asked.floor) < 0.02) return walls.length;
    Object.assign(asked, { x: at.x, y: at.y, z: at.z, floor, many: all.length, left: 0.2 });
    walls.length = 0;
    for (const b of all) if (b.max.y > floor + OVER && b.min.x < at.x + ROUND && b.max.x > at.x - ROUND && b.min.z < at.z + ROUND && b.max.z > at.z - ROUND && b.min.y < at.y + ROUND + 1) walls.push(b);
    return walls.length;
  }
  function behind(p, r, from, away = null) {
    let most = -1;
    for (let i = 0; i < walls.length; i++) {
      const { min: a, max: b } = walls[i];
      let least = Infinity, wx = 0, wy = 0, wz = 0;
      if (from.x < a.x) { const d = p.x + r - a.x; if (d <= 0) continue; least = d; wx = -1; } else if (from.x > b.x) { const d = b.x - p.x + r; if (d <= 0) continue; least = d; wx = 1; }
      if (from.z < a.z) { const d = p.z + r - a.z; if (d <= 0) continue; if (d < least) { least = d; wx = 0; wz = -1; } } else if (from.z > b.z) { const d = b.z - p.z + r; if (d <= 0) continue; if (d < least) { least = d; wx = 0; wz = 1; } }
      if (from.y < a.y) { const d = p.y + r - a.y; if (d <= 0) continue; if (d < least) { least = d; wx = wz = 0; wy = -1; } } else if (from.y > b.y) { const d = b.y - p.y + r; if (d <= 0) continue; if (d < least) { least = d; wx = wz = 0; wy = 1; } }
      if (least <= most || least === Infinity) continue;
      // Is the wall between them at all, or does the way go past its edge
      let enter = 0, leave = 1;
      const dx = p.x - from.x, dy = p.y - from.y, dz = p.z - from.z;
      if (abs(dx) > 1e-9) { const s = (a.x - r - from.x) / dx, e = (b.x + r - from.x) / dx; enter = max(enter, min(s, e)); leave = min(leave, max(s, e)); } else if (from.x < a.x - r || from.x > b.x + r) continue;
      if (abs(dy) > 1e-9) { const s = (a.y - r - from.y) / dy, e = (b.y + r - from.y) / dy; enter = max(enter, min(s, e)); leave = min(leave, max(s, e)); } else if (from.y < a.y - r || from.y > b.y + r) continue;
      if (abs(dz) > 1e-9) { const s = (a.z - r - from.z) / dz, e = (b.z + r - from.z) / dz; enter = max(enter, min(s, e)); leave = min(leave, max(s, e)); } else if (from.z < a.z - r || from.z > b.z + r) continue;
      if (enter >= leave) continue;
      most = least;
      if (away) away.set(wx, wy, wz);
    }
    return most;
  }
  function free(points, from, to, flat = false) {
    to.set(0, 0, 0);
    if (walls.length) for (let i = 0; i < 6; i++) {
      let most = 0.001;
      for (const { at, r } of points) { const d = behind(v.copy(at).add(to), r, from, w); if (d > most && !(flat && w.y)) { most = d; axis.copy(w); } }
      if (most <= 0.001) break;
      to.addScaledVector(axis, most);
    }
    return to;
  }
  // The knee goes to the nearest place that is out of the walls and that the hip can do, and never quicker than SWING, also when the way from the hip to the foot turns over in a moment
  function knee(name, hip, at, foot, dt, pelvis, over = null) {
    const one = knees[name];
    axis.subVectors(foot, hip);
    const long = axis.length();
    if (long < 1e-4) return at;
    axis.divideScalar(long);
    middle.copy(hip).addScaledVector(axis, v.subVectors(at, hip).dot(axis)); w.subVectors(at, middle);
    const out = w.length();
    if (out < 0.01) return at;
    w.divideScalar(out); side.crossVectors(axis, w);
    const put = a => tried.copy(middle).addScaledVector(w, cos(a) * out).addScaledVector(side, sin(a) * out);
    const bad = (a, all) => { put(a); const d = max(0, behind(tried, KNEE, hip), behind(v.lerpVectors(tried, foot, 0.5), KNEE * 0.8, hip), under - tried.y + KNEE * 0.8); return all && over ? d + over(tried, aside.subVectors(tried, middle)) * 0.3 : d; };
    // Where it was a moment ago, seen from where it should be
    let last = 0, want = 0;
    if (one.on && dt > 0) { v.copy(one.pole).applyQuaternion(pelvis); const x = v.dot(w), y = v.dot(side); if (hypot(x, y) > 0.1) last = atan2(y, x); }
    let least = bad(0, over);
    if (least > 0.006) {
      least += 0.02 * abs(last);
      for (let n = 1; n <= 11; n++) for (const s of last < 0 ? [-1, 1] : [1, -1]) { const a = s * n * 0.26, d = bad(a, true) + 0.03 * abs(a) + 0.02 * abs(a - last); if (d < least - 0.004) { least = d; want = a; } }
    }
    let go = want - last;
    if (abs(go) > PI) go -= Math.sign(go) * 2 * PI;
    const a = dt > 0 && one.on ? last + max(-SWING * dt, min(SWING * dt, go * (want ? 1 - Math.exp(-dt * 25) : 1))) : want;
    put(a);
    one.on = true; one.pole.subVectors(tried, middle).divideScalar(out).applyQuaternion(q.copy(pelvis).invert());
    return abs(a) > 1e-3 ? at.copy(tried) : at;
  }

  // meshes = skinned meshes in their first pose, sleeves = { upper: [bones], fore: [bones] }
  function measure(meshes, segments, sleeves) {
    list.length = 0; known.clear();
    const owner = new Map(), thick = { upper: [0, 0], fore: [0, 0] };
    for (const s of segments) {
      const one = { name: s.name, at: new THREE.Vector3(), turn: new THREE.Quaternion(), scale: 1, back: new THREE.Quaternion(), ball: new THREE.Vector3(), low: 0, rings: 0, r: null, x: null, z: null, far: 0, points: [], rest: s };
      list.push(one); known.set(s.name, one);
      for (const b of s.bones) owner.set(b, one);
    }
    for (const mesh of meshes) {
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes, { bones } = mesh.skeleton, whose = bones.map(b => owner.get(b.name)), sleeve = bones.map(b => sleeves.upper.find(s => s.name === b.name) ? 'upper' : sleeves.fore.find(s => s.name === b.name) ? 'fore' : null), line = bones.map(b => [...sleeves.upper, ...sleeves.fore].find(s => s.name === b.name));
      for (let i = 0, by = max(1, floor(position.count / 5000)); i < position.count; i += by) {   // enough of them for the rings
        let best = 0, much = 0;
        for (let n = 0; n < 4; n++) if (skinWeight.getComponent(i, n) > much) { much = skinWeight.getComponent(i, n); best = skinIndex.getComponent(i, n); }
        v.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
        if (sleeve[best] && much > 0.9) { const { from, way } = line[best]; w.subVectors(v, from); w.addScaledVector(way, -w.dot(way)); const t = thick[sleeve[best]]; t[0] += w.length(); t[1]++; }
        for (let n = 0; n < 4; n++) {
          const one = whose[skinIndex.getComponent(i, n)];
          if (!one || skinIndex.getComponent(i, n) !== best && skinWeight.getComponent(i, n) < 0.3 || !whose[best]) continue;
          one.points.push(w.copy(v).sub(one.rest.at).applyQuaternion(q.copy(one.rest.turn).invert()).clone());
        }
      }
    }
    for (const k in wide) if (thick[k][1]) wide[k] = thick[k][0] / thick[k][1];
    for (const one of list) shape(one);
  }
  // Rings from the lowest point to the highest one, each around the middle of its own points
  function shape(one) {
    const { points } = one;
    one.points = null; one.rings = 0;
    if (points.length < 20) return;
    let lo = Infinity, hi = -Infinity;
    for (const p of points) { lo = min(lo, p.y); hi = max(hi, p.y); }
    const n = max(2, Math.ceil((hi - lo) / HIGH) + 1), x = new Float32Array(n), z = new Float32Array(n), r = new Float32Array(n * AROUND), box = Array.from({ length: n }, () => [Infinity, -Infinity, Infinity, -Infinity]);
    const ringOf = p => min(n - 1, Math.round((p.y - lo) / HIGH));
    for (const p of points) { const b = box[ringOf(p)]; b[0] = min(b[0], p.x); b[1] = max(b[1], p.x); b[2] = min(b[2], p.z); b[3] = max(b[3], p.z); }
    let last = null;
    for (let i = 0; i < n; i++) { const b = box[i][0] < Infinity ? last = box[i] : last ?? box.find(b => b[0] < Infinity); x[i] = (b[0] + b[1]) / 2; z[i] = (b[2] + b[3]) / 2; }
    for (const p of points) {
      const i = ringOf(p), dx = p.x - x[i], dz = p.z - z[i], k = i * AROUND + (floor((atan2(dz, dx) / (2 * PI) + 1) * AROUND + 0.5) % AROUND);
      r[k] = max(r[k], hypot(dx, dz));
    }
    // What no point fell into is between its neighbours around, or as the ring under it
    for (let i = 0; i < n; i++) {
      const row = r.subarray(i * AROUND, (i + 1) * AROUND);
      if (!row.some(Boolean)) { if (i) row.set(r.subarray((i - 1) * AROUND, i * AROUND)); continue; }
      const was = row.slice();
      for (let a = 0; a < AROUND; a++) if (!was[a]) {
        let l = 1, h = 1;
        while (!was[(a - l + AROUND) % AROUND]) l++;
        while (!was[(a + h) % AROUND]) h++;
        row[a] = (was[(a - l + AROUND) % AROUND] * h + was[(a + h) % AROUND] * l) / (l + h);
      }
    }
    let far = 0;
    for (let i = 0; i < n; i++) for (let a = 0; a < AROUND; a++) far = max(far, hypot(x[i], z[i]) + r[i * AROUND + a]);
    Object.assign(one, { low: lo, rings: n, r, x, z, far: hypot(far, (n - 1) * HIGH / 2) });
  }
  function place(name, at, turn, scale = 1) { const one = known.get(name); if (!one) return; one.at.copy(at); one.turn.copy(turn); one.back.copy(turn).invert(); one.scale = scale; one.ball.set(0, one.low + (one.rings - 1) * HIGH / 2, 0).multiplyScalar(scale).applyQuaternion(turn).add(at); }

  // How deep a ball is in one segment, m, less than 0 = outside, -1 = nowhere near. `away` gets the way out of it
  function deep(one, at, r, away = null) {
    if (!one.rings) return -1;
    const k = one.scale;
    if (at.distanceToSquared(one.ball) > (one.far * k + r) ** 2) return -1;   // mostly it is
    u.subVectors(at, one.at);
    u.applyQuaternion(one.back).divideScalar(k);
    const y = (u.y - one.low) / HIGH;
    if (y < 0 || y > one.rings - 1) return -1;
    const i = min(one.rings - 2, floor(y)), f = y - i, dx = u.x - (one.x[i] + (one.x[i + 1] - one.x[i]) * f), dz = u.z - (one.z[i] + (one.z[i + 1] - one.z[i]) * f), far = hypot(dx, dz);
    const a = (atan2(dz, dx) / (2 * PI) + 1) * AROUND, n = floor(a), g = a - n, b = n % AROUND, c = (n + 1) % AROUND, { r: R } = one, low = i * AROUND, high = low + AROUND;
    const edge = (R[low + b] * (1 - g) + R[low + c] * g) * (1 - f) + (R[high + b] * (1 - g) + R[high + c] * g) * f;
    if (away) {   // what is deep in it goes out at the front, so it does not jump from one side to the other in the middle
      const near = far ? min(1, far / edge) ** (one.rest.front ? 4 : 1) : 0;
      away.set(far ? dx / far * near : 0, 0, (far ? dz / far * near : 0) - (1 - near)).applyQuaternion(one.turn);
      if (away.lengthSq() > 1e-6) away.normalize(); else away.set(0, 1, 0);
    }
    return (edge - far) * k + r;
  }
  function deepest(at, r, away = null, cheek = false) {
    let most = under - at.y + r;
    if (away) away.set(0, 1, 0);
    for (const one of list) { if (cheek && one.rest.head) continue; const d = deep(one, at, r); if (d > most) { most = d; if (away) deep(one, at, r, away); } }
    return most;
  }
  // How deep an arm is with its elbow there
  function depth(shoulder, elbow, wrist, k) {
    let most = -1;
    for (const s of UPPER) most = max(most, deepest(v.lerpVectors(shoulder, elbow, s), wide.upper * k), walls.length ? behind(v, wide.upper * k, shoulder) : -1);
    for (const s of FORE) most = max(most, deepest(v.lerpVectors(elbow, wrist, s), wide.fore * k), walls.length ? behind(v, wide.fore * k, shoulder) : -1);
    return most;
  }
  return {
    list, wide, walls, measure, place, deep, deepest, depth, near, behind, free, knee,
    clear() { for (const a of [arms.R, arms.L]) { a.off = 0; a.w.set(0); } for (const g of given) g.set(0); knees.R.on = knees.L.on = false; asked.left = 0; arms.R.leg = arms.L.leg = null; },
    set haste(k) { haste = k; },   // 1 = arms and weapon take their time to get out of the body, 0.4 = in a roll they have none
    set ground(y) { under = y; },   // m, height of what is under the feet, elbows and hands stay over it. -Infinity = nothing is there
    // strain(side, shoulder, elbow, wrist) = rad an arm is over what its joints can do, 0 = fine. Such places are not taken
    set strain(f) { strain.of = f; },
    arm(name, shoulder, elbow, wrist, dt, k = 1, soft = SOFT) {
      const one = arms[name];
      axis.subVectors(wrist, shoulder);
      const long = axis.length();
      if (long < 1e-4) return elbow;
      axis.divideScalar(long);
      const along = v.subVectors(elbow, shoulder).dot(axis);
      middle.copy(shoulder).addScaledVector(axis, along);
      w.subVectors(elbow, middle);
      const out = w.length();
      if (out < 0.01) return elbow;
      side.crossVectors(axis, w);
      const at = a => tried.copy(middle).addScaledVector(w, cos(a)).addScaledVector(side, sin(a)), X = w.x, Y = w.y, Z = w.z;
      const bad = a => { at(a); let d = depth(shoulder, tried, wrist, k) - soft * k; if (strain.of) d = max(d, strain.of(name, shoulder, tried, wrist) * 0.3); return d; };
      let want = 0;
      if (bad(0) > 0) {
        // The nearest free place to either side, it does not go over to the other one for a little
        let best = Infinity, least = Infinity, there = 0;
        const stay = 0.012 + 0.04 * (1 - haste);   // m for a rad: where nothing is free, how much deeper it stays rather than to go far away. In a roll there is no time for that
        for (const s of one.off < 0 ? [-1, 1] : [1, -1]) {
          let before = 0;
          for (let n = 1; n <= TURNS * haste * haste; n++) {
            const a = s * n * STEP, d = bad(a), cost = n * STEP + 0.7 * abs(a - one.off) + (tried.y - elbow.y) * HEAVY * haste / k;
            if (d + stay * abs(a - one.off) < least) { least = d + stay * abs(a - one.off); there = a; }
            if (d <= 0) {
              if (cost < best) {
                best = cost;
                let lo = before, hi = a;
                for (let i = 0; i < 4; i++) { const mid = (lo + hi) / 2; if (bad(mid) > 0) lo = mid; else hi = mid; }
                want = hi;
              }
              break;
            }
            before = a;
          }
        }
        if (best === Infinity) want = there;
      }
      // Far away there: the way that goes less through the body, also the longer one around
      if (dt > 0 && abs(want - one.off) > 0.7) {
        const other = want + (want > one.off ? -2 : 2) * PI, worst = to => { let d = -1; for (let i = 1; i < 8; i++) d = max(d, bad(one.off + (to - one.off) * i / 8)); return max(0, d) + abs(to - one.off) * 0.01; };
        if (worst(other) < worst(want)) want = other;
      }
      one.w.time = 0.09 * haste;
      if (dt > 0) one.off = one.w.step(want, dt); else one.w.set(one.off = want);
      if (abs(one.off) > PI) { const back = Math.sign(one.off) * 2 * PI; one.off -= back; one.w.x -= back; }
      if (abs(one.off) < 1e-4) one.off = 0;
      return one.off ? elbow.copy(at(one.off)) : elbow;
    },
    // Legs that are pulled to the chest in the air give way to the arms between them: how a leg turns around its hip, rad around an axis of the world. points = those of the arms, how = 0 to 1 how free the leg is,
    // parts = names of its segments, chest = where that is, turn(a vector as such an angle) puts them where they would be then
    part(name, points, hip, chest, parts, turn, how, dt) {
      const one = arms[name], now = one.leg ??= [0, 1, 2].map(() => glide(LEG)), to = aside.set(0, 0, 0);
      if (how > 0) for (let i = 0; i < 20; i++) {
        turn(to);
        let most = 0.004;
        for (const { at, r } of points) for (const n of parts) { const s = known.get(n), d = s ? deep(s, at, r - SOFT, w) : -1; if (d > most) { most = d; axis.copy(w); middle.copy(at); } }
        if (most <= 0.004) break;
        axis.subVectors(chest, middle).normalize();   // the arm belongs between the leg and the chest
        side.subVectors(middle, hip);
        const long = max(0.12, side.length());
        axis.negate(); side.cross(axis);   // away from the arm
        if (side.lengthSq() < 1e-8) break;
        to.add(side.setLength(most / long));
        if (to.length() > OPEN) to.setLength(OPEN);
      }
      to.multiplyScalar(how);
      now.forEach((g, i) => to.setComponent(i, dt > 0 ? g.step(to.getComponent(i), dt) : g.set(to.getComponent(i))));
      if (to.lengthSq() > 1e-7) turn(to); else turn(to.set(0, 0, 0));
    },
    push(points, dt, shoulder = null, to = out) {
      to.set(0, 0, 0);
      for (let i = 0; i < 12; i++) {
        let most = 0.002;
        for (const { at, r, stock } of points) { if (stock && shoulder && stock.distanceTo(shoulder) < POCKET) continue; const d = deepest(v.copy(at).add(to), stock ? r : r - SOFT, w, true); if (d > most) { most = d; axis.copy(w); } }
        if (most <= 0.002) break;
        to.addScaledVector(axis, most);
      }
      if (to.length() > MOST) to.setLength(MOST);
      given.forEach((g, i) => { g.time = 0.11 * haste; if (dt > 0) to.setComponent(i, g.step(to.getComponent(i), dt)); else g.set(to.getComponent(i)); });
      return to;
    }
  };
}
