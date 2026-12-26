// The last seconds of people as they really were, shown again from anywhere and at any speed: where every bone and every part of a weapon was, what was fired, what bled and what sounded. Nothing is computed again, so it always ends the same way.
//   const replay = createReplay({ fighters: { me: { person, figure, face: ['cap'] }, foe: { ... } }, roots: () => [objects], loose: () => [objects] });
//     roots = everything that moves, with all that is in it, the same objects are moved again by a replay. They count as seen even while they are hidden, such as the body of a player who fell. loose = things that come into the scene meanwhile, such as a magazine on the floor: they are hidden until they came. face = meshes of the figure that are in the way of its own eyes, moved = `moved` of an actor from createDouble: his eyes go with his body
//   replay.tap(gun.gunfire, 'shot'); replay.tap(sfx, 'play', { may: id => id !== 'hurt' });      calls that are remembered and made again at the same moment. While a replay goes on nobody else gets through to them
//   every frame, after all moved: replay.record(dt, real);        replay.clear() = from here on something else goes on
//   replay.play(from); replay.view('me' | 'foe' | null); replay.move(dt);        in frames in which the game itself stands. null = from the outside, then somebody has to give the stage a camera, see cameraman.js
//     replay.look(camera, held) puts a camera where the eyes of the one from view() were, returns { scoped, glass } for stage.eyes. From scoped 0.5 they look through a scope, then nothing of themselves is drawn
//     may(...args) = false: not remembered, as: args => args = what is remembered of them, such as where something was instead of a function that says where it is
//   extras: [{ take(into: what it gave before or null) => a moment, copy(moment) => the same in little memory, show(a, b, k) = between two of them }]        whatever draws itself and is no object, such as `tape` of a crowd (crowd.js). replay.what(n, t) = the moment of the n-th one at t
//   replay.end();        everything is as it was before play(). What the game itself took off or put on meanwhile, such as another weapon that was still loading, stays as the game wanted it
//   const clip = replay.cut(from, to, { every: 1 });        puts these moments aside, each or every second one, in as little memory as they need, and the recording begins again. replay.use(clip) = everything above works with it, null = with what is being recorded. replay.free(clip) = nobody wants it any more
//   const clip = replay.keep(from, to, { every: 1 });        the same while the recording goes on: a few moments are put aside with each new one, so nobody feels it. `to` may still come. clip.done = it is whole, replay.settle() = all of them now, as far as they got
// Memory is taken once, so recording costs about as much as going through the objects 60 times a second.
import * as THREE from 'three';

const SIZE = 10, EYE = 9, POINTS = ['chest', 'head'], { min, max } = Math;   // numbers of one object: place, turn, size
const HIDDEN = 1, FREE = 2, PACKS = 4;   // PACKS = moments that keep() puts aside with every new one

function copied(a) {
  if (a?.isVector3 || a?.isQuaternion) return a.clone();
  if (!a || typeof a !== 'object' || Object.getPrototypeOf(a) !== Object.prototype) return a;   // a mesh, a list
  const out = {};
  for (const k in a) { const v = a[k]; out[k] = v?.isVector3 || v?.isQuaternion ? v.clone() : v; }
  return out;
}

// rate = moments kept in a second, seconds = how many of them
export function createReplay({ fighters, roots, loose = () => [], rate = 60, seconds = 10, extras = [] }) {
  const most = Math.ceil(rate * seconds), own = { ring: [], first: 0, count: 0, size: most, acts: [] }, names = Object.keys(fighters), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), other = new THREE.Quaternion(), eye = new THREE.PerspectiveCamera(), taps = [];
  let tape = own, large = 256, time = 0, clock = 0, waiting = [], playing = false, at = 0, next = 0, viewed = null, live = null, shown = null, dressed = '';
  let scattered = [], jobs = [];   // jobs = what keep() still puts aside
  const lain = new WeakMap(), strewn = new Set(), layers = new Map(), seen = new Map(), parents = new Map(), placed = new Map();   // how things were before the replay, placed = in what the replay left them
  const nth = i => tape.ring[(tape.first + i) % tape.size];
  const fresh = () => ({ t: 0, real: 0, nodes: [], flags: new Uint8Array(large), ups: new Int16Array(large), data: new Float32Array(large * SIZE), n: 0, eyes: new Float32Array(names.length * EYE), glass: names.map(() => null), scoped: names.map(() => 0), points: new Float32Array(names.length * POINTS.length * 3), loose: null, more: extras.map(() => null) });

  function put(m, o, up = -1) {
    if (m.n === m.flags.length) { const f = new Uint8Array(m.n * 2), u = new Int16Array(m.n * 2), d = new Float32Array(m.n * 2 * SIZE); f.set(m.flags); u.set(m.ups); d.set(m.data); m.flags = f; m.ups = u; m.data = d; large = Math.max(large, m.n * 2); }
    const i = m.n++, { data } = m;
    let k = i * SIZE, { position: a, quaternion: b, scale: c } = o;
    if (!o.matrixAutoUpdate) { o.matrix.decompose(p, q, s); a = p; b = q; c = s; }
    m.nodes[i] = o; m.ups[i] = up; m.flags[i] = (o.visible || up < 0 ? 0 : HIDDEN) | (o.matrixAutoUpdate ? 0 : FREE);
    data[k++] = a.x; data[k++] = a.y; data[k++] = a.z; data[k++] = b.x; data[k++] = b.y; data[k++] = b.z; data[k++] = b.w; data[k++] = c.x; data[k++] = c.y; data[k] = c.z;
    if (!o.visible && up >= 0) return;
    const { children } = o;
    for (let j = 0; j < children.length; j++) put(m, children[j], i);
  }
  function take(m) {
    m.t = time; m.real = clock; m.n = 0;
    for (const o of roots()) put(m, o);
    m.nodes.length = m.n;
    names.forEach((name, i) => {
      const { person, figure, moved } = fighters[name], e = m.eyes, k = i * EYE, { scoped, glass } = person.see(eye);
      p.copy(eye.position); q.copy(eye.quaternion);
      const by = moved?.();
      if (by) { p.applyMatrix4(by); q.premultiply(other.setFromRotationMatrix(by)); }
      p.toArray(e, k); q.toArray(e, k + 3); e[k + 7] = eye.fov; e[k + 8] = person.heldCamera.fov;
      m.scoped[i] = scoped; m.glass[i] = glass;
      POINTS.forEach((part, j) => figure.one.parts[part].toArray(m.points, (i * POINTS.length + j) * 3));
    });
    const list = loose();
    // What lies still is the same thing in every moment, so a floor full of magazines takes no memory
    const now = list.map(o => { const l = lain.get(o); if (l && l.up === o.parent && l.p.equals(o.position) && l.q.equals(o.quaternion)) return l; const it = { o, up: o.parent, p: o.position.clone(), q: o.quaternion.clone() }; lain.set(o, it); return it; });
    if (now.length !== scattered.length || now.some((l, i) => l !== scattered[i])) scattered = now;
    m.loose = scattered.length ? scattered : null;
    for (let i = 0; i < extras.length; i++) m.more[i] = extras[i].take(m.more[i]);
    return m;
  }

  // Without the memory it does not need. What is the same as in the one before is shared with it
  function packed(m, was) {
    const same = was && alike(was, m);
    return { ...m, nodes: same ? was.nodes : m.nodes.slice(), flags: same ? was.flags : m.flags.slice(0, m.n), ups: same ? was.ups : m.ups.slice(0, m.n), data: m.data.slice(0, m.n * SIZE), eyes: m.eyes.slice(), points: m.points.slice(), glass: [...m.glass], scoped: [...m.scoped], more: m.more.map((e, i) => extras[i].copy(e)) };
  }

  // Puts more moments of a clip aside. all = as far as the recording goes
  function further(job, all = false) {
    const { clip, to, every } = job, { ring } = clip;
    let lo = 0, hi = own.count;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (own.ring[(own.first + mid) % most].t > job.at) hi = mid; else lo = mid + 1; }
    const nthOwn = i => own.ring[(own.first + i) % most];
    for (let n = 0; lo < own.count && (all || n < PACKS); lo++, n++) {
      const m = nthOwn(lo), last = lo === own.count - 1;
      if (m.t > to) { job.over = true; break; }
      if (last && !all) break;   // whether something changes after it is not known yet
      if (job.n++ % every === 0 || last || nthOwn(lo + 1).t > to || !alike(m, nthOwn(lo + 1)) || lo && !alike(m, nthOwn(lo - 1))) ring.push(packed(m, ring.at(-1)));
      job.at = m.t;
    }
    clip.count = clip.size = ring.length;
    if (!all && !job.over) return false;
    clip.acts = own.acts.filter(a => a.t >= job.from && a.t <= to); clip.done = true;
    return true;
  }

  // The moments around t and how far it is between them
  function near(t) {
    let lo = 0, hi = tape.count - 1;
    if (t <= nth(0).t) return [nth(0), nth(0), 0];
    if (t >= nth(hi).t) return [nth(hi), nth(hi), 0];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (nth(mid).t <= t) lo = mid; else hi = mid; }
    const a = nth(lo), b = nth(hi);
    return [a, b, (t - a.t) / (b.t - a.t || 1)];
  }
  const alike = (a, b) => { if (a === b) return true; if (a.n !== b.n) return false; for (let i = 0; i < a.n; i++) if (a.nodes[i] !== b.nodes[i] || a.flags[i] !== b.flags[i]) return false; return true; };
  const remember = o => { if (!seen.has(o)) { seen.set(o, o.visible); parents.set(o, o.parent); placed.set(o, o.parent); layers.set(o, o.layers.mask); } };
  // Somebody else moved it since: that is how it will be after the replay
  const notice = o => { if (o.parent !== placed.get(o)) { parents.set(o, o.parent); placed.set(o, o.parent); } };
  const putInto = (o, up) => { up.add(o); placed.set(o, up); };
  const whole = m => m.nodes.every((o, i) => m.ups[i] < 0 || o.parent === m.nodes[m.ups[i]]);
  const peeps = m => !!viewed && !fighters[viewed].figure.own && m.scoped[names.indexOf(viewed)] >= 0.5;   // through the scope of somebody whose whole body is there
  // Which things there are: another weapon may be in the hand by now. Children of what moves that were not there are hidden
  function dress(m) {
    const there = new Set(m.nodes), face = viewed && !fighters[viewed].figure.own ? fighters[viewed].face ?? [] : [], body = viewed && fighters[viewed].figure.body.root, own = !!viewed && !!fighters[viewed].figure.own, away = peeps(m) ? [body, fighters[viewed].person.hand] : [];
    m.nodes.forEach((o, i) => {
      remember(o); notice(o);
      const up = m.nodes[m.ups[i]];
      if (up && o.parent !== up) putInto(o, up);
      o.visible = !(m.flags[i] & HIDDEN) && (own || !o.userData.inside) && !(face.includes(o.name) && within(o, body)) && !away.includes(o);
      if (o.isMesh || o.isPoints || o.isSprite || o.isLine) o.layers.mask = own ? layers.get(o) : 1;
    });
    for (const o of m.nodes) if (o.visible) for (const c of o.children) if (!there.has(c)) { remember(c); c.visible = false; }
  }
  const within = (o, root) => { for (; o; o = o.parent) if (o === root) return true; return false; };

  function apply(a, b, k, plain = false) {
    const same = a === b || alike(a, b);
    const how = `${viewed} ${peeps(a)}`;
    if (!plain && !(shown && alike(shown, a) && dressed === how && whole(a))) { dress(a); shown = a; dressed = how; }
    for (let i = 0; i < a.n; i++) {
      const o = a.nodes[i], n = i * SIZE, free = a.flags[i] & FREE, A = a.data, B = same ? b.data : A;
      const P = free ? p : o.position, Q = free ? q : o.quaternion, S = free ? s : o.scale;
      P.set(A[n] + (B[n] - A[n]) * k, A[n + 1] + (B[n + 1] - A[n + 1]) * k, A[n + 2] + (B[n + 2] - A[n + 2]) * k);
      Q.set(A[n + 3], A[n + 4], A[n + 5], A[n + 6]);
      if (k && same) Q.slerp(other.set(B[n + 3], B[n + 4], B[n + 5], B[n + 6]), k);
      S.set(A[n + 7], A[n + 8], A[n + 9]);
      if (free) o.matrix.compose(P, Q, S);
    }
    for (const o of roots()) o.updateMatrixWorld(true);
    for (let i = 0; i < extras.length; i++) extras[i].show(a.more[i], b.more[i], k);
  }
  function scatter(m) {
    for (const { o, up } of m.loose ?? []) if (!o.parent && up) { remember(o); notice(o); putInto(o, up); }   // it was tidied away since then
    for (const o of new Set([...loose(), ...m.loose?.map(l => l.o) ?? [], ...strewn])) {
      strewn.add(o);
      remember(o);
      const it = m.loose?.find(l => l.o === o);
      o.visible = !!it;
      if (it) { o.position.copy(it.p); o.quaternion.copy(it.q); }
    }
  }

  const replay = {
    get on() { return playing; }, get at() { return at; },
    get time() { return time; },                                  // of the recording, s: now
    get since() { return tape.count ? nth(0).t : time; },              // the oldest moment that is still there
    get until() { return tape.count ? nth(tape.count - 1).t : time; },
    // may(...args) = false: this call is not remembered.
    tap(object, name, { may = () => true, as = args => args } = {}) {
      const run = object[name];
      if (typeof run !== 'function') throw new Error(`There is no "${name}" to be remembered`);
      const mine = object[name] = function (...args) {
        if (playing) return undefined;
        if (own.count && may(...args)) waiting.push({ t: 0, run, object, args: as(args).map(copied) });
        return run.apply(object, args);
      };
      taps.push(() => { if (object[name] === mine) object[name] = run; });
    },
    // dt = of the world that is recorded, real = how long it really took
    record(dt, real = dt) {
      if (playing) return;
      tape = own;
      time += dt; clock += real;
      for (const a of waiting) a.t = time;
      if (waiting.length) { own.acts.push(...waiting); waiting = []; }
      if (own.count && time - nth(own.count - 1).t < 1 / rate - 1e-4) return;
      if (own.count === most) own.first = (own.first + 1) % most; else own.count++;
      const i = (own.first + own.count - 1) % most;
      take(own.ring[i] ??= fresh());
      jobs = jobs.filter(job => !further(job));
      while (own.acts.length && own.acts[0].t < nth(0).t) own.acts.shift();
    },
    clear() { if (playing) replay.end(); tape = own; own.first = own.count = 0; own.acts = []; waiting = []; jobs = []; },
    cut(from = replay.since, to = replay.until, { every = 1 } = {}) {
      if (playing) replay.end();
      tape = own;
      const near = 1.5 / rate, inside = [], { acts } = own;
      for (let i = 0; i < own.count; i++) { const m = nth(i); if (m.t >= from - near && m.t <= to + near) inside.push(m); }
      const ring = [];
      // Where something came or went both moments stay, there is nothing between them
      inside.forEach((m, i) => { if (i % every === 0 || i === inside.length - 1 || !alike(m, inside[i - 1]) || !alike(m, inside[i + 1])) ring.push(packed(m, ring.at(-1))); });
      replay.clear();
      return { ring, first: 0, count: ring.length, size: ring.length, acts: acts.filter(a => a.t >= from && a.t <= to) };
    },
    keep(from = replay.since, to = replay.until, { every = 1 } = {}) {
      const near = 1.5 / rate, clip = { ring: [], first: 0, count: 0, size: 1, acts: [], done: false };
      jobs.push({ clip, from: from - near, to: to + near, every, at: from - near, n: 0, over: false });
      return clip;
    },
    settle() { for (const job of jobs.splice(0)) further(job, true); },
    what(n, t) { return tape.count ? near(t)[0].more[n] : null; },
    use(clip = null) { if (playing) replay.end(); tape = clip ?? own; },
    free(clip) { jobs = jobs.filter(j => j.clip !== clip); if (tape === clip) replay.use(); clip.ring = []; clip.count = 0; clip.acts = []; },
    // The moment that was `real` s before the moment t for who was there, however slowly the world went meanwhile
    before(t, real) { const [a, b, k] = near(t), to = a.real + (b.real - a.real) * k - real; for (let i = tape.count - 1; i > 0; i--) if (nth(i).t <= t && nth(i).real <= to) return nth(i).t; return replay.since; },
    // How much the eyes of somebody are rolled aside at most, rad: a view through them that goes around is not nice to look at
    rolled(name, from, to) {
      const n = names.indexOf(name) * EYE + 3;
      let most = 0;
      for (let i = 0; i < tape.count; i++) { const m = nth(i); if (m.t >= from && m.t <= to) { p.set(0, 1, 0).applyQuaternion(q.fromArray(m.eyes, n)); s.set(1, 0, 0).applyQuaternion(q); most = max(most, Math.abs(Math.atan2(s.y, p.y))); } }
      return most;
    },
    // Where somebody was: [[x, y, z], ...], one for each `step` s. part = 'chest' or 'head'
    path(name, part, from, to, step) {
      const k = (names.indexOf(name) * POINTS.length + POINTS.indexOf(part)) * 3, list = [];
      for (let i = 0, n = Math.round((to - from) / step); i <= n; i++) { const [a, b, x] = near(from + i * step); list.push([0, 1, 2].map(j => a.points[k + j] + (b.points[k + j] - a.points[k + j]) * x)); }
      return list;
    },
    play(from = replay.since) {
      if (playing || !tape.count) return false;
      live = take(fresh()); live.nodes.forEach(remember);
      playing = true; shown = null; viewed = null;
      at = max(replay.since, min(replay.until, from)); next = tape.acts.findIndex(a => a.t > at); if (next < 0) next = tape.acts.length;
      replay.move(0);
      return true;
    },
    // Through whose eyes it is seen, null = from the outside
    view(name = null) { viewed = name; },
    // Further by dt s of what was recorded. false = that was all
    move(dt) {
      if (!playing) return false;
      at = min(replay.until, at + dt);
      const [a, b, k] = near(at);
      apply(a, b, k); scatter(a);
      for (const { acts } = tape; next < acts.length && acts[next].t <= at; next++) { const { run, object, args } = acts[next]; try { run.apply(object, args); } catch (e) { console.error(e); } }
      return at < replay.until;
    },
    look(camera, held = null) {
      const i = max(0, names.indexOf(viewed)), n = i * EYE, [a, b, k] = near(at), A = a.eyes, B = b.eyes, mix = j => A[n + j] + (B[n + j] - A[n + j]) * k;
      camera.position.set(mix(0), mix(1), mix(2));
      camera.quaternion.fromArray(A, n + 3).slerp(other.fromArray(B, n + 3), k);
      camera.fov = mix(7); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      if (held) { held.position.copy(camera.position); held.quaternion.copy(camera.quaternion); held.fov = mix(8); held.aspect = camera.aspect; held.updateProjectionMatrix(); held.updateMatrixWorld(); }
      const from = a.glass[i], to = b.glass[i];   // the lines keep to the angle the camera has now
      return { scoped: a.scoped[i], glass: from && { ...from, open: to ? from.open + (to.open - from.open) * k : from.open, angle: Math.tan(camera.fov * Math.PI / 360) } };
    },
    end() {
      if (!playing) return;
      playing = false; viewed = null;
      for (const o of parents.keys()) notice(o);
      for (const [o, up] of parents) if (up && o.parent !== up) up.add(o); else if (!up && o.parent) o.removeFromParent();
      apply(live, live, 0, true);
      for (const { o, p, q } of live.loose ?? []) { o.position.copy(p); o.quaternion.copy(q); }
      for (const [o, was] of seen) o.visible = was;
      for (const [o, mask] of layers) o.layers.mask = mask;
      for (const map of [seen, parents, placed, layers, strewn]) map.clear();
      live = shown = null;
    },
    dispose() { replay.end(); for (const off of taps) off(); }
  };
  return replay;
}
