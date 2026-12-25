// Low on the legs, as a soldier with a weapon does it. Who stops kneels on the right knee: the left foot flat under its knee, the right one on its toes, hips a little behind the shoulders, ready to go again.
// Who goes bows forward over the feet, so the hips are high enough for a real step: soft from the heel to the toes, feet low and never across each other, the trunk still.
// How high the eyes are is up to the person, so how high the hips are comes only from how much the trunk bows
// The upper body works with the legs (`upper`): it bows and turns with the leg that goes back, the weapon comes to the chest and follows late, everything gives a little when the knee lands, shoulders answer the steps and nobody kneels like a statue.
// All of that only on somebody seen from the outside and much less while aiming. The own body of the player stays as it was
import { clamp, cycle, mix, soft } from './gait.js';
import { copyPose, createPose, mixPose } from './pose.js';
import { spring } from '../spring.js';

const { sin, cos, abs, max, min, PI, exp, atan2 } = Math, STANCE = 0.63, REST = 0.1, DOWN = 0.46, UP = 0.26, HIPS = 1, SLOW = 0.35, FIRST = STANCE * 2 * PI;   // part of a step a foot is on the ground, s of standing before the knee goes down, s it takes, s to get off it, rad the hips turn at most, m/s under which it stands, when in a step the right foot leaves the ground
const LONG = 0.62;   // m, no step is longer so low, also right after a run
const KNEE = { x: 0.15, y: 0.06, z: 0.08 };   // m, where the right one lies on the ground
export const crouch = () => {
  const knee = createPose(), low = createPose();
  const turned = { x: 0, lane: 0, back: false, gx: 0, gz: -1 };   // rad to the right the hips look, lane = the same for the way of the feet, which is there sooner: legs would go through each other, true = they look away from where it goes
  let still = 0, kneel = 0, last = 0, effort = 0, down = 0, fell = false, begins = true;   // down = 1 on the way to the knee, 0 on the way off it, effort = how quickly the body goes down or up, 1 = in a third of a second

  const land = spring(150, 15), late = spring(110, 15), side = spring(90, 13);   // the give of the body when the knee lands, m, and the weapon that comes after the body, m

  // On the right knee
  function kneeling(p, b, up) {
    p.pelvis.pitch = -0.16 + b.pitch * 0.1; p.pelvis.yaw = -0.26; p.pelvis.roll = 0.03;
    p.chest.pitch = -0.4 + b.pitch * 0.3 + sin(b.time * 1.7) * 0.006; p.chest.yaw = -0.1; p.chest.roll = 0;
    p.eyes.x = p.eyes.y = p.eyes.z = 0;
    if (!b.own) { p.pelvis.pitch = -0.24 + b.pitch * 0.06; p.chest.pitch = -0.46 + b.pitch * (b.pitch < 0 ? 0 : 0.3); p.eyes.y = -0.04 * soft(-b.pitch); }   // looking down is for the neck, a deep bow would lift the knee from the ground
    const { L, R } = p;
    Object.assign(L, { x: -0.15, z: -0.13, y: 0, pitch: 0, yaw: 0.1, roll: 0, out: 0.1, down: 1, slack: 0.15, pivot: 1 });
    Object.assign(R, { x: 0.16, z: 0.68, y: 0, pitch: mix(-0.9, -0.5, up), yaw: -0.2, roll: 0, out: -0.05, down: 1, slack: 0.12, pivot: 1 });
    if (!b.own) { p.pelvis.yaw = -0.17; L.x = -0.135; L.out = 0; Object.assign(R, { x: 0.105, z: 0.62, yaw: -0.08, out: 0 }); }   // the foot right behind its knee, so the thigh does not fall to the side
  }
  // Out of a walk aside: hips and feet are turned one way already, they go on from there
  function takeOver(p, b) {
    const right = -p.pelvis.yaw;
    turned.lane = -(p.R.yaw + p.L.yaw) / 2; turned.x = clamp(right / 0.75, -HIPS, HIPS);
    if (abs(b.gz) < 0.4 && abs(right) > 0.1) turned.back = b.gx * right < 0;
  }
  // On the way, to any side. Hips and feet turn towards it, or away from it on the way back, the chest stays with the weapon: so legs never cross
  function going(p, b) {
    const { phase, moving } = b, { gx, gz } = b.own ? b : turned, long = b.own ? b.long : min(b.long, LONG), swing = cos(phase) * moving, way = atan2(gx, -gz), back = turned.back;
    const a = turned.x, l = b.own ? a : turned.lane, s = sin(l), c = cos(l), wide = b.own ? 0.12 : 0.12 + 0.035 * abs(s), along = cos(way - a), ahead = max(0, along), behind = max(0, -along), bow = 1 - 0.08 * behind * moving;
    p.pelvis.pitch = -0.52 * bow; p.pelvis.yaw = -swing * (b.own ? 0.15 : 0.08) * (back ? -1 : 1) - a * 0.75; p.pelvis.roll = swing * 0.035;
    p.chest.pitch = -0.86 * bow + b.pitch * 0.25; p.chest.yaw = swing * 0.05 - a * 0.2; p.chest.roll = -swing * 0.015;
    // The weight goes over the foot that carries, lowest when both are down
    p.eyes.x = cos(phase - 1.9) * 0.018 * moving; p.eyes.y = -cos(phase * 2 - 0.5) * 0.008 * moving; p.eyes.z = 0;
    const lands = 0.3 * ahead - 0.32 * behind, leaves = -0.62 * ahead + 0.12 * behind;   // the heel first ahead, the toes first back
    for (const [side, o] of b.sides) {
      const f = p[side], u = cycle(phase, o), on = u < STANCE, k = on ? u / STANCE : (u - STANCE) / (1 - STANCE), far = long * STANCE * 2 * (on ? 0.5 - k : soft(k) - 0.5) * moving;
      f.x = o * wide * c + gx * far; f.z = 0.18 + 0.1 * behind * moving + o * (wide * s + 0.13 * (1 - moving)) + gz * far;
      f.y = on ? 0 : sin(PI * k) * 0.075 * moving;
      f.pitch = moving * (on ? k < 0.24 ? lands * (1 - soft(k / 0.24)) : leaves * soft((k - 0.56) / 0.44) : mix(leaves, lands, soft(k * 1.15))) - (o > 0 ? 0.35 * (1 - moving) : 0);
      f.yaw = -o * 0.14 - a; f.roll = 0; f.out = b.own ? 0.14 : 0.14 + 0.16 * abs(s) * moving; f.down = on || b.speed < SLOW ? 1 : 0; f.slack = 0.3; f.pivot = 1;
    }
  }
  // What the trunk, the head and the hands do on top of the legs. on = 1 on the knee
  function upper(p, b, on) {
    const free = 1 - 0.75 * b.aim, k = b.crouch, { time, phase, gust } = b, step = b.moving * (1 - on), still = (1 - b.moving) * on;
    const into = max(0, effort) * k ** 0.3, outOf = max(0, -effort);
    // Down: the right side goes with its leg, the head ducks and the weapon comes in. Up: the head goes first over the front foot
    p.chest.yaw -= 0.16 * into * free; p.chest.roll -= (0.09 * into - 0.05 * outOf) * free; p.head.roll += 0.05 * into; p.head.pitch -= (0.14 * into + 0.1 * outOf) * free;
    p.eyes.z -= 0.035 * into + 0.05 * outOf; p.eyes.x += 0.02 * (into - outOf) * free; p.hands.z += (0.05 * into + 0.04 * outOf) * free; p.hands.pitch -= (0.12 * into + 0.16 * outOf) * free;
    p.eyes.y += land.x; p.chest.pitch += land.x * 2.2; p.head.pitch += land.x * 1.5;
    p.hands.y += late.x * free; p.hands.pitch += late.x * 0.8 * free; p.hands.x += side.x * free; p.hands.roll -= side.x * 1.2 * free;
    // Steps: the weight goes from foot to foot, the shoulders turn against the hips, the head stays nearly level
    const over = cos(phase - 1.9), swing = cos(phase), beat = cos(phase * 2 - 0.5);
    p.eyes.x += over * 0.012 * step * free; p.eyes.y -= (0.012 + beat * 0.012) * step * free; p.eyes.z += sin(phase * 2) * 0.008 * step * free;
    p.chest.yaw += swing * 0.07 * step * free; p.chest.roll -= over * 0.05 * step * free; p.chest.pitch -= beat * 0.022 * step * free; p.head.roll += over * 0.02 * step;
    p.hands.yaw += swing * 0.03 * step * free; p.hands.roll -= over * 0.03 * step * free; p.hands.y -= cos(phase * 2 - 1.5) * 0.009 * step * free;
    // Starts, stops and turns
    p.chest.pitch += clamp(gust.z * 0.045, -0.12, 0.12) * k; p.chest.roll -= clamp(gust.x * 0.04, -0.1, 0.1) * k; p.chest.yaw -= clamp(b.spin * 0.05, -0.2, 0.2) * free * k;
    // On the knee: breath in the back and shoulders, the weight wanders, the eyes look around while he does not aim
    const breath = sin(time * 1.7), sway = sin(time * 0.53) + 0.6 * sin(time * 0.83 + 1);
    p.chest.pitch += breath * 0.012 * still; p.eyes.y += breath * 0.004 * still * free; p.hands.y += sin(time * 1.7 - 0.6) * 0.005 * still * free;
    p.eyes.x += sway * 0.006 * still * free; p.chest.roll -= sway * 0.014 * still * free; p.chest.yaw += sin(time * 0.41 + 2) * 0.03 * still * free;
    p.head.yaw += (sin(time * 0.67) + 0.5 * sin(time * 1.13 + 2)) * 0.07 * still * (1 - b.aim); p.head.roll += sway * 0.01 * still;
  }
  return {
    weight(b) {
      if (b.crouch < 0.02) begins = true;
      still = b.speed < SLOW ? still + b.dt : 0;
      const wants = still > REST || still && b.crouch < 0.1 ? 1 : 0;
      if (b.crouch < 0.02) kneel = wants; else kneel = clamp(kneel + (wants ? b.dt / DOWN : -b.dt / UP), 0, 1);
      b.kneel = soft(kneel) * b.crouch;
      down += (wants - down) * (1 - exp(-b.dt * 14));
      if (!still && kneel > 0.9) b.skip += atan2(sin(FIRST - b.phase), cos(FIRST - b.phase));   // off the knee the right foot goes first
      // Who turns back steps with the same feet the other way: the step runs backward from where it is, so the feet stay in their places, and aside the hips stay turned as they are: nobody's legs go through each other
      if (b.speed > 0.05 && !b.own) {
        const x = b.vx / b.speed, z = b.vz / b.speed, turns = x * turned.gx + z * turned.gz < -0.2, k = turns || b.moving < 0.1 ? 1 : 1 - exp(-b.dt * 18);
        if (turns && b.moving > 0.3) { const by = STANCE * 2 * PI - 2 * b.phase; b.skip += atan2(sin(by), cos(by)); b.phase += by; if (abs(z) < 0.4) turned.back = !turned.back; }
        else if (b.moving < 0.1) turned.back = x < -0.5 && b.crouch > 0.5;   // on the knee the left foot stands in front, so to the left he starts with his hips to the right. Out of standing they turn as in `walk.js`
        turned.gx += (x - turned.gx) * k; turned.gz += (z - turned.gz) * k;
      }
      const quick = clamp((b.crouch - last) / b.dt / 3, -1.5, 1.5);
      effort += (quick - effort) * (1 - exp(-b.dt * 16)); last = b.crouch;
      if (kneel < 0.5) fell = false; else if (kneel > 0.85 && !fell) { fell = true; land.v -= 0.55 * b.crouch; }
      late.v += effort * b.dt * 7; side.v -= b.gust.x * b.dt * 2.2;   // what is held stays behind
      land.step(b.dt); late.step(b.dt); side.step(b.dt);
      if (abs(b.gz) > 0.4) turned.back = b.gz > 0;
      const { gx, gz } = b.own ? b : turned, way = turned.back ? atan2(-gx, max(0.2, gz)) : atan2(gx, max(0.2, -gz));
      turned.x += (clamp(way * 0.75, -HIPS, HIPS) * b.moving - turned.x) * (1 - exp(-b.dt * 9));
      turned.lane += (clamp(way * 0.9, -1.25, 1.25) * (b.speed > SLOW ? 1 : b.moving) - turned.lane) * (1 - exp(-b.dt * 22));
      return b.crouch;
    },
    pose(p, b) {
      if (begins && !b.own && b.moving > 0.1) { takeOver(p, b); begins = false; }
      if (b.crouch > 0.5) begins = false;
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
      const early = b.own ? min(1 / b.crouch, 4) : mix(1, min(1 / b.crouch, 4), on);
      low.R.x = p.R.x + (low.R.x - p.R.x) * early; low.R.z = p.R.z + (low.R.z - p.R.z) * early;
      if (!b.own && b.kneel > 0.1) {   // the knee looks to one place on the ground while the hips move over it, such as in a lean
        const { size, hips } = b, r = low.R;
        r.bent = soft((b.kneel - 0.1) / 0.9) * soft((b.feet.R.z - 0.32) / 0.14); r.bx = KNEE.x - hips.x - size.thigh; r.by = KNEE.y - hips.y - size.drop; r.bz = KNEE.z - hips.z - 0.04;
      }
      copyPose(p, low);
      // Hips go back first on the way down, on the way up the body bows and the legs push
      const e = min(1, abs(effort));
      p.pelvis.pitch -= 0.2 * e; p.chest.pitch -= (effort > 0 ? 0.12 : 0.22) * e;
      if (!b.own) upper(p, b, on);
    },
    clear() { still = kneel = last = effort = down = turned.x = turned.lane = 0; turned.back = fell = false; begins = true; turned.gx = 0; turned.gz = -1; for (const s of [land, late, side]) s.x = s.v = 0; }
  };
};
