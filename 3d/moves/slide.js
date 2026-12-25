// A slide on the knees out of a run, as somebody with a weapon does it.
// The trunk goes back before the knees touch the ground, the leg that is in the air folds first and the other one right after it. He sits back over his heels with the knees apart and in front, the insteps drag behind,
// the chest is bent forward against the hips so that the eyes and the weapon stay level. The ground brakes the knees, so the body nods when they land, and trembles as long as it goes quickly.
// To get up one foot swings to the front, the weight goes over it and the other leg pushes from the toes.
// The knees go where the slide goes, whoever looks elsewhere turns in the waist, and when that is not enough, the knees swing around
import { glide, spring } from '../spring.js';
import { clamp, cycle, mix, soft } from './gait.js';

const { sin, cos, min, max, sqrt, atan2, exp, abs, sign, round, PI } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const KNEE = 0.07, INSTEP = 0.125, TIPTOE = 0.19;     // m over the ground: a knee that lies on it, the ankle over a stretched foot and over bent toes
const HIP = 0.11, APART = 0.3, HEELS = -0.12;          // m from the middle to a hip, rad a thigh and a shin go to the side
const BACK = 0.95, CHEST = 0.59, SLOW = 0.1;          // rad the hips and the chest lean back, how much less at the end
const TURN = 1.15;                                    // rad the hips turn from where the eyes look
const DOWN = { first: 0.2, second: 0.27, late: 0.055, body: 0.24 }, UP = { first: 0.3, second: 0.36, late: 0.13, body: 0.34 };   // s the two legs and the trunk take, and how much later the second leg begins

export const slide = () => {
  const legs = { R: { w: glide(0.2), wait: 0 }, L: { w: glide(0.2), wait: 0 } }, body = glide(DOWN.body), toes = glide(0.16), nod = spring(170, 15), sway = spring(60, 9);   // w = how much a leg is in the slide, toes = 1 they are bent to push
  let on = false, own = false, seen = 0, lead = 1, landed = true, heading = 0, facing = 0, fast = 0, fastest = 1, yaw = 0;   // heading = of the slide against where he looked at its beginning, facing = how far he has turned since
  // Nobody gets a foot under hips that are still on the ground: on the way up the trunk waits for the height of the eyes, `slide` of the person, and the legs for that of the hips. The player sees the own legs from above, there everything keeps its times
  const trunkIn = () => on || own ? body.x : max(body.x, soft(seen / 0.9));
  const legIn = (side, o, hips) => { const { x } = legs[side].w; return on || own ? x : max(x, soft(((o === lead ? 0.44 : 0.56) - hips) / 0.22) * min(1, seen * 12)); };
  const active = () => !own && seen > 1e-3 || on || body.x > 1e-3 || legs.R.w.x > 1e-3 || legs.L.w.x > 1e-3;
  function go(times) {
    body.time = times.body;
    for (const [side, o] of [['R', 1], ['L', -1]]) { const first = o === lead; legs[side].w.time = first ? times.first : times.second; legs[side].wait = first ? 0 : times.late; }
  }
  function step(b) {
    const { dt, slide: k, speed, sides } = b, was = on, next = cycle(b.phase, 1) > cycle(b.phase, -1) ? 1 : -1, way = atan2(-b.vx, -b.vz);   // next = the foot that would land sooner
    own = b.own; on = k > 1e-3 && (k > seen + 1e-5 || on && k > seen - 1e-5); seen = k;
    if (!on && !was && !active()) return;
    facing += b.spin * dt;
    if (on && !was) { heading = way; facing = 0; fastest = max(1, speed); fast = 1; lead = next; landed = false; go(DOWN); }
    if (was && !on) { lead = b.onward ? next : -1; nod.v -= 1.6; go(UP); }   // a crouch has its left foot in front
    for (const [side] of sides) { const l = legs[side]; l.wait -= dt; l.w.step(l.wait > 0 ? l.w.x : +on, dt); }
    body.step(+on, dt); toes.step(+!on, dt); nod.step(dt); sway.step(dt);
    if (on && !landed && legs[lead > 0 ? 'R' : 'L'].w.x > 0.85) { landed = true; nod.v -= 0.5 * speed; sway.v += lead * 0.5; }
    fast += (clamp(speed / fastest, 0, 1) - fast) * (1 - exp(-dt * 12));
    if (on && speed > 0.3) heading += wrap(way + facing - heading) * (1 - exp(-dt * 14));
    yaw = wrap(heading - facing);
    if (abs(yaw) > TURN) { yaw = sign(yaw) * TURN; heading = yaw + facing; }
  }
  const clear = () => { on = false; seen = fast = yaw = 0; landed = true; for (const l of [legs.R, legs.L]) { l.w.set(0); l.wait = 0; } body.set(0); toes.set(0); nod.x = nod.v = sway.x = sway.v = 0; };
  clear();
  return {
    clear,
    weight(b) { step(b); return active() ? 1 : 0; },   // what is left of the run or the crouch is mixed in below, for every leg on its own
    pose(p, b) {
      const { upper, lower, ankle } = b.size, k = trunkIn(), rough = fast * k, t = b.time, shake = (sin(t * 31) + sin(t * 53 + 1)) * 0.006 * rough;
      const turn = (part, pitch, yaw, roll) => { part.pitch = mix(part.pitch, pitch, k); part.yaw = mix(part.yaw, yaw, k); part.roll = mix(part.roll, roll, k); };
      turn(p.pelvis, BACK - SLOW * (1 - fast), yaw, sway.x + shake); turn(p.chest, CHEST - SLOW * 2 * (1 - fast) + b.pitch * 0.2, yaw * 0.4, (sway.x + shake) * 0.4);
      p.pelvis.pitch += nod.x * 0.4; p.chest.pitch += nod.x + sin(t * 47) * 0.006 * rough;
      p.eyes.y += nod.x * 0.12; p.hands.pitch += nod.x * 0.25; p.hands.y += nod.x * 0.06;
      // He leans back, so his shoulders come to the hands: the weapon goes ahead with them, otherwise the wrists would break
      const free = 1 - b.aim;
      const under = clamp(-b.pitch, 0, 1);   // over the own thighs it is held further away
      p.hands.x += 0.04 * free * k; p.hands.y -= 0.05 * free * k * clamp(1 - under * 2.5, 0, 1); p.hands.z -= (mix(0.06, 0.09, b.aim) + 0.08 * under) * k;
      for (const [side, o] of b.sides) {
        const f = p[side], w = legIn(side, o, b.hips.y), arc = sin(PI * w);
        if (w < 1e-3) continue;
        // The knee on the ground in front of the hip, the ankle behind it
        const hx = b.hips.x + o * HIP * cos(yaw), hz = b.hips.z - o * HIP * sin(yaw), a = yaw - o * (APART + (o === lead ? 0.05 : -0.05)), dy = clamp(b.hips.y - KNEE, 0, upper * 0.985), far = sqrt(upper * upper - dy * dy);
        const heel = yaw + o * HEELS, up = mix(INSTEP, TIPTOE, toes.x), rise = up - (b.hips.y - dy), back = sqrt(max(0, lower * lower - rise * rise)), kx = hx - sin(a) * far, kz = hz - cos(a) * far, turned = yaw - o * 0.12;
        f.x = mix(f.x, kx + sin(heel) * back, w); f.z = mix(f.z, kz + cos(heel) * back, w); f.y = mix(f.y, up - ankle, w) + arc * mix(0.05, 0.1, toes.x);
        if (o === lead) { const far = arc * toes.x * 0.2; f.x -= sin(yaw) * far; f.z -= cos(yaw) * far; }   // a long step to get up
        else if (!own) { f.x += o * arc * 0.08 * cos(yaw); f.z -= o * arc * 0.08 * sin(yaw); }   // around the leg that is already down
        f.out = mix(f.out, o * ((turned + yaw) / 2 - a), w); f.pitch = mix(f.pitch, mix(-2.35, -1.25, toes.x), w); f.yaw = mix(f.yaw, turned, w); f.kneel = mix(f.kneel, 1, w); f.roll *= 1 - w; f.pivot *= 1 - min(1, w * 3);
        if (w > 0.1) f.down = 0;
      }
    }
  };
};
