// A somersault back with the weapon in the hands. The dip bows the trunk and lets the arms down, the push stretches hips and knees and throws the arms up, and only when the body is long the knees come to the chest: who throws the head back first goes low and far.
// Curled up it goes around quickly, the head goes back and finds the ground behind, that opens the hips and then the knees, and the balls of the feet land a little ahead of the weight, which hips and knees take over.
//
// Where the numbers are from: gymnasts leave the ground with the hips straight (179 degrees), the knees at 139 to 146, the arms at 130 to 160 and the body leaned 9 to 11 degrees back, go up at 2.7 to 3 m/s, and fold the hips by 125 to 147 and the knees by 70 to 94 degrees
// at 720 to 800 degrees/s (standing back somersaults, PMC4096086). Here it flies a little higher, so that somebody with a weapon has time to see the ground.
// In the air nothing can add to the turn, so its speed follows only from how closed the body is: `turned` is worked out from the legs and the trunk, it is not drawn by hand
import { D, absorb, clamp, guard, hang, limb, mix, soft, spread, track, trunk } from './acrobat.js';

const { sin, cos, PI, exp, min } = Math, leg = { hip: 0, knee: 0, out: 0 };
const OFF = 0.21, ENDS = 0.36, LOW = 0.6, LEAN = 0.17, DIP = 0.2, DEEP = 0.24, RISE = 0.07, LIFT = 0.1;   // s of the dip and the push, s after the landing, share of OFF when it is lowest, rad it leans back when it leaves the ground, m it goes down before and after, and up on its toes, s in which the feet come from the ground to the body
const HEELS = 0.75, BALL = 0.135;   // rad the heels are up at the end of the push, m from the ankle to the ball of the foot

// Inertia of the body with such legs and back, around its middle and for 1 kg. A part = [length, weight, where its middle is, how it is spread]
const PARTS = { hips: [0.2, 0.14, 0.5, 0.4], chest: [0.32, 0.29, 0.5, 0.4], head: [0.26, 0.08, 0.6, 0.4], arms: [0.5, 0.14, 0.6, 0.35], thigh: [0.43, 0.1, 0.43, 0.32], shin: [0.42, 0.047, 0.43, 0.3], foot: [0.2, 0.015, 0.4, 0.3] };
function inertia(legs, curl) {
  const list = [], add = (name, x, y, a) => { const [long, much, at, wide] = PARTS[name]; list.push([much, x + sin(a) * long * at, y + cos(a) * long * at, (long * wide) ** 2]); return [x + sin(a) * long, y + cos(a) * long]; };
  const back = add('chest', ...add('hips', 0, 0, 0), curl * 0.65);
  add('head', ...back, curl * 0.8); add('arms', ...back, mix(2, 1.7, clamp(curl, 0, 1)));
  for (const { hip, knee } of legs) add('foot', ...add('shin', ...add('thigh', 0, 0, PI - hip), PI - hip + knee), PI - hip + knee - 1.2);
  let all = 0, x = 0, y = 0;
  for (const [m, a, b] of list) { all += m; x += m * a; y += m * b; }
  x /= all; y /= all;
  return list.reduce((sum, [m, a, b, own]) => sum + m * (own + (a - x) ** 2 + (b - y) ** 2), 0) / all;
}

// By the share of the flight. legs: [u, hip, knee, out] in degrees, of the leg that comes first and of the other one. curl: how round the back is, rad the chest is bowed against standing
const CURL = track([[0, -0.1], [0.1, -0.08], [0.34, 0.62], [0.58, 0.62], [0.8, 0.26], [1, 0.24]]);
const HIPS = track([[0, 0.02], [0.32, 0.24], [0.58, 0.2], [0.82, -0.12], [1, -0.16]]);
const HEAD = track([[0, 0.04], [0.14, -0.16], [0.34, -0.1], [0.56, 0.34], [0.74, 0.3], [0.9, -0.05], [1, 0]]);   // rad the head and the eyes are ahead of the turn: first they stay on what is in front, then they look for the ground
const TIGHT = track([[0.06, 0], [0.32, 1], [0.6, 1], [0.86, 0]]), TOES = track([[0, -0.85], [0.3, -0.45], [0.7, -0.3], [0.92, -0.12], [1, -0.1]]);
function flip({ id, name, odds, fits, first, second }) {
  const legs = [limb(first), limb(second)], N = 200, way = [0], a = {}, b = {};
  for (let i = 1; i <= N; i++) { const u = (i - 0.5) / N; way.push(way[i - 1] + 1 / inertia([legs[0](u, a), legs[1](u, b)], CURL(u))); }
  const turned = u => { const x = clamp(u, 0, 1) * N, i = min(N - 1, Math.floor(x)); return mix(way[i], way[i + 1], x - i) / way[N]; };
  const given = s => { const k = s.landed / 0.18; return DEEP * k * exp(1 - k) * soft((ENDS - s.landed) / 0.2); };   // m the knees give way after the landing: as quickly as it fell, slowly up
  const dip = s => { const k = s.t / OFF; return DIP * (k < LOW ? soft(k / LOW) : 1 - soft((k - LOW) / (1 - LOW))); }, push = s => soft((s.t / OFF - LOW) / (1 - LOW)), jumped = s => s.off && s.t - s.air < OFF * 0.8;   // jumped = it comes out of a jump, there was no push of its own
  return {
    id, name, odds, fits, of: 'flip', way: 'back', off: OFF, leap: 3.55, ends: ENDS, free: 0.08, go: 1.5, most: 5.2,
    whole(s, to) { to.pitch = 2 * PI * turned(s.u); },
    view(s, to) { to.pitch = 2 * PI * turned(s.u) + (s.off && s.landed < 0 ? HEAD(s.u) * soft(s.u / 0.12) : 0); },
    pace: s => s.landed >= 0 ? mix(1, 0.4, soft(s.landed / 0.2)) : 1,
    middle: s => s.landed >= 0 ? 1 - given(s) : 1 - dip(s) * !s.off + RISE * (jumped(s) ? 0 : s.off ? 1 - soft(s.air / 0.2) : push(s)),
    reach: s => 0.62 - 0.15 * TIGHT(s.u),
    // Dipping the head goes ahead of the feet, in the push behind them, and after the landing ahead again
    eyes(s, to) { to.z += s.landed >= 0 ? -given(s) * 0.4 : jumped(s) ? 0 : s.off ? 0.07 * (1 - soft(s.air / 0.16)) : 0.07 * push(s) - dip(s) * 0.35; },
    tuck: s => s.landed >= 0 ? 0 : s.off ? soft(s.air / 0.12) * soft((1 - s.u) / 0.16) : 0.35 * soft(s.t / OFF),
    pose(p, b, s) {
      const [deeper, wider, later] = s.vary, front = s.side;   // side 1 = the right leg comes first
      if (!s.off) {   // on the ground
        const k = soft(s.t / 0.08), low = dip(s) / DIP, up = push(s), yaw = s.yaw;
        trunk(p, { pelvis: -0.42 * low + LEAN * up, chest: -0.5 * low + (LEAN + 0.1) * up, chin: 0.25 * low, yaw }, k, 0.8);
        p.hands.y += k * (0.1 * up - 0.12 * low); p.hands.z -= k * 0.1 * up; p.hands.pitch += k * (0.38 * up - 0.3 * low);   // the arms go up in front of the face and not beside it
        for (const [side] of b.sides) { const f = p[side]; f.pitch = mix(f.pitch, -HEELS * up, k); f.roll *= 1 - k; f.out = mix(f.out, 0.14, k); f.y = mix(f.y, 0, k); f.slack = 0.5; if (k > 0.5) f.down = 1; }
        return;
      }
      if (s.landed >= 0) {   // the feet stand and the rest gives way
        const g = given(s) / DEEP, k = soft((ENDS - s.landed) / 0.16);
        trunk(p, { pelvis: HIPS(1) - 0.32 * g, chest: -CURL(1) - 0.34 * g, chin: -0.1 * g, yaw: s.yaw }, k, 0.5);
        p.hands.y -= 0.05 * g * k; absorb(p, b, s.landed, 0.45, front * (fits ? 0.8 : 0.3));
        for (const [side] of b.sides) { p[side].out = mix(p[side].out, 0.18, k); p[side].slack = mix(p[side].slack, 0.24, k); }
        return;
      }
      const { u } = s, tight = TIGHT(u), leans = jumped(s) ? 0 : LEAN * (1 - soft(u / 0.2)), lifts = soft(s.air / LIFT) * soft(s.left / 0.09);
      trunk(p, { pelvis: HIPS(u) + leans, chest: leans - CURL(u) * (1 + 0.1 * deeper * tight), chin: -HEAD(u), yaw: s.yaw });
      if (jumped(s)) s.middle += min(0, p.eyes.y);   // in the push of a jump the body is lower than the person, see `sag` in jump.js, and comes up only as quickly as there. Here s is the copy of the body
      const high = jumped(s) ? 0 : 1 - soft(u / 0.22);   // the arms come down from the throw to the shins
      guard(p, b, tight); p.hands.y += 0.1 * high; p.hands.z -= 0.1 * high; p.hands.pitch += 0.38 * high;
      for (const [side, o] of b.sides) {
        const mine = o === front, at = clamp(u - (mine ? 0 : (0.018 + 0.012 * later) * sin(PI * u)), 0, 1);
        legs[mine ? 0 : 1](at, leg); leg.hip += 5 * D * deeper * tight; leg.knee -= 6 * D * deeper * tight; leg.out += 3 * D * wider * tight; spread(b, tight, leg);
        hang(p, b, side, leg, lifts, TOES(u));
      }
    }
  };
}
export const kinds = [
  // Both knees at once
  flip({ id: 'flip-back', name: 'Back flip', odds: 1,
    first: [[0, -8, 16, 2], [0.09, -3, 22, 3], [0.24, 58, 84, 6], [0.36, 118, 128, 8], [0.56, 122, 130, 8], [0.72, 86, 88, 6], [0.87, 45, 34, 4], [1, 32, 26, 3]],
    second: [[0, -8, 16, 2], [0.09, -3, 22, 3], [0.24, 54, 80, 6], [0.36, 114, 126, 8], [0.56, 120, 130, 8], [0.72, 86, 90, 6], [0.87, 44, 36, 4], [1, 30, 26, 3]] }),
  // One leg goes over first and lands first, the other one is drawn after it, so whoever goes backwards goes on
  flip({ id: 'flip-back-step', name: 'Back flip, one leg first', odds: 1, fits: q => q.speed > 1.2,
    first: [[0, 4, 18, 2], [0.09, 20, 32, 3], [0.22, 84, 62, 5], [0.38, 124, 74, 6], [0.56, 112, 70, 6], [0.74, 58, 46, 4], [0.88, 24, 26, 3], [1, 12, 22, 3]],
    second: [[0, -14, 10, 2], [0.12, -10, 22, 3], [0.28, 42, 88, 6], [0.44, 104, 124, 8], [0.62, 112, 122, 8], [0.78, 84, 82, 6], [0.9, 56, 48, 4], [1, 42, 34, 3]] })
];
