// Leaves out what stands in rooms nobody sees into. A building is made of rooms and openings between them: from where the camera is, the look goes through one opening after another and gets narrower,
// and a room it never comes to is not drawn, nor what is outside when no window is in view.
//   const rooms = createRooms([[x0, z0, x1, z1], ...], [{ turn, z, from, to, low, high }, ...], { thick: 0.24 });
//   rooms.keep(scene); rooms.add(mesh, rooms.of(box)); rooms.add(city, OUTSIDE); rooms.sees(x, z, 0.8)
// rects as seen from above, they touch each other. An opening lies in the wall between the rooms `low` and `high` (numbers of rects, OUTSIDE = -1): along x at `z`, `low` has the smaller z, with turn: true along z at the x `z`, `low` has the smaller x.
// How high an opening is does not count. A camera that is in none of the rooms, such as one of a film, sees everything. Shadows are drawn of everything, see `unseen` in picture.js
// Only arithmetic apart from keep(), runs in Node
export const OUTSIDE = -1;
const { abs, hypot, min, max, cos, sin, tan, asin, atan, atan2 } = Math, DEEP = 24, TOUCH = 0.1, WIDER = 0.03;   // openings one behind another, m around a wall where the camera is in both rooms, rad added to what is outside

// Directions are [x, z], a view is [first, last] and narrower than half a circle, null = to all sides
const cross = (a, b) => a[0] * b[1] - a[1] * b[0], within = (d, [a, b]) => cross(a, d) >= 0 && cross(d, b) >= 0;
function both(view, other) {
  if (!view) return other;
  const from = within(other[0], view) ? other[0] : within(view[0], other) ? view[0] : null, to = within(other[1], view) ? other[1] : within(view[1], other) ? view[1] : null;
  return from && to && cross(from, to) > 0 ? [from, to] : null;
}

export function createRooms(rects, openings, { thick = 0.2 } = {}) {
  const ways = rects.map(() => []), kept = [], seen = rects.map(() => []), out = [];   // views into every room, and out of the building
  for (const o of openings) for (const [from, to, side] of [[o.low, o.high, -1], [o.high, o.low, 1]]) if (from >= 0) ways[from].push({ ...o, into: to, side });
  let all = true, x = 0, z = 0;
  function go(room, view, deep) {
    seen[room].push(view);
    if (deep > DEEP) { all = true; return; }
    for (const { turn, z: wall, from, to, into, side } of ways[room]) {
      const away = (turn ? x : z) - wall;
      if (away * side <= 0) continue;   // only out of the room, never back
      const a = turn ? [wall - x, from - z] : [from - x, wall - z], b = turn ? [wall - x, to - z] : [to - x, wall - z], next = both(view, cross(a, b) > 0 ? [a, b] : [b, a]);
      if (next) if (into < 0) out.push(next); else go(into, next, deep + 1);
    }
  }
  // Whether what has this outline may be seen through an opening that leads out
  function shown(line) {
    if (!line || !out.length) return out.length > 0;
    // The first and the last corner of it from here, seen from the middle one. Around the camera or wider than a third of a circle: always
    let mx = 0, mz = 0;
    for (const [px, pz] of line) { mx += px; mz += pz; }
    mx = mx / line.length - x; mz = mz / line.length - z;
    let from = 0, to = 0;
    for (const [px, pz] of line) { const a = atan2(mx * (pz - z) - mz * (px - x), mx * (px - x) + mz * (pz - z)); if (a < from) from = a; if (a > to) to = a; }
    from -= WIDER; to += WIDER;
    if (from < -1 || to > 1) return true;
    const turn = a => [mx * cos(a) - mz * sin(a), mz * cos(a) + mx * sin(a)], span = [turn(from), turn(to)];
    return out.some(view => both(view, span));
  }
  const rooms = {
    others: null,   // others(leave, x, z): more to leave out, asked for every picture. x, z = where its camera is
    get all() { return all; },   // true = nothing is left out now
    // The room in which all of { min, max } lies, OUTSIDE when it is in none or reaches into a wall further than its surface
    of: ({ min: a, max: b }) => rects.findIndex(([x0, z0, x1, z1]) => a.x >= x0 && b.x <= x1 && a.z >= z0 && b.z <= z1),
    // Eyes at x, z. view = what they see from there, [first, last] from viewOf(), null = to all sides
    look(px, pz, view = null) {
      x = px; z = pz; out.length = 0;
      for (const list of seen) list.length = 0;
      const near = thick / 2 + TOUCH, start = [];
      rects.forEach(([x0, z0, x1, z1], i) => { if (x > x0 - near && x < x1 + near && z > z0 - near && z < z1 + near) start.push(i); });
      all = !start.length;
      for (const i of start) go(i, view, 0);
      // Right in a window or a gate
      for (const o of openings) if ((o.low < 0 || o.high < 0) && abs((o.turn ? x : z) - o.z) < near) { const u = o.turn ? z : x; if (u > o.from - near && u < o.to + near) out.push(view); }
    },
    get outside() { return all || out.length > 0; },
    room: i => all || seen[i].length > 0,
    // Whether something round at x, z may be in view, r = its radius. What is in no room counts as seen
    sees(px, pz, r = 0) {
      if (all) return true;
      const dx = px - x, dz = pz - z, far = hypot(dx, dz);
      if (far <= r * 1.5) return true;
      const a = asin(r / far), [c, s] = [cos(a), sin(a)], span = [[dx * c + dz * s, dz * c - dx * s], [dx * c - dz * s, dz * c + dx * s]];
      let inside = false;
      for (let i = 0; i < rects.length; i++) {
        const [x0, z0, x1, z1] = rects[i];
        if (px < x0 - r || px > x1 + r || pz < z0 - r || pz > z1 + r) continue;
        if (px > x0 && px < x1 && pz > z0 && pz < z1) inside = true;
        for (const view of seen[i]) if (!view || both(view, span)) return true;
      }
      return !inside;
    },
    // One that is outside is left out also when it is beside what the windows show
    add(object, room) { kept.push([object, room, room < 0 ? outline(object) : null]); },
    keep(scene) {
      scene.userData.unseen = (camera, leave) => {
        const e = camera.matrixWorld.elements;
        rooms.look(e[12], e[14], viewOf(camera));
        if (all) return;
        for (const [object, room, line] of kept) if (room < 0 ? !shown(line) : !seen[room].length) leave(object);
        rooms.others?.(leave, x, z);
      };
    }
  };
  return rooms;
}

// Corners of a mesh as seen from above, the furthest one to each of 24 sides. null = it has more places
function outline(object) {
  if (object.isInstancedMesh || object.geometry.isInstancedBufferGeometry) return null;
  object.updateWorldMatrix(true, false);
  const { position } = object.geometry.attributes, e = object.matrixWorld.elements, best = Array.from({ length: 24 }, () => [0, 0, -Infinity]), ways = best.map((_, i) => [cos(i * Math.PI / 12), sin(i * Math.PI / 12)]);
  for (let i = 0; i < position.count; i++) {
    const a = position.getX(i), b = position.getY(i), c = position.getZ(i), px = e[0] * a + e[4] * b + e[8] * c + e[12], pz = e[2] * a + e[6] * b + e[10] * c + e[14];
    for (let k = 0; k < 24; k++) { const far = px * ways[k][0] + pz * ways[k][1]; if (far > best[k][2]) best[k] = [px, pz, far]; }
  }
  return best;
}

// What a camera sees from above, a bit more than that. null = it looks too far up or down
export function viewOf(camera) {
  const e = camera.matrixWorld.elements, flat = hypot(e[8], e[10]), high = tan(atan(1 / camera.projectionMatrix.elements[5]) + 0.03), wide = max(high, 1 / camera.projectionMatrix.elements[0]) * 1.06 + 0.03, roll = abs(e[1]);
  const deep = flat - high * abs(e[9]);
  if (deep < 0.25 || roll > 0.35) return null;
  const k = min(8, (wide * (1 + roll) + high * roll) / deep), x = -e[8] / flat, z = -e[10] / flat;   // of the way it looks, to one side
  return [[x + z * k, z - x * k], [x - z * k, z + x * k]];
}
