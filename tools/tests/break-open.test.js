// A weapon that breaks open is a revolver with one chamber whose round comes in the hand
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeapon } from '../../weapon/index.js';

const spec = {
  cylinder: { chambers: 1, pull: [[0.05, 0], [0.5, 1]], fast: 900, free: 1100, friction: 260, drag: 0.9 }, hammer: { fall: 0.005, high: 1, fast: 12, pull: [[1, 0], [5, 1]] },
  crane: { fast: 8 }, rod: { travel: 10, back: 200, hand: 200, quick: 150, fast: 500 }, loader: { part: 'loader', round: i => 'l' + i, way: 330, nose: 104, free: 110, hand: 500, fast: 700, bare: true },
  trigger: { travel: 8, wall: 3, break: 5, reset: 2, single: 3, light: 5, blocked: 2, pull: 130, back: 400, fast: 250 }, barrel: { part: 'barrel', length: 300 }, bullet: { speed: 45000 },
  magazine: { part: 'barrel', round: i => 'r' + i, rounds: 1, pitch: 0, length: 100, hand: 500, fast: 900, cling: 0, rise: 0 }, units: {}, strip: [], moves: []
};
function done(weapon, script) {
  const said = [];
  weapon.on(e => said.push(e.name));
  for (const [wait, what, ...rest] of script) { weapon[what](...rest); weapon.update(wait); }
  return said;
}
const RELOAD = [[0.05, 'catch', true], [0.3, 'swing', 1, 8], [0.1, 'rod', 10, 400], [0.1, 'let'], [0, 'loader', 1], [1, 'feed', 0, 600], [0.05, 'release'], [0.4, 'feed', 120, 600]];
test('one shot, then it opens, the case goes out and a round in', () => {
  const weapon = createWeapon(spec).set({ rounds: 1 });
  assert.ok(weapon.ready);
  const said = done(weapon, [[0.2, 'pull', 8, 200], [0.2, 'free'], [0.2, 'pull', 8, 200], [0.2, 'free']]);
  assert.equal(said.filter(n => n === 'fire').length, 1); assert.ok(said.includes('dry-fire') && !weapon.ready);
  const after = done(weapon, [...RELOAD, [0, 'toss'], [0.05, 'catch', false], [0.4, 'swing', 0, 8]]);
  assert.ok(after.includes('rounds-out') && after.includes('rounds-in') && after.includes('cylinder-shut') && weapon.ready);
  assert.ok(!after.includes('magazine-out'), 'an empty hand drops nothing');
});
test('a round that is still in the hand falls', () => {
  const weapon = createWeapon(spec).set({ rounds: 0, empty: true });
  assert.ok(done(weapon, [[0, 'loader', 1], [0, 'toss']]).includes('magazine-out'));
});
