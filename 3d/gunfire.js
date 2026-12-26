// Fire, gas, sparks and smoke of a shot, and what a bullet knocks out of the things it hits.
//   const gunfire = createGunfire(scene); gunfire.shot(muzzle, way, power); gunfire.hit(hit); gunfire.burst(at, normal, power); gunfire.update(dt); ... gunfire.draw();
import * as THREE from 'three';
import { torchOf } from './beams.js';
import { createParticles3d } from './particles.js';

const SMOKE = [0.62, 0.62, 0.64], FLASH = 0.014, REAL = 0.003;   // s, how long the fire lasts: long enough to be seen at 60 frames a second, and in slow motion as short as it really is

// What flies out of a surface: dust [amount, colour], crumbs [amount, colour, size in m], sparks
const HITS = {
  paper: { dust: [2, [0.8, 0.78, 0.72]], bits: [7, [0.82, 0.79, 0.7], 0.004], slow: true },
  snow: { dust: [14, [0.86, 0.9, 0.96]], bits: [20, [0.88, 0.92, 0.98], 0.007] },
  rubber: { dust: [4, [0.16, 0.16, 0.17]], bits: [16, [0.05, 0.05, 0.055], 0.004] },
  concrete: { dust: [9, [0.6, 0.59, 0.57]], bits: [16, [0.5, 0.49, 0.47], 0.004], sparks: 3 },
  wood: { dust: [4, [0.5, 0.4, 0.28]], bits: [14, [0.55, 0.4, 0.25], 0.005] },
  glass: { dust: [5, [0.86, 0.92, 0.9]], bits: [22, [0.8, 0.9, 0.87], 0.004] },
  metal: { dust: [2, [0.5, 0.5, 0.5]], bits: [0, [0, 0, 0], 0.002], sparks: 22 },
  plastic: { dust: [4, [0.62, 0.55, 0.42]], bits: [18, [0.72, 0.4, 0.05], 0.006] },
  sand: { dust: [16, [0.76, 0.63, 0.45]], bits: [30, [0.72, 0.58, 0.4], 0.003] },
  clay: { dust: [14, [0.74, 0.63, 0.49]], bits: [18, [0.68, 0.55, 0.41], 0.006] },
  cloth: { dust: [2, [0.7, 0.66, 0.6]], bits: [5, [0.7, 0.64, 0.55], 0.003], slow: true },
  foam: { dust: [3, [0.25, 0.25, 0.26]], bits: [8, [0.16, 0.16, 0.17], 0.005] }
};

// Lamps for weapons that come into the scene later. The number of lights is a part of every program of the graphics card, so with these there from the start nothing has to be made again when createGunfire takes one
export function spareLamps(scene, count) {
  torchOf(scene);
  const lamps = scene.userData.flashLamps ??= [];
  for (let i = 0; i < count; i++) { const lamp = new THREE.PointLight('#ffffff', 0, 0, 2); lamps.push(lamp); scene.add(lamp); }
}

// The lamp of one who shoots: all of the weapons that one person has share it, because only one of them fires, so another weapon is never another light in the scene.
// Everybody seen from the outside shares one lamp of the scene, it belongs to the last shot. Another fighter is then never another light either: that would make all programs of the scene again, many seconds on some cards
const flashes = new WeakMap();
export function flashOf(person, scene, outside = false) {
  if (outside) person = scene;
  if (!flashes.has(person)) { const lamp = scene.userData.flashLamps?.pop() ?? new THREE.PointLight('#ffffff', 0, 0, 2); scene.add(lamp); flashes.set(person, lamp); }
  return flashes.get(person);
}

// lamp = one that is there already, see flashOf(). held: false = the weapon is not in a hand but in the world, brightness of the lamp in candelas
export function createGunfire(scene, { brightness = 26, color = '#ffb066', floor = 0, random = Math.random, held = true, lamp: shared = null, ...options } = {}) {
  const rnd = (a, b) => a + random() * (b - a), ball = k => new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(k);
  const particles = createParticles3d(scene, { random, ...options }), emit = particles.emit;
  // Always in the scene: a new light would mean new shaders and a hitch at the first shot
  const lamp = shared ?? scene.userData.flashLamps?.pop() ?? new THREE.PointLight(color, 0, 0, 2), spot = new THREE.Vector3(), fire = { age: 1, power: 0, life: FLASH }, tint = new THREE.Color(color);
  lamp.userData.held = 0.025;   // the weapon and the hands shade the arms behind them
  if (!shared) scene.add(lamp);
  let heat = 0, quiet = 1, wisps = 0;

  return {
    particles, lamp,
    get heat() { return heat; },
    pace: 1,   // how fast the time runs, 0.1 = ten times slower
    // at = the muzzle as it is seen in the world, way = direction of the barrel, power about 0.5 to 1.3. flash and smoke = shares of the fire and of the gas that are left, up and side = shares of the gas that go up and to both sides, jet = how strong the fire of that gas is, for things on the muzzle, see muzzle-device.js
    shot(at, way, power = 1, { flash = 1, smoke = 1, up = 0, side = 0, jet = 1 } = {}) {
      const fierce = power * flash * rnd(0.55, 1.25), life = Math.max(REAL, Math.min(1, this.pace) * FLASH), front = d => at.clone().addScaledVector(way, d);
      fire.age = 0; fire.power = fierce; fire.life = life;
      spot.copy(front(0.07));
      lamp.position.copy(spot); lamp.color.copy(tint); lamp.userData.fire = fire;   // it belongs to the last shot
      heat = Math.min(6, heat + 1); quiet = 0;
      // Fire: a white heart at the muzzle, tongues to the sides and a torn ball in front
      const lit = flash > 0.1;   // under that it all stays inside
      if (lit) emit({ at: front(0.012), life, size: [0.035 * Math.sqrt(flash), 0.05 * Math.sqrt(flash)], color: [46, 33, 17], shape: 'dot', fade: 0.6 });
      if (lit) emit({ at: front(0.02), life, size: [0.11 * fierce, 0.17 * fierce], color: [20, 10.5, 3.6], shape: 'star', fade: 0.8 });
      for (let i = 0; i < 3 && lit; i++) emit({ at: front(0.05 + i * 0.045).add(ball(0.006)), speed: way.clone().multiplyScalar(3), life: life * rnd(0.8, 1.2), size: [0.05 * fierce, (0.13 - i * 0.02) * fierce], color: [15 - i * 3, 7 - i * 1.7, 2.1 - i * 0.5], shape: 'flame', fade: 0.8, spin: rnd(-20, 20) });
      if (lit) emit({ at: front(0.075 * fierce), life: life * 0.8, size: [0.05 * Math.min(1, fierce), 0.07 * Math.min(1, fierce)], along: Object.assign(way.clone(), { long: 0.2 * fierce }), color: [13, 6.4, 2], shape: 'flame', fade: 0.8 });
      // Through the holes of a compensator or a brake
      if (up || side) {
        const high = new THREE.Vector3(0, 1, 0).addScaledVector(way, -way.y).normalize(), right = way.clone().cross(high);
        for (const [out, share] of [[high, up], [right, side / 2], [right.clone().negate(), side / 2]]) {
          if (!share) continue;
          const long = 0.16 * power * rnd(0.8, 1.25) * jet * Math.sqrt(share), wide = Math.sqrt(jet);
          const hole = d => front(-0.014 - d).addScaledVector(out, 0.012);
          for (let i = 0; i < 2 && lit; i++) emit({ at: hole(i * 0.012).addScaledVector(out, 0.19 * long), speed: out.clone().multiplyScalar(3), life: life * 0.9, size: [0.025 * wide, 0.035 * wide], along: Object.assign(out.clone(), { long }), color: [13, 6.4, 2], shape: 'flame', fade: 0.8 });
          for (let i = 0; i < 16 * share * smoke * jet; i++) emit({ at: hole(rnd(0, 0.014)), speed: out.clone().multiplyScalar(rnd(1, 7) * wide).add(ball(0.6)), life: rnd(0.7, 1.8), size: [0.02, rnd(0.14, 0.32)], color: SMOKE, opacity: rnd(0.06, 0.14) * power, rise: 0.03, fade: 1.7, drag: 7.5, fall: -0.12, stir: 0.5, spin: rnd(-0.8, 0.8), lit: true });
        }
      }
      // Powder that did not burn in the barrel
      for (let i = Math.round(rnd(7, 16) * power * flash); i > 0; i--) emit({ at: front(rnd(0.01, 0.05)), speed: way.clone().add(ball(rnd(0.05, 0.3))).multiplyScalar(rnd(9, 38)), life: rnd(0.03, 0.13), size: [0.0022, 0.001], color: [22, 10, 2.6], shape: 'spark', stretch: 0.004, drag: 9, fall: 5 });
      // Gas: pushed forward, stopped by the air, then it only hangs
      // and out of a suppressor it comes slowly
      const puff = flash < 1 ? 0.35 : 1;
      for (let i = 0; i < 16 * smoke; i++) emit({ at: front(0.02 + i * 0.01 * puff).add(ball(0.006)), speed: way.clone().multiplyScalar(rnd(1, 9) * puff).add(ball(0.9 * puff)), life: rnd(0.8, 2.2), size: [0.03 * (0.4 + 0.6 * puff), rnd(0.2, 0.46) * (0.3 + 0.7 * puff)], color: SMOKE, opacity: rnd(0.07, 0.16) * power, rise: 0.03, fade: 1.7, drag: 7.5, fall: -0.12, stir: 0.5, spin: rnd(-0.8, 0.8), lit: true });
    },
    // Gas from the opened chamber, in front of the weapon. side = the way it goes
    chamber(at, side, power = 1) {
      for (let i = 0; i < 6; i++) emit({ at: at.clone().add(ball(0.003)), speed: side.clone().multiplyScalar(rnd(0.4, 1.7)).add(ball(0.15)), life: rnd(0.35, 0.8), size: [0.01, rnd(0.07, 0.14)], color: SMOKE, opacity: rnd(0.08, 0.16) * power, rise: 0.05, fade: 1.6, drag: 7, fall: -0.2, stir: 0.6, spin: rnd(-1, 1), lit: true, held });
      for (let i = 0; i < 2; i++) if (random() < 0.6) emit({ at, speed: side.clone().multiplyScalar(rnd(1, 4)).add(ball(1)), life: rnd(0.03, 0.08), size: [0.0012, 0.0008], color: [14, 6, 1.6], shape: 'spark', stretch: 0.005, drag: 10, fall: 5, held });
    },
    // Smoke curling out of a warm barrel and an open chamber. Every frame: where they are now, open = null when the chamber is closed
    smoke(dt, muzzle, open = null) {
      quiet += dt; heat *= Math.exp(-dt / 2.2);
      if (heat < 0.12 || quiet < 0.1) return;
      wisps += dt * Math.min(22, 9 * heat);
      for (; wisps > 1; wisps--) {
        const thin = Math.min(1, heat / 3), inside = open && random() < 0.45;
        emit({ at: (inside ? open : muzzle).clone().add(ball(0.0015)), speed: ball(0.02).setY(rnd(0.1, 0.2)), life: rnd(0.7, 1.5), size: [0.004, rnd(0.03, 0.065)], color: SMOKE, opacity: 0.05 + 0.11 * thin, rise: 0.12, fade: 1.4, drag: 0.6, fall: -0.12, stir: 1.1, spin: rnd(-1, 1), lit: true, held: held && !!inside });
      }
    },
    // A pellet that glows for a moment on its way, much slower than it really flies: without it nobody sees that a shot goes apart
    streak(at, way) { emit({ at: at.clone().addScaledVector(way, 0.3), speed: way.clone().multiplyScalar(rnd(75, 110)), life: rnd(0.07, 0.11), size: [0.006, 0.034], color: [9, 6, 2.8], shape: 'spark', stretch: 0.009, fade: 1 }); },
    // hit = what createBallistics gives to onHit
    hit({ point, normal, way, surface, speed, late = 0 }) {
      const h = HITS[surface] ?? HITS.concrete, power = Math.min(1.3, speed / 330), [dust, color] = h.dust, [bits, shade, size] = h.bits, off = point.clone().addScaledVector(normal, 0.004);
      for (let i = 0; i < dust; i++) emit({ at: off, speed: normal.clone().multiplyScalar(rnd(0.3, h.slow ? 1.2 : 3.5) * power).add(ball(0.35)), life: rnd(0.4, h.slow ? 0.8 : 1.5), size: [0.012, rnd(0.06, h.slow ? 0.1 : 0.24)], color, opacity: rnd(0.12, 0.3), rise: 0.02, fade: 1.5, drag: 6, fall: 0.15, stir: 0.4, spin: rnd(-1, 1), lit: true, late });
      for (let i = 0; i < bits; i++) {
        const back = h.slow && i % 3 ? way : normal;   // paper is torn out on the far side too
        emit({ at: off.clone().addScaledVector(back === way ? way : normal, back === way ? 0.012 : 0), speed: back.clone().multiplyScalar(rnd(0.6, 4) * power).add(ball(h.slow ? 0.7 : 1.4)), life: rnd(1.2, 3), size: [size * rnd(0.4, 1.2), size * rnd(0.4, 1)], color: shade, opacity: 1, shape: 'scrap', fade: 0.15, drag: h.slow ? 4.5 : 0.8, fall: h.slow ? 4.5 : 9.8, tumble: rnd(8, 30), spin: rnd(-9, 9), lit: true, floor: floor + 0.002, stir: h.slow ? 3 : 0, late });
      }
      for (let i = h.sparks ?? 0; i > 0; i--) emit({ at: off, speed: normal.clone().add(ball(0.9)).multiplyScalar(rnd(2, 11)), life: rnd(0.06, 0.3), size: [0.002, 0.001], color: [18, 9, 2.6], shape: 'spark', stretch: 0.006, drag: 3, fall: 9.8, late });
    },
    // Something explodes at a place, normal = away from the wall or the ground there. power 1 = a grenade: fire of about a metre, then grey smoke that stays for some seconds
    burst(at, normal, power = 1) {
      const life = Math.max(0.012, 0.1 * Math.min(1, this.pace)), big = Math.sqrt(power), from = at.clone().addScaledVector(normal, 0.12), out = k => ball(1).addScaledVector(normal, rnd(0.2, 1)).normalize().multiplyScalar(k);
      fire.age = 0; fire.power = 34 * power; fire.life = life;
      spot.copy(at).addScaledVector(normal, 0.6);
      lamp.position.copy(spot); lamp.color.copy(tint); lamp.userData.fire = fire;
      emit({ at: from, life: 0.07, size: [0.9 * big, 1.5 * big], color: [46, 33, 17], shape: 'dot', fade: 0.6 });
      emit({ at: from, life: 0.09, size: [1.3 * big, 2.4 * big], color: [20, 10.5, 3.6], shape: 'star', fade: 0.8 });
      for (let i = 0; i < 16; i++) emit({ at: from.clone().add(ball(0.12)), speed: out(rnd(2, 7) * big), life: rnd(0.14, 0.38), size: [0.3 * big, rnd(0.7, 1.3) * big], color: [13, 5.4, 1.3], opacity: 0, shape: 'flame', fade: 1.5, drag: 6, spin: rnd(-6, 6) });
      for (let i = 0; i < 34; i++) emit({ at: from, speed: out(rnd(6, 26) * big), life: rnd(0.15, 0.7), size: [0.007, 0.002], color: [20, 9, 2.4], shape: 'spark', stretch: 0.012, fade: 0.6, drag: 2.2, fall: 9.8 });
      for (let i = 0; i < 30; i++) emit({ at: from, speed: out(rnd(3, 12) * big), life: rnd(1, 2.6), size: [rnd(0.008, 0.026), rnd(0.006, 0.02)], color: [0.16, 0.15, 0.14], opacity: 1, shape: 'scrap', fade: 0.15, drag: 0.7, fall: 9.8, tumble: rnd(8, 30), spin: rnd(-9, 9), lit: true, floor: floor + 0.002 });
      for (let i = 0; i < 12; i++) emit({ at: from, speed: out(rnd(3, 9) * big), life: rnd(0.4, 0.9), size: [0.2, rnd(0.8, 1.5) * big], color: [0.3, 0.29, 0.27], opacity: rnd(0.2, 0.4), fade: 1.2, drag: 5, stir: 0.4, spin: rnd(-1, 1), lit: true });
      for (let i = 0; i < 18; i++) emit({ at: from.clone().add(ball(0.25)), speed: out(rnd(0.6, 3.4) * big), life: rnd(1.4, 3.4), size: [0.35 * big, rnd(1.2, 2.2) * big], color: [0.2, 0.195, 0.19], opacity: rnd(0.14, 0.3), rise: 0.12, fade: 1.6, drag: 3.2, fall: -0.12, stir: 0.5, spin: rnd(-0.6, 0.6), lit: true });
    },
    // Before the new effects of this frame. A flash is always seen in at least one picture
    update(dt) {
      particles.update(dt);
      fire.age += dt;
    },
    // After them
    draw() {
      const k = fire.age < fire.life * 1.3 ? (1 - fire.age / (fire.life * 1.3)) ** 1.5 * fire.power : 0;
      if (lamp.userData.fire === fire) lamp.intensity = brightness * k;
      particles.flash(spot, [tint.r * k * 0.5, tint.g * k * 0.5, tint.b * k * 0.5]);
      particles.draw();
    },
    clear() { particles.clear(); fire.age = 1; heat = 0; quiet = 1; wisps = 0; },
    dispose() { particles.dispose(); if (!shared) lamp.removeFromParent(); }
  };
}
