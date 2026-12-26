// A charging handle of its own goes back only with a hand
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPistol, valuesOf } from '../../weapon/index.js';

const spec = {
  units: { slide: ['carrier'] }, strip: ['slide'],
  slide: { mass: 0.45, travel: 90, friction: 3, spring: [16, 0.1], kick: 5000, front: 3000, hand: 1300, bounce: 0.05, battery: 1, disconnect: 2, unlock: 6, cock: 44, eject: 60, pickup: 73, stop: 80 },
  feed: { drag: 9, end: 40, tight: 5, height: [[0, 0]], nose: [[0, 0]] },
  trigger: { travel: 8, wall: 3, break: 5, reset: 3, dead: 0, pull: 120, back: 400, fast: 250 }, striker: { stroke: 10, preset: 1, fall: 0.005, cam: [[12, 0], [44, 10.6]] },
  barrel: { part: 'barrel', length: 368 }, bullet: { speed: 880000 }, magazine: { part: 'magazine', round: i => 'r' + i, rounds: 30, pitch: 5, length: 150, hand: 900, fast: 1400, cling: 3, rise: 0.012 },
  takedown: { from: 200, best: 200, relock: 4, rail: 60 }, moves: []
};
const most = (weapon, time) => { let slide = 0, handle = 0; for (let t = 0; t < time; t += 0.001) { weapon.update(0.001); const v = valuesOf(spec, weapon.state); slide = Math.max(slide, v.slide); handle = Math.max(handle, v.handle); } return { slide, handle }; };

test('a shot leaves it where it is', () => {
  const weapon = createPistol(spec).set({ rounds: 5, chamber: true });
  weapon.pull(8, 300);
  const { slide, handle } = most(weapon, 0.2);
  assert.ok(slide > 80); assert.equal(handle, 0);
});
test('a hand draws it back and it goes home with the carrier', () => {
  const weapon = createPistol(spec).set({ rounds: 5 });
  weapon.grab(); weapon.drag(90);
  const { slide, handle } = most(weapon, 0.12);
  assert.equal(slide, 90); assert.equal(handle, 90);
  weapon.let(); weapon.update(0.2);
  assert.equal(valuesOf(spec, weapon.state).handle, 0); assert.ok(weapon.state.chamber);
});
test('it does not stay back when the carrier is held open', () => {
  const weapon = createPistol(spec).set({ rounds: 0 });
  weapon.grab(); weapon.drag(90); weapon.update(0.12); weapon.let(); weapon.update(0.2);
  assert.ok(weapon.state.stop.held && weapon.state.slide.x === 80); assert.equal(valuesOf(spec, weapon.state).handle, 0);
});

const notched = { ...spec, slide: { ...spec.slide, notch: true } };
test('a notch: the last round leaves the carrier closed', () => {
  const weapon = createPistol(notched).set({ rounds: 0, chamber: true });
  weapon.pull(8, 300); weapon.update(0.3);
  assert.equal(weapon.state.shots, 1); assert.equal(weapon.state.slide.x, 0); assert.ok(!weapon.state.stop.held && !weapon.state.stop.up);
});
test('a hand turns the handle up into the notch and knocks it out of it', () => {
  const weapon = createPistol(notched).set({ rounds: 5 }), of = () => valuesOf(notched, weapon.state);
  weapon.grab(); weapon.drag(90); weapon.update(0.12); weapon.thumb(1); weapon.let(); weapon.update(0.1); weapon.thumb(0); weapon.update(0.1);
  assert.ok(weapon.state.stop.held); assert.equal(of().handle, 80); assert.equal(of().stop, 1); assert.ok(!weapon.state.chamber && !weapon.charged);
  weapon.thumb(-1); weapon.update(0.008); weapon.thumb(0);
  assert.ok(of().handle > 0 && of().handle < 80, 'it goes home with the carrier');
  weapon.update(0.2);
  assert.equal(of().handle, 0); assert.equal(of().stop, 0); assert.ok(weapon.ready);
});
