// Map of square tiles. rows: ['###', '#.#'], tiles: { '#': { sprite, frame, solid } }. Characters without a record are empty
// Moving a body { x, y, w, h, vx, vy } against solid tiles: map.move(body, dt) returns { left, right, up, down } = what it touched
export function createTilemap({ rows, tiles, size = 16, x = 0, y = 0 }) {
  const map = rows.map(r => [...r]), at = (cx, cy) => tiles[map[cy]?.[cx]];
  const api = {
    size, x, y, w: Math.max(...map.map(r => r.length)) * size, h: map.length * size,
    cell: (px, py) => [Math.floor((px - x) / size), Math.floor((py - y) / size)],
    get: (cx, cy) => map[cy]?.[cx], set(cx, cy, ch) { if (map[cy]) map[cy][cx] = ch; },
    solid: (px, py) => !!at(...api.cell(px, py))?.solid,
    find: ch => map.flatMap((r, cy) => r.flatMap((c, cx) => c === ch ? [{ cx, cy, x: x + (cx + 0.5) * size, y: y + (cy + 0.5) * size }] : [])),
    // A box by its middle
    blocked(px, py, w, h) {
      const [x0, y0] = api.cell(px - w / 2, py - h / 2), [x1, y1] = api.cell(px + w / 2 - 0.001, py + h / 2 - 0.001);
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (at(cx, cy)?.solid) return true;
      return false;
    },
    move(b, dt) {
      const hit = { left: false, right: false, up: false, down: false };
      const go = (axis, by, side, origin, low, high) => {
        const n = Math.max(1, Math.ceil(Math.abs(by) / (size / 2)));   // in short pieces, so that nothing jumps through a wall
        for (let i = 0; i < n; i++) {
          b[axis] += by / n;
          if (!api.blocked(b.x, b.y, b.w, b.h)) continue;
          const half = b[side] / 2;
          if (by > 0) b[axis] = Math.floor((b[axis] + half - origin - 0.001) / size) * size + origin - half; else b[axis] = Math.ceil((b[axis] - half - origin) / size) * size + origin + half;
          hit[by > 0 ? high : low] = true;
          b['v' + axis] = 0;
          return;
        }
      };
      if (b.vx) go('x', b.vx * dt, 'w', x, 'left', 'right');
      if (b.vy) go('y', b.vy * dt, 'h', y, 'up', 'down');
      return hit;
    },
    draw(g, t = 0) {
      const c = g.camera, hw = c.w / c.zoom / 2, hh = c.h / c.zoom / 2, [x0, y0] = api.cell(c.x - hw - 12, c.y - hh - 12), [x1, y1] = api.cell(c.x + hw + 12, c.y + hh + 12);
      for (let cy = Math.max(0, y0); cy <= Math.min(map.length - 1, y1); cy++) for (let cx = Math.max(0, x0); cx <= Math.min(map[cy].length - 1, x1); cx++) {
        const tile = at(cx, cy);
        if (tile?.sprite) g.sprite(tile.sprite, x + (cx + 0.5) * size, y + (cy + 0.5) * size, tile.frame === undefined ? { t } : tile);
      }
    }
  };
  return api;
}
