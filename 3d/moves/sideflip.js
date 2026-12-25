// Flips to a side, to the right or to the left, with the front all the time on the target: a quick wide step, the leg on that side pushes, the other one is thrown out and up and takes the hips over the head.
// Both knees come to the chest and the shoulder drops, so the body goes around by itself. It opens over the last third, the leg that was thrown comes down first, the other one steps out further and the steps go on from it.
//
// Where the numbers are from: the push of one leg and the landing one foot after the other are those of a side flip on flat ground (freerunning tutorials of R. Shalvis and flashmavi). The rest is counted: nothing in the air can add to the turn,
// so its speed follows only from how closed the body is, `turned(u)`. Around the axis from the back to the chest somebody tucked has about two fifths of the inertia of somebody stretched
import { D, absorb, clamp, guard, limb, mix, soft, spread, track, trunk } from './acrobat.js';

const { sin, cos, PI, min, floor } = Math;
const OFF = 0.15, ENDS = 0.3, STEPS = 0.14;       // s on the ground before the feet leave it, s after the landing until it is over and until the second foot is on the ground
const GO = 2.6, LEAN = 0.3, SHORT = 0.2, INERTIA = 0.38;    // m/s to the side out of a stand, rad it is leaned to the side when the foot leaves the ground, rad it has still to go when it touches it, inertia of a tucked body against a straight one
// By the share of the flight. TUCK = how closed it is. The leg that is thrown and lands first, and the one that pushes and steps out: thigh up, knee, out to its side, degrees, and the toes up, rad
const TUCK = track([[0, 0], [0.08, 0.1], [0.3, 1], [0.58, 1], [0.86, 0.2], [1, 0]]);
const THROWN = limb([[0, 6, 24, 48], [0.1, 34, 50, 52], [0.3, 108, 122, 20], [0.5, 116, 126, 12], [0.68, 84, 82, 12], [0.87, 28, 24, 16], [1, 10, 15, 8]]), PUSHES = limb([[0, -4, 7, -6], [0.13, 14, 40, 4], [0.33, 104, 122, 18], [0.55, 116, 128, 14], [0.72, 92, 98, 18], [0.88, 54, 58, 26], [1, 34, 42, 32]]);
const TOES = [track([[0, -0.6], [0.3, -0.5], [0.7, -0.25], [0.92, 0], [1, 0]]), track([[0, -0.9], [0.3, -0.55], [0.7, -0.35], [1, -0.1]])];
const HIPS = track([[0, 0.02], [0.3, 0.2], [0.6, 0.16], [0.86, -0.06], [1, -0.1]]), BACK = track([[0, 0], [0.12, -0.1], [0.32, -0.5], [0.6, -0.48], [0.84, -0.24], [1, -0.18]]), CHIN = track([[0, 0], [0.3, 0.2], [0.6, 0.15], [0.85, 0], [1, 0]]);
// Into the way: the shoulder drops, and the head sees the ground before the body is up
const DROPS = track([[0, 0.1], [0.14, 0.26], [0.4, 0.2], [0.66, 0.06], [0.86, 0.1], [1, 0.06]]), LOOKS = track([[0, -0.16], [0.15, 0], [0.4, 0.24], [0.7, 0.3], [0.9, 0.18], [1, 0.1]]);

// How far it is turned at a share of the flight, 0 to 1
const N = 200, WAY = [0];
for (let i = 1; i <= N; i++) WAY.push(WAY[i - 1] + 1 / mix(1, INERTIA, TUCK((i - 0.5) / N)));
export function turned(u) { const x = clamp(u, 0, 1) * N, i = min(N - 1, floor(x)); return mix(WAY[i], WAY[i + 1], x - i) / WAY[N]; }

const leapt = s => s.off && s.t - s.air < 0.05;   // it came right out of a jump, so the legs and the body are still in that one
const pushed = s => soft((s.t / OFF - 0.45) / 0.55), standing = s => 1 - soft(s.landed / ENDS);   // how far the push is, how much of it is left after the landing
// How far the body itself leans into the way, besides the turn: first away from it, into it by the push, and it lands before it is all up. Right out of a jump it has no push, so the lean comes in the air
function leaned(s) {
  if (s.landed >= 0) return -SHORT * (1 - soft(s.landed / 0.2));
  if (!s.off) return mix(-0.1 * soft(s.t / 0.06), LEAN, pushed(s));
  return LEAN * (1 - soft(s.u / 0.25)) * (leapt(s) ? soft(s.air / 0.14) : 1) - SHORT * soft((s.u - 0.86) / 0.14);
}
const angles = { hip: 0, knee: 0, out: 0 };
// One leg on a pelvis that leans by `roll`, k = how much of it, the rest is what the moves under it do
function leg(p, b, side, first, u, s, k) {
  if (k <= 0) return;
  const { upper, lower, ankle, thigh, drop } = b.size, o = side === 'R' ? 1 : -1, f = p[side], { roll } = p.pelvis, closed = TUCK(u);
  (first ? THROWN : PUSHES)(u, angles); spread(b, closed, angles);
  const a = angles.hip * (1 + 0.05 * s.vary[2] * o * closed), e = a - angles.knee, w = o * angles.out * (1 + 0.15 * s.vary[1]), long = upper * cos(a) + lower * cos(e), yaw = s.yaw, c = cos(yaw), i = sin(yaw);
  const lx = o * thigh + sin(w) * long, ly = drop - cos(w) * long, x = lx * cos(roll) - ly * sin(roll), y = lx * sin(roll) + ly * cos(roll), z = -upper * sin(a) - lower * sin(e);
  f.x = mix(f.x, b.hips.x + x * c + z * i, k); f.y = mix(f.y, b.hips.y + y - ankle, k); f.z = mix(f.z, b.hips.z + z * c - x * i, k);
  f.pitch *= 1 - k; f.roll *= 1 - k; f.yaw = mix(f.yaw, yaw - o * 0.12, k); f.pivot *= 1 - k; f.limb = mix(f.limb, 1, k); f.flex = mix(f.flex, TOES[first ? 0 : 1](u), k);
  f.out = mix(f.out, 0.12 + 0.2 * closed, k); f.up = mix(f.up, 0.6 * closed, k); f.kneel *= 1 - k; f.turns = 0;
  if (k > 0.05) f.down = 0;
}
// A foot on the ground at x to the right and z behind, seen from the front of the body
function put(f, x, z, yaw, k) { f.x = mix(f.x, x * cos(yaw) + z * sin(yaw), k); f.z = mix(f.z, z * cos(yaw) - x * sin(yaw), k); f.yaw = mix(f.yaw, yaw, k); }

export const kinds = [{
  id: 'flip-side', name: 'Side flip', of: 'flip', way: 'aside', off: OFF, leap: 3.7, ends: ENDS, free: STEPS, go: GO, most: 5.6,
  pace: s => s.landed < 0 ? 1 : mix(1, clamp((s.speed - GO) / 2, 0.1, 1), soft(s.landed / 0.16)),   // out of a run it runs on, otherwise the two steps stop it
  whole(s, to) { const bump = sin(PI * s.u) ** 2; to.roll = -2 * PI * turned(s.u) * s.side; to.pitch = 0.1 * s.vary[0] * bump; to.yaw = -s.side * (0.12 + 0.1 * s.vary[1]) * bump; },
  view(s, to) { this.whole(s, to); to.roll -= s.side * leaned(s) * 0.6; },
  eyes(s, to) { if (s.landed >= 0 || !s.off) to.x += s.side * 0.6 * sin(leaned(s)); else to.x += s.side * 0.6 * sin(leaned(s)) * (1 - TUCK(s.u)); },
  middle: s => s.landed >= 0 ? 1 - 0.09 * sin(PI * soft(s.landed / ENDS)) : s.off ? 1 - (leapt(s) ? 0.14 * sin(PI * soft(s.air / 0.24)) : 0) : 1 - 0.17 * sin(PI * min(1, s.t / OFF)),
  reach: s => 0.62 - 0.18 * TUCK(s.u), tuck: s => 0.9 * TUCK(s.u),
  pose(p, b, s) {
    const { side: o, yaw, u } = s, flies = s.off && s.landed < 0, ground = !s.off, k = ground ? soft(s.t / 0.06) : s.landed >= 0 ? standing(s) : leapt(s) ? soft(s.air / 0.14) : 1, q = ground ? k * (1 - pushed(s)) : 0, lean = leaned(s);
    // Down over the leg that will push, then the trunk opens
    trunk(p, { pelvis: HIPS(u) - 0.22 * q, chest: BACK(u) - 0.3 * q, chin: CHIN(u), yaw }, k);
    p.pelvis.roll -= o * lean * k; p.chest.roll -= o * (lean + DROPS(u) * (ground ? pushed(s) : 1)) * k; p.head.roll -= o * (lean + LOOKS(u) * (ground ? pushed(s) : 1)) * k; p.hands.roll -= o * (lean + DROPS(u)) * 0.8 * k * (ground ? pushed(s) : 1);
    guard(p, b, TUCK(u) * k);
    if (s.landed >= 0) absorb(p, b, s.landed, 1, -o);
    const stops = b.own ? 0 : 1 - soft((s.speed - GO) / 1.2);   // whoever stops there stays on the two feet, the steps of the walk under this move would cross them
    for (const [name, i] of b.sides) {
      const f = p[name], first = i !== o;
      if (ground) {   // the other leg is on its way up before this one has pushed
        const up = first ? soft((s.t / OFF - 0.45) / 0.55) : 0;
        put(f, first ? -o * (0.16 + 0.4 * up) : o * 0.26, first ? 0.06 : 0, yaw, k);
        f.y = mix(f.y, 0.26 * up, k); f.pivot = mix(f.pivot, 1, k); f.pitch = mix(f.pitch, first ? -0.5 * up : -0.75 * pushed(s), k); f.out = 0.16; f.down = up > 0 ? 0 : 1; f.slack = 0.05;
      } else if (flies) {
        if (first) { const near = 1 - soft(s.left / 0.2); put(f, -o * 0.1, 0.02, yaw, near); f.y *= 1 - near; f.pitch *= 1 - near; }   // to where it will stand
        leg(p, b, name, first, u, s, soft(s.air / (leapt(s) ? 0.16 : 0.08)) * (first ? soft(s.left / 0.1) : 1));
      }
      else {   // the first one stands, the other one reaches out along the way
        put(f, first ? -o * 0.1 : o * (0.32 + 0.12 * stops), first ? 0.02 : -0.04, yaw, mix(k, 1, stops));
        f.out = 0.16; f.slack = 0.3;
        if (!first) leg(p, b, name, false, 1, s, 1 - soft(s.landed / STEPS));
      }
    }
  }
}];
