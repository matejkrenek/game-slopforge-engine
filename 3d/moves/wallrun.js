// Running along a wall, see ../wallrun.js for when and how quickly. The feet are really on the wall: each one lands flat in front of the hips, stays at its place while the body goes over it, and comes around the other leg to the front again.
// The body leans away from the wall, so that the legs push into it, the hips look the way it runs and the chest as far to the weapon as it has to. No two steps are the same: how high, how far and how wide each one goes comes from its number and from `vary` of this run.
// `body` of a kind: lean = rad the hips lean away from the wall, back = share of that for the chest, bow = rad ahead, foot = m over the feet of the person where the soles land, knee, heel = m a foot goes up in front of the hips and behind them on its way, clear = m it goes away from the wall there,
//   twist = rad the shoulders and the hips turn against each other, sink = m the body is lower, bob = m it gives way in every step
import { clamp, mix, soft } from './gait.js';
import { shoulders } from './shoulders.js';

const { sin, cos, asin, atan2, exp, floor, hypot, PI } = Math;
const IN = 0.13, OUT = 0.2, HIPS = 1.25;         // s it takes to begin and to go over into what comes after, rad the hips turn at most from where the eyes look
const SOLE = 0.1, EDGE = 0.5, TOES = 0.45, FOLD = 0.4;       // m the ankle is from the wall, rad the sole is on its lower edge instead of flat, rad the toes look up, m an ankle stays from its hip
const chance = (n, k) => { const v = sin((n + 1) * 12.9898 + k * 78.233) * 43758.5453; return (v - floor(v)) * 2 - 1; };   // -1 to 1, always the same for one step
const hermite = (k, a, va, b, vb) => { const q = k * k, c = q * k; return (2 * c - 3 * q + 1) * a + (c - 2 * q + k) * va + (3 * q - 2 * c) * b + (c - q) * vb; };
// What a landing does to the body, t = s since then
const give = (t, top) => { const x = t / top; return x * x * exp(2 - 2 * x); };

export const wallrun = () => {
  const last = {}, arms = shoulders(), pins = { R: { n: NaN, y: 0 }, L: { n: NaN, y: 0 } };   // pins = which step a foot is in and how high the person was when it landed
  let now = null, n = 0, w = 0, on = false;

  // Pitch and roll of a part whose top goes to (x, z) by `much` rad, with its front at `yaw`
  function lean(part, yaw, much, x, z) { part.pitch -= much * (-x * sin(yaw) - z * cos(yaw)); part.roll += much * (-x * cos(yaw) + z * sin(yaw)); }
  // The sole on the wall: its up looks out of the wall, the toes ahead and up
  function sole(f, s, much) {
    const e = EDGE + 0.12 * much, c = cos(e), ux = s.nx * c, uy = sin(e), uz = s.nz * c;
    let tx = s.x * cos(TOES), ty = sin(TOES), tz = s.z * cos(TOES);
    const o = tx * ux + ty * uy + tz * uz; tx -= ux * o; ty -= uy * o; tz -= uz * o;
    const l = hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
    f.pitch = asin(clamp(ty, -1, 1)); f.yaw = atan2(-tx, -tz); f.roll = atan2(uz * -tx + ux * tz, uy);
  }
  function leg(f, side, o, s, b) {
    const { kind: { duty, body }, stride, steps, side: at, d, vary } = s, { ankle, thigh } = b.size, near = o === at, turn = (steps - (near ? 0 : 1)) / 2, i = floor(turn), t = (turn - i) * 2, step = i * 2 + (near ? 0 : 1), pin = pins[side];
    const ahead = b.hips.x * s.x + b.hips.z * s.z, front = n => duty * stride * 0.5 + 0.1 + 0.05 * chance(n, 1), high = n => body.foot + 0.05 * chance(n, 2) + 0.03 * vary[1], wall = d - SOLE;
    if (pin.n !== step) { pin.n = step; pin.y = s.y; }
    let along, up, aside, flat = 1;
    const landed = steps >= step && step >= 0;
    if (t < duty && landed) { along = front(step) - t * stride; up = high(step) - (s.y - pin.y); aside = wall; } else {
      const u = clamp((t - duty) / (2 - duty), 0, 1), fast = -stride * (2 - duty) * 0.45, arc = sin(PI * u), hip = (b.hips.x * -s.nx + b.hips.z * -s.nz) + (near ? 1 : -1) * thigh;
      along = hermite(u, front(step) - duty * stride, fast, front(step + 2), fast * 0.6);
      up = mix(high(step) - 0.06, high(step + 2), soft(u)) + body.heel * (1 + 0.2 * chance(step, 3)) * sin(PI * clamp(u * 1.5, 0, 1)) + body.knee * (1 + 0.2 * chance(step, 4)) * sin(PI * clamp((u - 0.25) / 0.75, 0, 1));
      aside = mix(wall, Math.min(hip, wall - body.clear * (1 + 0.25 * chance(step, 5))), soft(arc * 1.25));
      flat = Math.max(soft((u - 0.72) / 0.24), 1 - soft(u / 0.16));
    }
    along += ahead;
    f.x = along * s.x - aside * s.nx; f.z = along * s.z - aside * s.nz; f.y = up - ankle;
    sole(f, s, chance(step, 6));
    f.pivot = 0; f.limb = 1 - flat; f.flex = -0.55; f.down = 0; f.kneel = 0; f.turns = 0; f.up = 0; f.out = 0;
    // The leg folds only so far, and the knee looks ahead of the line from the hip to the ankle, so it never turns over
    const hx = b.hips.x - s.z * thigh * o, hy = b.hips.y + b.size.drop, hz = b.hips.z + s.x * thigh * o, long = hypot(f.x - hx, f.y - hy, f.z - hz), out = Math.max(1, FOLD / Math.max(0.05, long));
    if (out > 1) { f.x = hx + (f.x - hx) * out; f.y = hy + (f.y - hy) * out; f.z = hz + (f.z - hz) * out; }
    const fore = (f.x - hx) * s.x + (f.z - hz) * s.z, down = Math.max(0.12, hy - f.y);
    f.bent = 1; f.bx = s.x * down + s.nx * 0.12; f.bz = s.z * down + s.nz * 0.12; f.by = fore;
  }
  return {
    clear() { now = null; w = n = 0; on = false; pins.R.n = pins.L.n = NaN; },
    weight(b) {
      const { wallrun: s, dt } = b;
      on = !!s;
      if (s) { if (s.n !== n) { n = s.n; pins.R.n = pins.L.n = NaN; w = Math.min(w, 0.2); } now = Object.assign(last, s); w = Math.min(1, w + dt / IN); }
      else if (now) { w -= dt / OUT; now.steps += now.speed * dt / now.stride; now.t += dt; if (w <= 0) { w = 0; now = null; } }
      return soft(w);
    },
    pose(p, b) {
      const s = now, { kind: { duty, body, hand }, steps, stride, side, vary, speed } = s, calm = 1 - 0.6 * b.aim, way = atan2(-s.x, -s.z), turned = clamp(way, -HIPS, HIPS);
      const swing = cos(steps * PI) * side, step = floor(steps), since = (steps - step) * stride / Math.max(2, speed), foot = (step & 1 ? -1 : 1) * side, much = 1 + 0.15 * vary[0] + 0.15 * chance(step, 7);   // swing = 1 the right leg is in front, foot = the one that landed last
      const nod = steps >= 0 ? give(since, 0.09) * much : 0, tilt = body.lean * (1 + 0.12 * vary[1]) * (1 + 0.1 * nod);
      const { pelvis, chest, head, hands, eyes } = p;
      arms.from(p);
      pelvis.yaw = turned + body.twist * 0.7 * swing; pelvis.pitch = -body.bow * 0.75; pelvis.roll = -0.07 * foot * nod;
      chest.yaw = turned * mix(0.45, 0.2, b.aim) - body.twist * swing * calm; chest.pitch = -body.bow - 0.05 * nod * calm + b.pitch * 0.15; chest.roll = 0.04 * foot * nod * calm;
      lean(pelvis, pelvis.yaw, tilt, s.nx, s.nz); lean(chest, chest.yaw, tilt * body.back, s.nx, s.nz);
      head.pitch = 0; head.yaw = 0; head.roll = 0;
      lean(head, 0, tilt * 0.3, s.nx, s.nz);
      eyes.x = eyes.z = 0; eyes.y = -body.sink - body.bob * nod * calm;
      for (const [name, o] of b.sides) leg(p[name], name, o, s, b);
      if (b.own) return;
      hands.x = hands.y = hands.z = hands.pitch = hands.yaw = hands.roll = 0;
      arms.follow(p, b.size, 0.55);
      // The weapon swings against the legs and sinks a little when a foot lands
      hands.x += 0.018 * swing * calm; hands.y -= (0.012 + 0.03 * nod) * calm; hands.yaw += 0.05 * swing * calm; hands.pitch -= 0.06 * nod * calm; hands.roll += (0.1 * side * (hand ? 1.2 : 1) - 0.04 * swing) * calm;
    }
  };
};
