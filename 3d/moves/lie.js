// Lying on the belly, a side or the back, rolling from one to another and crawling, see 3d/lie.js.
// The long axis of the trunk lies on the ground and the body goes around it: the chest first, after the eyes and the weapon, the hips after it and the legs last. The chest is only as high as the eyes need it.
// Belly: both legs long behind the body, a little apart, insteps down. Only in a crawl they push in turns: one knee is drawn to the side while the other leg is long, both at once would look like a frog. Side: the lower leg bent on the ground, the foot of the upper one stands in front of it and pushes. Back: the soles on the ground, knees up and apart, so that the weapon shoots between them.
// Down: from a crouch the weight goes over the hands and the feet are thrown back one after the other, up the same way
import * as THREE from 'three';
import { glide } from '../spring.js';
import { facing, over as beyond } from '../joints.js';
import { clamp, mix, soft } from './gait.js';
import { HIPS as OWN, legs as ownLegs } from './lie-own.js';

const { sin, cos, abs, max, min, asin, sign, sqrt, round, PI } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const HIPS = [0.145, 0.185, 0.135], NECK = 1.2, LOW = 0.075, KNEE = 0.085, LAG = 0.45, SOLE = 0.14;   // m the middle of the pelvis is over the ground on the belly, on a side and on the back, rad the head turns from the chest at most, m an ankle and a knee are over the ground at least, rad the legs are rolled less than the pelvis at most: hips do not turn further, m of a shoe behind the ankle that `room` does not know
const SHOE = [[0.045, 0.06], [-0.045, 0.06], [0.045, -0.19], [-0.045, -0.19]];   // m, corners of a sole from the ankle
const Q = () => new THREE.Quaternion(), sole = Q(), pelvis = Q(), chest = Q(), head = Q(), q = Q(), was = Q(), v = new THREE.Vector3(), w = new THREE.Vector3(), e = new THREE.Euler();
const three = (a, x) => a < 1 ? mix(x[0], x[1], a) : mix(x[1], x[2], a - 1);
// A body whose head points to `a`, its upper end `lift` rad off the ground, rolled over its long axis
const laid = (to, a, lift, roll) => to.setFromEuler(e.set(-PI / 2 + lift, a, 0, 'YXZ')).multiply(q.setFromEuler(e.set(0, roll, 0, 'YXZ')));
const put = (part, turn, k) => { was.setFromEuler(e.set(part.pitch, part.yaw, part.roll, 'YXZ')).slerp(turn, k); e.setFromQuaternion(was, 'YXZ'); part.pitch = e.x; part.yaw = e.y; part.roll = e.z; };

// Where an ankle is from its hip in lengths of a leg: down = towards the feet, wide = to its own side, front = to where the pelvis looks, high = m over the ground, flat = 1 the sole stands on the ground
// and where the knee looks: kd = towards the feet, kw = to the own side of the pelvis, kf = to its front, ku = up
// drawn = 0 to 1, how much the leg is pulled up in a crawl, much = how much it crawls. A leg goes from one to another so that its knee never has to go through the ground: the lower one gets straight before the body is on it, the upper one steps over it
const spot = () => ({ down: 0, wide: 0, front: 0, high: 0, kd: 0, kw: 0, kf: 0, ku: 0, flat: 0 });
const at = (to, down, wide, front, high, kd, kw, kf, ku, flat) => Object.assign(to, { down, wide, front, high, kd, kw, kf, ku, flat });
const A = spot(), B = spot();
const POSES = {
  belly: (to, right, drawn, much) => { const d = mix(right ? 0.1 : 0, soft((drawn - 0.35) / 0.65), much); return at(to, mix(1, 0.68, d), mix(0.12, 0.26, d), 0, 0.085, -0.2 * d, d, mix(1, 0.3, d), 0.15 * d, 0); },
  lower: (to, right, drawn, much) => { const d = mix(0.35, drawn, much); return at(to, mix(0.98, 0.92, d), 0, mix(0.02, 0.04, d), 0.085, 0, 0, 1, 0.05, 0); },
  upper: (to, right, drawn, much) => { const d = mix(0.4, drawn, much); return at(to, mix(0.7, 0.42, d), 0, mix(0.42, 0.48, d), 0.085, -0.2, 0.7, 0.75, 0.2, 1); },
  back: (to, right, drawn, much) => { const d = mix(right ? 0.62 : 0.5, drawn, much); return at(to, mix(0.84, 0.5, d), 0.25, 0, 0.085, 0, 0.45, 0, 1, 1); }
};
// The chest `x` of its length higher at its upper end, rad. Near upright it only comes closer to it, so nothing jerks when it gets there
const raise = x => x < 0.5 ? asin(max(-0.15, x)) : asin(0.5) + 0.75 * Math.tanh(1.54 * (x - 0.5));
// A knee goes around the line from its hip to its ankle to the nearest place that is over the ground and where the hip can turn, and it does not jump there
const thigh = Q(), way = new THREE.Vector3(), pole = new THREE.Vector3(), cross = new THREE.Vector3(), look = new THREE.Vector3(), bone = new THREE.Vector3(), foot = new THREE.Vector3(), AROUND = PI / 24, wall = [0, 1, 2].map(() => ({ x: 0, z: 0, far: 9 }));   // what is behind the feet and at both sides, m from the person
function createKnee() {
  const g = glide(0.13);
  return {
    shin: Q(),
    set x(x) { g.x = x; },
    turn(hip, foot, to, o, t, dt, { upper, lower }) {
      way.subVectors(foot, hip);
      const d = min((upper + lower) * 0.995, max(0.05, way.length())), x = (upper * upper - lower * lower + d * d) / (2 * d), y = sqrt(max(0, upper * upper - x * x));
      way.normalize(); pole.copy(to).addScaledVector(way, -to.dot(way));
      if (pole.lengthSq() < 1e-6) return;
      pole.normalize(); cross.crossVectors(way, pole);
      const bad = a => {
        look.copy(pole).multiplyScalar(cos(a)).addScaledVector(cross, sin(a)); bone.copy(way).multiplyScalar(x).addScaledVector(look, y);
        let deep = max(0, KNEE - hip.y - bone.y);
        for (const { x, z, far } of wall) deep = max(deep, (hip.x + bone.x) * x + (hip.z + bone.z) * z - far);
        facing(thigh, bone.normalize(), look);
        return deep * 8 + beyond('hip', o, pelvis, thigh) + (g.x === null ? 0 : abs(a - g.x) * 0.05);
      };
      let best = 0, least = bad(0);
      for (let n = 1; n <= 24 && least > 0.01; n++) for (const s of g.x < 0 ? [-1, 1] : [1, -1]) { const c = bad(s * n * AROUND) + n * AROUND * 0.12; if (c < least - 1e-4) { least = c; best = s * n * AROUND; } }
      const a = g.x === null || t < 0.05 ? g.set(best) : g.step(best, dt);
      to.copy(pole).multiplyScalar(cos(a)).addScaledVector(cross, sin(a));
      bone.copy(way).multiplyScalar(d - x).addScaledVector(to, -y).normalize(); look.copy(to).addScaledVector(bone, -to.dot(bone));   // the shin goes back from the knee to the line
      facing(this.shin, bone, look);
    }
  };
}
const blend = (a, b, k) => { for (const n in a) a[n] += (b[n] - a[n]) * k; return a; };

export const lie = () => {
  const over = { chest: glide(0.1), pelvis: glide(0.2), legs: glide(0.3) }, turned = { pelvis: glide(0.12), legs: glide(0.26) };   // the parts go after each other, over the long axis and around on the ground
  const knees = { R: createKnee(), L: createKnee() };
  const whichWay = glide(0.25), lifted = glide(0.25), heads = glide(0.3), pulls = { R: glide(0.12), L: glide(0.12) }, tumbled = Q(), line = new THREE.Vector3();
  let on = false, axis = 0, rolls = false;
  const near = (g, to, dt) => { if (g.x !== null) g.x -= round((g.x - to) / (2 * PI)) * 2 * PI; return g.step(to, dt); };
  return {
    clear() { on = rolls = false; whichWay.x = lifted.x = heads.x = pulls.R.x = pulls.L.x = null; for (const g of [...Object.values(over), ...Object.values(turned)]) g.x = null; knees.R.x = knees.L.x = null; },
    weight(b) { if (!b.lie || b.lie.k <= 0) { if (on) this.clear(); return 0; } return 1; },   // what is left of the move under it is mixed in below, every part at its own time
    pose(p, b) {
      const { lie: s, dt, size, own: mine } = b, { upper, lower, ankle } = size, long = (upper + lower) * 0.99, a = s.axis, whole = s.roll + s.spin;
      axis += b.spin * dt;   // the glides are in the world, so that whoever only looks around does not turn on the ground
      on = true;
      const world = a + axis, step = wrap(world), roll = near(over.chest, whole, dt), low = near(over.pelvis, whole, dt), under = near(over.legs, whole, dt), ap = near(turned.pelvis, step, dt) - axis, al = near(turned.legs, step, dt) - axis;
      const k = s.k, loose = mine ? 0 : 1 - 0.85 * b.aim, sway = sin(s.phase) * s.pace, flat = 1 - abs(sin(roll)), around = abs(wrap(low)) / (PI / 2), T = soft(k / 0.86);
      // All of the body goes down and up, not only the legs: one shoulder goes ahead over the hands, the head looks where they land and the weapon goes aside
      const goes = sin(PI * k) * loose, way = whichWay.step(s.on ? 1 : -1, dt), along = mine ? s.way : heads.step(s.way, dt), onto = flat * soft(1.4 - around), twist = goes * mix(0.3, 1, onto) * way;
      // The pelvis on the ground, the chest off it as much as the eyes need
      const looks = clamp(b.looks, -0.9, 1.3), off = wrap(-a);
      head.setFromEuler(e.set(looks, 0, -sin(roll) * 0.22, 'YXZ'));
      laid(pelvis, ap + sway * (mine ? 0.13 : 0.16) * along, 0.02 + 0.06 * max(0, around - 1), low + sway * (mine ? 0.16 : 0.2));
      const high = three(around, mine ? OWN : HIPS), bow = sin(off) * mix(mine ? 0.42 : 0.55, 0.15, soft(around - 0.5));
      // In a roll over the ground the head and the hands go around with the chest, close to the line it turns about, instead of staying where they were
      const left = abs(s.spin), spun = s.spin ? soft(min((2 * PI - left) / 0.9, left / 0.9)) : 0, behind = wrap(roll - s.roll);
      if (s.spin) rolls = !mine; else if (abs(behind) < 0.02) rolls = false;
      const upright = w.copy(size.eyes).applyQuaternion(head).y;
      if (rolls) { line.set(-sin(a), 0, -cos(a)); tumbled.setFromAxisAngle(line, behind); head.premultiply(tumbled); }
      const dips = rolls ? min(max(0, b.eyeY - 0.24), max(0, upright - w.copy(size.eyes).applyQuaternion(head).y)) : 0;   // whose head is upside down has the eyes under the neck
      const need = b.eyeY - dips - high - v.copy(size.at.chest).applyQuaternion(pelvis).y - w.copy(size.eyes).applyQuaternion(head).y;
      laid(chest, a + bow - sway * 0.1 * (1 + 0.7 * loose) * along, raise(need / size.at.head.y), roll - sway * (0.12 + 0.08 * loose));
      const bent = head.angleTo(chest); if (bent > NECK) head.slerp(chest, (bent - NECK) / bent);
      // Where the chest can not make up for that, the head goes higher, so that nothing of the trunk is in the ground
      const sunk = rolls ? max(0, high - (b.eyeY - dips - w.copy(size.eyes).applyQuaternion(head).y - w.copy(size.at.head).applyQuaternion(chest).y - v.copy(size.at.chest).applyQuaternion(pelvis).y)) : 0;
      put(p.pelvis, pelvis, soft((k - 0.04) / 0.86)); put(p.chest, chest, T);
      e.setFromQuaternion(head, 'YXZ'); p.head.pitch = (mine ? e.x : mix(0, e.x, T)) - 0.4 * goes * onto; p.head.yaw = e.y + 0.12 * twist; p.head.roll = e.z; p.head.free = T;
      for (const of of [p.eyes, p.hands]) for (const n in of) of[n] *= 1 - T;
      if (mine) { p.hands.roll += sway * 0.05; p.hands.y += abs(sway) * 0.008; } else {
        p.chest.yaw += 0.26 * twist; p.chest.roll += 0.14 * twist; p.chest.pitch -= 0.16 * goes * onto; p.pelvis.yaw -= 0.14 * twist;
        const pull = abs(sin(s.phase)) * s.pace, lifts = 0.05 * lifted.step(soft(abs(over.chest.v) / 5), dt) * T;   // every pull of an elbow takes the shoulders and the head along, and who rolls over gets off the ground for it
        p.eyes.y += pull * mix(0.02, 0.006, b.aim) + lifts; p.eyes.x -= sin(a) * along * sin(2 * s.phase) * s.pace * 0.02; p.eyes.z -= cos(a) * along * sin(2 * s.phase) * s.pace * 0.02;
        p.hands.roll += sway * mix(0.16, 0.03, b.aim) + 0.3 * twist; p.hands.pitch -= 0.28 * goes * onto; p.hands.x += sway * 0.02 * loose; p.hands.y += pull * 0.008;
        if (rolls) {
          const to = abs(wrap(a)) < PI / 2 ? wrap(a) : wrap(a + PI);
          q.setFromEuler(e.set(p.hands.pitch, p.hands.yaw + to * spun, p.hands.roll, 'YXZ')).premultiply(tumbled); e.setFromQuaternion(q, 'YXZ');
          p.hands.pitch = e.x; p.hands.yaw = e.y; p.hands.roll = e.z; p.hands.x += sin(a) * 0.12 * spun; p.hands.z += cos(a) * 0.12 * spun; p.hands.y += 0.1 * spun * abs(sin(behind)); p.eyes.y += sunk - dips;
        }
      }
      pelvis.setFromEuler(e.set(p.pelvis.pitch, p.pelvis.yaw, p.pelvis.roll, 'YXZ'));
      if (mine) { ownLegs(p, b, pelvis, under, al, around, long); return; }
      // Legs
      const r = wrap(low + clamp(under - low, -LAG, LAG)), much = abs(r) / (PI / 2), side = sign(r) || 1, fx = sin(al), fz = cos(al), rx = cos(al), rz = -sin(al), lean = clamp(much < 1 ? much : much - 1, 0, 1);
      for (const [n, o] of b.sides) {
        const f = p[n], first = o > 0, t = soft((k - (first ? 0.02 : 0.1)) / (first ? 0.55 : 0.64)), u = (((s.phase / (2 * PI) + (first ? 0 : 0.5)) * s.way) % 1 + 1) % 1, drawn = pulls[n].step(u < 0.4 ? soft(u / 0.4) : 1 - soft((u - 0.4) / 0.6), dt);
        if (t <= 0) { knees[n].x = null; continue; }
        const under = o === side, aside = POSES[under ? 'lower' : 'upper'];
        let steps = 0;
        if (much < 1) blend(POSES.belly(A, first, drawn, s.pace * (under ? 1 - soft(lean * 3) : 1)), aside(B, first, drawn, s.pace), under ? soft((lean - 0.45) / 0.55) : soft(lean));
        else { const go = under ? soft((lean - 0.5) / 0.5) : soft(lean / 0.8); blend(aside(A, first, drawn, s.pace), POSES.back(B, first, drawn, s.pace), go); if (!under) steps = sin(PI * go) * 0.4; }
        // Its own side is right of the axis on the belly and left of it on the back
        const own = o * cos(r), front = -sin(r);
        v.copy(size.at['thigh_' + n]).applyQuaternion(pelvis);
        const hx = b.hips.x + v.x, hz = b.hips.z + v.z, hy = b.hips.y + v.y, back = hx * fx + hz * fz, over = hx * rx + hz * rz;   // the hip from the person, along the body and to its right
        // Next to a wall: on the belly the shins go up along it, else the knees do. To the sides the feet only stay in front of it
        const whole = mix(A.down, 1, spun) * long, tight = clamp((back + whole + SOLE - s.room) / 0.4, 0, 1), shins = tight * soft((k - 0.5) / 0.4) * (much < 1 ? 1 - soft(lean * 2) : 0);
        const down = min(whole, max(0.3 * soft((k - 0.45) / 0.35), s.room - back - mix(0.1, 0.03, shins))), x = clamp((A.wide * own + A.front * front) * (1 - spun) * long, 0.02 - s.left - over, s.right - over - 0.02);
        const y = mix(mix(max(LOW, A.high) + steps, 0.5, shins), clamp(hy * 0.92, LOW, 0.4), spun), arc = sin(PI * t) * 0.07;
        f.x = mix(f.x, hx + fx * down + rx * x, t); f.z = mix(f.z, hz + fz * down + rz * x, t); f.y = mix(f.y, y - ankle, t) + arc;
        // The knee looks to where the pelvis lets it. A leg thrown back from standing has it down to the ground first, only then it falls out
        const falls = much < 1 ? soft((k - 0.62) / 0.33) * (1 - shins) : 1, kd = A.kd * falls - (1 - falls) * mix(0.9, -0.7, shins), ku = (A.ku * (1 - spun) + tight * 0.8) * falls - (1 - falls) * mix(0.5, 1, shins);
        w.set(A.kw * o * (1 - spun), 0, -mix(A.kf, 1, spun)).applyQuaternion(pelvis).multiplyScalar(falls); w.x += fx * kd; w.y += ku; w.z += fz * kd;
        const hip = v.set(hx, hy, hz); foot.set(f.x, f.y + ankle, f.z);
        wall[0].x = fx; wall[0].z = fz; wall[0].far = s.room; wall[1].x = rx; wall[1].z = rz; wall[1].far = s.right; wall[2].x = -rx; wall[2].z = -rz; wall[2].far = s.left;
        knees[n].turn(hip, foot, w, o, t, dt, size);
        f.bent = t; f.bx = w.x; f.by = w.y; f.bz = w.z;
        const stands = A.flat * (1 - spun) * (1 - min(1, steps * 4));
        f.pivot = 1 - min(1, t * 3); f.limb = t * (1 - stands); f.flex = mix(-1.15, -0.3, shins); f.yaw = mix(f.yaw, f.yaw + wrap(al + (around > 1 ? PI : PI / 2 * -side * lean) - o * 0.15 - f.yaw), t * stands); f.pitch *= 1 - t; f.roll *= 1 - t;
        // Nothing of the shoe goes into the ground, however it is turned
        sole.setFromEuler(e.set(f.pitch, f.yaw, f.roll, 'YXZ')).slerp(q.setFromEuler(e.set(f.flex, 0, 0)).premultiply(knees[n].shin), f.limb);
        let deep = 0;
        for (const p of SHOE) deep = max(deep, 0.005 - f.y - ankle - w.set(p[0], -ankle, p[1]).applyQuaternion(sole).y);
        f.y += deep * t;
        f.kneel *= 1 - t; f.up = 0; f.turns = 0; if (t > 0.03) f.down = 0;
      }
    }
  };
};
