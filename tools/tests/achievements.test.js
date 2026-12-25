// Achievements: what counts, that they are paid once and that nothing of the player is lost
import assert from 'node:assert/strict';
import test from 'node:test';
import { createAchievements } from '../../lib/achievements.js';

const LIST = [
  { id: 'kick', on: 'kill', when: k => k.kick, pays: 50 },
  { id: 'three', on: 'kill', goal: 3, pays: 20 },
  { id: 'arms', on: 'kill', goal: 3, each: k => k.arms },
  { id: 'wave', on: 'wave', goal: 5, best: w => w.n }
];
const saves = (data = {}) => ({ data, works: true, read() { return structuredClone(this.data); }, write(d) { if (this.works) this.data = structuredClone(d); return this.works; } });
const ids = list => list.map(i => i.id), now = (all, id) => all.list.find(i => i.id === id).now;

test('a goal that became smaller counts only what still counts, and is finished by the next event', () => {
  let left = ['a', 'b', 'c'];
  const all = createAchievements([{ id: 'arms', on: 'kill', get goal() { return left.length; }, each: k => k.arms, still: id => left.includes(id) }], { save: saves() });
  all.tell('kill', { arms: 'a' }); all.tell('kill', { arms: 'c' });
  left = ['a', 'b']; assert.equal(now(all, 'arms'), 1); assert.deepEqual(ids(all.tell('kill', { arms: 'c' })), []);
  left = ['a']; assert.deepEqual(ids(all.tell('kill', { arms: 'a' })), ['arms']);
});
test('events move only what listens to them', () => {
  const told = [], all = createAchievements(LIST, { save: saves(), onDone: i => told.push(i.id) });
  assert.deepEqual(ids(all.tell('kill', { arms: 'a' })), []);
  assert.deepEqual(ids(all.tell('kill', { arms: 'a', kick: true })), ['kick']);
  assert.deepEqual([now(all, 'three'), now(all, 'arms'), now(all, 'wave')], [2, 1, 0]);
  assert.deepEqual(ids(all.tell('kill', { arms: ['b', 'c', 'a'], kick: true })), ['three', 'arms']);
  assert.deepEqual(all.tell('nothing'), []);
  all.tell('wave', { n: 4 }); all.tell('wave', { n: 2 }); assert.equal(now(all, 'wave'), 4);
  assert.deepEqual(ids(all.tell('wave', { n: 9 })), ['wave']); assert.equal(now(all, 'wave'), 5);
  assert.deepEqual(told, ['kick', 'three', 'arms', 'wave']); assert.deepEqual(all.finished, told);
});
test('each is paid once, in two windows too', () => {
  const save = saves(), a = createAchievements(LIST, { save }), b = createAchievements(LIST, { save });
  assert.equal(a.claim('kick'), 0);
  a.tell('kill', { kick: true });
  assert.deepEqual(a.waiting, ['kick']);
  assert.equal(b.claim('kick'), 50); assert.equal(a.claim('kick'), 0); assert.equal(b.claim('none'), 0);
  assert.deepEqual(createAchievements(LIST, { save }).waiting, []);
});
test('what is finished stays, and what another version knows is kept', () => {
  const save = saves({ done: { kick: 1, later: 2 }, count: { three: 2, wave: 'a lot' }, seen: { arms: 5 }, claimed: null }), all = createAchievements(LIST.map(i => ({ ...i, goal: 100 })), { save });
  assert.ok(all.list[0].done); assert.equal(now(all, 'three'), 2); assert.equal(now(all, 'wave'), 0); assert.equal(now(all, 'arms'), 0);
  all.tell('kill', {}); assert.equal(save.data.done.later, 2);
});
test('without a storage it lasts until the page is closed', () => {
  const save = saves(), all = createAchievements(LIST, { save });
  save.works = false;
  all.tell('kill', { kick: true }); all.tell('kill', {});
  assert.equal(now(all, 'three'), 2); assert.equal(all.claim('kick'), 50); assert.equal(all.claim('kick'), 0);
});
test('tools finish and forget', () => {
  const all = createAchievements(LIST, { save: saves() });
  let heard = 0; all.on(() => heard++);
  all.finish(['kick', 'none']); assert.deepEqual(all.waiting, ['kick']);
  all.forget(); assert.deepEqual(all.finished, []); assert.equal(heard, 2);
  assert.throws(() => createAchievements([LIST[0], LIST[0]], { save: saves() }));
});
test('what it pays may change until it is paid', () => {
  const item = { id: 'a', on: 'kill', pays: 10 }, all = createAchievements([item], { save: saves() });
  all.tell('kill'); item.pays = 30;
  assert.equal(all.list[0].pays, 30); assert.equal(all.claim('a'), 30);
});
