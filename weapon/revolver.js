// A revolver with a cylinder that swings out, as a machine: one state, moved by small fixed steps. No graphics and no sound, runs in Node.
// It is used by the same things as createPistol(), so its state has all they read: `magazine` = the cylinder seen as one, chamber, slide and stop are always the same.
// Lengths are in mm, angles in degrees, time in s. Numbers from 0 to 1: crane.x = how far the cylinder is swung out, hammer.x = how far the hammer is back, latch.catch = the thumb on the latch.
// Chambers keep their numbers and turn with the cylinder: number `index` is behind the barrel. A pull of the trigger first brings the next one there, then lets the hammer go
import { createBus } from './events.js';
import { createMagazine, makeRound } from './magazine.js';
import { along } from './pose.js';

const STEP = 1 / 8000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const toward = (v, to, by) => v < to ? Math.min(to, v + by) : Math.max(to, v - by);
const round8 = (i, n) => (i % n + n) % n;

export function newRevolver(spec) {
  const chambers = Array(spec.cylinder.chambers).fill(null), live = () => chambers.filter(r => r?.kind === 'live');
  // The cylinder as a magazine that never leaves the weapon
  const mag = { get count() { return live().length; }, get full() { return live().length === chambers.length; }, get state() { return { rounds: live(), hand: null, rise: 0 }; } };
  return {
    t: 0, shots: 0, auto: false,
    trigger: { x: 0, v: 0, finger: null, touch: 0, connected: true },   // connected = it moves the hammer, false after a shot until it is let forward
    hammer: { x: 0, v: 0, cocked: false, fall: 0, hand: null },         // fall = time left until it hits, hand = { to, speed } of a thumb
    cylinder: { turn: 0, v: 0, index: 0, ready: false, still: false },  // ready = the next chamber is already behind the barrel, still = a hand holds it so that the chambers are where they should be
    chambers,                                                           // round | null by the number of the chamber
    crane: { x: 0, v: 0, hand: null },
    latch: { catch: 0, press: false },
    rod: { x: 0, v: 0, hand: null, quick: false },                      // the ejector rod, quick = the last push was a real hit
    load: null,                                                         // a speedloader in the hand: { rounds, at, v, to, speed }, at = mm that are left to its place behind the cylinder, no rounds = it is empty
    bullet: 0,
    magazine: { mag, depth: 0, v: 0, seated: true, falling: false, tries: 1, hand: null },
    // Always the same, for those who know only pistols
    slide: { x: 0, v: 0, hand: null, open: false, peak: 0, byHand: false, rest: true, coming: false, fed: false, kick: 0 },
    stop: { held: false, up: 0, thumb: 0 }, striker: { set: true, x: 0, v: 0, fall: 0 }, chamber: null, bolt: null, lifter: null, loaded: false, lift: 0,
    takedown: { down: 0, press: false, open: false, hand: null }, off: {}, check: ''
  };
}

export function feelRevolver(spec, s) {
  const { trigger: T, crane: C } = spec, g = s.trigger;
  return {
    trigger: g.connected ? clamp(g.x / T.break, 0, 1) : 0.1 * clamp(g.x / T.travel, 0, 1), triggerSpeed: Math.abs(g.v) / T.back,
    slide: s.hammer.x, slideSpeed: Math.abs(s.crane.v) / C.fast,
    magazine: 0, magazineSpeed: 0, magazineLoad: s.magazine.mag.state.rounds.length / spec.magazine.rounds
  };
}

export function createRevolver(spec, { bus = createBus(), random = Math.random, state = newRevolver(spec) } = {}) {
  const T = spec.trigger, H = spec.hammer, C = spec.cylinder, W = spec.crane, R = spec.rod, L = spec.loader, N = C.chambers, ANGLE = 360 / N;
  let s = state, debt = 0;
  const say = (name, data) => bus.emit(name, { t: s.t, ...data });
  const refuse = (what, why) => { say('refused', { what, why }); return false; };
  const hit = (speed, full) => ({ speed: Math.abs(speed), force: clamp(Math.abs(speed) / full, 0, 1) });
  const closed = () => s.crane.x === 0, top = () => s.chambers[round8(s.cylinder.index, N)];

  // Everything a hand moves starts slowly and then keeps its speed
  function led(part, dt, soft = 0.03) {
    const { to, speed } = part.hand, way = Math.sign(to - part.x), before = part.x;
    part.v = toward(part.v, way * speed, speed / soft * dt);
    part.x += part.v * dt;
    if (way === 0 || (to - part.x) * way <= 0) part.x = to;
    if (part.x === before) part.v = 0;
  }

  function moveTrigger(dt) {
    const g = s.trigger, h = s.hammer, before = g.x;
    // A cocked hammer holds the trigger halfway back
    const rest = h.cocked ? T.single : h.hand ? T.single * h.x : 0, most = closed() ? T.travel : T.blocked;
    const to = Math.min(most, Math.max(rest, g.finger ? g.finger.to : 0));
    g.x = to > g.x ? toward(g.x, to, (g.finger?.speed ?? T.back) * dt) : toward(g.x, to, T.back * dt);
    g.v = (g.x - before) / dt;
    g.touch = toward(g.touch, g.finger ? 1 : 0, dt / 0.01);
    if (!closed() && before < T.blocked && g.x >= T.blocked && g.finger) say('trigger-dead', { ...hit(g.v, T.fast), on: 'open' });
    if (g.x <= T.reset && !h.cocked && !h.hand && h.fall <= 0) {
      if (!g.connected && before > T.reset) say('trigger-reset', hit(g.v, T.back));
      g.connected = true;
      if (g.x === 0) s.cylinder.ready = false;
    }
    if (!g.connected || h.fall > 0 || h.hand || !closed()) return;
    if (g.x >= (h.cocked ? T.light : T.break)) {
      say('sear-break', { ...hit(g.v, T.fast), light: h.cocked, precision: h.cocked ? 1 : 1 - 0.5 * clamp(g.v / T.fast, 0, 1) });
      g.connected = false; h.cocked = false; h.fall = H.fall;
    }
  }

  function moveHammer(dt) {
    const h = s.hammer, before = h.x;
    if (h.fall > 0) {
      h.fall -= dt;
      h.x = clamp(h.fall / H.fall, 0, 1) ** 0.5 * Math.max(H.high, 0);
      if (h.fall <= 0) { h.fall = 0; h.x = 0; strike(); }
    } else if (h.hand) {
      led(h, dt, 0.05);
      if (h.hand.to === 1 && h.x >= 1 && !h.cocked) { h.cocked = true; h.hand = null; say('hammer-cock', { ...hit(h.v, H.fast), precision: 1 }); }
      else if (h.hand?.to === 0 && h.x <= 0) { h.hand = null; say('hammer-down', { force: 0.2, precision: 1 }); }
    } else if (h.cocked) h.x = 1;
    else h.x = s.trigger.connected && closed() ? along(H.pull, s.trigger.x) : toward(h.x, 0, dt / H.fall);
    h.v = (h.x - before) / dt;
  }

  function moveCylinder(dt) {
    const c = s.cylinder, h = s.hammer, before = c.turn;
    if (closed()) {
      // The hand of the lockwork turns it while the hammer goes back, by the trigger or by a thumb. Let go halfway it stays there, the next pull goes on from it
      const k = h.fall > 0 || !s.trigger.connected && !h.hand ? 0 : along(C.pull, h.x);
      if (k > 0 && !c.ready && !(h.hand?.to === 0)) {
        const moved = ANGLE * c.index + 0.01;
        c.turn = Math.max(c.turn, ANGLE * (c.index + k));
        if (before <= moved && c.turn > moved) say('cylinder-start', { force: 0.3 });
        if (k >= 1) { c.index++; c.ready = true; c.turn = ANGLE * c.index; say('cylinder-lock', hit(c.v || ANGLE / 0.08, C.fast)); }
      }
    } else if (s.crane.x < 0.25 && s.crane.v < 0 || c.still) {   // it settles with a chamber behind the barrel, or as a hand holds it
      const to = Math.round(c.turn / ANGLE);
      c.turn += (to * ANGLE - c.turn) * Math.min(1, dt * 40);
      c.index = to; c.v = 0;
    } else {
      c.turn += c.v * dt;
      c.v = toward(c.v, 0, (C.friction + Math.abs(c.v) * C.drag) * dt);
      if (Math.floor(c.turn / ANGLE) !== Math.floor(before / ANGLE)) say('cylinder-tick', hit(c.v, C.free));
    }
    if (closed()) c.v = (c.turn - before) / dt;
  }

  function strike() {
    const r = top();
    if (r?.kind !== 'live') { say('dry-fire', { on: r ? 'case' : 'empty', force: r ? 0.6 : 0.7 }); return; }
    r.kind = 'case';
    s.shots++;
    s.bullet = 2 * spec.barrel.length / spec.bullet.speed;
    say('fire', { shot: s.shots, force: 1, last: !s.magazine.mag.count, speed: spec.bullet.speed });
  }

  function moveCrane(dt) {
    const c = s.crane, before = c.x;
    if (!c.hand) { c.v = 0; return; }
    if (before === 0 && c.hand.to > 0 && !s.latch.press) return;
    if (c.hand.to < 1 && (s.rod.x > 0.5 || s.load && s.load.at < L.free)) return;   // something is still in the way
    led(c, dt, 0.05);
    if (before === 0 && c.x > 0) { s.cylinder.v = 0; say('cylinder-out', { force: 0.4 }); }
    if (before < 1 && c.x >= 1) say('cylinder-open', hit(c.v || c.hand.speed, W.fast));
    if (before > 0 && c.x <= 0) {
      const { v } = c, y = s.cylinder;
      c.x = 0; c.v = 0; c.hand = null; y.index = Math.round(y.turn / ANGLE); y.turn = y.index * ANGLE; y.ready = y.still = false;
      say('cylinder-shut', { ...hit(v, W.fast), rounds: s.magazine.mag.count, full: s.magazine.mag.full, precision: 1 });
    }
  }

  // The rod pushes the star and that takes everything by the rims. Only a quick push over the whole way throws it out
  function moveRod(dt) {
    const r = s.rod, before = r.x;
    if (r.hand) led(r, dt, 0.012);
    else if (r.x > 0) { r.v = -R.back; r.x = Math.max(0, r.x + r.v * dt); if (r.x === 0) { r.v = 0; say('rod-back', { force: r.quick ? 0.7 : 0.3 }); } }
    else r.v = 0;
    if (before < R.travel && r.x >= R.travel) {
      r.quick = r.v >= R.quick;
      const out = s.chambers.map((round, i) => ({ round, i })).filter(o => o.round);
      say('rod-end', hit(r.v, R.fast));
      if (r.quick && out.length) {
        s.chambers.fill(null);
        say('rounds-out', { out, count: out.length, live: out.some(o => o.round.kind === 'live'), ...hit(r.v, R.fast), precision: 1 });
      }
    }
  }

  function moveLoad(dt) {
    const l = s.load;
    if (!l) return;
    const before = l.at, way = Math.sign(l.to - l.at);
    l.v = toward(l.v, way * l.speed, l.speed / 0.04 * dt);
    l.at += l.v * dt;
    if (way === 0 || (l.to - l.at) * way <= 0) { l.at = l.to; l.v = 0; }
    if (before > L.nose && l.at <= L.nose && l.rounds.length) say('loader-start', hit(before - l.at ? (before - l.at) / dt : 0, L.fast));
    if (before > 0 && l.at <= 0) say('loader-seat', hit((before - l.at) / dt, L.fast));
  }

  function step(dt) {
    s.t += dt;
    if (s.bullet > 0 && (s.bullet -= dt) <= 0) { s.bullet = 0; say('bullet-exit', { speed: spec.bullet.speed, force: 1 }); }
    moveTrigger(dt); moveHammer(dt); moveCylinder(dt); moveCrane(dt); moveRod(dt); moveLoad(dt);
    s.latch.catch = toward(s.latch.catch, s.latch.press ? 1 : 0, dt / 0.04);
  }

  const weapon = {
    spec, bus,
    get state() { return s; },
    set state(v) { s = v; debt = 0; },
    on: bus.on,
    update(dt) { debt += dt; while (debt >= STEP - 1e-9) { step(STEP); debt -= STEP; } },
    magazine(rounds) { return createMagazine(spec.magazine, { rounds, bus, clock: () => s.t }); },

    pull(x = T.travel, speed = T.pull) {
      if (!s.trigger.finger) say('trigger-touch', {});
      s.trigger.finger = { to: clamp(x, 0, T.travel), speed };
    },
    free() { if (s.trigger.finger) { s.trigger.finger = null; say('trigger-free', {}); } },

    // ---- the hammer by a thumb: speed in whole ways per second ----
    cock(speed = 8) { if (!closed() || s.hammer.cocked || s.hammer.fall > 0) return false; s.hammer.hand = { to: 1, speed }; return true; },
    lower(speed = 4) { if (!s.hammer.cocked) return false; s.hammer.cocked = false; s.hammer.hand = { to: 0, speed }; return true; },

    // ---- the cylinder: the thumb on the latch, then a push. 1 = out, 0 = in, speed in whole ways per second ----
    catch(on) { if (on && !s.latch.press && closed()) say('cylinder-latch', { force: 0.4 }); s.latch.press = on; },
    swing(to = 1, speed = 6) {
      if (to > 0 && closed() && (!s.latch.press || s.hammer.x > 0)) return refuse('cylinder', s.latch.press ? 'hammer' : 'latch');
      s.crane.hand = { to, speed };
      return true;
    },
    // Degrees per second, only while it is out
    spin(speed) { if (closed()) return refuse('cylinder', 'closed'); s.cylinder.still = false; s.cylinder.v = speed; return true; },
    still(on = true) { s.cylinder.still = on; },

    // ---- the ejector rod: how deep in mm, mm/s ----
    rod(x = R.travel, speed = R.hand) { if (s.crane.x < 1) return refuse('rod', 'closed'); s.rod.hand = { to: clamp(x, 0, R.travel), speed }; return true; },

    // ---- a speedloader: a hand takes a full one, feed() brings it, release() lets the rounds go into the chambers, toss() drops it ----
    loader(rounds = N) { s.load = { rounds: Array.from({ length: rounds }, makeRound), at: L.way, v: 0, to: L.way, speed: 0 }; s.cylinder.still = true; },
    feed(to = 0, speed = L.hand) {
      if (!s.load) return;
      // It goes in only behind an open and empty cylinder
      const low = s.load.rounds.length && (s.crane.x < 1 || s.chambers.some(Boolean)) ? L.nose : 0;
      Object.assign(s.load, { to: clamp(to, low, L.way), speed });
    },
    release() {
      const l = s.load;
      if (!l?.rounds.length || l.at > 0.5) return refuse('rounds', 'loader');
      l.rounds.forEach((round, i) => { s.chambers[i] = round; });
      l.rounds = [];
      say('rounds-in', { count: s.magazine.mag.count, full: s.magazine.mag.full, force: 0.6, precision: 1 });
      return true;
    },
    toss() { if (!s.load) return; const rounds = s.load.rounds.length; s.load = null; s.cylinder.still = false; if (rounds || !L.bare) say('magazine-out', { part: L.part, rounds, byHand: false, precision: 1, force: 0.3 }); },

    // ---- what only pistols have. A hand lets go of whatever it moved ----
    grab: () => false, drag() {}, thumb() {}, insert: () => false, push() {}, letMagazine() {}, shell: () => false, unlock: () => false, turn() {},
    let() { s.crane.hand = s.rod.hand = null; if (s.hammer.hand) { s.hammer.hand = null; } },
    blocked: () => 'whole', take: part => refuse(part, 'whole'), put: part => refuse(part, 'on'),

    feel: () => feelRevolver(spec, s),
    get ready() { return closed() && s.chambers[round8(s.cylinder.index + (s.cylinder.ready ? 0 : 1), N)]?.kind === 'live'; }
  };
  // Straight into a situation, without events: { rounds, chamber: true = one more, for those who count as with a pistol, empty: true = nothing in the other chambers instead of fired cases, open, cocked }
  weapon.set = ({ rounds = N, chamber = false, empty = false, open = false, cocked = false } = {}) => {
    s = newRevolver(spec); debt = 0;
    const live = Math.min(N, rounds + (chamber ? 1 : 0));
    // The next ones to come are the live ones
    for (let i = 0; i < N; i++) { const round = i < live ? makeRound() : empty ? null : { ...makeRound(), kind: 'case' }; s.chambers[(i + (cocked ? 0 : 1)) % N] = round; }
    if (open) s.crane.x = 1;
    if (cocked) { s.hammer.cocked = true; s.hammer.x = 1; s.trigger.x = T.single; s.cylinder.ready = true; }
    return weapon;
  };
  return weapon;
}
