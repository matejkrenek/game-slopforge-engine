// Camera work for something that is already known from its beginning to its end, such as a replay (replay.js): the whole way of the camera is thought out before the shot begins, so it is smooth, never in a wall and sees who it should.
//   const cameraman = createCameraman({ walls: person.walls });
//   const shot = cameraman.shot({ who: [[x, y, z], ...], other: [[x, y, z], ...], step: 1 / 30, far: [2.4, 3.4] });     where the one it is about and the other one are, one place for each `step` s
//   const { eye, look } = shot.at(t);        s from the beginning of the shot
// Walls are boxes { min, max } along the axes. No three.js, runs in Node
const { min, max, hypot, sin, cos, atan2, exp, round, floor, ceil, PI, acos } = Math;
const HEAD = 0.55, AFAR = 5.5;   // m a head is above a chest, m from which somebody is small in the picture
const THICK = 0.22, LEAST = 0.9, EVERY = 3, BACK = 0.4;   // m between the camera and a wall, m to the one it films, each how many-th place is looked at while choosing, s before and after a narrow place in which the camera is already near

// Every place is the mean of those around, spread = s. The ends stay where they are pulled to by what is there
export function smooth(list, step, spread) {
  const r = ceil(spread * 2.5 / step), w = Array.from({ length: r + 1 }, (_, i) => exp(-0.5 * (i * step / spread) ** 2)), wide = Array.isArray(list[0]);
  return list.map((_, i) => {
    let all = 0; const sum = wide ? [0, 0, 0] : [0];
    for (let j = max(0, i - r); j <= min(list.length - 1, i + r); j++) { const k = w[Math.abs(i - j)], a = list[j]; all += k; if (wide) for (let n = 0; n < 3; n++) sum[n] += a[n] * k; else sum[0] += a * k; }
    return wide ? sum.map(v => v / all) : sum[0] / all;
  });
}
const lowest = (list, r) => list.map((_, i) => { let m = Infinity; for (let j = max(0, i - r); j <= min(list.length - 1, i + r); j++) m = min(m, list[j]); return m; });

// How far one gets from `a` along the unit vector `w`, at most `far`. thick = how much larger the walls are
export function free(walls, a, w, far, thick = 0) {
  let best = far;
  for (const { min: lo, max: hi } of walls) {
    const inside = t => a[0] > lo.x - t && a[0] < hi.x + t && a[1] > lo.y - t && a[1] < hi.y + t && a[2] > lo.z - t && a[2] < hi.z + t;
    if (inside(0)) continue;
    const t = inside(thick) ? 0 : thick;   // who stands right at a wall is not in it
    let from = 0, to = best;
    for (const [i, l, h] of [[0, lo.x - t, hi.x + t], [1, lo.y - t, hi.y + t], [2, lo.z - t, hi.z + t]]) {
      if (Math.abs(w[i]) < 1e-9) { if (a[i] < l || a[i] > h) { from = Infinity; break; } continue; }
      const x = (l - a[i]) / w[i], y = (h - a[i]) / w[i];
      from = max(from, min(x, y)); to = min(to, max(x, y));
      if (from > to) break;
    }
    if (from <= to && from < best) best = from;
  }
  return best;
}
export function sees(walls, a, b) {
  const d = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return d < 1e-6 || free(walls, a, [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d], d) >= d - 1e-6;
}
const rise = (e, a, up) => atan2(a[1] + up - e[1], hypot(a[0] - e[0], a[2] - e[2]));   // how high above the horizon it is seen, rad
// How much of the view from e to a the others cover: 1 = somebody is in it or right before the camera
const TALL = 0.8, STOUT = 0.36, FACES = 0.75;   // m of somebody over the middle, m to each side, m from the camera
function covered(e, a, others) {
  const x = a[0] - e[0], z = a[2] - e[2], far = x * x + z * z;
  let most = 0;
  for (const p of others) {
    if (hypot(p[0] - e[0], p[2] - e[2]) < FACES && e[1] < p[1] + TALL + 0.2) return 1;
    const k = far ? ((p[0] - e[0]) * x + (p[2] - e[2]) * z) / far : 0;
    if (k <= 0 || k > 0.9 || e[1] + (a[1] - e[1]) * k > p[1] + TALL) continue;
    const off = hypot(e[0] + x * k - p[0], e[2] + z * k - p[2]);
    if (off < STOUT) most = max(most, 1 - 0.5 * off / STOUT);
  }
  return most;
}
const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const angle = (e, a, b) => { const u = a.map((v, i) => v - e[i]), w = b.map((v, i) => v - e[i]), d = hypot(...u) * hypot(...w); return d ? acos(max(-1, min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / d))) : 0; };

export function createCameraman({ walls: all, floor: ground = 0, random = Math.random } = {}) {
  return {
    // far = [m, ...] and high = [m over who it films, ...] that are tried, drift = rad the camera goes around during the shot, fov = its angle of view in degrees, wide = how many times wider than high the picture is
    // liked(turn) = 0 to 1, how good a side is, seen from above: 0 = the other one is right behind the one it films, PI = the camera is on the side of the other one
    // avoid = yaw in the world of the shot before, so that a cut is really another view. stands = also cameras that stay in one place and only turn
    // crowd = i => [[x, y, z], ...], the middles of others who may stand in the way at that place, in meters
    shot({ who, other = null, step, far = [2.4, 3.4, 4.6], high = [-0.75, 0.05, 0.7], drift = 0.3, fov = 46, wide = 16 / 9, liked = () => 0.5, avoid = null, stands = false, calm = 0.22, crowd = null }) {
      const mid = smooth(who, step, calm), aside = other && smooth(other, step, calm), last = mid.length - 1, half = fov * PI / 360, across = Math.atan(Math.tan(half) * wide);
      const box = [0, 2].map(i => [min(...mid.map(p => p[i])) - 12, max(...mid.map(p => p[i])) + 12]), walls = [...all].filter(({ min: a, max: b }) => b.x > box[0][0] && a.x < box[0][1] && b.z > box[1][0] && a.z < box[1][1]);
      const some = []; for (let i = 0; i < last; i += EVERY) some.push(i); some.push(last);
      const line = i => aside ? atan2(aside[i][0] - mid[i][0], aside[i][2] - mid[i][2]) : 0, begin = line(last >> 1);
      const others = {}; if (crowd) for (const i of some) others[i] = crowd(i);
      let best = null;
      const judge = (eyeOf, extra, make) => {
        let seen = 0, both = 0, side = 0, close = 0, small = 0, cut = 0, hidden = 0;
        for (const i of some) {
          const e = eyeOf(i);
          if (!e) return;
          if (hypot(e[0] - mid[i][0], e[1] - mid[i][1], e[2] - mid[i][2]) < LEAST * 1.4 || aside && hypot(e[0] - aside[i][0], e[2] - aside[i][2]) < LEAST) close++;
          if (hypot(e[0] - mid[i][0], e[2] - mid[i][2]) > AFAR) small++;
          if (sees(walls, e, who[i])) seen++;
          if (crowd) hidden += covered(e, mid[i], others[i]);
          if (rise(e, mid[i], HEAD) - rise(e, mid[i], 0) * 0.8 - (aside ? rise(e, aside[i], 0) * 0.2 : 0) > half * 0.75) cut++;
          if (aside) { if (angle(e, mid[i], aside[i]) < across * 1.1 && rise(e, aside[i], HEAD) - (rise(e, mid[i], 0) * 0.6 + rise(e, aside[i], 0) * 0.4) < half * 0.75 && sees(walls, e, other[i])) both++; const a = Math.abs(((atan2(e[0] - mid[i][0], e[2] - mid[i][2]) - line(i) + PI * 5) % (PI * 2)) - PI); side += liked(PI - a); }
        }
        const n = some.length, score = 4 * (seen / n) ** 2 + 1.1 * both / n + 1.2 * side / n - 2.5 * close / n - 1.5 * (small + cut) / n - 2.2 * hidden / n + extra + random() * 0.35;
        if (!best || score > best.score) best = { score, make, seen: seen / n, both: both / n };
      };
      for (const way of [-1, 1]) for (let k = 0; k < 12; k++) for (const d of far) for (const h of high) {
        const yaw = begin + k * PI / 6, dirs = i => { const a = yaw + way * drift * (i / (last || 1) - 0.5), l = hypot(d, h); return [sin(a) * d / l, h / l, cos(a) * d / l]; }, full = hypot(d, h);
        const reach = i => { const w = dirs(i), down = w[1] < 0 ? (ground + 0.16 - mid[i][1]) / w[1] : Infinity; return min(full, max(0, down), free(walls, mid[i], w, full, THICK)); };
        const place = (i, r) => { const w = dirs(i); return [mid[i][0] + w[0] * r, mid[i][1] + w[1] * r, mid[i][2] + w[2] * r]; };
        const turned = avoid === null ? 0 : Math.abs(((yaw - avoid + PI * 5) % (PI * 2)) - PI);
        judge(i => { const r = reach(i); return r < 0.35 ? null : place(i, r); }, avoid === null ? 0 : turned < 0.6 ? -1 : 0.2, () => {
          const r = ceil(BACK / step), room = smooth(lowest(mid.map((_, i) => reach(i)), r), step, BACK / 2.5);
          return { eyes: mid.map((_, i) => place(i, room[i])), yaw };
        });
        // The same side, but the camera stays where it is in the middle of the shot
        if (stands && way > 0 && h > -0.5) for (const from of [0.35, 0.65]) {
          const i0 = round(last * from), r0 = reach(i0), e = r0 > full * 0.8 && place(i0, r0);
          if (e) judge(() => e, 0.35, () => ({ eyes: mid.map(() => e), yaw }));
        }
      }
      // No room anywhere: right over the one it films
      const { eyes, yaw } = best ? best.make() : { eyes: mid.map(p => [p[0], p[1] + free(walls, p, [0, 1, 0], 1.5, THICK), p[2] + 0.01]), yaw: begin };
      // It looks at the one it is about, and to the other one as far as both fit in. Who goes out of sight pulls it slowly
      const looks = smooth(mid.map((p, i) => {
        if (!aside) return p;
        const a = angle(eyes[i], p, aside[i]), k = a < across * 1.6 ? min(0.42, across * 0.55 / max(a, 1e-3)) : 0;
        return between(p, aside[i], k * min(1, hypot(...p.map((v, n) => v - eyes[i][n])) / max(0.5, hypot(...aside[i].map((v, n) => v - eyes[i][n]))) * 1.2));
      }), step, 0.3);
      return {
        fov, yaw, seen: best?.seen ?? 0, both: best?.both ?? 0, length: last * step, eyes, looks,
        at(t) { const x = max(0, min(last, t / step)), i = min(max(0, last - 1), floor(x)), k = x - i, j = min(last, i + 1); return { eye: between(eyes[i], eyes[j], k), look: between(looks[i], looks[j], k) }; }
      };
    }
  };
}
