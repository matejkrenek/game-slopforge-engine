// Things put together from parts: a part has sockets, another part fits into each of them and may bring sockets of its own, to any depth.
// Part:   { id, name, slot: what kind it is, shapes: see polygons.js, sockets: [socket], points: { name: [[x, y], …] } }. The origin of a part is where it is attached
// Socket: { id, name, slot: a kind or a list of kinds, at: [x, y], rot, scale, both: one on each side (ids get -r and -l), under: drawn below its owner }
// Fitted: { path: id of a part }, path = ids of sockets from the root, 'wing-l/tip'
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const to = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const slots = s => [].concat(s.slot);
export const fits = (part, socket) => slots(socket).includes(part.slot);
// The same socket on the other side, or null
export const twin = path => /-[lr](?=\/|$)/.test(path) ? path.replace(/-([lr])(?=\/|$)/, (_, s) => s === 'l' ? '-r' : '-l') : null;

// find(id) returns a part. Result: shapes of the whole, sockets [{ path, name, slot, x, y, part }], points { name: [{ x, y, rot, scale, path, part, from: the point as written in the part }] }; rot 0 = the way the root points
export function assemble(root, fitted, find) {
  const shapes = [], sockets = [], points = {};
  (function add(part, m, path) {
    const own = (part.sockets ?? []).flatMap(s => {
      const a = s.rot ?? 0, k = s.scale ?? 1, n = [Math.cos(a) * k, Math.sin(a) * k, -Math.sin(a) * k, Math.cos(a) * k, ...s.at];
      return s.both ? [[s, '-r', n], [s, '-l', mul([-1, 0, 0, 1, 0, 0], n)]] : [[s, '', n]];
    }).map(([s, side, n]) => {
      const at = mul(m, n), where = (path && path + '/') + s.id + side, it = find(fitted[where]), fit = it && fits(it, s) ? it : null;
      sockets.push({ path: where, name: s.name ?? s.id, slot: slots(s), x: at[4], y: at[5], part: fit?.id ?? null });
      return { s, at, where, fit };
    });
    const fill = under => { for (const o of own) if (o.fit && !!o.s.under === under) add(o.fit, o.at, o.where); };
    fill(true);
    for (const s of part.shapes) for (const p of s.both ? [s.p, s.p.map(([x, y]) => [-x, y])] : [s.p]) shapes.push({ ...s, both: false, p: p.map(q => to(m, q)) });
    for (const [name, list] of Object.entries(part.points ?? {})) for (const q of list) { const [x, y] = to(m, q); (points[name] ??= []).push({ x, y, from: q, rot: Math.atan2(m[1], m[0]) + (m[0] * m[3] - m[1] * m[2] < 0 ? Math.PI : 0), scale: Math.hypot(m[0], m[1]), path, part: part.id }); }
    fill(false);
  })(root, [1, 0, 0, 1, 0, 0], '');
  return { shapes, sockets, points };
}
