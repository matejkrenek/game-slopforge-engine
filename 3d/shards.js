// How a pane of glass comes apart, in numbers. No three.js, runs in Node. Everything is flat: u along the pane, v up, metres, zero in its middle
//   shatter(wide, high, [[u, v], ...], random, teeth)   the pieces it falls into: polygons [[u, v], ...] turned one way, small around every place in the list and larger away from them. They fill it without gaps. teeth = edges with small ones that may stay in the frame: 'all', 'bottom' or 'none'
//   split(polygon, random)                       two or three smaller pieces of one, when it hits the ground
//   cracked(wide, high, [u, v], random)          cracks around a hole of a bullet: lines { points: [[u, v], ...], thick: m at the start } that end inside of the pane or at its edge
const { PI, sin, cos, abs, min, max, hypot, sqrt, round } = Math;
export const CORNERS = 6, MOST_PIECES = 170;   // of one piece, of one pane

export const areaOf = l => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export function middleOf(l) {
  let a = 0, u = 0, v = 0;
  for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length], k = p[0] * q[1] - q[0] * p[1]; a += k; u += (p[0] + q[0]) * k; v += (p[1] + q[1]) * k; }
  return abs(a) < 1e-9 ? [...l[0]] : [u / a / 3, v / a / 3];
}
// What is left of a polygon where (p - at) . n <= 0
function cut(l, [x, y], [nx, ny]) {
  const out = [];
  for (let i = 0; i < l.length; i++) {
    const p = l[i], q = l[(i + 1) % l.length], a = (p[0] - x) * nx + (p[1] - y) * ny, b = (q[0] - x) * nx + (q[1] - y) * ny;
    if (a <= 0) out.push(p);
    if (a < 0 !== b < 0 && a !== b) { const k = a / (a - b); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  }
  return out;
}
// Corners that change the least go first
function simpler(l) {
  while (l.length > CORNERS) {
    let least = Infinity, at = 0;
    l.forEach((p, i) => { const a = abs(areaOf([l[(i + l.length - 1) % l.length], p, l[(i + 1) % l.length]])); if (a < least) { least = a; at = i; } });
    l = l.filter((_, i) => i !== at);
  }
  return l;
}

export function shatter(wide, high, hits, random = Math.random, teeth = 'none') {
  const U = wide / 2, V = high / 2, far = hypot(wide, high), sites = [], inside = (u, v) => abs(u) < U && abs(v) < V;
  // Small ones along the edges that sit in a frame
  const row = (n, at) => { for (let i = 0; i < n; i++) sites.push(at((i + 0.5 + (random() - 0.5) * 0.7) / n * 2 - 1, 0.03 + 0.06 * random())); };
  if (teeth !== 'none') row(round(wide / 0.17), (k, d) => [k * U, d - V]);
  if (teeth === 'all') { row(round(wide / 0.24), (k, d) => [k * U, V - d]); for (const s of [-1, 1]) row(round(high / 0.24), (k, d) => [s * (U - d), k * V]); }
  // Rings around every hit, each one wider than the one before
  for (const [k, [u, v]] of hits.entries()) {
    for (let r = 0.03, ring = 0; r < (k ? 0.25 : far); r *= 1.5, ring++) {
      const n = 6 + min(ring, 6), from = random() * 6.3;
      for (let i = 0; i < n && sites.length < MOST_PIECES; i++) { const a = from + (i + (random() - 0.5) * 0.7) / n * 2 * PI, d = r * (0.8 + 0.45 * random()), p = [u + cos(a) * d, v + sin(a) * d]; if (inside(...p)) sites.push(p); }
    }
  }
  // Where the rings leave large places
  for (let i = 0; i < wide * high * 22 && sites.length < MOST_PIECES; i++) { const p = [(random() - 0.5) * wide, (random() - 0.5) * high]; if (sites.every(q => hypot(q[0] - p[0], q[1] - p[1]) > 0.16)) sites.push(p); }
  const out = [];
  for (const s of sites) {
    let l = [[-U, -V], [U, -V], [U, V], [-U, V]];
    const near = sites.map(q => [q, hypot(q[0] - s[0], q[1] - s[1])]).sort((a, b) => a[1] - b[1]);
    for (const [q, d] of near) {
      if (q === s || !d) continue;
      if (d / 2 > max(...l.map(p => hypot(p[0] - s[0], p[1] - s[1])))) break;   // too far to touch it
      l = cut(l, [(s[0] + q[0]) / 2, (s[1] + q[1]) / 2], [q[0] - s[0], q[1] - s[1]]);
    }
    l = simpler(l);
    if (l.length > 2 && areaOf(l) > 2e-5) out.push(l);
  }
  return out;
}

export function split(l, random = Math.random) {
  const [u, v] = middleOf(l), r = sqrt(areaOf(l)), once = (l, a) => { const n = [cos(a), sin(a)], at = [u + (random() - 0.5) * r * 0.5, v + (random() - 0.5) * r * 0.5]; return [cut(l, at, n), cut(l, at, n.map(x => -x))]; };
  const a = random() * PI, [p, q] = once(l, a), rest = random() < 0.35 ? once(areaOf(p) > areaOf(q) ? p : q, a + 1 + random()) : null;
  return (rest ? [areaOf(p) > areaOf(q) ? q : p, ...rest] : [p, q]).map(simpler).filter(l => l.length > 2 && areaOf(l) > 2e-5);
}

export function cracked(wide, high, [u, v], random = Math.random) {
  const U = wide / 2, V = high / 2, n = 9 + (random() * 6 | 0), from = random() * 6.3, lines = [], rays = [];
  for (let i = 0; i < n; i++) {
    const long = random() < 0.3 ? 0.5 + 0.6 * random() : 0.09 + 0.24 * random(), points = [];
    let a = from + (i + (random() - 0.5) * 0.6) / n * 2 * PI, p = [u + cos(a) * 0.006, v + sin(a) * 0.006];
    points.push(p);
    for (let d = 0, step = 0.03; d < long; d += step, step *= 1.35) {
      a += (random() - 0.5) * 0.34;
      const q = [p[0] + cos(a) * step, p[1] + sin(a) * step], k = min(1, ...[[p[0], q[0], U], [p[1], q[1], V]].map(([x, y, e]) => abs(y) > e ? (e - abs(x)) / (abs(y) - abs(x)) : 1));
      p = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; points.push(p);
      if (k < 1) break;
    }
    rays.push(points); lines.push({ points, thick: 0.0032 });
  }
  // Pieces of rings between the rays
  for (const k of [1, 2, 3]) for (let i = 0; i < n; i++) { const p = rays[i][k], q = rays[(i + 1) % n][k]; if (p && q && random() < 0.95 - k * 0.22) lines.push({ points: [p, q], thick: 0.0026 }); }
  return lines;
}
