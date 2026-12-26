// Rooms nobody sees into, 3d/rooms.js: nothing that a ray from the eyes reaches may be left out
import assert from 'node:assert/strict';
import test from 'node:test';
import { OUTSIDE, createRooms } from '../../3d/rooms.js';

// Three rooms in a row and one behind the last one, a window in the first
const RECTS = [[0, 0, 4, 4], [4, 0, 8, 4], [8, 0, 12, 4], [8, 4, 12, 8]];
const HOLES = [{ turn: true, z: 4, from: 1, to: 2, low: 0, high: 1 }, { turn: true, z: 8, from: 2.5, to: 3.5, low: 1, high: 2 }, { turn: false, z: 4, from: 9, to: 10, low: 2, high: 3 }, { turn: true, z: 0, from: 1, to: 3, low: OUTSIDE, high: 0 }];

// Rooms a ray goes through, OUTSIDE when it leaves by the window
function walk(x, z, dx, dz) {
  const met = new Set();
  let room = RECTS.findIndex(([a, b, c, d]) => x > a && x < c && z > b && z < d);
  while (room >= 0) {
    met.add(room);
    const [a, b, c, d] = RECTS[room], u = dx > 0 ? (c - x) / dx : (a - x) / dx, v = dz > 0 ? (d - z) / dz : (b - z) / dz, turn = u < v, t = Math.min(u, v), wall = turn ? dx > 0 ? c : a : dz > 0 ? d : b;
    x += dx * t; z += dz * t;
    const hole = HOLES.find(o => o.turn === turn && o.z === wall && (o.low === room || o.high === room) && (turn ? z : x) > o.from && (turn ? z : x) < o.to);
    if (!hole) break;
    room = hole.low === room ? hole.high : hole.low;
    if (room < 0) met.add(room);
  }
  return met;
}

test('what a look reaches is never left out, and something is', () => {
  const rooms = createRooms(RECTS, HOLES, { thick: 0 }), at = t => [Math.cos(t), Math.sin(t)];
  let seed = 7, less = 0;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let n = 0; n < 400; n++) {
    const [a, b, c, d] = RECTS[n % 4], x = a + 0.2 + (c - a - 0.4) * rnd(), z = b + 0.2 + (d - b - 0.4) * rnd(), middle = rnd() * 6.283, half = 0.3 + rnd() * 0.6;
    rooms.look(x, z, [at(middle - half), at(middle + half)]);
    for (let k = -50; k <= 50; k++) for (const room of walk(x, z, ...at(middle + half * 0.98 * k / 50))) assert.ok(room < 0 ? rooms.outside : rooms.room(room), `room ${room} from ${x}, ${z}`);
    if (RECTS.some((_, i) => !rooms.room(i))) less++;
  }
  assert.ok(less > 200);
});

test('somebody behind a wall is not seen, in a door is', () => {
  const rooms = createRooms(RECTS, HOLES, { thick: 0 });
  rooms.look(1, 1.5);
  assert.equal(rooms.sees(6, 1.5, 0.3), true);
  assert.equal(rooms.sees(10, 6, 0.3), false);
  assert.equal(rooms.sees(2, 3, 0.3), true);
  rooms.look(-5, -5);
  assert.equal(rooms.all, true);
  assert.equal(rooms.sees(10, 6, 0.3), true);
});

test('which room holds a thing', () => {
  const rooms = createRooms(RECTS, HOLES), box = (a, b, c, d) => ({ min: { x: a, z: b }, max: { x: c, z: d } });
  assert.equal(rooms.of(box(8.5, 5, 9, 6)), 3);
  assert.equal(rooms.of(box(3.5, 1, 4.5, 2)), OUTSIDE);
});

test('a city is left out where no window shows it', () => {
  const rooms = createRooms(RECTS, HOLES, { thick: 0 }), scene = { userData: {} }, left = [];
  const block = (x, z) => ({ name: `${x} ${z}`, geometry: { attributes: { position: { count: 4, getX: i => x + (i & 1), getY: () => 0, getZ: i => z + (i >> 1) } } }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, updateWorldMatrix() {} });
  for (const o of [block(-40, 2), block(-10, 60), block(40, 2)]) rooms.add(o, OUTSIDE);
  rooms.keep(scene);
  // At 2, 2, it looks along -x
  scene.userData.unseen({ matrixWorld: { elements: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 2, 1.6, 2, 1] }, projectionMatrix: { elements: [0.8, 0, 0, 0, 0, 1.3] } }, o => left.push(o.name));
  assert.deepEqual(left, ['-10 60', '40 2']);
});
