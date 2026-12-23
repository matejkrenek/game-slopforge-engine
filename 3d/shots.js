// Shooting of a weapon that is only looked at: recoil, fire, smoke, flying cases and bullets for a recorded demo, at any moment of it.
// Time may go slowly, jump or go back, the same moment always looks the same. In the hand of a player firearm.js does this.
//   const shots = createShots({ scene, root, nodes, round, mechanics, shooting, onLand });
// A run from take.js says itself where the weapon is, the kicks are already in it
//   shots.move(run, time);                       before the picture: root is kicked, cases and bullets are where they belong
//   shots.fit(device, node);                     from muzzle-device.js and the node where it ends, null = none: the same demo with it
//   shots.burn(run, time, { speed, playing });   after the parts are placed: fire and smoke
// round = the loaded model of a cartridge, onLand(force) = a case fell on the floor while playing
import * as THREE from 'three';
import { faceOf } from '../weapon/pose.js';
import { createGunfire } from './gunfire.js';
import { createRecoil } from './recoil.js';

const MM = 0.001, G = 9.81, STEP = 0.0005, AFTER = 1.5, FALL = 1.35, SEED = 7;   // AFTER = s of recoil after the end of a demo, FALL = m from the weapon to the floor

export function createShots({ scene, root, nodes, round, mechanics, shooting, onLand = () => {} }) {
  let seed = SEED;
  const random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const C = shooting.case, gunfire = createGunfire(scene, { random, held: false }), known = new Map(), things = [];
  const pivot = new THREE.Vector3(...shooting.pose.wrist ?? [0, 0, 0]), turn = new THREE.Quaternion(), angles = new THREE.Euler(), v = new THREE.Vector3(), w = new THREE.Vector3();
  let now = null, last = 0, can = null, front = null;

  // Where the weapon is kicked to at time t
  function kicked(plan, t) {
    if (plan.place) return plan.place(t);
    const i = Math.max(0, Math.min(plan.kicks.length - 1, Math.round(t / STEP))), [turned, push] = plan.kicks[i];
    turn.setFromEuler(angles.set(...turned, 'YXZ'));
    return { position: v.copy(pivot).negate().applyQuaternion(turn).add(pivot).add(w.set(...push)), quaternion: turn };
  }
  // Everything about a demo that can be known before it is played
  function planOf(run) {
    if (known.has(run)) return known.get(run);
    seed = SEED;
    const recoil = createRecoil(shooting.recoil, { random }), plan = { place: run.place, kicks: [], flying: [], fires: [] };
    recoil.pace = can?.pace ?? 1;
    for (let i = 0, k = 0; !run.place && i <= (run.length + AFTER) / STEP; i++) {
      while (k < run.events.length && run.events[k].t <= i * STEP) { const e = run.events[k++]; recoil.kick(e.name, e.name === 'fire' ? 1 : e.force, 0, e.name === 'fire' ? can : null); }
      plan.kicks.push([recoil.turn, recoil.push]);
      recoil.update(STEP);
    }
    const vary = k => 1 + (random() * 2 - 1) * k;
    let hot = false, shot = null;
    for (const e of run.events) {
      if (e.name === 'fire') shot = can?.shot() ?? null;
      const { position, quaternion } = kicked(plan, e.t), at = z => new THREE.Vector3(0, 0, z).applyQuaternion(quaternion).add(position), way = list => new THREE.Vector3(...list).applyQuaternion(quaternion);
      if (e.name === 'bullet-exit') {
        hot = true;
        plan.fires.push({ t: e.t, muzzle: true, shot });
        const { count = 1, spread = 0 } = shooting.pellets ?? {}, off = () => spread * (random() + random() - 1) * 2.4;
        for (let i = 0; i < count; i++) plan.flying.push({ kind: 'bullet', t: e.t, at: at(-mechanics.barrel.length * MM), turn: quaternion.clone(), speed: way([count > 1 ? off() : 0, count > 1 ? off() : 0, -1]).multiplyScalar(e.speed * MM), spin: null, life: 0.02 });
      }
      if (e.name === 'eject') {
        const k = 0.45 + 0.55 * Math.min(1, e.force * 1.1), spin = way(C.spin.map(x => x * k * vary(C.vary * 1.6))), speed = way(C.away.map(x => x * k * vary(C.vary)));
        const start = at(faceOf(mechanics, mechanics.slide.eject) * MM - C.length / 2), down = (speed.y + Math.sqrt(speed.y ** 2 + 2 * G * (FALL + start.y))) / G, lands = [];
        for (let i = 0, t = e.t + down, hit = G * down; i < 4; i++) { lands.push({ t, force: Math.min(1, hit / 5) }); hit *= 0.3 + random() * 0.15; t += 2 * hit / G; }
        plan.flying.push({ kind: e.live ? 'live' : 'case', t: e.t, at: start, turn: quaternion.clone(), speed, rate: spin.length(), spin: spin.normalize(), life: down, lands });
        if (hot) plan.fires.push({ t: e.t, muzzle: false, shot });
        hot = false;
      }
    }
    known.set(run, plan);
    return plan;
  }
  // Things that fly, their middle is in the zero
  const PARTS = { case: ['case_fired'], live: ['case', 'primer', 'bullet'], bullet: ['bullet'] };
  function thing(kind) {
    const free = things.find(o => !o.visible && o.userData.kind === kind);
    if (free) return free;
    const g = new THREE.Group();
    for (const name of PARTS[kind]) { const o = round.part(name).clone(true); o.visible = true; if (kind !== 'bullet') o.position.z += C.length / 2; g.add(o); }
    g.userData.kind = kind;
    scene.add(g);
    things.push(g);
    return g;
  }

  return {
    gunfire,
    fit(device, node = null) { can = device; front = node; known.clear(); now = null; },
    move(run, time) {
      const plan = planOf(run), { position, quaternion } = kicked(plan, time);
      root.position.copy(position); root.quaternion.copy(quaternion);
      for (const o of things) o.visible = false;
      for (const f of plan.flying) {
        const t = time - f.t;
        if (t < 0 || t > f.life) continue;
        const o = thing(f.kind);
        o.visible = true;
        o.position.copy(f.at).addScaledVector(f.speed, t);
        if (f.spin) { o.position.y -= G * t * t / 2; o.quaternion.setFromAxisAngle(f.spin, f.rate * t).multiply(f.turn); } else o.quaternion.copy(f.turn);
      }
      root.updateWorldMatrix(true, true);
    },
    burn(run, time, { speed = 1, playing = false } = {}) {
      const plan = planOf(run);
      // Back in time: all over again from the beginning
      if (run !== now || time < last) { gunfire.clear(); seed = SEED; now = run; last = -1; }
      gunfire.pace = speed;
      const world = name => nodes[name].getWorldPosition(new THREE.Vector3()), way = list => new THREE.Vector3(...list).applyQuaternion(root.quaternion), power = shooting.fire ?? 1;
      let at = Math.max(0, last), fresh = false;
      // Long jumps in small steps, so that smoke stops in the air as it should
      const pass = to => { while (at < to - 1e-9) { const dt = Math.min(1 / 60, to - at); gunfire.update(dt); at += dt; } };
      for (const f of plan.fires) if (f.t > last && f.t <= time) {
        pass(f.t);
        if (f.muzzle) gunfire.shot(front ? front.getWorldPosition(new THREE.Vector3()) : world(shooting.muzzle), way([0, 0, -1]), power, f.shot ?? undefined); else gunfire.chamber(world(shooting.port), way([0.8, 0.6, 0.1]).normalize(), power * (f.shot?.port ?? 1));
        fresh = f.muzzle;
      }
      if (!(playing && fresh && time - at < 1 / 50)) pass(time);   // while playing a new flash is in one picture at least
      if (playing) for (const f of plan.flying) for (const l of f.lands ?? []) if (l.t > last && l.t <= time) onLand(l.force);
      last = time;
      gunfire.draw();
    },
    dispose() { gunfire.dispose(); for (const o of things) o.removeFromParent(); }
  };
}
