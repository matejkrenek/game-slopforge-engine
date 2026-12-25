// Walking with a weapon to all sides, also while aiming. The legs work, the chest with the weapon stays on the target as a turret on a tank.
// Ahead the heel lands first and the foot rolls over the ball, backward the toes feel for the ground and the heel comes after them. Aside the hips and feet turn half of the way to where he goes and the legs pass each other
import { clamp, cycle, mix, soft } from './gait.js';
import { FEET } from './stand.js';

const { sin, cos, abs, max, exp, hypot, atan2, PI } = Math, wrap = a => a - Math.round(a / (2 * PI)) * 2 * PI;
// How a foot is tilted, toes up: when it lands, it is flat after this much of its time on the ground, the heel (or the toes) goes up again from here, and how it leaves
const AHEAD = { land: 0.36, flat: 0.16, rise: 0.5, leave: -0.95 }, BACK = { land: -0.5, flat: 0.3, rise: 0.75, leave: 0.2 }, ASIDE = { land: -0.12, flat: 0.15, rise: 0.6, leave: -0.5 };
const onGround = ({ land, flat, rise, leave }, k) => k < flat ? land * (1 - soft(k / flat)) : k > rise ? leave * ((k - rise) / (1 - rise)) ** 1.7 : 0;
const inAir = ({ land, leave }, k) => k < 0.2 ? leave * (1 + 0.12 * sin(PI * k / 0.2)) : k < 0.75 ? leave * (1 - soft((k - 0.2) / 0.55)) : land * soft((k - 0.75) / 0.25);

export const walk = () => {
  let hips = 0, facing = 1, dx = 0, dz = -1;   // how the hips are turned, 1 = the feet go ahead or -1 back, the direction as the feet know it
  return {
    weight: b => b.moving,
    clear() { hips = 0; facing = 1; dx = 0; dz = -1; },
    pose(p, b) {
      const { phase, gx, gz, long, speed } = b, ease = k => 1 - exp(-b.dt * k);
      dx += (gx - dx) * ease(16); dz += (gz - dz) * ease(16);
      // Further than this to the side the legs go backward. It stays as it is for a while, so it does not change all the time
      let way = atan2(-gx, -gz);
      if (facing * (abs(way) - (facing > 0 ? 1.95 : 1.4)) > 0) facing = -facing;
      if (facing < 0) way = wrap(way + PI);
      hips += (way * 0.46 - hips) * ease(9);
      const heading = hips * 1.25, s = sin(heading), c = cos(heading), n = hypot(dx, dz) || 1, along = (-dx * s - dz * c) / n, cross = (dx * c - dz * s) / n;   // 1 the feet go ahead, -1 back; 1 to their right, -1 to their left
      const ahead = max(0, along) ** 1.5, back = max(0, -along) ** 1.5, aside = max(0, 1 - ahead - back), tilt = (how, k) => ahead * how(AHEAD, k) + back * how(BACK, k) + aside * how(ASIDE, k);
      const stance = mix(0.6, 0.52, soft((speed - 0.8) / 1.5)), lane = 0.085 + 0.05 * (1 - abs(along)), swing = cos(phase) * along, over = sin(phase - 0.3) * (1 - 0.35 * b.aim);
      // Hips swing a little with the leg that goes ahead and are lower over the leg in the air (more looks like a duck), the shoulders answer a little
      p.eyes.y -= 0.02 * (1 - 0.6 * b.aim) + (1 - abs(sin(phase))) * 0.022 * (1 - 0.7 * b.aim); p.eyes.x += cos(phase) * 0.005 * (1 - 0.7 * b.aim);
      p.pelvis.pitch -= 0.03 * ahead; p.pelvis.yaw = hips + swing * 0.07; p.pelvis.roll += over * 0.022;
      p.chest.pitch -= 0.05; p.chest.yaw = hips * 0.15 - swing * 0.03; p.chest.roll += over * 0.006;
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
