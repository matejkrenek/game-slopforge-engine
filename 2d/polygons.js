// Solid bodies from flat polygons: every polygon gets bevelled edges, which take light from the upper left however the body turns.
// Shape: { p: [[x, y], …], c: colour, both: also mirrored over x = 0, lit: glows, no shading, bevel: width of the edge, flat: no edge }. Local coordinates, nose up (-y)
import { INK, rgb } from '../ui/pixels.js';

const LIGHT = Math.atan2(-0.8, -0.6), LINE = 0.45;
const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
const around = p => p.reduce((s, q, i) => { const o = p[(i + 1) % p.length]; return s + Math.hypot(o[0] - q[0], o[1] - q[1]); }, 0);
const normal = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; };   // outwards
// The polygon grown by d (smaller when negative)
function grow(p, d) {
  return p.map((q, i) => {
    const [ax, ay] = normal(p[(i + p.length - 1) % p.length], q), [bx, by] = normal(q, p[(i + 1) % p.length]), k = Math.max(d > 0 ? 0.5 : 0.08, 1 + ax * bx + ay * by);
    return [q[0] + (ax + bx) / k * d, q[1] + (ay + by) / k * d];
  });
}
// Cuts any simple polygon into triangles, returns coordinates
export function triangles(p) {
  const left = p.map((_, i) => i), out = [], cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let guard = p.length * p.length; left.length > 2 && guard > 0; guard--) {
    const at = left.findIndex((_, i) => {
      const [a, b, c] = [-1, 0, 1].map(o => p[left[(i + o + left.length) % left.length]]);
      return cross(a, b, c) > 0 && !left.some(j => { const q = p[j]; return q !== a && q !== b && q !== c && cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0; });
    }), i = at < 0 ? 0 : at;
    for (const o of [-1, 0, 1]) out.push(...p[left[(i + o + left.length) % left.length]]);
    left.splice(i, 1);
  }
  return out;
}
// Shapes -> body for g.solid() and paintSolid(). palette = { name: '#rrggbb' } for shapes with a named colour
export function solid(shapes, palette = {}) {
  const facets = [], add = (points, color, side = null, lit = false) => facets.push({ points, tris: triangles(points), color, side, lit });
  let r = 0;
  for (const s of shapes.flatMap(s => s.both ? [s, { ...s, p: s.p.map(([x, y]) => [-x, y]) }] : [s])) {
    const p = area(s.p) < 0 ? [...s.p].reverse() : s.p, color = rgb(palette[s.c] ?? s.c), edge = s.flat ? 0 : s.bevel ?? Math.min(1.3, area(p) / around(p) * 0.9), top = grow(p, -edge);
    for (const [x, y] of p) r = Math.max(r, Math.hypot(x, y));
    add(grow(p, LINE), rgb(INK), null, true);
    if (edge && !s.lit) p.forEach((a, i) => { const j = (i + 1) % p.length, [x, y] = normal(a, p[j]); add([a, p[j], top[j], top[i]], color, Math.atan2(y, x)); });
    add(edge && !s.lit ? top : p, color, null, !!s.lit);
  }
  return { facets, r };
}
// Colour of a facet of a body turned by `rot`, as [r, g, b]
export function shade({ color, side, lit }, rot = 0) {
  if (lit || side === null) return color;
  const d = Math.cos(side + rot - LIGHT), to = d > 0 ? 255 : 8, k = d > 0 ? d * 0.42 : -d * 0.55;
  return color.map(v => Math.round(v + (to - v) * k));
}
// Draws the body to a 2D canvas around its origin: icons, lists, radar
export function paintSolid(ctx, body, rot = 0) {
  ctx.save();
  ctx.rotate(rot);
  ctx.lineWidth = 0.12;
  for (const f of body.facets) {
    ctx.fillStyle = ctx.strokeStyle = `rgb(${shade(f, rot)})`;
    ctx.beginPath();
    f.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
