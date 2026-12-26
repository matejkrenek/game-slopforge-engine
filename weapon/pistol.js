// A self-loading pistol as a machine: one state, moved by small fixed steps. No graphics and no sound, runs in Node.
// Everything that makes one pistol different from another is in `spec` (format in README.md, Weapons). Lengths are in mm, time in s, forces in N, mass in kg.
// slide.x is how far back the slide is: 0 = closed, below 0 = on its way off the front of the rails
// A self-loading rifle is the same machine, its bolt carrier is the slide: `striker.cam` for a hammer that the carrier pushes down, `set({ auto: true })` for automatic fire,
// `slide.stop` beyond `travel` when nothing holds it open
// A pump-action shotgun too, its forend is the slide: `slide.manual` = no gas moves it, only a hand, `slide.release` = where a shell comes out of the tube onto the lifter,
// `magazine.tube` = the magazine stays in the weapon and shells go into it one by one, by shell() and feed()
// `slide.notch` = the empty magazine does not hold it open at `slide.stop`, only a hand that turns the charging handle up into a notch there: thumb(1), and thumb(-1) knocks it out of it
// `slide.sear` = it shoots from an open bolt: the sear holds the slide back there, the trigger lets it go and the shot comes when it is closed. Nothing waits in the chamber then
// `lid` = a feed cover over the way of the rounds, moved by lid(), `magazine.belt` = they come in a belt that has to be laid into the weapon by belt(). The slide takes a round only from a belt that is laid, under a cover that is shut
import { createBus } from './events.js';
import { createMagazine, makeRound } from './magazine.js';
import { along } from './pose.js';

export const STEP = 1 / 8000;   // the slide is back in about 8 ms, so steps must be much shorter than a frame
const GRAVITY = 9810;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const toward = (v, to, by) => v < to ? Math.min(to, v + by) : Math.max(to, v - by);

export function newState(spec) {
  return {
    t: 0, shots: 0,
    auto: false,                                       // shoots as long as the trigger is held
    slide: { x: 0, v: 0, hand: null, open: false, peak: 0, byHand: false, rest: true, coming: false, fed: false, kick: 0, held: false, handle: 0 },   // hand = { to, speed }; open = has left the closed position; peak = how far back it got, coming = being put on the rails, kick = how a shot speeds it up, held = by `sear`, handle = how far back a charging handle of its own is, with an open bolt it goes home while the bolt stays
    stop: { held: false, up: 0, thumb: 0 },            // slide stop: thumb 1 = pushed up, -1 = pressed down
    trigger: { x: 0, v: 0, finger: null, touch: 0, connected: true },   // finger = { to, speed }
    striker: { set: true, x: spec.striker.stroke * spec.striker.preset, v: 0, fall: 0 },       // set = held by the trigger bar; x = how far it is pulled back against the slide; fall = time left until it hits, 0 = not falling
    chamber: null,                                     // round in the chamber
    bolt: null,                                        // round on the face of the slide: { round, fresh }
    lifter: null,                                      // round that waits below the slide: { round, k }, k = 1 in the tube, 0 on the lifter
    load: null,                                        // round that a hand brings to the tube: { round, at, to, speed }, at = mm that are left
    loaded: false,                                     // the last one went in and the hand is still there
    lift: 0,                                           // 1 = the lifter is pushed out of its way
    bullet: 0,                                         // time left in the barrel
    magazine: null,                                    // { depth (0 = in), v, seated, hand, tries, mag, laid }, laid = 1 when its belt lies in the weapon, 0 = it hangs out of the box
    lid: { x: 0, to: 0, speed: 0 },                    // feed cover, 0 = shut, 1 = open
    lay: null,                                         // a hand lays the belt: { to, speed }
    latch: { catch: 0, press: false },                 // magazine catch
    takedown: { down: 0, press: false, open: false, hand: null },  // slide lock, hand = how far a hand turns the lever
    off: {},                                           // what is taken off: { slide: true }
    check: ''                                          // after putting together: 'cycle', then 'trigger', then ''
  };
}

// What hands feel and sound follows, 0 to 1, computed from any state, a recorded one too
export function feelOf(spec, s) {
  const { slide: S, trigger: T, magazine: M } = spec, g = s.trigger, m = s.magazine, spring = x => x > 0 ? S.spring[0] + S.spring[1] * x : 0;
  const wall = clamp((g.x - T.wall) / (T.break - T.wall), 0, 1);
  return {
    trigger: s.striker.set && g.connected ? 0.25 * clamp(g.x / T.wall, 0, 1) + 0.75 * wall : 0.15 * clamp(g.x / T.travel, 0, 1),
    triggerSpeed: Math.abs(g.v) / T.back,
    slide: spring(s.slide.x) / (spring(S.travel) || 1),
    slideSpeed: s.off.slide ? 0 : Math.abs(s.slide.v) / S.kick,
    magazine: m && !m.seated ? 1 - clamp(m.depth / M.length, 0, 1) : 0,
    magazineSpeed: m && !m.seated ? Math.abs(m.v) / M.fast : 0,
    magazineLoad: m ? Math.min(1, m.mag.state.rounds.length / M.rounds) : 0
  };
}

export function createPistol(spec, { bus = createBus(), random = Math.random, state = newState(spec) } = {}) {
  const S = spec.slide, T = spec.trigger, K = spec.striker, M = spec.magazine, D = spec.takedown;
  let s = state, debt = 0;
  const strip = spec.strip;                          // units in the order they come off, one of them is the slide
  // What the takedown lever sets free. Usually the slide, which then runs off the rails. Otherwise a unit in front of it, and the slide is free once everything before it is off
  const frees = D.frees ?? 'slide', lever = frees !== 'slide', first = strip.slice(0, strip.indexOf('slide'));
  const free = () => !s.off.slide && (lever ? first.every(p => s.off[p]) : s.takedown.open);
  const say = (name, data) => bus.emit(name, { t: s.t, ...data });
  const refuse = (what, why) => { say('refused', { what, why }); return false; };
  const closed = () => !s.off.slide && !(lever && s.takedown.open) && s.slide.x >= 0 && s.slide.x <= S.battery;
  const spring = x => x > 0 ? S.spring[0] + S.spring[1] * x : 0;
  const hit = (speed, full) => ({ speed: Math.abs(speed), force: clamp(Math.abs(speed) / full, 0, 1) });
  const mag = () => s.magazine?.seated ? s.magazine.mag : null;
  const feeds = () => !(M.belt && s.magazine?.laid < 1) && !(spec.lid && s.lid.x > 0);   // the next round lies where the slide takes it

  function moveTrigger(dt) {
    const g = s.trigger, before = g.x;
    if (S.sear) s.striker.set = s.slide.held;          // what is cocked here is the bolt
    // With the striker down nothing pushes the trigger forward, it stays back until the slide is cycled
    const rest = s.striker.set || !s.off.slide && s.slide.x > S.cock ? 0 : T.dead;
    const to = Math.max(rest, g.finger ? g.finger.to : 0);
    g.x = to > g.x ? toward(g.x, to, (g.finger?.speed ?? T.back) * dt) : toward(g.x, to, T.back * dt);
    g.v = (g.x - before) / dt;
    g.touch = toward(g.touch, g.finger ? 1 : 0, dt / 0.01);
    if (before < T.wall && g.x >= T.wall && s.striker.set && g.connected) say('trigger-wall', hit(g.v, T.fast));
    if (!g.connected && (S.sear ? g.x <= T.reset : (g.x <= T.reset || s.auto) && closed() && s.striker.set)) {
      g.connected = true;
      if (before > T.reset && g.x <= T.reset) say('trigger-reset', hit(g.v, T.back));
    }
    if (s.off.slide || s.striker.fall > 0) return;
    if (S.sear) { moveSear(before); return; }
    if (g.connected && s.striker.set && closed() && g.x >= T.break) {
      s.striker.set = false;
      s.striker.fall = K.fall;
      g.connected = false;
      // A slow squeeze is a precise one
      say('sear-break', breaks(g));
    } else if (before < T.break && g.x >= T.break) say('trigger-dead', { ...hit(g.v, T.fast), on: closed() ? 'uncocked' : 'open' });
  }

  const breaks = g => ({ ...hit(g.v, T.fast), precision: 1 - 0.7 * clamp(g.v / T.fast, 0, 1) });
  // An open bolt: the trigger takes the sear out of its way, unless a hand still holds it
  function moveSear(before) {
    const g = s.trigger, d = s.slide;
    if (g.connected && d.held && !d.hand && d.x <= S.sear && g.x >= T.break) {
      d.held = g.connected = false;
      d.x = S.sear - 0.01;
      d.rest = false;
      say('sear-break', breaks(g));
    } else if (before < T.break && g.x >= T.break) say('trigger-dead', { ...hit(g.v, T.fast), on: 'uncocked' });
  }

  function moveStriker(dt) {
    const k = s.striker, before = k.x;
    if (S.sear) return;                                // its firing pin is a part of the bolt
    if (k.fall > 0) {
      k.fall -= dt;
      k.x = K.stroke * clamp(k.fall / K.fall, 0, 1) ** 0.5;
      if (k.fall <= 0) { k.fall = 0; k.x = 0; strike(); }
    } else if (K.cam) k.x = Math.max(k.set ? K.stroke : 0, along(K.cam, s.slide.x));   // a hammer stays in the frame
    else if (!k.set) k.x = 0;
    else {
      // The trigger bar holds the striker in one place of the frame, the slide moves under it. The last part of the pull draws it back fully
      const pull = s.trigger.connected ? clamp((s.trigger.x - T.wall) / (T.break - T.wall), 0, 1) : 0;
      k.x = s.slide.x < 0 ? 0 : Math.max(0, K.stroke * (K.preset + (1 - K.preset) * pull) - s.slide.x);
    }
    k.v = (k.x - before) / dt;
  }

  function strike() {
    const r = s.chamber;
    if (!r || r.kind !== 'live' || !closed()) {
      say('dry-fire', { on: r ? 'case' : 'empty', force: r ? 0.5 : 0.7 });
      if (s.check === 'trigger') { s.check = ''; say('function-check', { precision: 1 }); }
      return;
    }
    r.kind = 'case';
    s.shots++;
    s.bullet = 2 * spec.barrel.length / spec.bullet.speed;   // it speeds up from zero, so twice the time of full speed
    s.slide.hand = null;
    s.slide.byHand = false;
    s.slide.kick = S.manual ? 0 : S.kick * (1 + 0.06 * (random() - 0.5)) / s.bullet;
    s.slide.rest = false;
    const m = s.magazine;
    say('fire', { shot: s.shots, force: 1, last: !mag()?.count, speed: spec.bullet.speed });
    if (m && !m.seated && !m.hand && !m.falling) { m.falling = true; say('magazine-slip', { rounds: m.mag.count }); }
  }

  function moveSlide(time) {
    const d = s.slide, before = d.x, dt = d.hand ? time : time * (S.pace ?? 1);   // pace = how much quicker than its springs it goes, for tuning the rate of fire. Hands are not quicker
    if (s.off.slide) return;
    if (s.bullet > 0) d.v += d.kick * time;   // gas pushes only while the bullet is in the barrel
    const low = free() ? -D.rail : 0;
    if (S.sear) d.handle = d.hand ? d.hand.pulls ? toward(d.handle, clamp(d.hand.to, 0, S.travel), d.hand.speed * dt) : d.handle : toward(d.handle, 0, S.front * dt);
    if (d.hand) {
      d.x = toward(d.x, clamp(d.hand.to, low, S.travel), d.hand.speed * dt);
      if (s.stop.held && d.x < S.stop) d.x = Math.min(before, S.stop);
      if (d.held && d.x < S.sear) d.x = S.sear;
      d.v = d.x === before ? 0 : Math.sign(d.x - before) * d.hand.speed;   // not from the distance, the last step before a stop is shorter
      d.rest = false;
    } else if (s.stop.held && d.x <= S.stop) { d.x = S.stop; d.v = 0; return; }
    else if (d.held && d.x <= S.sear) { d.x = S.sear; d.v = 0; return; }
    else {
      const push = spring(d.x) * -1;
      // A round on its way into the chamber slows the slide down, most of all at the end
      const drag = S.friction + (s.bolt?.fresh && d.v <= 0 ? d.x < spec.feed.tight ? spec.feed.end : spec.feed.drag : 0);
      if (Math.abs(d.v) < 1 && Math.abs(push) <= drag || d.x <= 0 && low < 0 && Math.abs(d.v) < 1) {
        d.v = 0;
        if (!d.rest) { d.rest = true; if (d.x > S.battery) say('slide-stuck', { x: d.x }); }
      } else {
        d.rest = false;
        const v = d.v + push / S.mass * 1000 * dt, slowed = toward(v, 0, drag / S.mass * 1000 * dt);
        d.v = slowed;
        d.x += d.v * dt;
      }
    }
    if (d.x >= S.travel && before < S.travel) { say('slide-rear', { ...hit(d.v, S.kick), byHand: !!d.hand }); }
    if (d.x > S.travel) d.x = S.travel;
    if (d.x < low) { d.x = low; if (low < 0) d.v = 0; }
    if (d.x === S.travel && d.v > 0 && !d.hand) d.v *= -S.bounce;
    d.peak = Math.max(d.peak, d.x);
    passed(before, d.x);
    if (d.x <= 0 && !low) {
      const v = d.v;
      let slams = false;
      d.x = 0;
      if (d.open) {
        const { fed } = d;
        slams = !!S.sear && !d.byHand && !d.hand;
        say('barrel-lock', hit(v, S.front));
        // A hand should pull the slide all the way back and let it go
        say('slide-front', { ...hit(v, S.front), fed, byHand: d.byHand, precision: d.byHand ? clamp(d.peak / S.travel, 0, 1) * (d.hand ? 0.6 : 1) : 1 });
        if (s.check === 'cycle' && d.peak > S.cock) s.check = 'trigger';
        d.open = false; d.peak = 0; d.byHand = !!d.hand; d.fed = false;
      }
      d.v = d.hand || Math.abs(v) < 400 ? 0 : -v * 0.1;
      if (slams) { d.v = 0; strike(); }                // an open bolt hits the primer as it closes
    }
  }

  // Things that happen when the slide passes a place, a = before, b = now
  function passed(a, b) {
    const d = s.slide, back = at => a < at && b >= at, front = at => a >= at && b < at, m = mag();
    if (b > S.battery) d.open = true;
    if (b > S.disconnect && !S.sear) s.trigger.connected = false;
    if (back(S.unlock)) {
      say('barrel-unlock', hit(d.v, S.kick));
      if (s.chamber) { s.bolt = { round: s.chamber, fresh: false }; s.chamber = null; say('round-extract', { round: s.bolt.round, ...hit(d.v, S.kick) }); }
    }
    if (back(S.eject) && s.bolt) {
      const { round } = s.bolt;
      s.bolt = null;
      say('eject', { round, live: round.kind === 'live', ...hit(d.v, S.kick) });
    }
    if (M.tube) {
      if (back(S.release) && !s.lifter && m.count && !m.state.hand) { s.lifter = { round: m.state.rounds.pop(), k: 1 }; m.state.rise = 1; }
      if (front(S.pickup) && !s.bolt && !s.chamber && s.lifter) {
        s.bolt = { round: s.lifter.round, fresh: true };
        s.lifter = null;
        say('round-strip', { round: s.bolt.round, left: m.count, ...hit(d.v, S.front) });
      }
    } else if (front(S.pickup) && !s.bolt && !s.chamber && m?.count && !m.state.hand && feeds()) {
      s.bolt = { round: m.state.rounds.pop(), fresh: true };
      m.state.rise = 1;
      say('round-strip', { round: s.bolt.round, left: m.count, ...hit(d.v, S.front) });
    }
    // The empty follower or a thumb pushes the stop up into the slide. With a notch only a hand does it
    if (front(S.stop) && s.stop.thumb >= 0 && (s.stop.thumb > 0 || !S.notch && m && !m.count)) {
      s.stop.held = true;
      d.x = S.stop;
      say('slide-catch', { ...hit(d.v, S.front), byHand: d.byHand });
      d.v = 0; d.rest = true;
    } else if (s.stop.held && b > S.stop + 0.3) s.stop.held = false;
    // The sear catches the bolt, unless the trigger is held for automatic fire. After a hand it always does, but a hand that still holds the bolt may ease it forward while the trigger is pulled
    if (S.sear) {
      if (front(S.sear) && (d.hand ? s.trigger.x < T.break : d.byHand || !s.auto || s.trigger.x <= T.reset)) {
        d.held = true;
        d.x = S.sear;
        say('sear-catch', { ...hit(d.v, S.front), byHand: d.byHand });
        d.v = 0; d.rest = true; d.byHand = !!d.hand;
      } else if (d.held && b > S.sear + 0.3) d.held = false;
    } else if (front(S.cock) && !s.striker.set && s.striker.fall <= 0) { s.striker.set = true; say('striker-set', hit(d.v, S.front)); }
    if (front(S.battery) && s.bolt) {
      const { round, fresh } = s.bolt;
      s.chamber = round; s.bolt = null; d.fed = fresh;
      say('round-chamber', { round, fresh, ...hit(d.v, S.front) });
    }
    if (lever) {
      if (!free()) return;
      if (d.coming && b >= 0) { d.coming = false; say('slide-on', { ...hit(d.v, S.hand), precision: 1 }); }
      else if (b <= -D.rail && !d.coming) slideOff();
      else if (a >= 0 && b < 0 && !d.hand) { d.x = 0; d.v = 0; }   // the springs do not throw it off
    } else if (s.takedown.open) {
      if (b < 0 && s.striker.set) {   // the striker still hangs on the trigger bar
        d.x = 0; d.v = 0;
        s.takedown.open = false;
        refuse('slide', 'striker');
      } else if (b <= -D.rail && !d.coming) slideOff();
      else if (back(D.relock) && !s.takedown.press) {
        s.takedown.open = false;
        say('takedown-close', { force: 0.4 });
        if (d.coming) { d.coming = false; s.check = 'cycle'; say('slide-on', { ...hit(d.v, S.hand), precision: 1 }); }
      }
    }
  }

  function slideOff() {
    const d = s.slide;
    s.off.slide = true; d.hand = null; d.v = 0; d.open = false; d.peak = 0;
    s.trigger.connected = false;
    say('slide-off', { precision: 1 });
  }

  function moveMagazine(dt) {
    const m = s.magazine;
    if (!m) return;
    m.mag.state.rise = toward(m.mag.state.rise, 0, dt / M.rise);
    if (m.seated) return;
    const before = m.depth;
    if (m.hand) m.depth = toward(m.depth, clamp(m.hand.to, 0, M.length), m.hand.speed * dt);
    else if (m.falling || s.latch.press || m.depth > M.cling) { m.falling = true; m.v += GRAVITY * 0.8 * dt; m.depth += m.v * dt; }
    if (m.hand) m.v = m.depth === before ? 0 : Math.sign(m.depth - before) * m.hand.speed;
    if (m.depth <= 0 && !s.latch.press && m.hand) {
      const v = m.v;
      m.depth = 0; m.v = 0; m.seated = true; m.hand = null; m.falling = false;
      say('magazine-seat', { ...hit(v, M.fast), rounds: m.mag.count, full: m.mag.full, precision: 1 / m.tries });
    } else if (m.depth >= M.length && m.v > 0) {
      s.magazine = null;
      say('magazine-out', { magazine: m.mag, rounds: m.mag.count, byHand: !!m.hand, precision: 1, ...hit(m.v, M.fast) });
    }
  }

  // The feed cover and the belt under it. speeds are shares of the whole way in a second
  function moveBelt(dt) {
    const { lid, lay, magazine: m } = s, before = lid.x;
    lid.x = toward(lid.x, lid.to, lid.speed * dt);
    if (before < 1 && lid.x >= 1) say('lid-open', { force: clamp(lid.speed / 8, 0, 1) });
    if (before > 0 && lid.x <= 0) say('lid-shut', { force: clamp(lid.speed / 8, 0, 1), laid: m?.laid ?? 0, precision: 1 });
    if (!lay || !m) { s.lay = null; return; }
    const was = m.laid;
    m.laid = toward(m.laid, lay.to, lay.speed * dt);
    if (was < 1 && m.laid >= 1) say('belt-laid', { rounds: m.mag.count, force: clamp(lay.speed / 4, 0, 1), precision: 1 });
    if (m.laid === lay.to) s.lay = null;
  }

  // Shells go into a tube one by one, each pushes those before it on
  function moveLoad(dt) {
    const l = s.load, m = mag();
    if (s.lifter) s.lifter.k = toward(s.lifter.k, 0, dt / M.rise);
    s.lift = toward(s.lift, l && l.at < M.port ? 1 : 0, dt / 0.07);
    if (!l) return;
    const before = l.at;
    l.at = toward(l.at, l.to, l.speed * dt);
    if (before > M.port && l.at <= M.port) m.offer(l.round);
    if (!m.state.hand) return;
    m.press(1 - l.at / M.pitch, l.speed);
    if (l.at <= 0) { m.tuck(1, l.speed); s.load = null; s.loaded = true; }
  }

  // What keeps the slide lock from going down, '' = nothing
  const locked = () => s.magazine ? 'magazine' : s.chamber || s.bolt ? 'chamber' : lever ? s.slide.x > S.battery ? 'open' : '' : s.slide.x < D.from ? 'forward' : '';
  function open() {
    s.takedown.open = true;
    say('takedown-open', { x: s.slide.x, force: 0.3, precision: lever ? 1 : clamp(1 - Math.abs(s.slide.x - D.best) / D.best, 0, 1) });
    return true;
  }

  function step(dt) {
    s.t += dt;
    if (s.takedown.press && !s.takedown.open && !s.off.slide && !locked()) open();
    if (s.bullet > 0 && (s.bullet -= dt) <= 0) { s.bullet = 0; say('bullet-exit', { speed: spec.bullet.speed, force: 1 }); }
    moveTrigger(dt);
    moveStriker(dt);
    moveSlide(dt);
    moveMagazine(dt);
    if (M.tube) moveLoad(dt);
    if (spec.lid || M.belt) moveBelt(dt);
    const up = s.stop.held || s.stop.thumb > 0 || !S.notch && mag() && !mag().count && s.slide.x > S.stop;
    // A stop snaps. A handle that is turned into its notch goes with the hand, and out of it as fast as a palm knocks it
    s.stop.up = toward(s.stop.up, up ? 1 : 0, dt / (!S.notch ? 0.006 : up ? 0.06 : 0.012));
    s.latch.catch = toward(s.latch.catch, s.latch.press ? 1 : 0, dt / 0.02);
    s.takedown.down = toward(s.takedown.down, s.takedown.hand ?? (s.takedown.press || s.takedown.open ? 1 : 0), dt / (D.turn ?? 0.02));
  }

  const weapon = {
    spec, bus,
    get state() { return s; },
    set state(v) { s = v; debt = 0; },
    on: bus.on,
    // Moves the time by dt seconds, whatever the frame rate, always by the same small steps
    update(dt) { debt += dt; while (debt >= STEP - 1e-9) { step(STEP); debt -= STEP; } },
    extra: 0,   // how many more rounds than `magazine.rounds` fit into every magazine made from now on
    magazine(rounds) { return createMagazine(M, { rounds, room: M.rounds + weapon.extra, bus, clock: () => s.t }); },

    // ---- trigger: x in mm, speed in mm/s ----
    pull(x = T.travel, speed = T.pull) {
      if (!s.trigger.finger) say('trigger-touch', {});
      s.trigger.finger = { to: clamp(x, 0, T.travel), speed };
    },
    free() { if (s.trigger.finger) { s.trigger.finger = null; say('trigger-free', {}); } },

    // ---- slide ----
    grab() {
      if (s.off.slide) return refuse('slide', 'off');
      if (!s.slide.hand) { s.slide.hand = { to: s.slide.x, speed: S.hand }; s.slide.byHand = true; say('slide-grab', { x: s.slide.x }); }
      return true;
    },
    drag(x, speed = S.hand) { if (s.slide.hand) s.slide.hand = { to: x, speed, pulls: true }; },
    let() { if (s.slide.hand) { s.slide.hand = null; if (lever && free()) s.slide.v = 0; say('slide-let', { x: s.slide.x, ...hit(s.slide.v, S.hand) }); } },
    // Slide stop: 1 = push up, -1 = press down, 0 = leave
    thumb(way) {
      s.stop.thumb = way;
      if (way < 0 && s.stop.held) { s.stop.held = false; s.slide.x = Math.min(s.slide.x, S.stop - 0.01); s.slide.byHand &&= !!S.notch; say('slide-drop', { force: 0.4, precision: 1 }); }
      else if (way > 0 && !s.off.slide && Math.abs(s.slide.x - S.stop) < 1.5) { s.stop.held = true; say('slide-catch', { byHand: true, force: 0.2 }); }
    },

    // ---- magazine in the weapon: depth in mm, 0 = in ----
    insert(m) {
      if (s.magazine) return refuse('magazine', 'taken');
      if (m.state.hand) return refuse('magazine', 'round');
      s.magazine = { mag: m, depth: M.length, v: 0, seated: false, falling: false, tries: 1, hand: { to: M.length, speed: M.hand }, laid: M.belt ? 0 : 1 };
      say('magazine-start', { rounds: m.count });
      return true;
    },
    push(depth = 0, speed = M.hand) {
      const m = s.magazine;
      if (!m || m.seated) return;
      if (!m.hand && !m.falling) m.tries++;
      m.falling = false;
      m.hand = { to: depth, speed };
    },
    letMagazine() {
      const m = s.magazine;
      if (!m?.hand) return;
      m.hand = null; m.v = 0;
      if (m.depth <= M.cling) say('magazine-loose', { rounds: m.mag.count });
    },
    // ---- a feed cover and a belt: to = 0 to 1, speed = how much of the way in a second ----
    lid(to = 1, speed = 4) { if (!spec.lid) return refuse('lid', 'none'); Object.assign(s.lid, { to: clamp(to, 0, 1), speed }); return true; },
    // Into the weapon or out of it. Only under an open cover
    belt(to = 1, speed = 2.5) {
      if (!M.belt || !s.magazine) return refuse('belt', 'none');
      if (s.lid.x < 0.5) return refuse('belt', 'lid');
      s.lay = { to: clamp(to, 0, 1), speed };
      return true;
    },
    // ---- a tube that stays in the weapon ----
    // A hand takes a new shell, it is `magazine.way` mm from its place in the tube. Then feed(0, speed) brings it in
    shell() {
      const m = mag();
      if (!M.tube || s.load) return false;
      if (m.full) return refuse('round', 'full');
      s.load = { round: makeRound(), at: M.way, to: M.way, speed: 0 }; s.loaded = false;
      return true;
    },
    feed(to = 0, speed = M.hand) { if (s.load) Object.assign(s.load, { to: clamp(to, 0, M.way), speed }); },
    // Magazine catch, true while it is pressed
    catch(on) {
      s.latch.press = on;
      const m = s.magazine;
      if (on && m?.seated) { m.seated = false; m.v = 0; m.depth = 0; say('magazine-release', { rounds: m.mag.count, force: 0.4 }); }
    },

    // ---- taking apart ----
    // Slide lock on both sides, true while it is pulled down. A lever that frees another unit stays where it was turned: true = open, false = locked
    unlock(on) {
      if (lever && !on) {
        if (!s.takedown.open) return true;
        const gone = strip.find(p => s.off[p]);
        if (gone) return refuse('takedown', gone);
        s.takedown.open = false;
        s.check = 'cycle';
        say('takedown-close', { force: 0.4, precision: 1 });
        return true;
      }
      s.takedown.press = on && !lever;
      if (!on || s.takedown.open || s.off.slide) return true;
      const why = locked();
      return why ? refuse('takedown', why) : open();
    },
    // A hand turns the lever by itself, 0 = locked, 1 = open, null = lets go. It only shows, unlock() says what happens
    turn(to) { s.takedown.hand = to; },
    // Units come off in the order of spec.strip and go back in the opposite one. '' = it goes, otherwise what is in the way: another unit, or 'lock' = the lever
    blocked(part) {
      const i = strip.indexOf(part);
      if (lever && part === frees) {
        if (s.off[part] && s.slide.coming) return 'slide';
        if (!s.takedown.open && !strip.slice(0, i).some(p => !s.off[p])) return 'lock';
      }
      if (s.off[part]) return strip.slice(i + 1).find(p => s.off[p]) ?? strip.slice(0, i).find(p => !s.off[p]) ?? '';
      return strip.slice(0, i).find(p => !s.off[p]) ?? '';
    },
    take(part) {
      if (part === 'slide') return refuse(part, weapon.blocked(part) || 'rails');   // the slide goes off by dragging it forward
      if (s.off[part]) return refuse(part, 'off');
      const why = weapon.blocked(part);
      if (why) return refuse(part, why);
      s.off[part] = true;
      say('part-off', { part, precision: 1 });
      return true;
    },
    put(part) {
      if (!s.off[part]) return refuse(part, 'on');
      const why = weapon.blocked(part);
      if (why) return refuse(part, why);
      delete s.off[part];
      if (part !== 'slide') { say('part-on', { part, precision: 1 }); return true; }
      // The slide starts at the front of the rails, held by a hand, and must be dragged back until the lock jumps up, or to its closed place where there is none
      Object.assign(s.slide, { x: -D.rail, v: 0, hand: { to: -D.rail, speed: S.hand }, coming: true, byHand: true });
      if (!lever) s.takedown.open = true;
      say('slide-start', {});
      return true;
    },

    // What hands feel and sound follows all the time, 0 to 1
    feel: () => feelOf(spec, s),
    // The next pull does something, no hand has to work the slide first
    get charged() { return S.sear ? s.slide.held : !s.stop.held && !!s.chamber; },
    get ready() { return S.sear ? s.slide.held && !!mag()?.count && feeds() : closed() && s.chamber?.kind === 'live' && s.striker.set; }
  };
  // Straight into a situation, without events: { rounds, chamber = a round in it, or an open bolt held back by its sear, auto: true = automatic fire, magazine: false, striker: false, off: true = taken apart }
  weapon.set = ({ rounds = M.rounds, chamber = false, auto = false, magazine = true, striker = true, off = false } = {}) => {
    s = newState(spec); debt = 0;
    s.auto = auto;
    if (magazine) s.magazine = { mag: weapon.magazine(rounds), depth: 0, v: 0, seated: true, falling: false, tries: 1, hand: null, laid: 1 };
    if (S.sear) { s.slide.held = s.striker.set = !!chamber; s.slide.x = chamber ? S.sear : 0; s.slide.open = !!chamber; }
    else if (chamber) s.chamber = makeRound();
    if (!striker) { s.striker.set = false; s.striker.x = 0; s.trigger.x = T.dead; s.trigger.connected = false; }
    if (off) { for (const unit of strip) s.off[unit] = true; if (lever) { s.takedown.open = true; s.takedown.down = 1; } }
    return weapon;
  };
  return weapon;
}
