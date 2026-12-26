// A machine gun fed by a belt: a feed cover, a belt that has to be laid under it, a charging handle that goes home while the bolt stays at the sear
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPistol, openness, poseOf, valuesOf } from '../../weapon/index.js';

const place = kind => i => `mag_${kind}_${i}`;
const spec = {
  units: { slide: ['bolt'] }, strip: ['slide'],
  slide: { mass: 0.9, travel: 88, sear: 80, friction: 4, spring: [34, 0.65], kick: 4200, front: 2900, hand: 1000, bounce: 0.1, battery: 1, disconnect: 2, unlock: 4, cock: 40, eject: 71, pickup: 66, stop: 200 },
  feed: { drag: 9, end: 34, tight: 5, height: [[0, 0], [66, 25]], nose: [[0, 0]] },
  trigger: { travel: 8, wall: 3.5, break: 6, reset: 3.2, dead: 0, pull: 110, back: 380, fast: 240 }, striker: { stroke: 0, preset: 0, fall: 0 },
  barrel: { part: 'barrel', length: 377 }, bullet: { speed: 900000 }, lid: { part: 'cover' },
  magazine: { part: 'magazine', round: place('round'), curved: true, shown: 14, belt: { loose: place('loose'), arch: [-30, 40, 0] }, rounds: 100, pitch: 11.6, length: 70, hand: 700, fast: 1100, cling: 3, rise: 0.03 },
  takedown: { from: 200, best: 200, relock: 4, rail: 60 }, moves: []
};
const ready = set => { const weapon = createPistol(spec).set({ chamber: true, auto: true, ...set }), said = []; weapon.on(e => said.push(e.name)); return { weapon, state: weapon.state, count: name => said.filter(n => n === name).length }; };

test('it shoots a belt to its end', () => {
  const { weapon, state, count } = ready({ rounds: 20 });
  weapon.pull(8, 300); weapon.update(3);
  assert.equal(count('fire'), 20); assert.equal(state.slide.x, 0); assert.ok(!weapon.charged);
});
test('nothing is fed while the cover is up or the belt is not in it', () => {
  for (const spoil of [w => w.lid(1), w => { w.lid(1); w.update(0.5); w.belt(0); w.update(0.6); w.lid(0); }]) {
    const { weapon, state, count } = ready();
    spoil(weapon); weapon.update(0.6);
    assert.ok(!weapon.ready);
    weapon.pull(8, 300); weapon.update(0.5);
    assert.equal(count('fire'), 0); assert.equal(count('dry-fire'), 1); assert.equal(state.magazine.mag.count, 100);
  }
});
test('a new box: cover up, box in, belt laid, cover down', () => {
  const { weapon, state, count } = ready({ rounds: 0 });
  assert.equal(weapon.belt(1), false);   // not through a cover that is shut
  weapon.lid(1, 4); weapon.update(0.3);
  weapon.catch(true); weapon.update(0.4); weapon.catch(false);
  assert.equal(state.magazine, null);
  weapon.insert(weapon.magazine(100)); weapon.push(); weapon.update(0.3);
  assert.ok(state.magazine.seated); assert.equal(state.magazine.laid, 0);
  weapon.belt(1, 2); weapon.update(0.6); weapon.lid(0, 6); weapon.update(0.3);
  assert.deepEqual(['lid-open', 'magazine-seat', 'belt-laid', 'lid-shut'].map(count), [1, 1, 1, 1]);
  assert.ok(weapon.ready);
});
test('only some rounds are in the model, and the belt goes on by one place', () => {
  const { weapon, state } = ready({ rounds: 40 }), rounds = () => Object.entries(poseOf(spec, state)).filter(([n]) => n.startsWith('mag_round'));
  assert.equal(rounds().length, 14); assert.ok(rounds().every(([, p]) => p.visible));
  state.magazine.mag.state.rounds.length = 5;
  assert.equal(rounds().filter(([, p]) => p.visible).length, 5);
  state.magazine.mag.state.rise = 1;
  assert.deepEqual([rounds()[0][1].to, rounds()[0][1].way, rounds()[13][1].to], ['mag_round_2', 1, '']);
  state.magazine.laid = 0;
  assert.deepEqual([rounds()[0][1].to, rounds()[0][1].way], ['mag_loose_1', 1]);
  assert.equal(openness(spec, state), 1); weapon.lid(1); weapon.update(0.1); assert.equal(openness(spec, state), 2);
});
test('the charging handle goes home alone, the bolt stays at the sear', () => {
  const { weapon, state } = ready({ chamber: false }), handle = () => valuesOf(spec, state).handle;
  weapon.grab(); weapon.drag(88); weapon.update(0.15);
  assert.equal(handle(), 88);
  weapon.drag(0, 700); weapon.update(0.2);
  assert.equal(handle(), 0); assert.equal(state.slide.x, 80);
  weapon.let(); assert.ok(weapon.charged);
  weapon.pull(8, 300); let most = 0; for (let t = 0; t < 0.3; t += 0.001) { weapon.update(0.001); most = Math.max(most, handle()); }
  assert.equal(most, 0);
});
