// Walking with a weapon to all sides, also while aiming. The legs work, the chest with the weapon stays on the target as a turret on a tank.
// Ahead the heel lands first and the foot rolls over the ball, backward the toes feel for the ground and the heel comes after them. Aside the hips and feet turn half of the way to where he goes and the legs pass each other
import { clamp, cycle, mix, soft } from './gait.js';
import { FEET } from './stand.js';

const { sin, cos, abs, min, max, exp, hypot, atan2, PI } = Math, wrap = a => a - Math.round(a / (2 * PI)) * 2 * PI;
// How a foot is tilted, toes up: when it lands, it is flat after this much of its time on the ground, the heel (or the toes) goes up again from here, and how it leaves
const AHEAD = { land: 0.36, flat: 0.16, rise: 0.5, leave: -0.95 }, BACK = { land: -0.5, flat: 0.3, rise: 0.75, leave: 0.2 }, ASIDE = { land: -0.12, flat: 0.15, rise: 0.6, leave: -0.5 };
const onGround = ({ land, flat, rise, leave }, k) => k < flat ? land * (1 - soft(k / flat)) : k > rise ? leave * ((k - rise) / (1 - rise)) ** 1.7 : 0;
const inAir = ({ land, leave }, k) => k < 0.2 ? leave * (1 + 0.12 * sin(PI * k / 0.2)) : k < 0.75 ? leave * (1 - soft((k - 0.2) / 0.55)) : land * soft((k - 0.75) / 0.25);

const FIRST = 0.58 * 2 * PI;   // phase in which the right foot leaves the ground
const SIDE = [1.4, 1.75], FAR = 1.75;   // rad from straight ahead: under the first one the feet go ahead, over the second one back. No further than this do the hips go after the way
const TURN = 0.58, FURTHER = 1.4;   // aside: share of the way there that the hips turn, how much further the feet do. With less of it the thighs go through each other
export const walk = () => {
  let still = true, hips = 0, facing = 1, dx = 0, dz = -1;   // it stands, how the hips are turned, 1 = the feet go ahead or -1 back, the direction as the feet know it
  // Whether the feet go ahead or back. Straight to a side they can do both: they do what needs the hips to turn less, so who steps from side to side only goes there and back.
  // The hips turn over to the other way only while the leg of that side is in front, otherwise the legs would have to go through each other
  // Who turns straight back keeps the hips and the feet where they are: the step only goes on the other way, from where it is
  function turnAbout(way, b, stance) {
    const over = abs(way), far = to => abs((to > 0 ? way : wrap(way + PI)) * TURN - hips), other = over > SIDE[1] ? -1 : over < SIDE[0] ? 1 : far(facing) > far(-facing) + 0.5 ? -facing : facing;
    if (other === facing) return;
    const u = cycle(b.phase, way < 0 ? 1 : -1);
    if (over > 1 && over < 2.1 && b.gx * dx + b.gz * dz < 0) { const by = wrap((stance - 2 * cycle(b.phase, 1)) * 2 * PI); b.skip += by; b.phase += by; facing = other; dx = -dx; dz = -dz; }
    else if (abs(hips) < 0.3 || u > 0.75 || u < 0.05 || facing * (over - (facing > 0 ? 2.3 : 0.85)) > 0) facing = other;
  }
  // The whole trunk works with the legs: the shoulders turn and tilt against the hips, the back gives way at every landing, the head answers it and the arms with the weapon come a little later.
  // Who aims keeps nearly all of it out of the weapon
  function upper(p, { phase, aim, gx, speed }, swing, over) {
    const free = (1 - 0.85 * aim) * min(1, speed / 2), lands = cos(2 * phase), late = cos(phase - 0.6), later = cos(2 * phase - 0.8);
    p.eyes.y -= lands * 0.005 * free; p.eyes.z -= lands * 0.006 * free;
    p.chest.pitch -= 0.05 + lands * 0.022 * free; p.chest.yaw = hips * 0.12 - swing * (0.03 + 0.055 * free); p.chest.roll -= over * 0.022 * free + gx * 0.035;
    p.head.pitch += lands * 0.018 * free; p.head.yaw += swing * 0.022 * free; p.head.roll += over * 0.014 * free;
    p.hands.x += late * 0.01 * free; p.hands.y -= later * 0.01 * free; p.hands.yaw -= late * 0.025 * free; p.hands.pitch -= later * 0.014 * free; p.hands.roll -= late * 0.03 * free;
  }
  return {
    weight(b) {
      if (b.speed < 0.15) still = true;
      else if (still) {   // the first step: the leg of that side, ahead the one that stands behind, back the one in front. The other one would have to go through it
        still = false;
        if (!b.own && b.moving < 0.5 && b.crouch < 0.3 && !b.flying) { const right = abs(b.gx) > 0.5 ? b.gx > 0 : b.gz < 0; b.skip += wrap(FIRST + (right ? 0 : PI) - b.phase); b.phase = FIRST + (right ? 0 : PI); }
      }
      return b.moving;
    },
    clear() { hips = 0; still = true; facing = 1; dx = 0; dz = -1; },
    pose(p, b) {
      const { gx, gz, long, speed } = b, stance = mix(0.6, 0.52, soft((speed - 0.8) / 1.5)), ease = k => 1 - exp(-b.dt * k);
      let way = atan2(-gx, -gz);
      if (b.own) { if (facing * (abs(way) - (facing > 0 ? 1.95 : 1.4)) > 0) facing = -facing; }   // the player knows the own legs as they are
      else turnAbout(way, b, stance);
      const { phase } = b;
      dx += (gx - dx) * ease(16); dz += (gz - dz) * ease(16);
      if (facing < 0) way = wrap(way + PI);
      hips += ((b.own ? way * 0.46 : clamp(way, -FAR, FAR) * TURN) - hips) * ease(9);
      const heading = hips * (b.own ? 1.25 : FURTHER), s = sin(heading), c = cos(heading), n = b.own ? hypot(dx, dz) || 1 : max(1, hypot(dx, dz)), along = (-dx * s - dz * c) / n, cross = (dx * c - dz * s) / n;   // 1 the feet go ahead, -1 back; 1 to their right, -1 to their left. Both go through 0 when he turns back
      const ahead = max(0, along) ** 1.5, back = max(0, -along) ** 1.5, aside = max(0, 1 - ahead - back), tilt = (how, k) => ahead * how(AHEAD, k) + back * how(BACK, k) + aside * how(ASIDE, k);
      const lane = 0.085 + 0.05 * (1 - abs(along)), swing = cos(phase) * along, over = sin(phase - 0.3) * (1 - 0.35 * b.aim);
      // Hips swing a little with the leg that goes ahead and are lower over the leg in the air (more looks like a duck), the shoulders answer a little
      p.eyes.y -= 0.02 * (1 - 0.6 * b.aim) + (1 - abs(sin(phase))) * 0.022 * (1 - 0.7 * b.aim); p.eyes.x += cos(phase) * 0.005 * (1 - 0.7 * b.aim);
      p.pelvis.pitch -= 0.03 * ahead; p.pelvis.yaw = hips + swing * 0.07; p.pelvis.roll += over * 0.022;
      if (b.own) { p.chest.pitch -= 0.05; p.chest.yaw = hips * 0.15 - swing * 0.03; p.chest.roll += over * 0.006; }
      else upper(p, b, swing, over);
      for (const [side, o] of b.sides) {
        const f = p[side], u = cycle(phase, o), on = u < stance, k = on ? u / stance : (u - stance) / (1 - stance);
        // On the ground it stays while the body goes over it, in the air it starts and lands without speed over the ground
        const far = long * (on ? stance * (1 - 2 * k) : 2 * soft(k) - 2 * (1 - stance) * k - stance) - 0.18 * along - o * lane * cross * 0.7;
        f.x = dx * far + c * o * lane; f.z = FEET + dz * far - s * o * lane;
        f.y = on ? 0 : mix(0.035, 0.06, max(aside, back)) * sin(PI * k ** 0.85) ** 1.3;
        f.pitch = on ? tilt(onGround, k) : tilt(inAir, k); f.yaw = heading - o * 0.05; f.roll = 0;
        f.down = on ? 1 : 0; f.slack = 0.22; f.out = 0.04;
      }
    }
  };
};
