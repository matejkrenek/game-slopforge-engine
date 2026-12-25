// Pushing off a wall in the air: one foot or both of them meet it, the leg takes the speed over and throws the body away from it, the other knee drives, and the jump under this one brings the legs to the ground again.
// `way` = where the body goes against where it looks: 'aside' the wall is beside it, 'back' in front of it, 'ahead' behind it. The weapon stays up and aiming goes on.
//
// All of them are one function with other numbers, wall() below. A new one = an entry in `kinds`:
//   off: s from the first touch until the body leaves the wall, gap: m from the wall to the middle of the body meanwhile, out: m/s straight away from the wall, leap: m/s up, climbs: m/s it goes up on the wall, keeps: share of the speed along the wall that is left
//   feet: { who: 1 the foot at the side of the wall, with the wall in front or behind the one of `side`, -1 the other one, at: s when it is on the wall, till: s when it leaves it, high: m of the ankle over the feet of the person when it begins, ahead: m along the wall from the body in that moment, apart: m to its own side, toe: rad its toes go from straight up to where the body goes along the wall, free: how much its knee keeps away from the wall }
//   pushes, drives: where the leg that pushed last and the other one go after it, limb() of acrobat.js by the seconds since the feet left the wall. `drives` begins on the wall, below 0
//   lean: rad the trunk leans away from the wall in the push, fold: rad it is bowed when the legs are bent, twist: rad the shoulders turn against the hips, faces: rad the hips turn to a wall beside it, so that the far leg gets there in front of the near one, tips: rad the view of the player goes with it
// Every one is a little different each time by `vary`: where the foot meets the wall, how high the knee goes and how much the trunk turns.
//
// Where the numbers are from: a contact of 0.12 to 0.2 s with the knee bent to about 100 degrees and stretched again before the foot leaves the wall is what is taught for the tic-tac and the wall jump of parkour; the foot comes to the wall between the knee and the hip, with the ball of it and not the heel
import { D, absorb, clamp, hang, limb, mix, soft } from './acrobat.js';
import { kinds as backflips } from './backflip.js';
import { copyPose, createPose, mixPose } from './pose.js';

const { sin, cos, asin, atan2, PI } = Math;
const COMES = 0.09, LEAVES = 0.09, SOLE = 0.085, BALL = 0.13, HEEL = 0.5, LANDS = 0.2;   // s a foot takes to the wall and from it, m from the wall to the ankle and from there to the ball of the foot, rad the heel comes off the wall until the push is over, s before the ground from when the legs belong to the jump again
const EYED = 0.3;   // the player sees out of this body, so the trunk moves less: the hands would jerk through the view
const own = createPose(), leg = { hip: 0, knee: 0, out: 0 };

// The sole on the wall: n = the way out of the wall, (tx, tz) along it. toe = rad from straight up, heel = rad the heel has come off it
const turn = { pitch: 0, yaw: 0, roll: 0 };
function soleOn(way, s, toe, heel) {
  const { nx, nz } = s;
  if (way !== 'aside') { const o = way === 'back' ? 1 : -1; turn.pitch = o * PI / 2 - heel; turn.yaw = atan2(o * nx, o * nz); turn.roll = 0; return turn; }
  const c = cos(heel), d = sin(heel), h = sin(toe) * c, y = cos(toe), zx = nx * d - h * s.tx, zz = nz * d - h * s.tz, ux = nx * c + sin(toe) * d * s.tx, uz = nz * c + sin(toe) * d * s.tz;   // z = its back, the toes are the other way, u = up out of the sole
  turn.pitch = asin(clamp(y * c, -1, 1)); turn.yaw = atan2(zx, zz); turn.roll = atan2(uz * zx - ux * zz, y * d);
  return turn;
}
// One foot on its place at the wall, k = how much of it. The place stays where it is in the world while the body goes past
function plant(p, b, s, foot, k, way) {
  if (k <= 0) return;
  const [higher, , wider] = s.vary, o = foot.who * s.side, side = o > 0 ? 'R' : 'L', f = p[side], { nx, nz, tx, tz } = s, front = tz > 0 ? -1 : 1;
  const along = s.slide * foot.at + foot.ahead - s.along + o * (foot.apart ?? 0) * (1 + 0.3 * wider) * tx, high = foot.high + 0.05 * higher - s.rise, heel = HEEL * (way === 'ahead' ? 0.4 : 1) * soft((s.t - foot.at) / (foot.till - foot.at)), far = s.gap - SOLE * cos(heel) - BALL * sin(heel) - 0.1 * clamp((s.t - foot.till) / LEAVES, 0, 1);
  const to = soleOn(way, s, ((foot.toe ?? 0) + 0.18 * wider) * front, heel), was = f.limb;
  f.x = mix(f.x, tx * along - nx * far, k); f.z = mix(f.z, tz * along - nz * far, k); f.y = mix(f.y, high - b.size.ankle, k);
  if (k > 0.5 || was < 0.5) { f.pitch = mix(f.pitch, to.pitch, k); f.yaw = mix(f.yaw, to.yaw, k); f.roll = mix(f.roll, to.roll, k); } else Object.assign(f, to);
  f.limb = was * (1 - k); f.pivot *= 1 - k; f.down = 0; f.kneel = 0; f.turns = 0;
  // The knee: up in front of a wall, ahead beside one, ahead and down with the wall behind
  const x = way === 'aside' ? tx * front + nx * (foot.free ?? 0.35) : way === 'back' ? -nx * 0.3 + o * 0.35 : nx + o * 0.15, z = way === 'aside' ? tz * front + nz * (foot.free ?? 0.35) : way === 'back' ? -nz * 0.3 : nz, y = way === 'aside' ? 0.5 : way === 'back' ? 1 : -0.1;
  f.bx = x; f.by = y; f.bz = z; f.bent = k;
}
// How the trunk leans to a side of the world: by a, towards (x, z) seen from the figure
function lean(part, x, z, a) { part.roll -= x * a; part.pitch += z * a; }

function wall({ id, name, way, odds = 1, fits, off, gap, out, leap, climbs = 0.5, keeps = 0.92, feet, pushes, drives, lean: leans, fold, twist, tips, faces = 0 }) {
  const last = feet.reduce((a, b) => b.till > a.till ? b : a), first = feet.reduce((a, b) => b.at < a.at ? b : a), both = feet.length > 1 && feet.every(f => f.till === off);
  // 0 when the foot meets the wall, 1 with the leg bent the most, 0 again when it is straight. Then how far the push is
  const bent = s => s.off ? 0 : sin(PI * soft(clamp((s.t - first.at * 0.5) / (off - first.at * 0.5), 0, 1))), push = s => s.off ? 1 : soft((s.t - off * 0.45) / (off * 0.55));
  const rest = s => s.off ? 1 - soft(s.air / 0.6) : 1;   // of the push, in the air
  return {
    id, name, of: 'wall', way, odds, fits, off, gap, out, leap, climbs, keeps, touches: feet.map(f => f.at), ends: 0.04, free: 0.1, go: out, aims: true, placed: true,
    whole() {},
    view(s, to) { const k = tips * (s.off ? 1 - soft(s.air / 0.5) : soft(s.t / off)); if (way === 'aside') to.roll = s.side * k; else to.pitch = k; },
    pose(p, b, s) {
      const over = s.landed >= 0 ? 0 : s.off ? soft(s.left / LANDS) : 1;
      if (over > 0) {
        const [, higher, turns] = s.vary, low = bent(s), up = push(s), left = rest(s), t = s.off ? s.air : s.t - off, calm = 1 - 0.6 * b.aim, seen = b.eyed ? EYED : 1, { nx, nz } = s, o = last.who * s.side, hips = soft(s.t / (off * 0.6)) * (s.off ? 1 - soft(s.air / 0.35) : 1);
        copyPose(own, p);
        // The trunk is thrown from the wall, bowed over the bent leg and stretched by the push
        const away = leans * mix(0.45, 1, up) * left * seen, bow = fold * low * seen, turned = twist * (1 + 0.35 * turns) * up * left * o * (both ? 0 : 1) * seen;
        lean(own.pelvis, nx, nz, away * 0.75); lean(own.chest, nx, nz, away);
        own.pelvis.pitch -= bow * 0.5; own.chest.pitch -= bow; own.pelvis.yaw -= turned * 0.7 + s.side * faces * hips; own.chest.yaw += turned;
        if (!b.own) {
          own.head.roll -= own.chest.roll * 0.35; own.head.pitch -= bow * 0.2;
          own.eyes.y -= 0.1 * low; own.eyes.x += nx * 0.05 * up * left; own.eyes.z += nz * 0.05 * up * left;
          own.hands.y += (0.06 * up * left - 0.05 * low) * calm; own.hands.z += 0.05 * low * calm; own.hands.pitch += (0.1 * up * left - 0.12 * low) * calm; own.hands.roll -= nx * away * 0.6 * calm; own.hands.yaw += turned * 0.5 * calm;
        }
        const begun = soft(s.t / 0.08);
        for (const [side, a] of b.sides) {
          const pushed = both || a === o; (pushed ? pushes : drives)(t, leg);
          leg.hip += (pushed ? 0 : 9 * D * higher) * left; if (both && a !== s.side) { leg.hip += 0.12; leg.knee += 0.1; }
          hang(own, b, side, leg, begun, s.off ? mix(-0.75, -0.3, soft(s.air / 0.3)) : -0.2);
        }
        for (const f of feet) plant(own, b, s, f, soft((s.t - f.at + COMES) / COMES) * (s.t < f.till ? 1 : 1 - soft((s.t - f.till) / LEAVES)), way);
        mixPose(p, own, over);
      } else absorb(p, b, s.landed, 0.7, last.who * s.side * (both ? 0 : 1));
    }
  };
}
// On to the ground, seconds since the push: [s, hip, knee, out] in degrees
const TRAILS = limb([[0, -14, 14, 8], [0.12, -22, 40, 6], [0.3, -4, 78, 5], [0.55, 22, 50, 4], [0.8, 18, 24, 4]]), KNEE = limb([[-0.2, 24, 60, 4], [-0.08, 58, 96, 5], [0.04, 84, 104, 6], [0.22, 70, 84, 6], [0.5, 36, 36, 4], [0.8, 24, 20, 3]]);

export const kinds = [
  // --- The wall is beside it: over to the other side, on the run
  wall({
    id: 'wall-step', name: 'Off a wall aside, one step', way: 'aside', odds: 3, off: 0.15, gap: 0.46, out: 3.7, leap: 3.4, lean: 0.3, fold: 0.2, twist: 0.28, tips: 0.1, pushes: TRAILS, drives: KNEE,
    feet: [{ who: 1, at: 0.05, till: 0.15, high: 0.36, ahead: 0.26, toe: 0.8 }]
  }),
  // The other foot goes on over the first one, higher
  wall({
    id: 'wall-steps', name: 'Off a wall aside, two steps', way: 'aside', odds: 2, fits: q => q.along > 3 && q.room > 1.6, off: 0.29, gap: 0.42, out: 3.6, leap: 3.2, climbs: 1.7, keeps: 0.96, lean: 0.34, fold: 0.16, twist: 0.3, tips: 0.12, faces: 0.6,
    pushes: limb([[-0.29, 40, 70, 4], [-0.12, 62, 70, 0], [0, 12, 20, -4], [0.14, -14, 42, 4], [0.32, 0, 76, 5], [0.55, 22, 48, 4], [0.8, 18, 24, 4]]), drives: limb([[-0.29, 40, 60, 6], [-0.13, -6, 20, 8], [-0.02, 20, 92, 8], [0.12, 66, 104, 7], [0.3, 62, 74, 6], [0.55, 34, 34, 4], [0.8, 24, 20, 3]]),
    feet: [{ who: 1, at: 0.05, till: 0.15, high: 0.34, ahead: 0.24, toe: 0.8 }, { who: -1, at: 0.18, till: 0.29, high: 0.78, ahead: 0.46, toe: 0.7 }]
  }),
  // Slowly: both feet meet it and push at once
  wall({
    id: 'wall-side', name: 'Off a wall aside, both feet', way: 'aside', odds: 1.5, fits: q => q.along < 4, off: 0.18, gap: 0.5, out: 4, leap: 3.4, lean: 0.42, fold: 0.34, twist: 0, tips: 0.13, faces: 0.4,
    pushes: limb([[-0.18, 50, 80, 8], [0, 6, 14, 10], [0.14, 4, 40, 12], [0.3, 52, 88, 10], [0.55, 40, 46, 6], [0.8, 24, 22, 4]]), drives: KNEE,
    feet: [{ who: 1, at: 0.06, till: 0.18, high: 0.26, ahead: -0.22, toe: 0.45, free: 0.8 }, { who: -1, at: 0.07, till: 0.18, high: 0.48, ahead: 0.32, toe: 0.5 }]
  }),
  // --- The wall is in front: back from it, the eyes and the weapon stay on what is there
  wall({
    id: 'wall-back', name: 'Back off a wall, one foot', way: 'back', odds: 3, off: 0.16, gap: 0.54, out: 3.9, leap: 3.4, lean: 0.26, fold: 0.24, twist: 0.2, tips: 0.07,
    pushes: limb([[0, 48, 10, 3], [0.12, 34, 26, 4], [0.3, 14, 62, 5], [0.55, 16, 40, 4], [0.8, 16, 22, 3]]), drives: limb([[-0.16, 10, 50, 4], [0, -14, 62, 5], [0.16, 18, 84, 6], [0.4, 40, 60, 5], [0.8, 22, 20, 3]]),
    feet: [{ who: 1, at: 0.06, till: 0.16, high: 0.56, ahead: 0, apart: 0.1 }]
  }),
  wall({
    id: 'wall-back-both', name: 'Back off a wall, both feet', way: 'back', odds: 2, off: 0.2, gap: 0.5, out: 4.4, leap: 3.3, lean: 0.4, fold: 0.42, twist: 0, tips: 0.1,
    pushes: limb([[0, 62, 10, 4], [0.12, 50, 22, 5], [0.28, 62, 80, 7], [0.5, 42, 52, 5], [0.8, 24, 22, 3]]), drives: KNEE,
    feet: [{ who: 1, at: 0.06, till: 0.2, high: 0.6, ahead: 0, apart: 0.13 }, { who: -1, at: 0.075, till: 0.2, high: 0.54, ahead: 0, apart: 0.13 }]
  }),
  // --- The wall is behind: ahead from it
  wall({
    id: 'wall-heel', name: 'Ahead off a wall behind, one foot', way: 'ahead', odds: 3, off: 0.15, gap: 0.46, out: 4.4, leap: 3.2, lean: 0.24, fold: 0.16, twist: 0.26, tips: -0.06,
    pushes: limb([[0, -24, 24, 3], [0.12, -34, 50, 4], [0.32, -6, 80, 5], [0.55, 20, 50, 4], [0.8, 18, 24, 4]]), drives: KNEE,
    feet: [{ who: 1, at: 0.05, till: 0.15, high: 0.4, ahead: 0, apart: 0.09 }]
  }),
  wall({
    id: 'wall-heels', name: 'Ahead off a wall behind, both feet', way: 'ahead', odds: 1.5, off: 0.18, gap: 0.5, out: 5, leap: 3.1, lean: 0.34, fold: 0.26, twist: 0, tips: -0.08,
    pushes: limb([[0, -24, 24, 5], [0.14, -28, 48, 7], [0.32, 24, 92, 8], [0.55, 44, 56, 6], [0.8, 24, 22, 4]]), drives: KNEE,
    feet: [{ who: 1, at: 0.06, till: 0.18, high: 0.42, ahead: 0, apart: 0.13 }, { who: -1, at: 0.07, till: 0.18, high: 0.36, ahead: 0, apart: 0.13 }]
  }),
  // --- Pulled back from the wall in front while it still flies at it: one foot goes up on it and the body goes around over it
  ...backflips.slice(0, 1).map(flip => {
    const off = 0.2, steps = wall({ off, gap: 0.52, way: 'back', lean: 0.34, fold: 0.2, twist: 0.12, tips: 0, feet: [{ who: 1, at: 0.06, till: off, high: 0.68, ahead: 0, apart: 0.09 }], pushes: limb([[0, 50, 12, 3]]), drives: limb([[-0.2, 20, 60, 4], [0, 60, 90, 5]]) });
    return {
      ...flip, id: 'wall-flip', name: 'Back flip off a wall', of: 'wall', flips: true, off, gap: 0.52, out: 2.9, leap: 3.7, climbs: 1.3, keeps: 0.4, touches: [0.06], go: 2.9, fits: undefined, odds: 1,
      whole(s, to) { if (s.off) flip.whole(s, to); },
      view(s, to) { if (s.off) flip.view(s, to); },
      middle: s => s.off ? flip.middle(s) : 1, eyes(s, to) { if (s.off) flip.eyes(s, to); }, tuck: s => s.off ? flip.tuck(s) : 0.35 * soft(s.t / off),
      pose(p, b, s) { (s.off ? flip : steps).pose(p, b, s); }
    };
  })
];
