// How the whole body jumps: a quick dip and a push from the balls of the feet, legs that hang and then reach for the ground, and a landing that hips, knees and ankles take over together.
// Out of a run one leg pushes, the other knee drives forward and lands first, and the run goes on from that foot. Only numbers, no Three.js, so it is tested in Node. Used by ../puppet.js
//   const leap = createLeap();   every frame: leap.update(dt, { air, vy, height, vx, vz, phase, stance, feet: { R, L }, ankle }); then for each leg leap.leg(side, hip, foot, upper, lower) moves `foot` and returns how the sole is turned
// All places are seen from the figure: +X to its right, +Y up from the feet of the person, -Z ahead.
//
// Where the numbers are from: the hip and the knee start to push together and the ankle about 0.13 s after them (countermovement jumps, PMC11208864). Soldiers with a load touch the ground from 0.5 m with knees bent by 10 to 12 degrees
// and bend them to about 80 in 0.24 to 0.3 s (Sell 2010). Here the person is in the air from the moment of the key, so the dip and the push are pressed into the first 0.2 s: meanwhile the body is lower than the person, see `sag`
const { sin, cos, min, max, abs, exp, sqrt, PI, hypot, E } = Math, G = 9.81, D = PI / 180;
const clamp = k => max(0, min(1, k)), soft = k => { k = clamp(k); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;

// s and m of the push: { down: when it is lowest, dip: how much, off: when the toes leave the ground, high: where the body is then, free: from when it flies as the person does }
const STAND = { down: 0.1, dip: 0.15, off: 0.19, high: 0.06, free: 0.4 }, RUN = { down: 0.065, dip: 0.05, off: 0.135, high: 0.09, free: 0.32 };
// Legs in the air in degrees: [thigh forward, knee bent, toes up], leaving the ground, on the way and before the landing. Standing the left foot is the one in front, out of a run it is the leg that goes first
const POSES = {
  stand: { front: [[4, 8, -48], [31, 52, -24], [21, 17, -13]], rear: [[-6, 8, -52], [13, 58, -34], [5, 17, -18]] },
  run: { front: [[58, 82, -12], [54, 62, -8], [31, 16, 3]], rear: [[-27, 9, -58], [-16, 62, -46], [4, 84, -34]] }
};
const REACH = 0.2, LANDS = 0.16;   // s before the ground when the legs reach for it, s from the touch to the lowest place
const DEEP = 0.062, DEEPEST = 0.26;   // m the body goes down for every m/s of the fall, on top of what person.js does with the eyes

// A curve from a to b with these speeds at both ends
const curve = (t, t0, a, va, t1, b, vb) => { const h = t1 - t0, k = clamp((t - t0) / h), q = k * k, c = q * k; return (2 * c - 3 * q + 1) * a + (c - 2 * q + k) * h * va + (3 * q - 2 * c) * b + (c - q) * h * vb; };

export function createLeap() {
  let air = false, t = 9, landed = 9, up = 0, run = 0, first = 'L', pushed = false, left = 0, leftFor = 0, fall = 0, deep = 0, was = 0, fly = 0, coming = 0, away = 0, level = 0, gx = 0, gz = -1;
  const pins = { R: { x: 0, y: 0, z: 0 }, L: { x: 0, y: 0, z: 0 } };
  const leap = {
    sag: 0,                                    // m the body is lower than the person says. Whoever has eyes that nobody looks through goes down with it
    pelvis: [0, 0, 0], chest: [0, 0, 0],       // radians added to the turns of the trunk: back, left, roll to the left
    wide: 0,                                   // how much the knees go apart
    shift: 0,                                  // radians added to the phase of the steps, so that the run goes on from the foot that lands
    keep: 0,                                   // 1 = legs step with the whole length right after a landing out of a run, though the person has just begun to walk again
    get active() { return air || landed < 1.2; },
    get flying() { return fly; },              // how much of the legs belongs to the jump, 0 to 1
    // air, vy (m/s) and height over what is under the feet, vx, vz = speed seen from the figure, phase and stance of the steps, feet = where both ankles were in the last frame, ankle = their height when the foot is flat
    update(dt, { air: now, vy, height, vx, vz, phase, stance, feet, ankle }) {
      const speed = hypot(vx, vz);
      if (now && !air) {   // off the ground, or over an edge
        up = vy + G * dt; pushed = vy > 0.5; t = 0; left = leap.sag; leftFor = 0; fall = 0;
        run = soft((speed - 1.6) / 2.4) * clamp(-vz / max(0.1, speed) * 1.5);
        if (speed > 0.1) { gx = vx / speed; gz = vz / speed; } else { gx = 0; gz = -1; }
        if (run > 0.3) {   // the foot on the ground pushes, between two steps the one that comes down
          const at = o => (((phase + leap.shift) / (2 * PI) - o) % 1 + 1) % 1, r = at(0), l = at(0.5);
          first = r < stance ? 'L' : l < stance ? 'R' : r > l ? 'L' : 'R';
        } else first = 'L';
        for (const s of ['R', 'L']) { pins[s].x = feet[s].x; pins[s].z = feet[s].z; pins[s].y = ankle; }
      }
      if (!now && air) {
        landed = 0; left = leap.sag; leftFor = 0;
        deep = min(DEEPEST, max(0, fall - 0.6) * DEEP) * mix(1, 0.5, run);
        if (run > 0.3) {   // that foot touches the ground at the beginning of its step
          const to = first === 'R' ? 0 : PI;
          leap.shift = to - phase; leap.shift -= Math.round(leap.shift / (2 * PI)) * 2 * PI;
        }
      }
      air = now; level = ankle - height; t += dt; landed += dt; leftFor += dt;
      const still = left * exp(-leftFor * 11), plan = { off: mix(STAND.off, RUN.off, run), down: mix(STAND.down, RUN.down, run), dip: mix(STAND.dip, RUN.dip, run), high: mix(STAND.high, RUN.high, run), free: mix(STAND.free, RUN.free, run) };
      let bend = 0, lift = 0;   // how far the body folds, how far the heels are up
      if (air) {
        fall = max(fall, -vy);
        const y = s => up * s - G * s * s / 2, { down, dip, off, high, free } = plan, away1 = (y(free) - high) / (free - off) * 1.5;
        // Where the body really is: it drops, pushes and then flies as the person does
        const real = t < down ? curve(t, 0, 0, 0, down, -dip, 0) : t < off ? curve(t, down, -dip, 0, off, high, away1) : curve(t, off, high, away1, free, y(free), up - G * free);
        leap.sag = (pushed && t < free ? max(0, y(t) - real) : 0) + still;
        away = pushed ? soft((t - off) / 0.07) : soft(t / 0.12);
        bend = pushed ? 0.65 * soft(t / down) * (1 - soft((t - down) / (off - down))) : 0;
        lift = pushed ? soft((t - down) / (off - down)) : 0;
        // Seconds to the ground
        const left1 = max(0, (vy + sqrt(max(0, vy * vy + 2 * G * max(0, height)))) / G);
        coming = vy < 0.4 || !pushed ? soft(1 - left1 / REACH) : 0;
        fly += (1 - fly) * (1 - exp(-dt * 40));
        for (const s of ['R', 'L']) { pins[s].x -= vx * dt; pins[s].z -= vz * dt; pins[s].y = ankle + 0.105 * sin(lift * 50 * D) - height; }
        was = t;
      } else {
        const k = landed / LANDS;
        leap.sag = deep * k * exp(1 - k) + still;
        bend = deep / 0.12 * k * exp(1 - k);
        fly = 1 - soft(landed / mix(0.16, 0.12, run));
        const to = Math.round(leap.shift / PI) * PI;   // the steps that are heard are again those that are seen
        leap.shift += (to - leap.shift) * (1 - exp(-dt * 5));
      }
      const o = first === 'R' ? 1 : -1, drive = air ? run * (1 - coming * 0.6) * soft(t / 0.12) : run * 0.4 * fly, open = air ? away * (1 - coming) : 0;
      leap.pelvis[0] = -0.17 * bend + 0.05 * open - 0.05 * coming * air; leap.pelvis[1] = 0.2 * drive * o; leap.pelvis[2] = 0.07 * drive * o;
      leap.chest[0] = -0.24 * bend + 0.05 * open * (1 - run) - 0.07 * coming * air; leap.chest[1] = -0.24 * drive * o; leap.chest[2] = -0.05 * drive * o;
      leap.wide = 0.12 * bend;
      leap.keep = run > 0.3 && speed > 1 ? 1 - soft((landed - 0.35) / 0.4) : 0;
      if (air) leap.keep = 0;
      leap.lift = lift;
    },
    lift: 0,
    // side R or L, hip = where the joint of the thigh is, foot = where the ankle would be without the jump, it is moved. Gives the turn of the sole: { k: how much of it is from the jump, pitch: radians, toes up }
    leg(side, hip, foot, upper, lower) {
      if (!fly) return NONE;
      const kind = side === first ? 'front' : 'rear', a = POSES.stand[kind], b = POSES.run[kind], since = air ? max(0, t - (pushed ? mix(STAND.off, RUN.off, run) : 0)) : 9, gone = pushed ? soft(since / 0.17) : 1;
      const angle = i => { const at = p => mix(mix(p[0][i], p[1][i], gone), p[2][i], coming); return mix(at(a), at(b), run) * D; };
      const thigh = angle(0), shin = thigh - angle(1), ahead = upper * sin(thigh) + lower * sin(shin), under = upper * cos(thigh) + lower * cos(shin);
      // Out of a run the legs go where the body goes, otherwise they hang under it and only trail a little
      const fx = gx * run, fz = -sqrt(max(0, 1 - fx * fx)), o = side === 'R' ? 1 : -1, trail = 0.05 * (1 - run) * (1 - coming) * was;
      let x = hip.x + o * mix(0.035, 0.0, run) + fx * ahead - gx * trail, y = hip.y - under, z = hip.z + fz * ahead - gz * trail, pitch = angle(2);
      // The foot that pushes stays where it is until the leg is straight
      const stays = air && pushed && (run < 0.3 || side !== first) ? 1 - away : 0;
      if (stays) { const p = pins[side]; x = mix(x, p.x, stays); y = mix(y, p.y, stays); z = mix(z, p.z, stays); pitch = mix(pitch, -50 * D * leap.lift, stays); }
      else if (air && pushed && side === first && run >= 0.3) { const k = soft(t / 0.13), p = pins[side]; x = mix(p.x, x, k); y = mix(p.y + 0.18 * sin(PI * k), y, k); z = mix(p.z, z, k); }
      const sole = level + 0.13 * max(0, sin(-pitch));   // the toes do not go under the ground
      if (y < sole) y = sole;
      foot.x = mix(foot.x, x, fly); foot.y = mix(foot.y, y, fly); foot.z = mix(foot.z, z, fly);
      OUT.k = fly; OUT.pitch = pitch;
      return OUT;
    },
    clear() { air = false; t = landed = 9; fly = left = deep = fall = coming = 0; leap.sag = leap.shift = leap.keep = leap.wide = 0; leap.pelvis.fill(0); leap.chest.fill(0); }
  };
  return leap;
}
const NONE = { k: 0, pitch: 0 }, OUT = { k: 0, pitch: 0 };
