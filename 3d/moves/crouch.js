// Low on the legs, as a soldier with a weapon does it. Who stops kneels on the right knee: the left foot flat under its knee, the right one on its toes, hips a little behind the shoulders, ready to go again.
// Who goes bows forward over the feet, so the hips are high enough for a real step: soft from the heel to the toes, feet low and never across each other, the trunk still.
// How high the eyes are is up to the person, so how high the hips are comes only from how much the trunk bows
import { clamp, cycle, mix, soft } from './gait.js';
import { copyPose, createPose, mixPose } from './pose.js';

const { sin, cos, abs, max, min, PI, exp, atan2 } = Math, STANCE = 0.63, REST = 0.1, DOWN = 0.46, UP = 0.26, HIPS = 1, SLOW = 0.35, FIRST = STANCE * 2 * PI;   // part of a step a foot is on the ground, s of standing before the knee goes down, s it takes, s to get off it, rad the hips turn at most, m/s under which it stands, when in a step the right foot leaves the ground
export const crouch = () => {
  const knee = createPose(), low = createPose();
  const turned = { x: 0, back: false };   // rad to the right the hips look, true = they look away from where it goes
  let still = 0, kneel = 0, last = 0, effort = 0, down = 0;   // down = 1 on the way to the knee, 0 on the way off it, effort = how quickly the body goes down or up, 1 = in a third of a second

  // On the right knee
  function kneeling(p, b, up) {
    p.pelvis.pitch = -0.16 + b.pitch * 0.1; p.pelvis.yaw = -0.26; p.pelvis.roll = 0.03;
    p.chest.pitch = -0.4 + b.pitch * 0.3 + sin(b.time * 1.7) * 0.006; p.chest.yaw = -0.1; p.chest.roll = 0;
    p.eyes.x = p.eyes.y = p.eyes.z = 0;
    const { L, R } = p;
    Object.assign(L, { x: -0.15, z: -0.13, y: 0, pitch: 0, yaw: 0.1, roll: 0, out: 0.1, down: 1, slack: 0.15, pivot: 1 });
    Object.assign(R, { x: 0.16, z: 0.68, y: 0, pitch: mix(-0.9, -0.5, up), yaw: -0.2, roll: 0, out: -0.05, down: 1, slack: 0.12, pivot: 1 });
  }
  // On the way, to any side. Hips and feet turn towards it, or away from it on the way back, the chest stays with the weapon: so legs never cross
  function going(p, b) {
    const { phase, gx, gz, long, moving } = b, swing = cos(phase) * moving, way = atan2(gx, -gz), back = turned.back;
    const a = turned.x, s = sin(a), c = cos(a), along = cos(way - a), ahead = max(0, along), behind = max(0, -along), bow = 1 - 0.08 * behind * moving;
    p.pelvis.pitch = -0.52 * bow; p.pelvis.yaw = -swing * 0.15 * (back ? -1 : 1) - a * 0.75; p.pelvis.roll = swing * 0.035;
    p.chest.pitch = -0.86 * bow + b.pitch * 0.25; p.chest.yaw = swing * 0.05 - a * 0.2; p.chest.roll = -swing * 0.015;
    // The weight goes over the foot that carries, lowest when both are down
    p.eyes.x = cos(phase - 1.9) * 0.018 * moving; p.eyes.y = -cos(phase * 2 - 0.5) * 0.008 * moving; p.eyes.z = 0;
    const lands = 0.3 * ahead - 0.32 * behind, leaves = -0.62 * ahead + 0.12 * behind;   // the heel first ahead, the toes first back
    for (const [side, o] of b.sides) {
      const f = p[side], u = cycle(phase, o), on = u < STANCE, k = on ? u / STANCE : (u - STANCE) / (1 - STANCE), far = long * STANCE * 2 * (on ? 0.5 - k : soft(k) - 0.5) * moving;
      f.x = o * 0.12 * c + gx * far; f.z = 0.18 + 0.1 * behind * moving + o * (0.12 * s + 0.13 * (1 - moving)) + gz * far;
      f.y = on ? 0 : sin(PI * k) * 0.075 * moving;
      f.pitch = moving * (on ? k < 0.24 ? lands * (1 - soft(k / 0.24)) : leaves * soft((k - 0.56) / 0.44) : mix(leaves, lands, soft(k * 1.15))) - (o > 0 ? 0.35 * (1 - moving) : 0);
      f.yaw = -o * 0.14 - a; f.roll = 0; f.out = 0.14; f.down = on || b.speed < SLOW ? 1 : 0; f.slack = 0.3; f.pivot = 1;
    }
  }
  return {
    weight(b) {
      still = b.speed < SLOW ? still + b.dt : 0;
      const wants = still > REST || still && b.crouch < 0.1 ? 1 : 0;
      if (b.crouch < 0.02) kneel = wants; else kneel = clamp(kneel + (wants ? b.dt / DOWN : -b.dt / UP), 0, 1);
      b.kneel = soft(kneel) * b.crouch;
      down += (wants - down) * (1 - exp(-b.dt * 14));
      if (!still && kneel > 0.9) b.skip += atan2(sin(FIRST - b.phase), cos(FIRST - b.phase));   // off the knee the right foot goes first
      const quick = clamp((b.crouch - last) / b.dt / 3, -1.5, 1.5);
      effort += (quick - effort) * (1 - exp(-b.dt * 16)); last = b.crouch;
      if (abs(b.gz) > 0.4) turned.back = b.gz > 0;
      const way = turned.back ? atan2(-b.gx, max(0.2, b.gz)) : atan2(b.gx, max(0.2, -b.gz));
      turned.x += (clamp(way * 0.75, -HIPS, HIPS) * b.moving - turned.x) * (1 - exp(-b.dt * 9));
      return b.crouch;
    },
    pose(p, b) {
      const on = soft(kneel);
      copyPose(low, p); copyPose(knee, p);
      if (on < 1) going(low, b);
      if (on > 0) kneeling(knee, b, 1 - on);
      const under = mix(soft(kneel * 2 - 1), soft(kneel * 2), down);   // the foot goes under the knee before the body comes down on it, and away before the body is up
      const swings = low.R.down;
      mixPose(low, knee, on);
      if (!still && on > 0) { low.R.down = swings; low.L.slack = 0.5; }   // off the knee: the left foot carries, the right one goes
      if (on < 1) { const r = low.R; r.z += (knee.R.z - r.z) * (under - on) / (1 - on); r.x += (knee.R.x - r.x) * (under - on) / (1 - on); }
      // The right foot goes back at the very beginning, so it stands there when the knee comes down
      const early = min(1 / b.crouch, 4);
      low.R.x = p.R.x + (low.R.x - p.R.x) * early; low.R.z = p.R.z + (low.R.z - p.R.z) * early;
      copyPose(p, low);
      // Hips go back first on the way down, on the way up the body bows and the legs push
      const e = min(1, abs(effort));
      p.pelvis.pitch -= 0.2 * e; p.chest.pitch -= (effort > 0 ? 0.12 : 0.22) * e;
    },
    clear() { still = kneel = last = effort = down = turned.x = 0; turned.back = false; }
  };
};
