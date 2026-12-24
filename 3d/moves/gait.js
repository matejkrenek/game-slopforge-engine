// What walking and running have in common: which foot is where in a step
const { floor, min, max, PI } = Math;
export const soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k, clamp = (x, a, b) => max(a, min(b, x));

// Both steps are 2 PI of the phase. At 0 the right foot lands, at PI the left one. 0 to 1 = how far this foot is since it landed
export const cycle = (phase, side) => { const u = phase / (2 * PI) + (side > 0 ? 0 : 0.5); return u - floor(u); };

// How far one step goes at a speed in m/s, for somebody seen from the outside (person.js). Shorter than without a weapon and boots. In a crouch it is shorter too
const PACE = [[0, 0.5], [1, 0.6], [2.3, 0.78], [3.5, 1.24], [5.6, 1.74], [7, 1.95]];
export function stepLength(speed, crouch = 0) {
  let i = 1;
  while (i < PACE.length - 1 && PACE[i][0] < speed) i++;
  const [a, x] = PACE[i - 1], [b, y] = PACE[i];
  return mix(x, y, clamp((speed - a) / (b - a), 0, 1)) * mix(1, 0.8, crouch);
}

// The same from the first point to the last one, before and after them it stays: const knee = track([[0, 0.3], [0.2, 1.9], [0.6, 0]]); knee(t)
export function track(points) {
  const n = points.length, slope = points.map(([b, y], i) => { if (!i || i === n - 1) return 0; const [a, x] = points[i - 1], [c, z] = points[i + 1], l = (y - x) / (b - a), r = (z - y) / (c - b); return l * r <= 0 ? 0 : 2 * l * r / (l + r); });
  return t => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[n - 1][0]) return points[n - 1][1];
    let i = n - 2;
    while (points[i][0] > t) i--;
    const [a, x] = points[i], [b, y] = points[i + 1], d = b - a, k = (t - a) / d, k2 = k * k, k3 = k2 * k;
    return x * (2 * k3 - 3 * k2 + 1) + y * (3 * k2 - 2 * k3) + d * (slope[i] * (k3 - 2 * k2 + k) + slope[i + 1] * (k3 - k2));
  };
}

// A smooth closed curve through [[u, value], ...], u from 0 to 1: const knee = loop([[0, 0.3], [0.15, 0.7], [0.7, 1.9]]); knee(u). Joint angles of real people are given like this
export function loop(points) {
  const n = points.length, at = i => { const k = ((i % n) + n) % n; return [points[k][0] + floor(i / n), points[k][1]]; };
  // Slopes that never go past the points
  const slope = points.map((_, i) => { const [a, x] = at(i - 1), [b, y] = at(i), [c, z] = at(i + 1), l = (y - x) / (b - a), r = (z - y) / (c - b); return l * r <= 0 ? 0 : 2 * l * r / (l + r); });
  return u => {
    u -= floor(u);
    let i = n - 1;
    while (i >= 0 && points[i][0] > u) i--;
    const [a, x] = at(i), [b, y] = at(i + 1), d = b - a, k = (u - a) / d, k2 = k * k, k3 = k2 * k, s = slope[(i + n) % n], t = slope[(i + 1) % n];
    return x * (2 * k3 - 3 * k2 + 1) + y * (3 * k2 - 2 * k3) + d * (s * (k3 - 2 * k2 + k) + t * (k3 - k2));
  };
}
