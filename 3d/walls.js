// A wall beside, in front of or behind somebody: whether there is one that way, high enough for feet or hands on it. Shared by all moves that need a wall. Only numbers, no three.js, runs in Node.
//   const wall = wallAt(walls, { x, y, z, dx, dz, reach, low, tall });   null = none
// walls = boxes { min, max }, x, y, z = the feet, (dx, dz) = the way to look, a unit vector, reach = m to look that way from the middle of the body, low, tall = m over the feet between which there has to be wall without a hole
// wall = { box, nx, nz: the way out of the wall, a unit vector, d: m from the middle of the body straight to it, top: height in the world of its upper edge, from, to: m from the body along the wall to both of its ends, to = the way (tx, tz), from = the other one, less than 0, tx, tz }
// Several boxes that stand on each other or side by side in one plane are one wall
const { abs, min, max } = Math, PLANE = 0.06, TINY = 1e-6;   // m two boxes may differ and still be one wall

export function wallAt(walls, { x, y, z, dx, dz, reach = 0.6, low = 0.2, tall = 1.5 }) {
  let found = null;
  for (const h of [y + low, y + (low + tall) / 2, y + tall]) {
    const hit = ahead(walls, x, h, z, dx, dz, reach);
    if (!hit || found && (hit.nx !== found.nx || hit.nz !== found.nz || abs(hit.d - found.d) > PLANE)) return null;
    if (!found || hit.d < found.d) found = hit;
  }
  const { nx, nz, d } = found, tx = 0 - nz, tz = nx, h = y + tall, px = x - nx * d, pz = z - nz * d;
  // Along the wall and up from box to box, as long as the next one goes on where the last one ends
  const plane = walls.filter(b => abs((nx > 0 ? b.max.x : nx < 0 ? b.min.x : nz > 0 ? b.max.z : b.min.z) - (nx ? px : pz)) < PLANE), ends = b => tx > 0 ? [b.min.x - x, b.max.x - x] : tx < 0 ? [x - b.max.x, x - b.min.x] : tz > 0 ? [b.min.z - z, b.max.z - z] : [z - b.max.z, z - b.min.z];
  let from = -Infinity, to = Infinity, top = h;
  for (const at of [y + low, h]) {
    let left = 0, right = 0;
    for (let more = true; more;) {
      more = false;
      for (const b of plane) { const [a, c] = ends(b); if (b.min.y <= at && b.max.y >= at && a < right + PLANE && c > left - PLANE && (a < left - TINY || c > right + TINY)) { left = min(left, a); right = max(right, c); more = true; } }
    }
    from = max(from, left); to = min(to, right);
  }
  for (let more = true; more;) { more = false; for (const b of plane) { const [a, c] = ends(b); if (a < TINY && c > -TINY && b.min.y < top + PLANE && b.max.y > top + TINY) { top = b.max.y; more = true; } } }
  return { box: found.box, nx, nz, d, top, from, to, tx, tz };
}
// The first box in the way at one height
function ahead(walls, x, y, z, dx, dz, reach) {
  let least = reach, hit = null;
  for (const box of walls) {
    const { min: a, max: b } = box;
    if (y < a.y || y > b.y || x > a.x && x < b.x && z > a.z && z < b.z) continue;
    let enter = -Infinity, leave = Infinity, side = 0;
    if (abs(dx) > TINY) { const s = ((dx > 0 ? a.x : b.x) - x) / dx, e = ((dx > 0 ? b.x : a.x) - x) / dx; enter = s; leave = e; } else if (x < a.x || x > b.x) continue;
    if (abs(dz) > TINY) { const s = ((dz > 0 ? a.z : b.z) - z) / dz, e = ((dz > 0 ? b.z : a.z) - z) / dz; if (s > enter) { enter = s; side = 1; } leave = min(leave, e); } else if (z < a.z || z > b.z) continue;
    if (enter > leave || enter < 0 || enter > least) continue;
    least = enter;
    hit = side ? { box, nx: 0, nz: dz > 0 ? -1 : 1, d: enter * abs(dz) } : { box, nx: dx > 0 ? -1 : 1, nz: 0, d: enter * abs(dx) };
  }
  return hit;
}
