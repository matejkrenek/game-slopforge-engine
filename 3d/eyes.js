// Eyes that live: they look somewhere, never stand still, blink, narrow over the sights and shut when it hurts. Made by createFigure (figure.js) for a model whose head has these bones, for others there is nothing:
//   RightEye, RightEyelidUpper, RightEyelidLower, all three in the middle of the eyeball, RightBrow, and the same with Left. Any axes, at rest the front is to -Z. The eye is shut when both lids have turned by LID towards each other
// look(point, sure): what he pays attention to, in the world, null = only what is ahead. He looks there and away again, with sure = true only there
// do(name): one move out of MOVES by itself; flinch(power): a shot or a blow; close() = he is dead, open() = alive again
import * as THREE from 'three';

const { min, max, exp, abs, random, hypot, atan2 } = Math, RAD = Math.PI / 180, LID = 30 * RAD;
const WIDEST = { side: 30 * RAD, up: 20 * RAD, down: 26 * RAD }, SEEN = 50 * RAD;   // how far an eye turns, how far aside something still catches it
const SWEEP = 45, MOOD = 13;                       // how quickly the look and the face change, 1/s
const APART = 0.25, TURNED = 0.42;                 // m between hands that do something, radians by which the weapon is turned to be looked at
const between = (a, b) => a + random() * (b - a), clamp = (v, a, b) => max(a, min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const soft = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
// time s, from 0 to 1 and back: in = s until it is there, out = s at the end
const swell = (t, time, into, out) => soft(0, into, t) * (1 - soft(time - out, time, t));

// What he does with them by himself while nothing goes on. shut: 1 = shut, below 0 = wide open, brow: 1 = up, -1 = down and together, aside = degrees he looks aside, share = how often
const MOVES = {
  blink: { time: 0.26, into: 0.07, out: 0.16, shut: 1, share: 0 },
  twice: { time: 0.5, shut: 1, share: 2, of: t => max(swell(t, 0.22, 0.06, 0.12), swell(t - 0.25, 0.25, 0.06, 0.15)) },
  brows: { time: 1.1, into: 0.14, out: 0.4, shut: -0.3, brow: 1, share: 2 },
  narrow: { time: 1.6, into: 0.2, out: 0.35, shut: 0.38, brow: -0.7, share: 3 },
  aside: { time: 1.3, into: 0.05, out: 0.05, shut: 0.12, brow: 0, aside: 26, share: 3 },
  wide: { time: 0.9, into: 0.08, out: 0.5, shut: -0.55, brow: 1, share: 0 }
};
const OFTEN = Object.entries(MOVES).flatMap(([name, { share }]) => Array(share).fill(name));

export function createEyes(bones, person) {
  const head = bones.Head;
  if (!bones.RightEye || !bones.LeftEye) return null;
  const front = head.getWorldQuaternion(new THREE.Quaternion()), back = front.clone().invert();   // of the head at rest
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Quaternion(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), point = new THREE.Vector3(), there = new THREE.Vector3();
  const keep = b => b && { b, q: b.quaternion.clone(), p: b.position.clone() };
  const eyes = [['Right', 1], ['Left', -1]].map(([s, side]) => ({ side, eye: keep(bones[s + 'Eye']), upper: keep(bones[s + 'EyelidUpper']), lower: keep(bones[s + 'EyelidLower']), brow: keep(bones[s + 'Brow']), yaw: 0, pitch: 0, shut: 0 }));
  // A turn given in the axes of the head at rest, for one bone
  const set = (one, r) => one.b.quaternion.copy(back).multiply(r).multiply(front).multiply(one.q);

  let wish = null, sure = false, dead = false, since = 0, mood = 0, frown = 0;
  let glance = { yaw: 0, pitch: 0, at: false }, rest = 0, jitter = { yaw: 0, pitch: 0 }, shiver = 0, blink = 2, idle = between(2, 5), move = null, t = 0, way = 1, blow = 0, pain = 0, looks = [0, 0];
  const begin = name => { move = MOVES[name]; t = 0; way = random() < 0.5 ? 1 : -1; };

  const self = {
    look(at, certain = false) { wish = at ? point.copy(at) : null; sure = certain; },
    do(name) { if (!MOVES[name]) throw new Error(`The eyes have no "${name}", they have: ${Object.keys(MOVES).join(', ')}`); begin(name); },
    get moves() { return Object.keys(MOVES); },
    flinch(power = 1) { if (dead) return; pain = max(pain, power); blow = 0; },
    close() { dead = true; since = 0; move = null; },
    open() { dead = false; pain = 0; move = null; blink = between(1, 3); for (const e of eyes) e.shut = 0; },
    // After the person moved and before the skeleton is set. hands = { R: { wrist }, L: { wrist }, turn } in the world, null = nothing is known about them
    update(dt, hands = null) {
      if (!dt) return;
      head.matrixWorld.decompose(v, turn, size); turn.multiply(back).invert();   // from the world to the head as it was at rest
      since += dt;
      const { aim } = person, calm = 1 - aim, hold = k => 1 - exp(-dt * k);
      // Where to: over the sights, to what the hands do, to what he watches, or around
      const far = hands ? w.subVectors(hands.R.wrist, hands.L.wrist).length() : 0, turned = hands?.turned ?? 0;
      const work = aim > 0.4 || person.haste > 0.6 ? null : far > APART ? hands.L.wrist : turned > TURNED ? hands.R.wrist : null;
      if ((rest -= dt) < 0) {
        rest = between(0.7, 2.6);
        const back_ = random() < 0.45;
        glance = { yaw: back_ ? 0 : between(-20, 20) * RAD, pitch: back_ ? 0 : between(-9, 6) * RAD, at: random() < 0.65 };
        if (abs(glance.yaw - looks[0]) > 16 * RAD && random() < 0.4 && !move) begin('blink');
      }
      if ((shiver -= dt) < 0) { shiver = between(0.25, 0.9); const k = mix(0.8, 0.2, aim) * RAD; jitter = { yaw: between(-k, k), pitch: between(-k, k) * 0.7 }; }
      if (!dead) {
        if ((blink -= dt * mix(1, 0.4, aim)) < 0) { blink = between(1.8, 5.5); if (!move) begin('blink'); }
        if (aim > 0.1 || work) idle = max(idle, 1.5); else if ((idle -= dt) < 0) { idle = between(3, 8); if (!move) begin(OFTEN[Math.floor(random() * OFTEN.length)]); }
      }
      if (move && (t += dt) > move.time) move = null;
      const now = move ? move.of ? move.of(t) : swell(t, move.time, move.into, move.out) : 0, aside = move?.aside ? move.aside * RAD * way * (now > 0.5) : 0;

      const angles = (target, one) => {
        v.setFromMatrixPosition(one.eye.b.matrixWorld);
        v.subVectors(target, v).applyQuaternion(turn);
        return [atan2(-v.x, -v.z), atan2(v.y, hypot(v.x, v.z))];
      };
      there.set(0, 0, -1).applyQuaternion(person.camera.quaternion);
      const ahead = there.multiplyScalar(aim > 0.5 ? 2 : 12).add(person.camera.position);
      let target = work ?? ahead, free = !work && aim < 0.5;
      if (free && !aside && wish && (sure || glance.at)) { const [a, b] = angles(wish, eyes[0]); if (abs(a) < SEEN && abs(b) < SEEN) { target = wish; free = false; } }
      if (free) target = ahead;

      // The blow: shut at once, open slowly
      blow += dt;
      const hurt = pain * swell(blow, 0.1 + 0.3 * pain, 0.03, 0.06 + 0.22 * pain), after = pain > 0.7 ? 0.45 * swell(blow - 0.35, 1, 0.12, 0.6) : 0;
      if (blow > 1.4) pain = 0;
      mood += (aim - mood) * hold(MOOD);
      const brows = dead ? 0 : clamp(-0.75 * mood - 1.1 * hurt + (move?.brow ?? 0) * now * calm + after, -1.2, 1);
      frown += (brows - frown) * hold(MOOD * 2);
      for (const one of eyes) {
        if (!dead) {
          let [yaw, pitch] = angles(target, one);
          if (free) { yaw += glance.yaw + aside; pitch += glance.pitch; }
          yaw = clamp(yaw + jitter.yaw, -WIDEST.side, WIDEST.side); pitch = clamp(pitch + jitter.pitch, -WIDEST.down, WIDEST.up);
          one.yaw += (yaw - one.yaw) * hold(SWEEP); one.pitch += (pitch - one.pitch) * hold(SWEEP);
        }
        if (one.side > 0) looks = [one.yaw, one.pitch];
        // Over the sights he looks with the right eye, the other one is nearly shut
        const narrow = mood * (one.side > 0 ? 0.2 : 0.82), own = (move?.shut ?? 0) * now;
        let shut = own < 0 ? narrow + own * calm : max(narrow, own);
        shut -= after;
        if (hurt > 0) shut = max(shut, hurt);
        if (dead) shut = mix(one.shut, 0.62 + 0.1 * one.side, hold(3.5)); else shut = clamp(shut, -0.8, 1);
        one.shut = shut;
        set(one.eye, q.setFromAxisAngle(Y, one.yaw).multiply(p.setFromAxisAngle(X, one.pitch)));
        if (one.upper) set(one.upper, q.setFromAxisAngle(X, mix(one.pitch * 0.7, -LID, shut)));
        if (one.lower) set(one.lower, q.setFromAxisAngle(X, mix(one.pitch * 0.3, LID, shut)));
        if (one.brow) one.brow.b.position.copy(v.set(one.side * min(0, frown) * 0.0025, frown * 0.0075, 0).applyQuaternion(back)).add(one.brow.p);
      }
    }
  };
  return self;
}
