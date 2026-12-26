// What hangs on a body and has no bones of its own, long hair or the skirt of a gown: chains of points that fall in the world, are dragged along by the part they grow from, go around the body instead of through it and lie down on the floor.
// Each piece of a chain is one more bone of the model, so the graphics card bends hair like an arm. Works in the world, whichever way the body is turned.
//   extras.hangs of a model = { pieces: how many each chain has, chains: [{ part: what it grows from, from: [x, y, z], to: [x, y, z] on the model that stands, next: number of the chain beside it, wide: how many times further apart than on the model those two may get, stiff: 0 to 1 how much it keeps the way it grows, around: names of BODY it goes around }] }
// `frames` may hold only some parts, such as those of a head that flies off: chains and parts of the body that are not there are left out
//   const hangs = createHangs(extras.hangs, { rest, floor });  const one = hangs.create();  hangs.step(one, frames, dt) after the body has moved;  one.bones[i] = Matrix4 of piece i, as `frames` are of the parts
import * as THREE from 'three';

const { min, max, sqrt, exp } = Math;
const STEP = 1 / 90, MOST = 5, FALL = 9.8, DRAG = 0.9, CALM = 3.2, ROUNDS = 5, SKIN = 0.012;   // s, steps in one picture, m/s2, 1/s the air holds it back, 1/s it loses of what it moves against the body, rounds in which the pieces get their length again, m it keeps from the body
// Rounded sticks that stand for the body: [part, the part it ends at or m along the up of the first one, radius, m the start is shifted up, m to the back]
export const BODY = {
  skull: ['head', 0.095, 0.092, 0.075, 0.012], neck: ['head', -0.06, 0.055, 0.03, 0.02], trunk: ['chest', 0.27, 0.115, 0.02, 0], waist: ['pelvis', 0.2, 0.12, 0, 0], shoulders: ['arm_L', 'arm_R', 0.066, 0, 0],
  arm_L: ['arm_L', 'fore_L', 0.05, 0, 0], arm_R: ['arm_R', 'fore_R', 0.05, 0, 0], thigh_L: ['thigh_L', 'shin_L', 0.082, 0, 0], thigh_R: ['thigh_R', 'shin_R', 0.082, 0, 0], shin_L: ['shin_L', 'foot_L', 0.055, 0, 0], shin_R: ['shin_R', 'foot_R', 0.055, 0, 0]
};

export function createHangs({ pieces, chains }, { rest, floor = () => 0 }) {
  const count = chains.length, points = pieces + 1, total = count * points, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const from = chains.map(l => new THREE.Vector3(...l.from).sub(rest[l.part])), way = chains.map(l => new THREE.Vector3(...l.to).sub(a.set(...l.from))), long = way.map(w => w.length() / pieces);
  way.forEach(w => w.normalize());
  // Where each bone is on the model that stands
  const joints = chains.flatMap(l => Array.from({ length: pieces }, (_, k) => new THREE.Vector3(...l.from).lerp(b.set(...l.to), k / pieces)));
  const beside = chains.map((l, i) => l.next == null ? null : Array.from({ length: points }, (_, k) => b.set(...l.from).lerp(c.set(...l.to), k / pieces).distanceTo(a.set(...chains[l.next].from).lerp(size.set(...chains[l.next].to), k / pieces)) * (l.wide ?? 1.1)));
  const names = Object.keys(BODY).filter(n => chains.some(l => l.around.includes(n))), around = chains.map(l => l.around.map(n => names.indexOf(n))), sticks = new Float32Array(names.length * 8);

  function step(one, frames, dt) {
    const { at, old, turns, bones, roots } = one, there = chains.map(l => !!frames[l.part]), scale = a.setFromMatrixColumn(frames[chains[there.indexOf(true)].part], 0).length();
    let moved = 0;
    chains.forEach((l, i) => { if (!there[i]) return; a.copy(from[i]).applyMatrix4(frames[l.part]); const o = i * 3; if (one.known) moved = max(moved, (a.x - roots[o]) ** 2 + (a.y - roots[o + 1]) ** 2 + (a.z - roots[o + 2]) ** 2); a.toArray(one.next, o); });
    if (one.known && moved < 1e-8) { if (one.rests > 0.4) return; } else one.rests = 0;   // nothing to do for one that lies there dead
    const fresh = !one.known || moved > 1;
    if (fresh) {   // it begins as it grows
      chains.forEach((l, i) => { if (!there[i]) return; b.copy(way[i]).transformDirection(frames[l.part]); for (let k = 0; k < points; k++) { a.fromArray(one.next, i * 3).addScaledVector(b, long[i] * scale * k).toArray(at, (i * points + k) * 3); } });
      old.set(at); roots.set(one.next); one.left = 0; one.goes.fill(0);
    }
    names.forEach((n, i) => {
      const [part, to, wide, up, back] = BODY[n], o = i * 8;
      sticks[o + 6] = 0;
      if (!frames[part] || typeof to === 'string' && !frames[to]) return;
      a.set(0, up, back).applyMatrix4(frames[part]);
      if (typeof to === 'string') b.setFromMatrixPosition(frames[to]); else b.set(0, up + to, back).applyMatrix4(frames[part]);
      sticks[o] = a.x; sticks[o + 1] = a.y; sticks[o + 2] = a.z; sticks[o + 3] = b.x - a.x; sticks[o + 4] = b.y - a.y; sticks[o + 5] = b.z - a.z; sticks[o + 6] = wide * scale + SKIN; sticks[o + 7] = max(1e-6, (b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (b.z - a.z) ** 2);
    });
    const first = there.indexOf(true) * 3, low = floor(one.next[first], one.next[first + 2]) + 0.012, steps = min(MOST, Math.floor((one.left += dt) / STEP + 1e-6));
    one.left = min(one.left - steps * STEP, STEP);
    // How the body goes, m in a step
    if (steps) for (let x = 0; x < 3; x++) { let sum = 0, some = 0; for (let i = 0; i < count; i++) if (there[i]) { sum += one.next[i * 3 + x] - roots[i * 3 + x]; some++; } one.goes[x] += (sum / some / steps - one.goes[x]) * (1 - exp(-dt * 7)); }
    const slows = exp(-DRAG * STEP), calms = 1 - exp(-CALM * STEP), { goes } = one;
    for (let s = 1; s <= steps; s++) {
      for (let i = 0; i < count; i++) if (there[i]) {
        const l = chains[i], first = i * points * 3, share = s / steps;
        for (let x = 0; x < 3; x++) old[first + x] = at[first + x] = roots[i * 3 + x] + (one.next[i * 3 + x] - roots[i * 3 + x]) * share;
        b.copy(way[i]).transformDirection(frames[l.part]);
        for (let k = 1; k < points; k++) {
          const o = first + k * 3, holds = (l.stiff ?? 0) * 0.5 ** (k - 1), lies = at[o + 1] <= low + 0.004 ? 0.55 : 1;
          for (let x = 0; x < 3; x++) { const p = at[o + x], v = (p - old[o + x]) * slows * (x === 1 ? 1 : lies); old[o + x] = p; at[o + x] = p + v + (goes[x] - v) * calms - (x === 1 ? FALL * STEP * STEP : 0); }
          if (holds > 0.01) { at[o] += (at[o - 3] + b.x * long[i] * scale - at[o]) * holds; at[o + 1] += (at[o - 2] + b.y * long[i] * scale - at[o + 1]) * holds; at[o + 2] += (at[o - 1] + b.z * long[i] * scale - at[o + 2]) * holds; }
        }
      }
      for (let r = 0; r < ROUNDS; r++) {
        // Not further apart than the cloth between two chains is wide
        for (let i = 0; i < count; i++) if (beside[i] && there[i]) for (let k = 1; k < points; k++) {
          const o = (i * points + k) * 3, u = (chains[i].next * points + k) * 3, x = at[u] - at[o], y = at[u + 1] - at[o + 1], z = at[u + 2] - at[o + 2], d = sqrt(x * x + y * y + z * z), wide = beside[i][k] * scale;
          if (d > wide) { const m = 0.5 * (d - wide) / d; at[o] += x * m; at[o + 1] += y * m; at[o + 2] += z * m; at[u] -= x * m; at[u + 1] -= y * m; at[u + 2] -= z * m; }
        }
        for (let i = 0; i < count; i++) if (there[i]) {
          const first = i * points * 3, size_ = long[i] * scale;
          for (let k = 1; k < points; k++) {
            const o = first + k * 3;
            let x = at[o] - at[o - 3], y = at[o + 1] - at[o - 2], z = at[o + 2] - at[o - 1];
            const d = sqrt(x * x + y * y + z * z) || 1e-6, up = k > 1 ? 0.4 : 0, m = (d - size_) / d;   // what is above it gives way a little too
            at[o] -= x * m * (1 - up); at[o + 1] -= y * m * (1 - up); at[o + 2] -= z * m * (1 - up);
            at[o - 3] += x * m * up; at[o - 2] += y * m * up; at[o - 1] += z * m * up;
          }
          if (r % 2 === 0) for (let k = 1; k < points; k++) {
            const o = first + k * 3;
            for (const n of around[i]) {
              const j = n * 8, px = at[o] - sticks[j], py = at[o + 1] - sticks[j + 1], pz = at[o + 2] - sticks[j + 2], t = max(0, min(1, (px * sticks[j + 3] + py * sticks[j + 4] + pz * sticks[j + 5]) / sticks[j + 7])), x = px - sticks[j + 3] * t, y = py - sticks[j + 4] * t, z = pz - sticks[j + 5] * t, d2 = x * x + y * y + z * z, wide = sticks[j + 6];
              if (d2 < wide * wide) { const d = sqrt(d2) || 1e-6, m = (wide - d) / d, rub = 0.06; at[o] += x * m; at[o + 1] += y * m; at[o + 2] += z * m; for (let e = 0; e < 3; e++) old[o + e] += (at[o + e] - old[o + e]) * rub; }
            }
            if (at[o + 1] < low) at[o + 1] = low;
          }
        }
      }
    }
    if (steps) { roots.set(one.next); let quick = 0; for (let k = 0; k < total * 3; k++) quick = max(quick, Math.abs(at[k] - old[k])); one.rests = quick < 6e-4 ? one.rests + dt : 0; }
    // The pieces turn with the chain, each goes on from the one above it. What they had last time counts where that says nothing, such as right against the way it grows
    for (let i = 0; i < count; i++) if (there[i]) {
      const l = chains[i], o = i * points * 3, dx = one.next[i * 3] - at[o], dy = one.next[i * 3 + 1] - at[o + 1], dz = one.next[i * 3 + 2] - at[o + 2];
      turn.setFromRotationMatrix(one.plain.extractRotation(frames[l.part]));
      for (let k = 0; k < pieces; k++) {
        const u = o + k * 3, n = i * pieces + k, mine = turns[n], left = 1 - k / pieces, below = 1 - (k + 1) / pieces;   // between two steps it goes along with its root
        a.set(at[u] + dx * left, at[u + 1] + dy * left, at[u + 2] + dz * left); b.set(at[u + 3] + dx * below, at[u + 4] + dy * below, at[u + 5] + dz * below).sub(a).normalize();
        c.copy(way[i]).applyQuaternion(turn);
        const straight = c.dot(b);
        if (straight > -0.94 || fresh) turn.premultiply(q.setFromUnitVectors(c, b)); else turn.copy(mine);
        if (!fresh) { mine.premultiply(q.setFromUnitVectors(c.copy(way[i]).applyQuaternion(mine), b)); if (straight > -0.94) mine.slerp(turn, 1 - exp(-dt * 9)); turn.copy(mine); } else mine.copy(turn);
        bones[n].compose(a, mine, size.copy(ONE).multiplyScalar(scale));
      }
    }
    one.known = true;
  }
  return {
    joints, count: count * pieces, parts: chains.flatMap(l => Array(pieces).fill(l.part)), step,
    create: () => ({ known: false, left: 0, rests: 0, goes: new Float32Array(3), at: new Float32Array(total * 3), old: new Float32Array(total * 3), roots: new Float32Array(count * 3), next: new Float32Array(count * 3), plain: new THREE.Matrix4(), turns: Array.from({ length: count * pieces }, () => new THREE.Quaternion()), bones: Array.from({ length: count * pieces }, () => new THREE.Matrix4()) })
  };
}
