// Spatial grid of circles { x, y, r }: who is near, who touches whom, what a ray hits.
// Every step: grid.clear(); for (const o of pool) grid.add(o); then ask. A point has r = 0 or none.
const TABLE = 1 << 14;
export function createGrid(cell = 64) {
  const heads = new Int32Array(TABLE).fill(-1), used = [];
  let next = new Int32Array(1024), items = [], stamp = 0;
  const slot = (cx, cy) => (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & TABLE - 1;
  const marks = new WeakMap();   // object: the last question it answered, so one spread over more cells is reported once
  function visit(x0, y0, x1, y1, fn) {
    const mine = ++stamp;
    for (let cy = Math.floor(y0 / cell); cy <= Math.floor(y1 / cell); cy++) for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++)
      for (let i = heads[slot(cx, cy)]; i >= 0; i = next[i]) { const o = items[i]; if (marks.get(o) !== mine) { marks.set(o, mine); if (!o.dead && fn(o) === false) return; } }
  }
  const grid = {
    clear() { for (const s of used) heads[s] = -1; used.length = items.length = 0; },
    add(o) {
      const r = o.r ?? 0;
      for (let cy = Math.floor((o.y - r) / cell); cy <= Math.floor((o.y + r) / cell); cy++) for (let cx = Math.floor((o.x - r) / cell); cx <= Math.floor((o.x + r) / cell); cx++) {
        const s = slot(cx, cy), i = items.push(o) - 1;
        if (i >= next.length) { const more = new Int32Array(next.length * 2); more.set(next); next = more; }
        if (heads[s] < 0) used.push(s);
        next[i] = heads[s];
        heads[s] = i;
      }
    },
    // Calls fn(object, squared distance of centres) for everything touching the circle. fn returning false ends the search
    near(x, y, r, fn) {
      visit(x - r, y - r, x + r, y + r, o => { const dx = o.x - x, dy = o.y - y, reach = r + (o.r ?? 0), d = dx * dx + dy * dy; if (d <= reach * reach) return fn(o, d); });
    },
    // The nearest object by its centre, ok = filter
    nearest(x, y, r, ok = () => true) { let best = null, far = Infinity; grid.near(x, y, r, (o, d) => { if (d < far && ok(o)) { best = o; far = d; } }); return best; },
    // Every touching pair of `list` with the grid: fn(a, b). With the same objects on both sides each pair comes once if they have ids
    pairs(list, fn) { for (const a of list) if (!a.dead) grid.near(a.x, a.y, a.r ?? 0, b => { if (b !== a && !a.dead) fn(a, b); }); },
    // The first object on the way from one point to another. r = thickness: a laser, or a fast shot that would otherwise jump over its target
    // returns { o, x, y, t } where it hits (t = 0 to 1 of the way) or null
    ray(x0, y0, x1, y1, r = 0, ok = () => true) {
      const dx = x1 - x0, dy = y1 - y0, length = Math.hypot(dx, dy), steps = Math.max(1, Math.ceil(length / cell));
      let best = null, t = Infinity;
      for (let i = 0; i < steps && t > i / steps; i++) {
        const a = i / steps, b = (i + 1) / steps, ax = x0 + dx * a, ay = y0 + dy * a, bx = x0 + dx * b, by = y0 + dy * b;
        visit(Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, o => { const at = rayCircle(x0, y0, dx, dy, o.x, o.y, (o.r ?? 0) + r); if (at < t && ok(o)) { best = o; t = at; } });
      }
      return best && { o: best, x: x0 + dx * t, y: y0 + dy * t, t };
    }
  };
  return grid;
}
// Where on the way (0 to 1) a ray enters a circle, Infinity = it misses
export function rayCircle(x, y, dx, dy, cx, cy, r) {
  const fx = x - cx, fy = y - cy, c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy, b = fx * dx + fy * dy, q = b * b - a * c;
  if (!a || b >= 0 || q < 0) return Infinity;
  const t = (-b - Math.sqrt(q)) / a;
  return t <= 1 ? t : Infinity;
}
// Pushes two overlapping circles apart and bounces them. Weight `m` (default r squared), Infinity does not move. bounce 0 to 1. Returns the strength of the blow, 0 = moving apart
export function collide(a, b, bounce = 0.5) {
  let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (!d) { dx = d = 1; dy = 0; }
  const over = a.r + b.r - d;
  if (over <= 0) return 0;
  const ia = 1 / (a.m ?? a.r * a.r), ib = 1 / (b.m ?? b.r * b.r), sum = ia + ib;
  if (!sum) return 0;
  dx /= d; dy /= d;
  a.x -= dx * over * ia / sum; a.y -= dy * over * ia / sum;
  b.x += dx * over * ib / sum; b.y += dy * over * ib / sum;
  const speed = ((b.vx ?? 0) - (a.vx ?? 0)) * dx + ((b.vy ?? 0) - (a.vy ?? 0)) * dy;
  if (speed >= 0) return 0;
  const j = -(1 + bounce) * speed / sum;
  if (ia) { a.vx = (a.vx ?? 0) - dx * j * ia; a.vy = (a.vy ?? 0) - dy * j * ia; }
  if (ib) { b.vx = (b.vx ?? 0) + dx * j * ib; b.vy = (b.vy ?? 0) + dy * j * ib; }
  return -speed;
}
