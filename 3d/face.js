// The face of a body of crowd.js: where the eyes look, lids, brows and the mouth. It follows what the figure does by itself: nobody there, it sees somebody, strikes, is hit, dies.
//   const face = createFace();  face.update(dt, one, watch) after the figure moved, watch = Vector3 of the eyes it looks for, null = nobody;  face.moods = how much of each shape, face.eyes = [yaw, pitch of the left eye, of the right one] in rad, left and up are plus
// Everybody has a face of its own: one lid hangs, the mouth goes up more on one side, some have an eye that does not follow the other one
import * as THREE from 'three';

// Shapes a model has to have, in this order, see FACE in tools/blender/zombies.py of MakeItQuick. shut below 0 = wide open
export const SHAPES = ['shut_L', 'shut_R', 'angry', 'pain', 'snarl_L', 'snarl_R', 'stretch', 'pucker', 'puff'];
const [SHUT_L, SHUT_R, ANGRY, PAIN, SNARL_L, SNARL_R, STRETCH, PUCKER, PUFF] = SHAPES.keys();
const { min, max, exp, abs, sin, random, hypot, atan2, PI } = Math, RAD = PI / 180;
const SIDE = 30 * RAD, UP = 8 * RAD, DOWN = 22 * RAD, ROLLED = 24 * RAD, SEEN = 75 * RAD, EYES = new THREE.Vector3(0, 0.125, -0.095);   // how far an eye turns by itself and when it is turned up under the lid, how far aside it still tries to, where they are from the joint of the neck
const HURT = 0.55, DIES = 0.35, STILL = 3;   // s a blow is seen in the face, s until a dying face lets go, s after which a dead one does not move any more
const clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, k) => a + (b - a) * k, soft = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, some = (a, b) => a + random() * (b - a);
const swell = (t, into, out, time) => soft(t / into) * soft((time - t) / out);
const drift = (t, seed) => (sin(t * 1.1 + seed) + sin(t * 1.93 + seed * 2.7) + sin(t * 0.47 + seed * 5.1)) / 3;   // -1 to 1
const v = new THREE.Vector3(), m = new THREE.Matrix4();

export function createFace() {
  const side = random() < 0.5 ? 0 : 1, droop = some(0.08, 0.38), crooked = some(0.15, 0.6), lazy = random() < 0.4 ? [some(-13, 13) * RAD, some(-7, 7) * RAD] : [0, 0], seed = random() * 50;   // the weaker side: 0 left, 1 right
  const moods = new Float32Array(SHAPES.length), wish = new Float32Array(SHAPES.length), eyes = new Float32Array(4), glance = [0, 0], spin = some(-1, 1);
  let time = random() * 100, blink = some(0.5, 6), blinks = 9, late = 0, twitch = some(1, 5), twitches = 9, twitching = 0, rest = 0, sure = false, hurt = 9, pain = 0, hits = null, rage = 0, dead = -1;

  // The last look: eyes turned up under lids that are half shut, the mouth lets go
  function slack() {
    wish.fill(0);
    wish[SHUT_L + side] = 0.72; wish[SHUT_R - side] = 0.3 + droop * 0.6; wish[PAIN] = 0.25; wish[STRETCH] = 0.12;
    return [spin * 9 * RAD, 13 * RAD];
  }
  const face = {
    moods, eyes,
    // As it stays on somebody who is dead, at once
    rest() { const [yaw, pitch] = slack(); moods.set(wish); eyes.set([yaw, pitch, yaw + lazy[0], pitch]); dead = STILL; },
    update(dt, one, watch = null) {
      if (dt <= 0) return;
      time += dt;
      if (one.limp) {
        if (dead < 0) dead = 0;
        if (dead >= STILL) return;
        dead += dt;
        const [yaw, pitch] = slack(), k = soft(dead / DIES - 0.4), quick = 1 - exp(-dt * mix(26, 5, k));
        if (k < 1) { wish[SHUT_L] = mix(0.9, wish[SHUT_L], k); wish[SHUT_R] = mix(0.7, wish[SHUT_R], k); wish[PAIN] = mix(1, wish[PAIN], k); wish[STRETCH] = mix(0.9, wish[STRETCH], k); wish[SNARL_L] = wish[SNARL_R] = 0.5 * (1 - k); }
        moods.forEach((x, i) => { moods[i] = x + (wish[i] - x) * quick; });
        [yaw, pitch, yaw + lazy[0], pitch].forEach((x, i) => { eyes[i] += (x - eyes[i]) * quick; });
        one.jaw += (mix(0.42, 0.26 + 0.1 * droop, k) - one.jaw) * quick;
        return;
      }
      dead = -1;
      if (hits !== one.hits) { if (hits !== null) { hurt = 0; pain = clamp(0.55 + 0.35 * one.struck, 0.6, 1); } hits = one.hits; }
      hurt += dt; blinks += dt; twitches += dt;
      const { swing } = one, name = swing?.name, L = swing?.lands ?? 1, T = swing?.time ?? 1, t = swing?.t ?? 0, on = swing ? soft(t / (L * 0.4)) * soft((T - t) / (T - L) / 0.7) : 0, out = swing ? on * soft((t - L * 0.62) / (L * 0.38)) : 0, back = on - out;
      const spits = name === 'spit' ? 1 : 0, bites = name === 'grab' || name === 'bite' ? 1 : 0, screams = name === 'scream' ? 1 : 0, beats = on * (1 - max(spits, bites, screams, name === 'shriek' || name === 'choke' ? 1 : 0));
      const shriek = name === 'shriek' ? 1 : 0, draws = shriek * soft(t / L) * (1 - soft((t - L) / 0.2)), cries = shriek * soft((t - L + 0.05) / 0.14) * soft((T - t) / 0.55), chokes = name === 'choke' ? on : 0;   // it breathes in, then it screams
      const ache = pain * swell(hurt, 0.04, 0.3, HURT), run = one.manner?.gait === 'run' ? 0.55 : 0, calm = 1 - max(rage, on);
      rage += (max(one.reach, one.hold ?? 0, run) - rage) * (1 - exp(-dt * 4));

      // --- What it looks at: whoever is near for sure, from far it often forgets
      let yaw = 0, pitch = 0, sees = false;
      if (watch) {
        v.copy(watch).applyMatrix4(m.copy(one.frames.head).invert()).sub(EYES);
        yaw = atan2(-v.x, -v.z); pitch = atan2(v.y, hypot(v.x, v.z));
        sees = abs(yaw) < SEEN;
      }
      if ((rest -= dt) < 0) { rest = some(0.5, 2.4) * (sure ? 1.6 : 1); sure = random() < 0.6; glance[0] = some(-22, 22) * RAD; glance[1] = some(-12, 8) * RAD; if (!sees && random() < 0.3) blinks = 0; }
      if (!sees || !sure && rage < 0.4 && !swing) { yaw = glance[0]; pitch = glance[1]; }
      const shiver = (0.6 + 1.6 * rage) * RAD, rolled = max(screams * on * 0.5 + ache * 0.4, draws * 0.8, chokes * 0.7);   // up under the lids
      yaw = clamp(yaw + drift(time * 9, seed) * shiver, -SIDE, SIDE); pitch = mix(clamp(pitch + drift(time * 11, seed + 4) * shiver, -DOWN, UP), ROLLED, rolled);
      const follow = 1 - exp(-dt * mix(16, 40, rage));
      for (const i of [0, 1]) {
        const own = i === side ? 1 - 0.5 * rage : 0;
        eyes[i * 2] += (clamp(yaw + lazy[0] * own, -SIDE, SIDE) - eyes[i * 2]) * follow; eyes[i * 2 + 1] += (clamp(pitch + lazy[1] * own, -DOWN, ROLLED) - eyes[i * 2 + 1]) * follow;
      }

      // --- Lids are slow and not quite together, the face jerks on its own
      if ((blink -= dt) < 0) { blink = some(2, 8) * (1 + rage); blinks = 0; late = some(0, 0.12); }
      if ((twitch -= dt) < 0) { twitch = some(0.8, 4.5); twitches = 0; twitching = Math.floor(random() * 4); }
      const jerk = swell(twitches, 0.05, 0.14, 0.24) * calm, open = max(rage * 0.5, on * (0.55 - 0.4 * bites) * (1 - shriek), screams * on * 0.8, cries);
      for (const i of [0, 1]) {
        const weak = i === side ? 1 : 0, lid = swell(blinks - late * weak, 0.09, 0.16, 0.34);
        wish[SHUT_L + i] = max(mix((0.08 + droop * weak + 0.07 * drift(time * 0.8, seed + i)) * (1 - 0.75 * rage) - eyes[i * 2 + 1] * 0.55 - open, 1, lid), ache * (weak ? 1 : 0.85), jerk * (twitching === 0 ? 0.6 * weak : 0));
        const up = i === side ? 1 - crooked : 1;
        wish[SNARL_L + i] = max((0.1 + 0.16 * drift(time * 1.3, seed + 8 + i)) * calm, (0.72 + 0.28 * drift(time * 5, seed + i * 3)) * rage * up, beats * (0.6 + 0.4 * out) * up, on * bites, screams * on * 0.55, cries * 0.4, ache * 0.7, twitching === 1 ? jerk * weak : 0) * (1 - spits * on);
      }
      wish[ANGRY] = max(0.75 * rage * (1 - max(draws, cries)), on * (1 - 0.6 * spits) * (1 - max(shriek, chokes)), twitching === 2 ? jerk * 0.7 : 0) * (1 - ache);
      wish[PAIN] = max(ache, calm * (0.18 + 0.18 * drift(time * 0.5, seed + 11)), spits * back * 0.5, draws * 0.6, cries, chokes);
      wish[STRETCH] = max(ache * 0.9, rage * (0.32 + 0.22 * drift(time * 2.1, seed + 13)), beats * 0.55, bites * on * 0.7, screams * on * 0.8, cries, chokes * 0.8, calm * 0.12);
      wish[PUCKER] = max(spits * out, calm * 0.35 * max(0, drift(time * 0.9, seed + 17)), twitching === 3 ? jerk * 0.6 : 0);
      wish[PUFF] = max(spits * back, draws, cries * (0.42 + 0.2 * sin(t * 31)));
      const quick = 1 - exp(-dt * 24);
      moods.forEach((x, i) => { moods[i] = x + (clamp(wish[i], i < 2 ? -0.45 : 0, 1) - x) * quick; });
      one.jaw = max(one.jaw * (1 - 0.7 * spits * back), ache * 0.3);
    }
  };
  return face;
}
