// Two players who look for more games at once have to take the same one, net/room.js
import assert from 'node:assert/strict';
import test from 'node:test';
import { createChoice } from '../../net/room.js';

const later = () => new Promise(done => setImmediate(done));

test('a host takes one place and lets others only there', async () => {
  const one = createChoice('m'), here = {}, there = {};
  assert.deepEqual([await one.grant(here, 'a'), await one.grant(there, 'z'), await one.grant(here, 'z')], [true, false, true]);
  await assert.rejects(one.turn(), { code: 'closed' });
});
test('two who ask each other agree on one of the places', async () => {
  const a = createChoice('a'), b = createChoice('b'), hall = {}, park = {};   // a is the host of the hall, b of the park
  const freeA = await a.turn(), freeB = await b.turn();
  const inPark = b.grant(park, 'a').then(yes => { if (yes) a.take('park'); freeA(); return yes; });
  const inHall = a.grant(hall, 'b').then(yes => { if (yes) b.take('hall'); freeB(); return yes; });
  assert.deepEqual([await inPark, await inHall], [false, true]);
});
test('one question at a time, and none once something was taken', async () => {
  const one = createChoice('m'), free = await one.turn();
  let second = false;
  const next = one.turn().then(end => { second = true; return end; }, () => 'given up');
  await later(); assert.equal(second, false);
  one.take({}); free(); free();
  assert.equal(await next, 'given up');
});
