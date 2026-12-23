// Keeps what hands do with a weapon: the arms, the weapon and what falls out of it, every moment of it, so that it can be shown from any side, forwards, backwards and as slowly as needed.
//   const take = createTake(gun, { loose: () => [objects that fell to the ground] });   gun = from createFirearm, in the hand of somebody, for example of createDouble(stage, { outside: false })
//   for each step: move the person, the hands and the weapon as in a game, then take.add();   steps of TAKE_STEP s
//   take.sound('glove-grip', { force: 0.4 });   a sound that the weapon itself does not say
//   const run = take.done();
// The run is what weapon/panel.js plays, the same as from weapon/record.js, and has more for the Objects view:
//   place(t) = { position, quaternion } of the weapon, eyes = where the eyes are (the weapon is in the zero at the start), dress(nodes, t) puts the magazine where the hand has it, wear(arms, t) = the arms, loose, scatter(t) = things that fell
import * as THREE from 'three';
import { snapshot } from '../weapon/record.js';

export const TAKE_STEP = 0.004;
const SIDES = ['right', 'left'], mix = (a, b, k) => a + (b - a) * k, times = (a, b, k) => a.map((x, i) => mix(x, b[i], k));

export function createTake(gun, { loose = () => [] } = {}) {
  const { root, nodes, weapon, hands } = gun, part = weapon.spec.magazine.part, start = weapon.state.t, events = [], sounds = [], states = [], poses = [], rows = [], fallen = [];
  const bones = SIDES.flatMap(side => Object.keys(hands.arms[side].bones).map(name => [side, name])), inverse = new THREE.Matrix4(), m = new THREE.Matrix4(), size = new THREE.Vector3();
  const quiet = weapon.on(({ magazine, ...e }) => events.push({ ...e, t: Math.max(0, e.t - start) }));
  // One row: the weapon, the magazine, the shoulders, then how every bone is turned
  function row() {
    const out = [...root.position, ...root.quaternion, ...nodes[part].position, ...nodes[part].quaternion];
    for (const side of SIDES) out.push(...hands.arms[side].bones.upper.position);
    for (const [side, name] of bones) out.push(...hands.arms[side].bones[name].quaternion);
    return new Float32Array(out);
  }
  return {
    get length() { return (rows.length - 1) * TAKE_STEP; },
    sound(name, values = {}, options = {}) { sounds.push({ t: Math.max(0, weapon.state.t - start), name, values, options }); },
    add() {
      states.push(snapshot(weapon.state)); poses.push(gun.posed); rows.push(row());
      const things = loose();
      if (!things.length) return;
      inverse.copy(root.parent.matrixWorld).invert();
      for (const object of things) {
        let one = fallen.find(f => f.object === object);
        if (!one) fallen.push(one = { object, from: rows.length - 1, way: [] });
        object.updateWorldMatrix(true, false);
        const position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
        m.multiplyMatrices(inverse, object.matrixWorld).decompose(position, quaternion, size);
        one.way.push({ position, quaternion });
      }
    },
    done() {
      quiet();
      const last = rows.length - 1, zero = new THREE.Vector3(...rows[0].slice(0, 3)), position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), other = new THREE.Quaternion();
      const near = t => { const x = Math.max(0, Math.min(last, t / TAKE_STEP)), i = Math.floor(x + 1e-6); return [i, Math.min(last, i + 1), Math.max(0, x - i)]; };
      const point = (t, at, to) => { const [i, j, k] = near(t); return to.fromArray(rows[i], at).lerp(size.fromArray(rows[j], at), k); };
      const turn = (t, at, to) => { const [i, j, k] = near(t); return to.fromArray(rows[i], at).slerp(other.fromArray(rows[j], at), k); };
      return {
        events, sounds, frames: states, step: TAKE_STEP, length: last * TAKE_STEP, eyes: zero.clone().negate(), loose: fallen.map(f => f.object),
        state: t => states[Math.max(0, Math.min(last, Math.round(t / TAKE_STEP)))],
        // Between two moments parts go straight, only what appears or goes away does it at once
        pose(t) {
          const [i, j, k] = near(t), a = poses[i], b = poses[j], out = {};
          for (const name in a) { const p = a[name], q = b[name]; out[name] = k && q && p.visible && q.visible && p.kind === q.kind && !p.off && !q.off ? { ...p, pos: times(p.pos, q.pos, k), rot: times(p.rot, q.rot, k), scale: times(p.scale, q.scale, k) } : p; }
          return out;
        },
        place(t) { return { position: point(t, 0, position).sub(zero), quaternion: turn(t, 3, quaternion) }; },
        dress(nodes, t) { point(t, 7, nodes[part].position); turn(t, 10, nodes[part].quaternion); },
        wear(arms, t) {
          SIDES.forEach((side, i) => { arms[side].root.visible = true; point(t, 14 + i * 3, arms[side].bones.upper.position); });
          bones.forEach(([side, name], i) => turn(t, 20 + i * 4, arms[side].bones[name].quaternion));
        },
        scatter(t) {
          for (const { object, from, way } of fallen) {
            const i = Math.round(t / TAKE_STEP) - from, now = way[Math.min(way.length - 1, i)];
            object.visible = i >= 0;
            if (i >= 0) { object.position.copy(now.position).sub(zero); object.quaternion.copy(now.quaternion); object.scale.setScalar(1); }
          }
        }
      };
    }
  };
}
