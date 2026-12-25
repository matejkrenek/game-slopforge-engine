// Off the ground: a jump, a fall over an edge and the landing, with the whole body.
// Standing: a quick dip, a push that ends on the balls of the feet, legs that hang and then reach for the ground, and a landing that ankles, knees and hips take over together.
// Out of a run one leg pushes, the other knee drives forward and lands first, and the run goes on from that foot.
//
// Where the numbers are from: the hip and the knee push together and the ankle about 0.13 s after them (countermovement jumps, PMC11208864). Soldiers with a load come down from 0.5 m with knees bent by 10 to 12 degrees
// and bend them to about 80 in 0.24 to 0.3 s (Sell 2010). Here the person is in the air from the moment of the key, so the dip and the push are pressed into the first 0.2 s: meanwhile the body is lower than the person, see `sag`
import { glide } from '../spring.js';
import { cycle, mix } from './gait.js';

const { sin, cos, min, max, exp, sqrt, PI, hypot, round, floor, random } = Math, G = 9.81, D = PI / 180, STANCE = 0.4;
const clamp = k => max(0, min(1, k)), soft = k => { k = clamp(k); return k * k * (3 - 2 * k); };

// s and m of the push: { down: when it is lowest, dip: how much, off: when the toes leave the ground, high: where the body is then, free: from when it flies as the person does }
const STAND = { down: 0.1, dip: 0.15, off: 0.19, high: 0.06, free: 0.4 }, RUN = { down: 0.065, dip: 0.05, off: 0.135, high: 0.09, free: 0.32 };
const OWN = 0.09;   // the same as `off` for the body of the player, which stays under the camera and cannot dip
// Legs in the air in degrees: [thigh forward, knee bent, toes up], leaving the ground, on the way and before the landing. Standing the left foot is the one in front, out of a run it is the leg that goes first
const POSES = {
  stand: { front: [[4, 8, -48], [31, 52, -24], [21, 17, -13]], rear: [[-6, 8, -52], [13, 58, -34], [5, 17, -18]] },
  run: { front: [[58, 82, -12], [54, 62, -8], [31, 16, 3]], rear: [[-27, 9, -58], [-16, 62, -46], [4, 84, -34]] }
};
// What one jump has different from the last one: which leg is in front when it stands (side), and degrees added to POSES on the way, [thigh, knee, toes] of the leg in front and of the other one.
// So whoever jumps again and again never looks the same twice in a row. Pushing off and landing stay as they are
const VARIANTS = [
  { side: 'L', front: [0, 0, 0], rear: [0, 0, 0], wide: 0, turn: 0 },
  { side: 'R', front: [26, 34, 6], rear: [20, 22, 6], wide: 0.03, turn: 0.05 },      // both knees high
  { side: 'L', front: [-16, -24, -4], rear: [-15, 8, -6], wide: 0.05, turn: -0.06 },   // long legs, the heels stay behind
  { side: 'R', front: [12, -20, 10], rear: [-14, 24, -4], wide: 0, turn: 0.1 }         // a stride, one leg ahead and the other folded behind
];
const HEELS = 50 * D, BALL = 0.135;   // how far the heels go up in the push, m from the ankle to the ball of the foot
const REACH = 0.2, LANDS = 0.16;   // s before the ground when the legs reach for it, s from the touch to the lowest place
const DEEP = 0.062, DEEPEST = 0.26;   // m the body goes down for every m/s of the fall, on top of what person.js does with the eyes
// The upper body, only from the outside: [chest pitch, head pitch, hands up m, hands to the chest m, muzzle up], radians. It winds up with the dip, throws itself up with the push, opens in the air, looks for the ground and gives in after the legs, head and weapon last
const UPPER = { dip: [-0.1, -0.12, -0.05, 0.03, -0.16], push: [0.14, 0.1, 0.075, 0.01, 0.2], air: [0.1, 0.02, 0.03, 0.045, 0.1], reach: [-0.1, -0.22, 0.045, 0.02, -0.04], give: [-0.16, -0.2, -0.085, 0.03, -0.24] };
const EYED = { dip: 0.4, deep: 0.6 };   // the player sees out of this body, so it goes down less: the view would jerk
const TWIST = 0.16, LATE = 0.05;   // rad the shoulders turn against the knee that goes first, s the head and the weapon take to follow

// A curve from a to b with these speeds at both ends
const curve = (t, t0, a, va, t1, b, vb) => { const h = t1 - t0, k = clamp((t - t0) / h), q = k * k, c = q * k; return (2 * c - 3 * q + 1) * a + (c - 2 * q + k) * h * va + (3 * q - 2 * c) * b + (c - q) * h * vb; };

export const jump = () => {
  let air = false, up = 0, run = 0, first = 'L', pushed = false, left = 0, since = 9, deep = 0, fly = 0, coming = 0, away = 0, lift = 0, bend = 0, sag = 0, sank = 0, off = 0, gx = 0, both = true, bow = 0, last = -1, now = VARIANTS[0], came = 0;   // came = how much it reached for the ground when it touched it, both = both legs push, bow = what is left of the bend of the landing before, last = which one of VARIANTS it is
  const upper = UPPER.dip.map((_, i) => glide(i ? LATE : 0.16)), twist = glide(0.06), free = glide(0.12);   // free = how much the weapon may move: not while it is aimed or fired
  const pin = () => ({ x: 0, z: 0, ox: 0, oy: 0, oz: 0, pitch: 0, fresh: false }), pins = { R: pin(), L: pin() };   // where a foot was when the push began, ox, oy, oz = how far that was from the way it goes now

  function leave(b) {
    up = 0; pushed = false; left = sag; bow = bend; since = 0;
    last = last < 0 ? 0 : (last + 1 + floor(random() * (VARIANTS.length - 1))) % VARIANTS.length; now = VARIANTS[last]; coming = away = 0;
    run = soft((b.speed - 1.6) / 2.4) * clamp(-b.gz * 1.5); gx = b.speed > 0.1 ? b.gx : 0;
    first = now.side; both = b.speed < 1.2;
    if (!both) {   // the foot on the ground pushes, between two steps the one that comes down
      const r = cycle(b.phase, 1), l = cycle(b.phase, -1);
      first = r < STANCE ? 'L' : l < STANCE ? 'R' : r > l ? 'L' : 'R';
    }
    for (const [s] of b.sides) { pins[s].x = b.feet[s].x; pins[s].z = b.feet[s].z; pins[s].ox = pins[s].oy = pins[s].oz = pins[s].pitch = 0; }
  }
  function flying(b) {
    const { airTime: t, vy, over } = b, plan = {};
    // The first frames of somebody led from elsewhere may know only a part of the speed
    if (t < 0.07) { up = max(up, vy + G * t); if (up > 0.5 && !pushed) { pushed = true; for (const [s] of b.sides) pins[s].fresh = true; } }
    for (const k in STAND) plan[k] = mix(STAND[k], RUN[k], run);
    if (b.eyed) plan.dip *= EYED.dip;
    const { down, dip, high, free } = plan, y = s => up * s - G * s * s / 2;
    off = b.own ? OWN : plan.off;
    if (pushed) {
      // Where the body really is: it drops, pushes and then flies as the person does
      const gone = (y(free) - high) / (free - plan.off) * 1.5;
      const real = t < down ? curve(t, 0, 0, 0, down, -dip, 0) : t < plan.off ? curve(t, down, -dip, 0, plan.off, high, gone) : curve(t, plan.off, high, gone, free, y(free), up - G * free);
      sag = t < free ? max(0, y(t) - real) : 0;
      away = soft((t - off) / 0.07); lift = soft((t - down) / (off - down)); bend = 0.65 * soft(t / down) * (1 - lift);
      if (b.own) lift = soft(t / off);
    } else { sag = lift = bend = 0; away = 1; }
    const lands = max(0, (vy + sqrt(max(0, vy * vy + 2 * G * max(0, over)))) / G);   // s to the ground
    coming = vy < 0.4 || !pushed ? soft(1 - lands / REACH) : 0;
    fly += (1 - fly) * (pushed ? 1 : 1 - exp(-b.dt * 12));
    for (const [s] of b.sides) { pins[s].x -= b.vx * b.dt; pins[s].z -= b.vz * b.dt; }
    if (run > 0.3) { const to = first === 'R' ? 0 : PI, turn = to - (b.phase - b.skip); b.skip = turn - round(turn / (2 * PI)) * 2 * PI; }   // that foot touches the ground at the beginning of its step
  }
  function landing(b) {
    const k = b.landed / LANDS, give = k * exp(1 - k);
    sag = deep * give; bend = deep / 0.12 * give; lift = 0; coming = 1;
    fly = b.landed > 0.4 ? 0 : 1 - soft(b.landed / mix(0.16, 0.12, run));
  }
  // The ankle and the sole of one leg
  function leg(f, side, o, b) {
    const { upper, lower, ankle, thigh: joint } = b.size, kind = side === first ? 'front' : 'rear', a = POSES.stand[kind], c = POSES.run[kind];
    const gone = pushed ? soft((b.airTime - off) / 0.17) : 1, of = (p, i) => mix(mix(p[0][i], p[1][i], gone), p[2][i], coming), own = now[kind], way = gone * (1 - coming), angle = i => (mix(of(a, i), of(c, i), run) + own[i] * way) * D;
    const thigh = angle(0), shin = thigh - angle(1), ahead = upper * sin(thigh) + lower * sin(shin), under = upper * cos(thigh) + lower * cos(shin);
    const fx = gx * run, fz = -sqrt(max(0, 1 - fx * fx)), ground = ankle - (air ? b.over : 0);   // out of a run the legs go where the body goes
    let x = b.hips.x + o * (joint + mix(0.035, 0, run) + now.wide * way) + fx * ahead, y = b.hips.y - (b.own ? 0 : sag - sank) - under + b.size.drop, z = b.hips.z + fz * ahead, pitch = angle(2);
    const home = coming * (1 - run); x = mix(x, f.x, home); z = mix(z, f.z, home);   // it lands where it will stand
    const p = pins[side];
    if (air && pushed && (both || side !== first)) {   // the foot that pushes stays where it is until the leg is straight
      const k = 1 - away;
      x = mix(x, p.x, k); y = mix(y, ground + BALL * sin(lift * HEELS), k); z = mix(z, p.z, k); pitch = mix(pitch, -HEELS * lift, k);
    } else if (air && pushed) { const t = b.airTime / 0.13, k = soft(t); x = mix(p.x, x, k); y = mix(ground + 0.18 * sin(PI * clamp(t)), y, k); z = mix(p.z, z, k); }
    y = max(y, ground + BALL * max(0, sin(-pitch)));   // the toes do not go under the ground
    // From where the step had the foot it comes to this way little by little
    if (air && p.fresh) { p.fresh = false; const { x: ax, y: ay, z: az } = b.feet[side]; p.ox = ax - b.vx * b.dt - x; p.oy = ay - b.vy * b.dt - y; p.oz = az - b.vz * b.dt - z; p.pitch = f.pitch - pitch; }
    if (air) { x += p.ox; y += p.oy; z += p.oz; pitch += p.pitch; const k = exp(-b.dt * 22); p.ox *= k; p.oy *= k; p.oz *= k; p.pitch *= k; } else p.ox = p.oy = p.oz = p.pitch = 0;
    const share = air || side === first ? fly : mix(fly, 1 - soft(b.landed / 0.24), run);   // the leg behind comes through more slowly than the first one takes the weight
    f.x = mix(f.x, x, share); f.y = mix(f.y, y - ankle, share); f.z = mix(f.z, z, share);
    f.pitch = mix(f.pitch, pitch, share); f.roll *= 1 - share; f.pivot = mix(f.pivot, 0, share);
    if (air) f.down = 0;
  }
  // Nobody jumps with the legs alone: what the chest, the head and the hands with the weapon do besides
  function above(p, b, o, open) {
    const wound = air ? bend / 0.65 * (1 - lift) : 0, thrown = air && pushed ? lift * (1 - soft((b.airTime - off) / 0.2)) : 0, gives = air ? 0 : bend, looks = air ? coming : came * exp(-b.landed * 14), floats = open * (1 - thrown), calm = mix(1, 0.75, run);
    const [chest, head, up, near, muzzle] = upper.map((g, i) => g.step((UPPER.dip[i] * wound + UPPER.push[i] * thrown + UPPER.air[i] * floats + UPPER.reach[i] * looks + UPPER.give[i] * gives) * calm, b.dt));
    const k = free.step(b.aim > 0.05 || b.ready ? 0 : 1, b.dt), turn = twist.step(air ? (away * (1 - coming * 0.5)) * mix(0.5, 1, run) : 0, b.dt) * TWIST * o;
    p.chest.pitch += chest; p.chest.yaw -= turn; p.chest.roll -= turn * 0.3;
    p.head.pitch += head * mix(0.4, 1, k); p.head.yaw += turn * 0.4;
    p.hands.y += up * k; p.hands.z += near * k; p.hands.pitch += muzzle * k; p.hands.roll += turn * 0.5 * k;
    p.eyes.z -= (wound * 0.05 + gives * 0.06) * calm;
  }
  return {
    // It counts here and changes only what it has to, so it is there as a whole
    weight(b) {
      if (b.flying && !air) leave(b);
      if (!b.flying && air) { left = sag; came = coming; since = 0; bow = bend; deep = min(DEEPEST, max(0, b.fell - 0.6) * DEEP) * mix(1, 0.5, run) * (b.eyed ? EYED.deep : 1); }
      if (!b.flying && b.landed > 1.5) { air = false; for (const g of [...upper, twist]) g.set(0); fly = sag = sank = 0; return 0; }
      air = b.flying; since += b.dt;
      if (air) flying(b); else landing(b);
      sag += left * exp(-since * 11); bend += bow * exp(-since * 14);   // what is left of the one before, when he jumps again and again
      return 1;
    },
    pose(p, b) {
      const o = first === 'R' ? 1 : -1, open = air ? away * (1 - coming) : 0, near = air ? coming : b.own ? 0 : came * exp(-b.landed * 9), drive = air ? run * (1 - coming * 0.6) * soft(b.airTime / 0.12) : run * 0.4 * fly;
      p.pelvis.pitch += -0.17 * bend + 0.05 * open - 0.05 * near; p.pelvis.yaw += 0.2 * drive * o + now.turn * open; p.pelvis.roll += 0.07 * drive * o;
      p.chest.pitch += -0.41 * bend + 0.05 * open * (2 - run) - 0.12 * near; p.chest.yaw -= 0.04 * drive * o; p.chest.roll += 0.02 * drive * o;
      p.eyes.y -= sag;
      if (!b.own) above(p, b, o, open);
      for (const [side, s] of b.sides) { p[side].out += 0.12 * bend; if (fly > 0 || run > 0 && b.landed < 0.24) leg(p[side], side, s, b); }
      sank = sag;
    },
    clear() { air = false; came = 0; for (const g of [...upper, twist]) g.set(0); last = -1; now = VARIANTS[0]; bow = run = left = deep = fly = coming = away = lift = bend = sag = sank = 0; since = 9; }
  };
};
