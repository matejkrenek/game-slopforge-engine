// The front flip with the weapon in the hands: a short dip, both feet push and the arms go up, then the knees come to the chest, the hands to the shins and the back is round, so the body turns by itself.
// Over the last quarter it opens, the weapon is up again as soon as the ground is seen, the legs reach for it a little ahead of the body and take the weight, and the run goes on. A run comes down on one foot, as the jump under this one does.
//
// Where the numbers are from: elite gymnasts leave the ground with the trunk leaned 67 degrees over it, knees at 168 and hips at 159, fly 0.68 s, open between 330 and 380 degrees of the turn, touch it with knees at 115 and hips at 122
// and give way to 88 and 92 (tucked front somersault, PMC13350895). A soldier with a weapon opens sooner, to see where he lands and to shoot.
// In the air nothing can add to the turn, so its speed follows only from how closed the body is: `turned` is worked out from TUCK and not drawn by hand
import { absorb, clamp, D, guard, hang, mix, soft, spread, track, trunk } from './acrobat.js';

const { sin, min, floor, PI } = Math, OFF = 0.15, ENDS = 0.28;
const LEAN = 0.24, SHORT = 0.17, INERTIA = 0.3;   // rad it leans ahead when the feet leave the ground, rad it hangs back when they touch it, inertia of a curled up body against a straight one
// By the share of the flight, degrees and radians of a body that stands upright
const TUCK = track([[0, 0], [0.09, 0.12], [0.3, 1], [0.6, 1], [0.86, 0.2], [1, 0.1]]);   // how closed it is
const THIGH = track([[0, -14], [0.08, -4], [0.28, 118], [0.42, 130], [0.6, 124], [0.84, 54], [1, 30]]), KNEE = track([[0, 10], [0.1, 38], [0.28, 128], [0.45, 136], [0.62, 128], [0.84, 40], [1, 26]]), TOES = track([[0, -50], [0.3, -34], [0.62, -24], [0.88, 4], [1, 4]]);
const HIPS = track([[0, 0.06], [0.3, 0.16], [0.6, 0.14], [0.85, -0.1], [1, -0.12]]), BACK = track([[0, 0.1], [0.12, -0.1], [0.32, -0.62], [0.6, -0.62], [0.84, -0.3], [1, -0.2]]), HEAD = track([[0, 0.05], [0.16, -0.5], [0.5, -0.62], [0.68, -0.2], [0.84, -0.1], [1, -0.2]]);
// The hands from where the chest has them: up in the push, on the shins, on the target. m and rad against the chest
const UP = track([[0, 0.1], [0.1, 0.06], [0.32, 0], [1, 0]]), RAISED = track([[0, 0.3], [0.1, 0.1], [0.32, 0], [0.84, 0], [1, 0.2]]);

const N = 200, WAY = [0];
for (let i = 1; i <= N; i++) WAY.push(WAY[i - 1] + 1 / mix(1, INERTIA, TUCK((i - 0.5) / N)));
export function turned(u) { const x = clamp(u, 0, 1) * N, i = min(N - 1, floor(x)); return mix(WAY[i], WAY[i + 1], x - i) / WAY[N]; }   // share of the whole turn by the share of the flight
const flying = s => s.off && s.landed < 0, dip = k => sin(PI * clamp(k, 0, 1));

function pose(p, b, s) {
  const { u, vary } = s, first = s.side;
  if (!s.off) {   // the dip and the push
    const k = s.t / OFF, push = soft((k - 0.5) / 0.5), q = soft(k * 2);
    trunk(p, { pelvis: mix(-0.34, HIPS(0) - LEAN, push), chest: mix(-0.5, BACK(0) - LEAN, push), chin: -0.3, yaw: s.yaw }, q);
    p.hands.y += (-0.06 * (1 - push) + UP(0) * push) * q; p.hands.pitch += RAISED(0) * push;
    if (!b.own) { const low = dip(k * 1.3); p.pelvis.pitch -= 0.1 * low; p.chest.pitch -= 0.24 * low; p.head.pitch -= 0.14 * low; p.hands.y -= 0.05 * low; }   // the trunk goes down with the legs and throws itself up again
    for (const [side, o] of b.sides) { const f = p[side]; f.x = mix(f.x, o * 0.12, q); f.z = mix(f.z, 0.04 - o * first * 0.06, q); f.y *= 1 - q; f.yaw *= 1 - q; f.pitch = mix(f.pitch, -0.75 * push, q); f.down = 1; f.slack = 0.04; f.out = 0.16; }
    return;
  }
  if (!flying(s)) { const k = 1 - soft(s.landed / ENDS); trunk(p, { pelvis: HIPS(1) + SHORT, chest: BACK(1) + SHORT, chin: 0, yaw: s.yaw }, k, 0); p.hands.pitch += RAISED(1) * k; absorb(p, b, s.landed, 1, s.speed > 1 ? first : 0.4 * first); return; }   // the legs give way as after a jump, the trunk comes over them
  // The lean of both ends belongs to the posture: on the ground there is nothing left to turn
  // Out of a jump the legs are on their way somewhere, so they come together more slowly
  const near = 1 - soft(s.left / 0.14), pushed = s.t - s.air > 0.05, begun = soft(s.air / (pushed ? 0.09 : 0.17)), closed = TUCK(u), lean = SHORT * near - LEAN * (1 - soft(u / 0.25)), hips = HIPS(u) + lean, back = BACK(u) + lean;
  trunk(p, { pelvis: hips, chest: back, chin: back - HEAD(u) - lean, yaw: s.yaw });
  guard(p, b, closed); p.hands.y += UP(u); p.hands.pitch += RAISED(u);
  for (const [side, o] of b.sides) {   // one knee is a little later
    const v = clamp(u - (o === first ? 0 : 0.02 + 0.012 * vary[2]) * sin(PI * u), 0, 1);
    leg.hip = THIGH(v) * D * (1 + 0.05 * vary[2] * o * closed) - HIPS(u); leg.knee = KNEE(v) * D; leg.out = 0.04 + (0.09 + 0.04 * vary[1]) * closed; spread(b, closed, leg);
    if (pushed && begun < 1) { const f = p[side]; f.x = o * 0.12; f.z = 0.04 - o * first * 0.06 + s.speed * s.air * 0.7; f.y = -0.5 * b.over; f.yaw = 0; f.pitch = -0.75; f.roll = 0; f.pivot = 1; f.limb = f.down = 0; f.out = 0.16; }   // the toes are the last to leave the ground
    hang(p, b, side, leg, begun * (1 - near), TOES(v) * D);
  }
}
const leg = { hip: 0, knee: 0, out: 0 };

export const kinds = [{
  id: 'flip-front', name: 'Front flip', of: 'flip', way: 'ahead', off: OFF, leap: 3.7, ends: ENDS, free: 0.08, go: 2.4, most: 5.6,
  // A little askew, each time another way
  whole(s, to) { const { u, vary } = s, k = sin(PI * u) ** 2; to.pitch = -2 * PI * turned(u); to.roll = 0.09 * vary[0] * k; to.yaw = 0.07 * vary[1] * k; },
  middle: s => s.landed >= 0 ? 1 - 0.09 * dip(s.landed / ENDS) : s.off ? 1 : 1 - 0.2 * dip(s.t / OFF),
  reach: s => 0.62 - 0.17 * (flying(s) ? TUCK(s.u) * soft(s.air / 0.1) * soft(s.left / 0.1) : 0),
  tuck: s => flying(s) ? 0.95 * TUCK(s.u) : 0,
  pose
}];
