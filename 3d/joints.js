// How far the joints of a human go (and of a dog, below), one table for everything that moves a figure: moves on its feet, blows and falls. Only numbers, no three.js, runs in Node.
//   limit('knee', 1, thigh, shin)   turns the quaternion `shin` back as far as a knee lets it, seen from the quaternion `thigh`, and says how many radians it was over (0 = it was all right). 1 = right side, -1 = left
//   strain(side, shoulder, elbow, wrist, chest)   how many radians a shoulder is over what it can do in an arm whose elbow is there, nothing is changed. side = 1 or 'R', -1 or 'L', places in the world and the turn of the chest
//   leg(...)   finds the knee for a foot so that hip, knee and ankle stay in their ranges, see below
// Parts are those of puppet.js: the bone goes down -Y, the front looks to -Z, without a turn the figure stands straight with its arms down.
//
// A joint = { mid: degrees its part is swung to the front in the middle of the range, front, back: how far from there, out, in: to the sides, turn: [inwards, outwards] about the bone itself }. All for the right side, the left one is its mirror.
// Hinges are the same with hardly any room to the sides. Near the end a joint gets stiff instead of stopping at once: from SOFT of the way on it goes slower and slower, so nothing jerks.
const { sin, cos, min, max, abs, acos, sqrt, atan2, exp, hypot, sign, PI } = Math, RAD = PI / 180, SOFT = 0.88;

export const HUMAN = {
  back: { mid: 22, front: 62, back: 68, out: 36, in: 36, turn: [-48, 48] },         // the chest on the pelvis, bent forward is minus here: the bone goes up
  neck: { mid: 0, front: 60, back: 62, out: 45, in: 45, turn: [-80, 80] },
  shoulder: { mid: 60, front: 110, back: 105, out: 100, in: 75, turn: [-95, 95] },
  elbow: { mid: 74, front: 78, back: 74, out: 5, in: 5, turn: [-90, 90] },
  wrist: { mid: 0, front: 72, back: 72, out: 32, in: 32, turn: [-20, 20] },
  hip: { mid: 52, front: 92, back: 92, out: 76, in: 48, turn: [-58, 62] },
  knee: { mid: -77, front: 77, back: 80, out: 5, in: 5, turn: [-14, 14] },
  ankle: { mid: -8, front: 58, back: 52, out: 28, in: 28, turn: [-28, 28] }
};
// A dog, seen from how its model stands: 0 is that pose, `front` is where the lower end of the part goes forward, `mid` = the middle of the range from there. The back and the neck lie, so with them it says only how far they bend. See hound.js
export const DOG = {
  'dog-back': { mid: 0, front: 38, back: 38, out: 22, in: 22, turn: [-34, 34] },
  'dog-neck': { mid: 0, front: 65, back: 75, out: 40, in: 40, turn: [-70, 70] },
  'dog-shoulder': { mid: 0, front: 62, back: 58, out: 30, in: 26, turn: [-18, 18] },
  'dog-elbow': { mid: 48, front: 66, back: 62, out: 6, in: 6, turn: [-12, 12] },
  'dog-wrist': { mid: -32, front: 66, back: 74, out: 10, in: 10, turn: [-10, 10] },
  'dog-hip': { mid: 21, front: 79, back: 79, out: 32, in: 24, turn: [-20, 20] },
  'dog-knee': { mid: -32, front: 62, back: 74, out: 6, in: 6, turn: [-10, 10] },
  'dog-hock': { mid: 5, front: 71, back: 70, out: 8, in: 8, turn: [-10, 10] }
};
const UP = new Set(['back', 'neck']);   // their bone goes up, so a bow turns them the other way
const J = Object.fromEntries(Object.entries({ ...HUMAN, ...DOG }).map(([n, j]) => { const mid = j.mid * RAD * (UP.has(n) ? -1 : 1), [a, b] = UP.has(n) ? [j.back, j.front] : [j.front, j.back]; return [n, { s: sin(mid / 2), c: cos(mid / 2), front: a * RAD, back: b * RAD, out: j.out * RAD, in: j.in * RAD, turnIn: j.turn[0] * RAD, turnOut: j.turn[1] * RAD }]; }));

// Quaternions as plain { x, y, z, w }, so three.js ones may be given too
const mul = (to, a, b) => { const { x, y, z, w } = a, { x: p, y: q, z: r, w: s } = b; to.x = x * s + w * p + y * r - z * q; to.y = y * s + w * q + z * p - x * r; to.z = z * s + w * r + x * q - y * p; to.w = w * s - x * p - y * q - z * r; return to; };
const back = (to, a, b) => { const x = -a.x, y = -a.y, z = -a.z, w = a.w, { x: p, y: q, z: r, w: s } = b; to.x = x * s + w * p + y * r - z * q; to.y = y * s + w * q + z * p - x * r; to.z = z * s + w * r + x * q - y * p; to.w = w * s - x * p - y * q - z * r; return to; };   // a turned the other way, then b
const quat = () => ({ x: 0, y: 0, z: 0, w: 1 }), rel = quat(), mid = quat(), turned = quat();
const eased = k => k <= SOFT ? k : 1 - (1 - SOFT) * exp((SOFT - k) / (1 - SOFT));

// How a part is turned against its parent, from the middle of the joint: swing about x and z, turn about the bone itself
const found = { x: 0, z: 0, turn: 0 };
function measure(j, side, parent, child) {
  back(rel, parent, child); rel.y *= side; rel.z *= side;
  mid.x = j.s; mid.y = mid.z = 0; mid.w = j.c;
  back(rel, mid, rel);
  let { x, y, z, w } = rel;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const long = hypot(y, w);
  if (long < 1e-6) { found.turn = 0; found.x = 2 * x * PI / 2; found.z = 2 * z * PI / 2; return found; }
  const ty = y / long, tw = w / long;   // the turn, and what is left without it is the swing
  const sx = x * tw + z * ty, sz = z * tw - x * ty, far = hypot(sx, sz), a = far > 1e-7 ? 2 * atan2(far, long) / far : 2;
  found.x = sx * a; found.z = sz * a; found.turn = 2 * atan2(ty, tw);
  return found;
}
// Share of the way to the end of the range, more than 1 = over it
const swung = (j, x, z) => { const a = (x / (x > 0 ? j.front : j.back)) ** 2, b = (z / (z > 0 ? j.out : j.in)) ** 2; return sqrt(sqrt(a * a + b * b)); }, wrung = (j, a) => a > 0 ? a / j.turnOut : a / j.turnIn;

// The nearest place in the range for a swing that is out of it. Straight to the middle would open a folded knee by many degrees because of one degree to the side
const near = { x: 0, z: 0 };
function nearest(j, x, z) {
  const a = 1 / (x > 0 ? j.front : j.back) ** 4, b = 1 / (z > 0 ? j.out : j.in) ** 4;
  for (let n = 0; n < 8; n++) {
    const p = a * x * x * x, q = b * z * z * z, over = p * x + q * z - 1;
    if (over < 1e-4) break;
    const k = over / (4 * (p * p + q * q)); x -= k * p; z -= k * q;
  }
  near.x = x; near.z = z; return near;
}
// Radians over the range. `gentle` = false: only what is really over it is changed, without the soft end, for one who has no muscles. `what` = 'swing' or 'turn' (about the bone) puts right only that one
export function limit(name, side, parent, child, gentle = true, what = null) {
  const j = J[name], { x, z, turn } = measure(j, side, parent, child), k = what === 'turn' ? 0 : swung(j, x, z), t = what === 'swing' ? 0 : wrung(j, -turn);   // about a bone that goes down, outwards is to the right: minus
  const least = gentle ? SOFT : 1;
  if (k <= least && t <= least) return swing = 0;
  const ks = k <= least ? 1 : eased(k) / k, ts = t <= least ? 1 : (gentle ? eased(t) : 1) / t, to = gentle || k <= 1 ? null : nearest(j, x, z), sx = to ? to.x : x * ks, sz = to ? to.z : z * ks, far = hypot(sx, sz), s = far > 1e-7 ? sin(far / 2) / far : 0.5, a = turn * ts / 2;
  rel.x = sx * s; rel.y = 0; rel.z = sz * s; rel.w = cos(far / 2);
  turned.x = turned.z = 0; turned.y = sin(a); turned.w = cos(a);
  mul(rel, rel, turned); mul(rel, mid, rel);
  rel.y *= side; rel.z *= side;
  mul(child, parent, rel);
  swing = to ? hypot(x - sx, z - sz) : max(0, k - 1) / max(k, 1e-6) * hypot(x, z);
  return swing + max(0, t - 1) / max(t, 1e-6) * abs(turn);
}
let swing = 0;   // the part of the last one that is no turn about the bone
export function over(name, side, parent, child) {
  const j = J[name], { x, z, turn } = measure(j, side, parent, child), k = swung(j, x, z), t = wrung(j, -turn);
  return (k > 1 ? (1 - 1 / k) * hypot(x, z) : 0) + (t > 1 ? (1 - 1 / t) * abs(turn) : 0);
}

// --- Limbs of two bones. Vectors are { x, y, z }
const vec = () => ({ x: 0, y: 0, z: 0 }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (to, a, b) => { to.x = a.x - b.x; to.y = a.y - b.y; to.z = a.z - b.z; return to; };
const unit = a => { const d = sqrt(dot(a, a)) || 1; a.x /= d; a.y /= d; a.z /= d; return d; };
const aside = (to, a, n) => { const d = dot(a, n), { x, y, z } = a; to.x = x - n.x * d; to.y = y - n.y * d; to.z = z - n.z * d; return to; };   // without what goes along n
const onto = (to, q, x, y, z) => { const a = 2 * (q.y * z - q.z * y), b = 2 * (q.z * x - q.x * z), c = 2 * (q.x * y - q.y * x); to.x = x + q.w * a + q.y * c - q.z * b; to.y = y + q.w * b + q.z * a - q.x * c; to.z = z + q.w * c + q.x * b - q.y * a; return to; };
const f = vec(), r = vec();
// Turn of a part whose bone goes along the unit vector `way` and whose front looks to `front`
export function facing(to, way, front) {
  aside(f, front, way); unit(f);
  const yx = -way.x, yy = -way.y, yz = -way.z, zx = -f.x, zy = -f.y, zz = -f.z;
  r.x = yy * zz - yz * zy; r.y = yz * zx - yx * zz; r.z = yx * zy - yy * zx;
  const t = r.x + yy + zz;
  let s;
  if (t > 0) { s = 0.5 / sqrt(t + 1); to.w = 0.25 / s; to.x = (yz - zy) * s; to.y = (zx - r.z) * s; to.z = (r.y - yx) * s; }
  else if (r.x > yy && r.x > zz) { s = 2 * sqrt(1 + r.x - yy - zz); to.w = (yz - zy) / s; to.x = 0.25 * s; to.y = (yx + r.y) / s; to.z = (zx + r.z) / s; }
  else if (yy > zz) { s = 2 * sqrt(1 + yy - r.x - zz); to.w = (zx - r.z) / s; to.x = (yx + r.y) / s; to.y = 0.25 * s; to.z = (zy + yz) / s; }
  else { s = 2 * sqrt(1 + zz - r.x - yy); to.w = (r.y - yx) / s; to.x = (zx + r.z) / s; to.y = (zy + yz) / s; to.z = 0.25 * s; }
  return to;
}
const put = (to, q) => { to.x = q.x; to.y = q.y; to.z = q.z; to.w = q.w; };
const mix = (a, b, k) => a + (b - a) * k, smooth = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); };

const a = vec(), b = vec(), g = vec(), upper = quat(), chestTurn = quat();
export function strain(side, shoulder, elbow, wrist, chest) {
  const o = side === 'L' ? -1 : side === 'R' ? 1 : side;
  sub(a, elbow, shoulder); unit(a); sub(b, wrist, elbow); unit(b);
  aside(g, b, a);   // an elbow closes to the front of the upper arm
  const bent = sqrt(dot(g, g)), j = J.shoulder;
  if (bent < 1e-4) { g.x = 0; g.y = 0; g.z = -1; onto(g, chest, 0, 0, -1); if (abs(dot(g, a)) > 0.99) return 0; }
  chestTurn.x = chest.x; chestTurn.y = chest.y; chestTurn.z = chest.z; chestTurn.w = chest.w;
  facing(upper, a, g);
  const { x, z, turn } = measure(j, o, chestTurn, upper), k = swung(j, x, z), t = wrung(j, -turn);
  return (k > 1 ? (1 - 1 / k) * hypot(x, z) : 0) + (t > 1 ? (1 - 1 / t) * abs(turn) : 0) * smooth(bent / 0.35);   // a straight arm has no turn that could be seen
}

// A leg whose foot is given. P and Q = places and turns of { thigh, shin, foot }: the hip P.thigh stays, P.shin is only where the knee looks to, P.foot is where the ankle should be. All three turns and both other places are written.
//   size = { upper, lower, sole: m from the ankle down to the ground, heel, ball: m from it back and to the front }, floor = height the sole must not go under because of a limit
// First the knee goes around the line from the hip to the foot to where the hip can turn, the foot stays. Then the heel goes up when the ankle does not bend enough. Only what is still over moves the foot. Returns how many radians the thigh would have to go further than the hip lets it
const ASIDE = 110 * RAD, way = vec(), aim = vec(), knee = vec(), foot = vec(), pole = vec(), thigh = vec(), shin = vec(), low = vec(), was = quat(), hip = quat(), calf = quat(), sole = quat();
const BENT = (HUMAN.knee.back - HUMAN.knee.mid) * RAD, FOLD = cos(BENT);
function lowest(q, { sole: s, heel, ball }) { return min(onto(low, q, 0, -s, heel).y, onto(low, q, 0, -s, -ball).y); }
export function leg(side, pelvis, P, Q, size, floor = -Infinity) {
  const { upper: u, lower: l } = size, from = P.thigh;
  was.x = Q.foot.x; was.y = Q.foot.y; was.z = Q.foot.z; was.w = Q.foot.w;
  foot.x = P.foot.x; foot.y = P.foot.y; foot.z = P.foot.z;
  // Where the knee looks: from its place when the leg is bent, from the front of the thigh when it is straight
  sub(way, foot, from); unit(way); sub(pole, P.shin, from); aside(pole, pole, way);
  let k = smooth(sqrt(dot(pole, pole)) / u / 0.3);
  unit(pole); onto(g, Q.thigh, 0, 0, -1); aside(g, g, way); unit(g);
  sub(thigh, P.shin, from); sub(shin, foot, P.shin); unit(thigh); unit(shin);
  k *= max(smooth(dot(pole, g) * 2 + 0.5), smooth((acos(max(-1, min(1, dot(thigh, shin)))) - 0.7) / 0.5));   // a knee that a blow broke through to the back is no way to look, one that is folded is
  pole.x = g.x + (pole.x - g.x) * k; pole.y = g.y + (pole.y - g.y) * k; pole.z = g.z + (pole.z - g.z) * k;
  // Nobody has a knee behind the hip: one that looks there comes around by the front instead, so it never jumps from one side to the other. One that is folded kneels, there the line to the foot says nothing
  onto(g, pelvis, 1, 0, 0); const nx = way.z * g.y - way.y * g.z, ny = way.x * g.z - way.z * g.x, nz = way.y * g.x - way.x * g.y, much = smooth((sqrt(nx * nx + ny * ny + nz * nz) - 0.3) / 0.3) * (1 - smooth((acos(max(-1, min(1, dot(thigh, shin)))) - 2) / 0.4));
  g.x = nx; g.y = ny; g.z = nz; aside(g, g, way);
  if (much > 0) {
    unit(g); const c = dot(pole, g) / (sqrt(dot(pole, pole)) || 1), off = acos(max(-1, min(1, c)));
    if (off > ASIDE) { const to = mix(off, ASIDE * (PI - off) / (PI - ASIDE), much); aside(pole, pole, g); unit(pole); const s = sin(to), c = cos(to); pole.x = g.x * c + pole.x * s; pole.y = g.y * c + pole.y * s; pole.z = g.z * c + pole.z * s; }
  }
  const near = sqrt(u * u + l * l + 2 * u * l * FOLD), full = (u + l) * 0.999, rests = floor > -1e6 ? min(foot.y + lowest(was, size), floor) : -Infinity;   // as low as the sole was
  const flat = smooth((onto(low, was, 0, 1, 0).y - 0.6) / 0.3);
  let out = 0, aslant = 0;
  for (let n = 0; n < 5; n++) {
    sub(way, foot, from);
    let d = unit(way);
    if (d < near || d > full) { d = max(near, min(full, d)); foot.x = from.x + way.x * d; foot.y = from.y + way.y * d; foot.z = from.z + way.z * d; }
    aside(pole, pole, way); unit(pole);
    const x = (u * u - l * l + d * d) / (2 * d), y = sqrt(max(0, u * u - x * x));
    knee.x = from.x + way.x * x + pole.x * y; knee.y = from.y + way.y * x + pole.y * y; knee.z = from.z + way.z * x + pole.z * y;
    sub(thigh, knee, from); unit(thigh);
    facing(hip, thigh, pole);
    out = limit('hip', side, pelvis, hip); aslant = swing;
    // The leg lies in the plane of the bone and the front of the thigh, so where it should look follows from both as they may be. One that is folded has its foot close to the thigh, there the foot moves a little instead, unless it stands on its sole
    aim.x = pole.x; aim.y = pole.y; aim.z = pole.z;
    onto(thigh, hip, 0, -1, 0); onto(pole, hip, 0, 0, -1);
    const turns = max(flat, 1 - smooth((acos(max(-1, min(1, (d * d - u * u - l * l) / (2 * u * l)))) - 1.4) / 0.8));
    if (turns > 0) { pole.x = mix(aim.x, (thigh.x * y + pole.x * x) / u, turns); pole.y = mix(aim.y, (thigh.y * y + pole.y * x) / u, turns); pole.z = mix(aim.z, (thigh.z * y + pole.z * x) / u, turns); } else { pole.x = aim.x; pole.y = aim.y; pole.z = aim.z; }
    sub(shin, foot, knee); unit(shin); sub(thigh, knee, from); unit(thigh); onto(g, hip, 0, 0, -1);
    if (dot(shin, thigh) < 0) aside(g, thigh, shin);
    facing(calf, shin, g);
    sole.x = was.x; sole.y = was.y; sole.z = was.z; sole.w = was.w;
    limit('ankle', side, calf, sole);
    const deep = rests - foot.y - lowest(sole, size);
    if (deep > 1e-4) foot.y += deep; else if (out < 1e-3) break;
  }
  // Down from the hip once more, now everything holds together
  onto(thigh, hip, 0, -1, 0);
  knee.x = from.x + thigh.x * u; knee.y = from.y + thigh.y * u; knee.z = from.z + thigh.z * u;
  sub(shin, foot, knee); unit(shin);
  // A knee only opens and closes: what there is of the way to the foot in the plane of the thigh
  onto(g, hip, 0, -1, 0); onto(pole, hip, 0, 0, 1);
  let bent = atan2(dot(shin, pole), dot(shin, g));
  if (bent < -PI / 2) bent = BENT;
  bent = max(0, min(BENT, bent)) / 2;
  turned.x = -sin(bent); turned.y = turned.z = 0; turned.w = cos(bent);
  mul(calf, hip, turned);
  onto(shin, calf, 0, -1, 0);
  sole.x = was.x; sole.y = was.y; sole.z = was.z; sole.w = was.w;
  limit('ankle', side, calf, sole);
  put(Q.thigh, hip); put(Q.shin, calf); put(Q.foot, sole);
  P.shin.x = knee.x; P.shin.y = knee.y; P.shin.z = knee.z;
  P.foot.x = knee.x + shin.x * l; P.foot.y = knee.y + shin.y * l; P.foot.z = knee.z + shin.z * l;
  return aslant;
}
