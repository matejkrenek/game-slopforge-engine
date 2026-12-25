// What stays after a shot: how the aim climbs in a burst, comes back and is pulled down, and how far bullets go aside
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAfterkick, helpOf, holdOf } from '../../3d/afterkick.js';

const RIFLE = { spread: 0.0007, loose: 0.015, bloom: 0.02, climb: { up: 0.01, side: -0.001, sway: 0.004, keeps: 0.4, by: 7, back: 0.5, rest: 0.14, time: 0.2 } };
const made = (shooting = RIFLE) => ({ climb: createAfterkick(() => shooting, { random: () => 0.5 }), person: { pitch: 0, yaw: 0, aim: 1 } });
const wait = ({ climb, person }, s, fps = 240, each) => { for (let i = 0; i < Math.round(s * fps); i++) { each?.(1 / fps); climb.step(1 / fps, person); } };

test('one shot moves the aim and a share of it comes back', () => {
  const it = made(); it.climb.kick(); wait(it, 0.13);
  assert.ok(it.person.pitch > 0.0095);
  wait(it, 3); assert.ok(Math.abs(it.person.pitch - 0.005) < 1e-4);
});
test('a burst climbs, later less than at its beginning, and goes to both sides the same way every time', () => {
  const run = () => { const it = made(), ups = [], sides = []; for (let i = 0; i < 24; i++) { it.climb.kick(); wait(it, 0.1); ups.push(it.person.pitch); sides.push(it.person.yaw); } return { ups, sides }; };
  const { ups, sides } = run();
  assert.ok(ups.every((u, i) => !i || u > ups[i - 1]) && ups[5] > 3 * (ups[23] - ups[17]) / 2);
  const steps = sides.map((s, i) => s - (sides[i - 1] ?? 0)); assert.ok(Math.max(...steps) > 0 && Math.min(...steps) < 0);
  assert.deepEqual(run(), { ups, sides });
});
test('who pulled it down is not taken below the target', () => {
  const it = made(); for (let i = 0; i < 8; i++) { it.climb.kick(); wait(it, 0.1); }
  it.person.pitch = 0; wait(it, 2); assert.ok(it.person.pitch > -1e-3 && it.person.pitch < 1e-3, it.person.pitch);
});
test('somebody put elsewhere or led by another game is left alone', () => {
  const it = made(); it.climb.kick(); wait(it, 0.1); it.person.yaw = 2; it.person.pitch = -0.6; wait(it, 1);
  assert.ok(Math.abs(it.person.yaw - 2) < 1e-3 && Math.abs(it.person.pitch + 0.6) < 6e-3);
  const led = made(); led.person.led = {}; led.climb.kick(); wait(led, 1); assert.equal(led.person.pitch, 0);
});
test('the same at any frame rate', () => {
  const at = fps => { const it = made(); for (let i = 0; i < 10; i++) { it.climb.kick(); wait(it, 0.1, fps); } wait(it, 1, fps); return it.person.pitch; };
  assert.ok(Math.abs(at(30) / at(240) - 1) < 0.08, at(30) + ' ' + at(240));
});
test('bullets spread at the hip, more on the run and in a burst, less when low, and tricks cost nothing', () => {
  const { climb } = made(), at = b => climb.spread({ aim: 0, speed: 0, ...b }), stands = at({});
  assert.equal(at({ aim: 1 }), 0.0007);
  assert.ok(at({ speed: 5 }) > stands * 1.4 && at({ crouch: 1 }) < stands * 0.8 && at({ lying: {} }) < at({ crouch: 1 }));
  assert.equal(at({ speed: 7, sliding: true }), stands); assert.equal(at({ speed: 5, airborne: true }), stands);
  for (let i = 0; i < 10; i++) climb.kick();
  assert.ok(at({}) > stands * 1.8 && at({ aim: 1 }) < 0.004);
  assert.ok(holdOf({ aim: 1 }, false).kick > holdOf({ aim: 1 }).kick && holdOf({ lying: {} }).kick < holdOf({ crouch: 1 }).kick);
});
test('a weapon without `climb` stays as it was', () => { const it = made({ spread: 0.001 }); it.climb.kick(); wait(it, 1); assert.equal(it.person.pitch, 0); assert.equal(it.climb.spread(it.person), 0.001); });
test('things on a weapon are multiplied, one for the hip leaves the sights alone', () => {
  const help = helpOf([{ rise: 0.8, spread: 0.5 }, null, { rise: 0.5, hip: 0.4 }]);
  assert.deepEqual(help, { rise: 0.4, side: 1, shove: 1, spread: 0.5, hip: 0.4 });
  const { climb } = made(), at = (aim, h) => climb.spread({ aim, speed: 0 }, true, h);
  assert.equal(at(1, { hip: 0.4 }), at(1)); assert.ok(at(0, { hip: 0.4 }) < at(0) * 0.5); assert.ok(Math.abs(at(0, { spread: 0.5 }) - at(0) / 2) < 1e-9);
  const up = h => { const it = made(); it.climb.kick(1, h); wait(it, 0.13); return it.person.pitch; };
  assert.ok(Math.abs(up({ rise: 0.5 }) / up() - 0.5) < 0.01);
});
