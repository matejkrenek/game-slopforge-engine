// Where every part is, computed from the state of the weapon alone. Plain data: { part: { pos, rot, scale, visible, off } },
// a difference from the rest position (everything closed and in place), in metres and radians, in the coordinates of the part's parent
const RAD = Math.PI / 180, MM = 0.001;

// Straight lines between points [[value, amount], ...] in order, the ends stay
export function along(curve, v) {
  if (v <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) if (v <= curve[i][0]) {
    const [a, from] = curve[i - 1], [b, to] = curve[i];
    return from + (to - from) * (v - a) / (b - a);
  }
  return curve.at(-1)[1];
}

// How far back the face is that pushes and pulls rounds. In a rifle the bolt starts later than its carrier
export const faceOf = (spec, x) => spec.feed.face ? along(spec.feed.face, x) : x;

// Numbers that parts can follow (`by` in spec.moves)
export function valuesOf(spec, s) {
  if (spec.cylinder) return {
    trigger: s.trigger.x, touch: s.trigger.touch, hammer: s.hammer.x, cylinder: (s.cylinder.turn % 360 + 360) % 360, crane: s.crane.x, rod: s.rod.x, catch: s.latch.catch,
    load: s.load?.at ?? spec.loader.way, held: s.load && !s.load.rounds.length ? 0 : 1   // held = the loader holds its rounds
  };
  const m = s.magazine?.mag.state, hand = m?.hand, { cover, pitch } = spec.magazine;
  // The slide presses the rounds in the grip down a little until it is behind them
  const pressed = m && cover && !s.off.slide ? along(cover, s.slide.x) * Math.max(0, 1 - s.magazine.depth / 5) / pitch : 0;
  return {
    auto: s.auto ? 1 : 0,
    slide: s.slide.x, handle: spec.slide.sear ? s.slide.handle ?? 0 : s.slide.byHand && (spec.slide.notch || !s.stop.held) ? Math.max(0, s.slide.x) : 0,   // handle = a charging handle of its own: it goes back only with a hand, a shot leaves it where it is. In its notch it stays back
    trigger: s.trigger.x, touch: s.trigger.touch, disconnect: s.trigger.connected ? 0 : 1,
    striker: s.striker.x, stop: s.stop.up, lock: s.takedown.down, catch: s.latch.catch,
    magazine: s.magazine?.depth ?? spec.magazine.length,
    pressed,
    column: m ? m.rounds.length + (hand?.press ?? 0) + m.rise + pressed : 0,   // height of the rounds over the follower, in rounds
    load: s.load?.at ?? (s.loaded ? 0 : spec.magazine.way ?? 0), lift: s.lift, raise: s.bolt?.fresh ? s.slide.x : 0,   // a tube: mm that are left to the shell in the hand, the lifter pushed by it, the slide while the lifter brings a shell up
    lid: s.lid?.x ?? 0, belt: s.magazine?.laid ?? 1,                   // the feed cover, 1 = open, and the belt, 1 = it lies in the weapon
    grip: s.bolt || s.chamber ? 1 : 0                                 // the extractor holds something
  };
}

// How much of its inside can be seen: 0 = nothing is open, 1 = the slide is back, 2 = something is away from it or out of its place
export function openness(spec, s) {
  if (spec.cylinder) return s.crane.x || s.rod.x || s.load ? 2 : 0;
  if (!s.magazine || Math.abs(s.magazine.depth) > 0.05 || Object.values(s.off).some(Boolean) || s.lid?.x > 0) return 2;
  return Math.abs(s.slide.x) > 0.05 ? 1 : 0;
}

// The same read from its parts, whoever moved them, such as a replay: const open = watchOpen(spec, nodes); open()
const OPENS = { slide: 1, magazine: 2, lid: 2, crane: 2, rod: 2 };
export function watchOpen(spec, nodes) {
  const by = new Map(), watched = [];
  for (const m of spec.moves) by.set(m.part, [...by.get(m.part) ?? [], OPENS[m.by] ?? 0]);
  for (const [part, list] of by) if (nodes[part] && !list.includes(0)) watched.push([nodes[part], Math.max(...list), restOf(nodes[part])]);
  return () => {
    let most = 0;
    for (const [o, n, rest] of watched) if (n > most && (!o.visible || o.position.distanceToSquared(rest.position) > 2.5e-9 || Math.abs(o.quaternion.dot(rest.quaternion)) < 0.999999)) most = o.visible ? n : 2;
    return most;
  };
}

// The column of a magazine that lies on the table is shown by magazinePose
export function poseOf(spec, s) {
  if (spec.cylinder) return poseRevolver(spec, s);
  const pose = {}, v = valuesOf(spec, s);
  const of = part => pose[part] ??= { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], visible: true };
  follow(spec.moves, v, of);
  // What is still inside the slide goes away with it: `with` = the part it lies in
  for (const [unit, parts] of Object.entries(spec.units)) if (s.off.slide || s.off[unit]) for (const p of parts) { of(p).off = true; if (!s.off[unit]) of(p).with = spec.units.slide[0]; }
  if (s.magazine) column(spec, s.magazine.mag.state, of, v.pressed, v.belt);
  of(spec.magazine.part).visible = !!s.magazine;
  const chamber = of('round_chamber'), feed = of('round_feed');
  round(chamber, s.chamber);
  round(feed, s.bolt?.round ?? s.lifter?.round);
  if (spec.magazine.tube) round(of('round_load'), s.load?.round);
  const barrel = pose[spec.barrel.part];
  chamber.pos[2] = barrel?.pos[2] ?? 0;   // it sits in the barrel until the barrel drops
  feed.pos[2] = faceOf(spec, s.slide.x) * MM;   // it stands on the face of the slide
  if (s.lifter && !s.bolt) {   // out of the tube onto the lifter
    const { pickup } = spec.slide, k = s.lifter.k ** 2, low = along(spec.feed.height, pickup);
    feed.pos[1] = (low + (spec.magazine.at[0] - low) * k) * MM; feed.pos[2] = (faceOf(spec, pickup) + (spec.magazine.at[1] - faceOf(spec, pickup)) * k) * MM;
    feed.rot[0] = along(spec.feed.nose, pickup) * (1 - k) * RAD;
  }
  if (s.bolt?.fresh) { feed.pos[1] = along(spec.feed.height, s.slide.x) * MM; feed.rot[0] = along(spec.feed.nose, s.slide.x) * RAD; }
  return pose;
}

function poseRevolver(spec, s) {
  const pose = {}, of = part => pose[part] ??= { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], visible: true };
  follow(spec.moves, valuesOf(spec, s), of);
  s.chambers.forEach((r, i) => round(of(spec.magazine.round(i + 1)), r));
  of(spec.loader.part).visible = !!s.load;
  s.chambers.forEach((_, i) => round(of(spec.loader.round(i + 1)), s.load?.rounds[i]));
  return pose;
}

// The magazine alone, for filling it out of the weapon
export function magazinePose(spec, m) {
  const pose = {}, of = part => pose[part] ??= { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], visible: true };
  follow(spec.moves.filter(x => x.by === 'column'), { column: m.rounds.length + (m.hand?.press ?? 0) + m.rise }, of);
  column(spec, m, of, 0, 0);
  return pose;
}

function follow(moves, v, of) {
  for (const { part, by, curve, move, turn, scale, local } of moves) {
    const p = of(part), n = along(curve, v[by]);
    if (local) p.local = true;
    for (let i = 0; i < 3; i++) {
      if (move) p.pos[i] += move[i] * n * MM;
      if (turn) p.rot[i] += turn[i] * n * RAD;
      if (scale) p.scale[i] *= scale[i] ? n : 1;
    }
  }
}
const round = (p, r) => { p.visible = !!r; p.kind = r?.kind ?? ''; };

// Rounds in the magazine, 01 is the top one. After one is gone the rest rises from one place lower
// A belt: only `shown` of its rounds are in the model, the rest is in the box. laid = 1 when it lies in the weapon, 0 = it hangs out of the box, on the way its end goes over `arch` (right, up, back in mm)
function column(spec, m, of, pressed = 0, laid = 1) {
  const n = m.rounds.length, down = m.rise + (m.hand?.press ?? 0) + pressed, { belt, shown = spec.magazine.rounds } = spec.magazine;
  for (let i = 1; i <= shown; i++) {
    const p = of(spec.magazine.round(i));
    p.visible = i <= n;
    p.kind = p.visible ? m.rounds[n - i].kind : '';
    if (belt && laid < 1) {
      const k = 1 - laid * laid * (3 - 2 * laid), high = Math.sin(Math.PI * k) * (1 - (i - 1) / shown);
      Object.assign(p, { to: belt.loose(i), way: k, over: belt.arch.map(x => x * high * MM) });
      continue;
    }
    // In a curved magazine a round goes to the place of the next one instead of straight down
    if (spec.magazine.curved) { p.to = i < shown ? spec.magazine.round(i + 1) : ''; p.way = Math.min(1, down); }
    else if (spec.magazine.tube) p.pos[2] = -down * spec.magazine.pitch * MM;   // one behind another, the tube goes to the muzzle
    else p.pos[1] = -down * spec.magazine.pitch * MM;
  }
}

// Puts a pose on 3D objects, nodes = { part: Object3D }. The rest position of an object is remembered the first time.
// Parts taken off are left alone, whoever holds them places them
const RESTS = new WeakMap();
const restOf = o => {
  let rest = RESTS.get(o);
  if (!rest) RESTS.set(o, rest = { position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone(), turned: o.position.clone(), turn: o.quaternion.clone(), euler: o.rotation.clone() });
  return rest;
};
export function applyPose(nodes, pose) {
  for (const part in pose) { const { to } = pose[part]; if (to && nodes[to]) restOf(nodes[to]); }   // before anything moves
  for (const part in pose) {
    const p = pose[part], o = nodes[part];
    if (!o) continue;
    const rest = restOf(o);
    o.visible = p.visible;
    if (p.off) continue;
    // `local: true` in the pose moves along the part's own axes
    rest.turned.fromArray(p.pos);
    if (p.local) rest.turned.applyQuaternion(rest.quaternion);
    o.position.copy(rest.position).add(rest.turned);
    rest.euler.set(p.rot[0], p.rot[1], p.rot[2]);
    o.quaternion.copy(rest.quaternion).multiply(rest.turn.setFromEuler(rest.euler));
    o.scale.copy(rest.scale);
    o.scale.x *= p.scale[0]; o.scale.y *= p.scale[1]; o.scale.z *= p.scale[2];
    const next = p.to && p.way && nodes[p.to] && restOf(nodes[p.to]);
    if (next) { o.position.lerp(next.position, p.way); o.quaternion.slerp(next.quaternion, p.way); o.scale.lerp(next.scale, p.way); }
    if (p.over) o.position.add(rest.turned.fromArray(p.over));
  }
}
