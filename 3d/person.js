// The player seen from the inside: walking, looking around, breathing, and the thing in the hand with its weight.
// Metres, seconds, radians. yaw 0 looks to -Z and grows to the left, pitch grows up. Runs once per frame with real time, so looking is as quick as the screen.
import * as THREE from 'three';
import { CLIMB, CLIMBS, climbLeans, climbTime, findClimb } from './climb.js';
import { stepLength } from './moves/gait.js';
import { FALLS, fallAt, fallOf } from './falls.js';
import { LYING, createLying, sinks } from './lie.js';
import { glide, spring } from './spring.js';
import { swell } from './strikes.js';
import { STUNTS, clockOf, eyesOf, failOf, failing, flightOf, landsOn, pickStunt, seedOf, seeded, startStunt, stepStunt, stuntFree, wayOf } from './stunts.js';
import { wallAt } from './walls.js';
import { WALL, WALLRUNS, findWallrun, paceOf, pickWallrun, pullOf, riseOf, startWallrun, stepWallrun } from './wallrun.js';
import { findRoll, findVault, placeAt, rollAt, rollClock, timeAt } from './vault.js';

const FLAT = 0.5, G = 9.81, STEP = 0.12, SCOPE = 0.6, STAIR = 0.24, WAIT = 0.45, EARLY = 0.25;   // FLAT = m somebody who lies needs over the ground, EARLY = s for which a dodge waits for its moment, WAIT = s the key of a slide is remembered on the ground, STEP = how high an edge is only stepped over, STAIR = the same for a box that says `stair: true`, SCOPE = how far aiming is when the eye comes to the scope
// s the legs take over a landing before they push again: standing, in a run, after a flip. AGAIN = s before the same way of a flip can come again, so whoever only hammers the key jumps in between
const SETTLE = { stand: 0.2, run: 0.15, flip: 0.24 }, AGAIN = 1.6;
// A jump off a wall: how far from the middle of the body it may be, m, and how many there can be before the feet are on the ground, each a share of the first one as high. EASY = s for which a key pressed too early waits for the wall, BEND = how much the controls turn the flight after it, rad/s
const OFFWALL = { reach: 0.62, more: 0.42, high: [1, 0.92, 0.82], fast: 6.2 }, EASY = 0.18, BEND = 1.5;
// Somebody has hold of the person: share of the speed that is left, rad to each side the eyes are free, how quickly they are turned back, 1/s
const HELD = { steps: 0.14, free: 0.6, turns: 7 };
const { sin, cos, abs, min, max, exp, PI } = Math, ORIGIN = [0, 0, 0], STILL = { x: 0, y: 0 };
const mix = (a, b, k) => a + (b - a) * k, soft = k => k * k * (3 - 2 * k);
const matrix = new THREE.Matrix4(), box = new THREE.Box3(), ray = new THREE.Ray(), hit = new THREE.Vector3(), way = new THREE.Vector3(), pivot = new THREE.Vector3(), kicked = new THREE.Quaternion(), spun = new THREE.Quaternion(), angles = new THREE.Euler();

// eye = height of the eyes, low = the same in a crouch, radius of the body, speed of walking, in a hurry, while aiming and in a crouch (m/s), leap = speed of the feet off the ground in a jump (m/s, 2.9 is 43 cm high), fov of the view and of the thing in the hand (degrees, vertical),
// slip = a slide out of a run: { push: how many times quicker than the run it starts, hold: s in which it hardly slows down (drag, m/s2) before it brakes (brake, m/s2), least: it ends at this speed, up: at this one for whoever still hurries, again: s on the feet before the next one is pushed as much, steer: how much the controls turn it (rad/s), down: how much lower than a crouch the eyes are (m), roll: how the head rolls to the left (rad), wide: degrees added to fov, rest: s before the next one }
// dodge = a quick step to any side: { speed: m/s it starts with, out: m/s it ends with, time: how long it takes, s, rest: s before the next one, down: how much lower the eyes go (m), roll: how the head rolls after it (rad), wide: degrees added to fov when it goes ahead }
// vaults = jumping goes over things that are in the way, see vault.js
// climbs = { highest: m over the ground at 0, within: { min: [x, z], max: [x, z] } or null }: jumping at something higher than that climbs up onto it, see climb.js, null = nobody does. It can be changed at any time: person.climbs. A place that people must not leave says `within`, or highest lower than its walls
// wallruns = whoever jumps along a wall in a hurry runs on along it, see wallrun.js
// zoom = how many times closer the view is while aiming, scopes = a thing with a scope (see hold) shows the picture in it while aiming, sense = radians per pixel of the mouse, stride = length of a step as felt from the inside (somebody seen from the outside takes those of moves/gait.js), tilt = how far the head goes to the side and down (m) and how much it rolls while leaning, sway = breathing and unsteady hands, 0 to turn off, outside = nobody looks through these eyes, somebody else sees the person (figure.js), so the thing in the hand really is where it is, and the head goes with the steps by moves/ and not here
// true first person: person.truth = true and a body of the player (figure.js, own) that is shown. Then the person moves as somebody seen from the outside, the eyes are in the head of that body and the arms come from its shoulders, see embody()
// How far from the shoulder somebody seen from the outside works with a long weapon at most, m back
const AWAY = -0.06;
// Where the end of a stock lies in the shoulder, from the eyes, and how far the eye stays from a sight at least, m
const POCKET = [0.125, -0.19, 0.08], CLOSE = 0.09;
// How the eyes go after the head they are in: s they take, s when they are kept calm, m they stay from walls
// The right wrist on the edge of what is climbed: m behind the edge, to the right, over it, and how the weapon is turned from straight ahead (up, left, on its left side), rad
const LEANS = { in: 0.01, aside: 0.2, over: 0.06, turn: [0.1, 0.42, 1.25] };
const LEVEL = new THREE.Quaternion(), EYES = { time: 0.09, calm: 0.4, wall: 0.1 };
function shouldered(butt, turn, sight) {
  const at = way.set(...butt).applyEuler(angles.set(...turn, 'YXZ'));
  return { hip: [POCKET[0] - at.x, POCKET[1] - at.y, POCKET[2] - at.z], relief: max(CLOSE, butt[2] - sight[2] - POCKET[2]) };
}

export function createPerson({ x = 0, z = 0, yaw = 0, eye = 1.68, low = 1.1, radius = 0.28, speed = 1.7, runSpeed = 5, aimSpeed = 0.8, lowSpeed = 1, leap = 2.9, fov = 62, heldFov = 46, zoom = 1.35, sense = 0.0021, stride = 0.74, tilt = [0.34, 0.06, 0.24], sway = 1, slip = {}, dodge = {}, vaults = true, climbs = null, wallruns = true, outside = false, scopes = !outside } = {}) {
  slip = { push: 1.2, drag: 1, hold: 0.45, brake: 12, least: 1.8, up: 3.4, again: 1.5, steer: 0.9, down: 0.26, roll: 0.085, wide: 7, rest: 0.4, ...slip };
  dodge = { speed: 7.6, out: 5, time: 0.34, rest: 0.5, down: 0.17, roll: 0.075, wide: 5, ...dodge };
  const walls = [], lagX = spring(190, 19), lagY = spring(190, 19), dip = spring(150, 13), knees = spring(130, 15), squat = spring(110, 18), camera = new THREE.PerspectiveCamera(fov, 1, 0.04, 200), heldCamera = new THREE.PerspectiveCamera(heldFov, 1, 0.01, 6);
  heldCamera.layers.set(1);
  const hand = new THREE.Group(), shadow = [0, 0];   // moves with the eyes, the thing in the hand is in it
  const tilted = [0, 0, 0].map(() => spring(130, 15)), shifted = { at: [0, 0, 0].map(() => glide(0.3)), turn: [0, 0, 0].map(() => glide(0.3)) }, shift = { at: ORIGIN, turn: ORIGIN };
  let worn = null, inside = null, round = false;   // what hold() was given, where the body has the eyes, see embody()
  const whole = outside, still = [0, 1, 2].map(() => glide(EYES.time)), moved = new THREE.Matrix4(), unmoved = new THREE.Matrix4(), aimedAt = new THREE.Vector3(), aimedTurn = new THREE.Quaternion(), eyeAt = new THREE.Vector3(), eyeTurn = new THREE.Quaternion(), UPWARD = new THREE.Vector3(0, 1, 0);
  let item = null, pose = null, vx = 0, vz = 0, aim = 0, aimSeen = 0, tuck = 0, phase = 0, moving = 0, haste = 0, lean = 0, leanSpeed = 0, room = 1, time = 0, foot = 0, carry = 0, work = 0, bent = 0, focus = null, wx = 0, wz = 0, side3 = 0, ahead = 0, vy = 0, leaping = 0, air = 0, hurried = false, wish = false, rise = 0, sliding = false, slideWish = false, slideRest = 0, slideTime = 0, asked = 0, flow = false, fresh = 1, fell = 0, vault = null, caught = 0, blow = null, blows = 0, tumble = null, thrown = 0, reeling = 0, guard = 0, power = 0;   // blow = the strike that goes on, thrown = s without control, reeling = how much that is seen
  let slammed = false, stairs = false, tread = 0;   // stairs = the feet are on one, tread = how high it is: in a run position.y is a little behind it
  // flow = a slide and what it goes over into, until the feet run again: nothing slows it down and the weapon stays up. asked = s the key of crouching waits for a slide on the ground, fresh = how much of the push the next slide gets
  const lies = { eye: eye, back: 0, pitch: 0, roll: 0 }, TWIST = 1.1;   // where the eyes are in a fall, rad they turn from where the body lies before it turns too
  const slid = glide(0.3);
  slid.set(0);
  const over = { t: 0, much: 1, w: glide(0.2), side: glide(0.22), to: {} };   // the vault: s since its beginning, how far the hands and the head are in it, much = 1, less when it goes backwards: then the weapon and the eyes stay on what is in front
  over.w.set(0); over.side.set(0);
  // The roll or flip that goes on, s before the next one, the last one, what waits for its moment, and where the eyes are in it: { x, y, z in the world from the feet, turns }. rest = what is left of that after a sudden end or beginning, it fades
  let against = 0, act = null, acts = 0, actRest = 0, lastAct = '', todo = null, tucked = 0, since = 0, stood = 9, flipped = { way: '', rest: 0 };   // stood = s since the feet came down from a jump, a fall or a flip, flipped = the last flip that landed and s before that way of it can come again, since = s since the feet left the ground in a jump, against = s for which a dodge that a wall stopped still goes over into a roll
  let bumped = 0, pushes = 0, offWish = null;   // bumped = s for which somebody who flew into a wall still counts as flying at it, pushes = off walls since the feet were on the ground, offWish = the key that waits for one: { move, left }
  let spared = false, dazed = 0;   // spared = the last one went wrong, so the next one does not. dazed = s for which somebody who crashed cannot get up or shoot
  const DAZE = 0.6, SURE = {}, unlucky = share => !spared && Math.random() < (share ?? 0);
  const gaze = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 }, rest = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
  let wallrun = null, wallCount = 0, lastWall = '', walled = [], wallTilt = 0, astray = 0;   // walled = ways out of the walls that were used since the feet were on the ground, each one only once, wallTilt = how far the head rolls away from the wall, astray = s for which it is over by stepWallrun()
  const onWall = glide(0.16);   // how much the eyes are in it
  onWall.set(0);
  let hop = null, hops = 0, hopRest = 0, hopWish = 0;   // the dodge that goes on, s before the next one, s for which a key pressed too early still counts
  const hopMove = { x: 0, y: 0 }, tossed = [0, 1, 2].map(() => spring(210, 23)), toss = [0, 0, 0];   // how far the head is in it: to the right, ahead, down
  const ledge = { k: glide(0.09), at: new THREE.Vector3(), turn: new THREE.Quaternion() };   // the weapon on the edge of what is climbed
  ledge.k.set(0);
  let climbed = '';   // the last kind
  const flat = createLying();   // lying on the ground, see lie.js
  let lay = 0, hastes = false, falls = 0;   // how far the eyes are down, 0 to 1, whether the hurry is a new one, so it gets up, s for which the key waits
  camera.rotation.order = 'YXZ';

  const person = {
    camera, heldCamera, hand, walls,
    position: new THREE.Vector3(x, 0, z),   // of the feet
    // Other numbers than those it was made with, at any time: { speed, runSpeed, aimSpeed, lowSpeed, leap, slip, dodge }, only what changes
    tune({ slip: slides = {}, dodge: dodges = {}, ...to }) { ({ speed = speed, runSpeed = runSpeed, aimSpeed = aimSpeed, lowSpeed = lowSpeed, leap = leap } = to); Object.assign(slip, slides); Object.assign(dodge, dodges); },
    // Somebody whose place comes from elsewhere, such as a friend in multiplayer: { x, y, z, vx, vy, vz, crouching, leaning, sliding, dodging, air, vaulting, thrown, falls, lying, axis, spin }, read in every update, null = walks by itself. yaw and pitch are set directly.
    // Steps, the crouch, slides and the sway of the hands go on by themselves, walls do not stop such a person
    led: null,
    yaw, pitch: 0, eye, sense, sway, zoom, fov, heldFov,
    sharp: 1,   // how many times quicker than the rest the sights come up, for slow motion with a quick aim
    kick: null,                         // what a shot does: { turn: [up, left, roll] of the thing around the wrist, push: [right, up, back], head: [up, left, roll] }, see recoil.js. After changing it call place()
    ready: false,                       // true = the thing is needed now (shooting, loading), so hurrying does not lower it
    get carry() { return carry; },      // 1 = lowered in front of the body in a hurry, see `run` of hold(). Do not shoot before it is near 0
    working: false,                     // true = both hands do something with the thing: it is raised in front of the eyes, see `work` of hold(), and there is no aiming
    tilt: [0, 0, 0],                    // how the hands turn the thing while they work on it: up, left, roll in radians. It gets there on springs, a little too far at first
    // A small move of the thing on top of everything else, such as a hand that takes a firmer hold (idle.js): { at: [right, up, back] in metres, turn: [up, left, roll] in radians, time: how long it takes, s }.
    // What is not given stays, null = back to nothing. There is none of it over the sights
    shift(to) {
      const { at, turn, time = 0.3 } = to ?? { at: ORIGIN, turn: ORIGIN };
      if (at) { shift.at = at; for (const g of shifted.at) g.time = time; }
      if (turn) { shift.turn = turn; for (const g of shifted.turn) g.time = time; }
    },
    get blade() { return (pose?.blade ?? 0) * (1 - 0.4 * carry); },   // see hold(), rad
    get work() { return work; },        // how far it is raised, 0 to 1
    // Bends over some work, such as a table: { eye: [x, y, z] in the world, yaw, pitch, fov, look(dx, dy) }, null = stands up again. Meanwhile the person does not walk, `look` gets the mouse,
    // and things in the hand have the same angle of view as the world, so hands can really touch what lies in it
    focus: null,
    get bent() { return bent; },        // how far it is, 0 to 1
    lay: null,                          // the thing in the hand is on its way to a place in the world: { at: Vector3, turn: Quaternion, k: 0 in the hand, 1 lies there }
    get gait() { return { phase, moving, vx, vz }; },   // steps: a foot touches the ground whenever phase / PI is whole, moving 0 to 1, speed in the world
    onStep: null,                       // (foot 0 or 1, speed) a foot touches the ground
    onJump: null,                       // () feet leave the ground in a jump
    onLand: null,                       // (speed of the fall in m/s) feet are on the ground again
    crouching: false,                   // what the player wants. Hurrying, a jump and work at a table stand up, a low ceiling does not let them
    get crouch() { return squat.x; },   // how far it is, 0 standing, 1 crouched
    get height() { const down = onWall.x * 0.07; if (act || rest.y) return max(0.14, (act ? gaze.y : upright()) + rest.y); if (lay) return upright(); const h = mix(person.eye, low, squat.x) - slid.x * slip.down - max(0, tossed[2].x) * dodge.down * (1 - squat.x) * (1 - slid.x) - down; return tumble ? min(h, lies.eye * person.eye / 1.62) : h; },   // of the eyes over the feet now
    get airborne() { return air > 0; },
    get on() { return under(); },       // the solid box under the feet, null = the ground
    get vy() { return vy; },            // m/s up
    get above() { return air || act?.clock ? max(0, person.position.y - floor()) : 0; },   // m between the feet and what is under them
    // Down on the ground and up again, see lie.js. Out of a run it is a dive onto the chest, on the way back it is onto the back, out of a slide too, and in the air for the landing. Shooting, aiming and loading go on.
    // Space and a new hurry get up, the key of crouching goes to a crouch, a dodge to a side rolls over the ground. Something low over the head does not let it up
    lie() {
      if (person.led || person.focus || person.held || vault) return false;
      if (flat.on) { getUp(); return true; }
      if (act && !stuntFree(act) || thrown > 0 && !tumble || blow && blow.t < (blow.kind.free ?? blow.kind.time) || tumble && !(tumble.landed && tumble.t > tumble.fall.ground + 0.1)) { falls = 0.7; return true; }
      goDown();
      return true;
    },
    get lying() { return flat.k > 0 ? flat.state : null; },   // null, or its state
    onLie: null,                        // (speed) the body comes to the ground
    onCrawl: null,                      // (state) one push of a leg
    // The key of crouching: down, up again, and in a hurry a slide, forward or aside. When that cannot be yet, it is remembered: in the air for the ground, on the ground for a moment. So it never ends in a crouch that nobody wanted
    duck() {
      if (dazed > 0 || blow || thrown > 0 || tumble || person.held) return;
      if (wallrun) endWall();
      if (flat.k > 0) { if (flat.on) { getUp(); person.crouching = true; } else person.crouching = !person.crouching; return; }
      if (act) { if (!stuntFree(act)) { todo = { what: 'duck', left: 0.5 }; return; } endStunt(); hurried ||= wish; }
      if (vault) { if (!letGo()) slideWish = true; return; }
      hopWish = 0;
      if (hop) { endHop(); hurried = true; }   // straight into a slide
      if (sliding || person.crouching) { person.crouching = slideWish = false; return; }
      if (air || leaping > 0) { if (hurried && sideways()) { slideWish = true; if (air) leaping = 0; } else person.crouching = true; return; }
      if (canSlide()) startSlide();
      else if (wish && hurried && !person.focus && sideways()) { slideWish = true; asked = WAIT; }
      else person.crouching = true;
    },
    get onward() { return wish; },       // wants to hurry, also during a slide
    get sliding() { return sliding; },  // on the ground after a run. It ends by itself, by the key of crouching or by a jump. Whoever still hurries then gets up and runs on, others stay in a crouch
    get slide() { return slid.x; },     // how far the body is in it, 0 to 1
    onSlide: null,                      // (speed) a slide begins
    onSlideEnd: null,                   // () and ends
    // A quick step to where the controls go, move = { x, y } as in update(), without it those of now, back when they rest. The thing in the hand stays up, so one can shoot, aim and load in it.
    // Out of a run, a slide or a crouch and right into a slide, a jump or a strike. A little too early, in the air or before it has rested, it waits for its moment. false = it cannot be now
    dodge(move = { x: wx, y: wz }) {
      if (person.led || person.focus || person.held || vault || tumble || thrown > 0 || act && !stuntFree(act) || blow && blow.t < (blow.kind.free ?? blow.kind.time)) return false;
      if (flat.on) {   // over the ground to the side of the body, to its head or its feet there is no room for that
        const s = sin(person.yaw), c = cos(person.yaw), o = (move.x * c + move.y * s) * cos(flat.axis) - (-move.x * s + move.y * c) * sin(flat.axis);
        if (abs(o) > 0.5) return flat.turnOver(Math.sign(o));
        getUp();
        return true;
      }
      if (flat.k > 0.3) return false;
      if (act && !flung()) endStunt();
      slideWish = false; hopMove.x = move.x; hopMove.y = move.y;
      if (air || hop || hopRest > 0) { hopWish = EARLY; return true; }
      return startHop();
    },
    get dodging() { return hop; },      // null, or { x, z: its direction in the world, t: s since the beginning, time: s it takes, n: which one it is }
    onDodge: null,                      // (speed) it begins
    onDodgeEnd: null,                   // (whole) and ends, false = something else broke it off
    // Rolls and flips, see stunts.js. A roll is the key of the dodge pressed again in it, or twice in the air for the landing, a flip the key of the jump pressed again right after the feet left the ground, move = the controls as in update().
    // The same way of a flip does not come twice right after each other, the key is only a jump then. Which one of several comes is chance. false = none now, so the key does what it does otherwise
    roll(move = { x: wx, y: wz }) {
      if (person.led || !hop && against <= 0 && !(air && hopWish > 0)) return false;
      if (hop || !air) return trick('roll', move);
      hopWish = 0; todo = { what: 'roll', move: { ...move }, left: 1.2 };
      return true;
    },
    flip(move = { x: wx, y: wz }) {
      if (person.led || flat.k > 0 || !air || wallrun || vy < -1.2 || since < 0.03 || act && !flung() || vault) return false;
      if (flipped.rest > 0 && flipped.way === wayOf('flip', move)) return false;
      return vaults && canVault() || trick('flip', move);
    },
    // Off a wall in the air, beside the person, in front or behind: the key of the jump once more. It goes away from the wall and on where it went along it, move = the controls. Three times at most before the feet are on the ground again, never twice in a row off the same wall.
    // Over or up onto a thing goes first, see `vault`. Whoever only stands at a wall or flies away from it gets a flip or nothing, a key pressed a moment too early waits. false = not now
    wallJump(move = { x: wx, y: wz }) {
      offWish = null;
      if (!canPush()) return false;
      if (vaults && canVault()) return true;
      if (push(move)) return true;
      offWish = { move: { ...move }, left: EASY };
      return false;
    },
    // Exactly this one, by its id, whenever the person is on the feet or has just jumped. seed = the one of a state, instead of `move`: it looks the same and goes the same way. vary = [-1 to 1, three times] instead of chance
    stunt(id, { move = STILL, seed = null, vary = null } = {}) { const kind = STUNTS[id], same = seed === null ? null : seeded(seed); if (kind?.of === 'wall') return (person.led || canPush()) && push(same?.move ?? move, kind, seed, vary); return !!kind && begin(kind, wayTo(kind, same?.move ?? move), vary, seed); },
    get stunting() { return act; },     // null, or its state, see stunts.js
    get tucked() { return tucked; },    // 0 to 1, how much the weapon is at the chest: from 0.3 it cannot shoot
    // How often a flip and a way over a thing go wrong, 0 to 1 each, never twice in a row: the person comes down flat and stays lying (see lie()). onto = 'back' or 'belly': always there where it can be. A friend sees the same by `seed` and `led`
    clumsy: SURE,                       // { flip, vault, onto }
    get dazed() { return dazed > 0; },  // just crashed, cannot get up yet
    around: true,                       // the view of the player goes around with the body, false = it stays level
    onStunt: null,                      // (state) it begins
    onWall: null,                       // (state, whether it is the push) a foot meets the wall, and then the body leaves it. state.wall = the box
    onStuntDown: null,                  // (kind) the back is on the ground in a roll
    onStuntLand: null,                  // (kind, speed) the feet are down behind a thing it went over
    onStuntEnd: null,                   // (kind, whole) and it ends, false = something else broke it off
    // Over a thing in the way with a hand on it, or up onto it, see vault.js: a jump towards it does it, out of a walk, a run, a crouch and a slide, and in the air it is enough to come to it. The key of crouching meanwhile = a slide or a crouch right after it
    // Whoever walks backwards goes over it backwards, onto it with the hips first, and may go on aiming and shooting
    // null, or { plan, t: s since its beginning, u: metres gone, left: s to the end }
    get vault() { return vault; },
    get vaulting() { return over.w.x; },   // how far the hands and the head are in it, 0 to 1
    // Up onto something higher, see climb.js, by the same key: from the ground, or in the air when the key is pressed again, or by itself for whoever hurries against the wall. It is a vault too, `person.vault` is then the same.
    // Until the arms are straight the key of crouching lets go, and so does somebody who is pushed or kicked. The weapon lies on the edge, so there is no shooting. With the hands busy (`working`) nobody climbs
    climbs,
    get climbing() { return vault?.plan.climb ? vault : null; },
    climbAs: null,                      // the id of the kind that comes next instead of chance
    onLetGo: null,                      // (plan) the hands let go of the edge and the person falls
    onVault: null,                      // (plan) it begins
    onVaultEnd: null,                   // (plan) the feet are on the ground
    // Along a wall, see wallrun.js: it begins by itself in the air. The key of the jump jumps off the wall, the key of crouching lets go of it
    get wallrun() { return wallrun; },  // null, or its state
    wallRun(id, { seed = Math.random() } = {}) {
      const kind = WALLRUNS[id];
      if (kind && wallrun && person.led && wallrun.t < 0.3) { const { t, gone, from, n } = wallrun; wallrun = startWallrun(kind, wallrun, { speed: from, n, seed }); wallrun.t = t; wallrun.gone = gone; wallrun.steps += gone / wallrun.stride; return true; }   // it was seen sooner than said
      const { x, y, z } = person.position, still = person.speed < 0.5, s = sin(person.yaw), c = cos(person.yaw), dx = still ? -s * 5 : vx, dz = still ? -c * 5 : vz;
      const wall = kind && !wallrun && findWallrun(walls, { x, y, z, vx: dx, vz: dz, wx: dx, wz: dz, sure: true });
      if (!wall || !person.led && !wallFree()) return false;
      beginWall(kind, wall, seed);
      return true;
    },
    leaveWall() { if (wallrun) endWall(); },
    // A wall that could be run along by somebody who goes that way: a unit vector in the world, reach = m to it, long = m of it ahead. null, or { x, z: the way along it, nx, nz: the way out of it, d: m to it, side, ahead }
    wallThere(dx, dz, reach = 1.1, long = 4) { const { x, y, z } = person.position; return wallruns ? findWallrun(walls, { x, y: y + 0.4, z, vx: dx * runSpeed, vz: dz * runSpeed, wx: dx, wz: dz, sure: true, reach, long }) : null; },
    onWallRun: null,                    // (state) it begins
    onWallStep: null,                   // (state, foot 0 or 1) a foot touches the wall
    onWallRunEnd: null,                 // (state) and it ends
    // Strikes from near, see strikes.js: kind = one of its entries, or anything like them. false = not now. Whom it hits is up to the game, in onStrikeLand
    strike(kind) {
      const { led } = person;
      if (!led && (vault || sliding || flat.k > 0.15 || act && !stuntFree(act) || person.focus || tumble || thrown > 0 || blow && blow.t < (blow.kind.free ?? blow.kind.time))) return false;
      if (act && !led) endStunt();
      if (!led && !air) person.crouching = slideWish = false;
      blow = { kind, t: 0, n: ++blows, landed: false };
      if (kind.falls && (!tumble || led)) {
        if (!led) { const v = max(kind.go ?? 0, person.speed); vx = -sin(person.yaw) * v; vz = -cos(person.yaw) * v; }
        startFall(kind.falls, kind.vary);
      }
      person.onStrike?.(kind);
      return true;
    },
    get striking() { return blow; },    // null, or { kind, t: s since the beginning, landed }
    onStrike: null,                     // (kind) it begins
    onStrikeLand: null,                 // (kind) it is where it hits
    // Thrown by somebody else at this speed (m/s), for `stun` s the controls do nothing. Over a thing it only loses the strike
    shove(x, z, stun = 0.4) {
      if (person.led) return;
      blow = null; todo = null;
      letGo();
      if (vault || act?.plan) return;
      if (flat.k > 0.4) { vx += x * 0.4; vz += z * 0.4; dip.v -= 0.4; return; }
      if (act) { const { pitch, roll } = gaze, falls = cos(pitch) * cos(roll) < 0.6; endStunt(); if (falls) { person.knock(x, z); return; } }
      if (tumble) { vx += x * 0.4; vz += z * 0.4; dip.v -= 0.4; return; }
      if (sliding) endSlide();
      if (hop) endHop();
      vx = x; vz = z; thrown = max(thrown, stun); hurried = slideWish = false; slammed = false;
      dip.v -= 0.5;
    },
    // Off the feet: thrown at this speed onto the back or the chest, then the person gets up alone, see falls.js. The same `vary` or seed looks the same
    knock(x, z, vary = [0, 0, 0]) {
      if (person.led || tumble) return;
      person.shove(x, z, 0.1);
      if (!vault && !act?.plan && !person.focus && flat.k < 0.4) startFall(fallOf(person.yaw, x, z), vary);
    },
    // Up again after a long time on the ground, from the back where the person is now: only the end of such a fall, see falls.js. Also for one who is led, whose `falls` may come later than this. `tumble.wakes` says so
    wake(vary = [0, 0, 0]) {
      person.stand(); vx = vz = 0;
      startFall('back', vary);
      Object.assign(tumble, { landed: true, wakes: true, t: tumble.fall.up - WAKES }); fallAt('back', tumble.t, lies);
    },
    stand() { ledge.k.set(0); flat.clear(); lay = falls = dazed = 0; spared = false; blow = tumble = hop = act = todo = wallrun = null; walled.length = pushes = 0; onWall.set(0); actRest = tucked = flipped.rest = 0; stood = 9; for (const k in rest) rest[k] = gaze[k] = 0; thrown = hopRest = hopWish = 0; },   // on the feet at once, such as before a new round
    get tumble() { return tumble; },    // null, or { name, fall, t: s since the beginning, n, vary, yaw: where the body lies, in the world, stays: it does not get up but goes on lying }
    get fallen() { return !!tumble && tumble.t > tumble.fall.ground * 0.6 && tumble.t < tumble.fall.up; },   // it lies there
    // Somebody has hold of the person: { x, z: where they stand, vx, vz: m/s they drag the person }, null = nobody, who sets it says when it is over. The person hardly gets anywhere, cannot run, jump, dodge or go down,
    // and is turned to who holds them as far as HELD.free, so that they see who it is. Aiming, shooting and strikes go on. Anybody who holds a person in the air, on the ground or in a move waits for the feet first
    held: null,
    onFall: null,                       // (name, 'crash' after a flip that went wrong) the body hits the ground
    get thrown() { return thrown > 0; },
    get reeling() { return reeling; },  // how much of it is seen, 0 to 1
    onSlam: null,                       // (speed) somebody who was thrown hits a wall
    // Whether there is something to go over that way: a unit vector in the world, `after` = from so many metres further that way, reached in a run, back = backwards. The same plan the jump would take, null = nothing
    overThere(dx, dz, after = 0, back = false) { const { x, y, z } = person.position; return vaults && !vault && !person.focus && !flat.k ? findVault(walls, { x: x + dx * after, y, z: z + dz * after, dx, dz, speed: after ? runSpeed : max(0, vx * dx + vz * dz), eye: person.eye, low, radius, onward: true, back }) : null; },
    // Jumps as soon as the feet are on the ground and the legs have taken over the landing (SETTLE), out of a slide at once. From a crouch it stands up instead
    jump() { if (person.held) return; if (wallrun) { if (!vaults || !canClimb()) offWall(); return; } if (flat.k > 0) { if (flat.on) getUp(); return; } if (tumble || thrown > 0 || blow && !air) return; if (flung()) { if (!vaults || person.focus || !canClimb()) leaping = 0.12; return; } if (act) { if (!stuntFree(act) || act.kind.of === 'flip' && stood < SETTLE.flip) { todo = { what: 'jump', left: 0.3 }; return; } endStunt(); hurried ||= wish; } if (hop) { endHop(); hurried = true; } if (vault) leaping = 0.12; else if (vaults && !person.focus && (air ? canClimb() : canVault())) return; else if (sliding) { person.crouching = false; leaping = 0.12; stood = 9; } else if (person.crouching) person.crouching = false; else if (!person.focus) leaping = 0.12; },
    get aim() { return aimSeen; },      // 0 at the hip, 1 looking over the sights
    // How far the eye is in the scope: up to 0.5 it gets dark while the scope comes to it, then the picture in it opens, 1 = all of it. From 0.5 the view goes exactly where the thing points and what is in the hand is not drawn
    get scoped() { return scopes ? opened() : 0; },
    get power() { return pose?.scope ? pose.scope.zooms[min(power, pose.scope.zooms.length - 1)] : person.zoom; },   // how many times closer the view is while aiming with this thing
    // More of it or less in a scope: by = 1 or -1. true = it changed
    magnify(by) { const most = (pose?.scope?.zooms.length ?? 1) - 1, was = min(power, most); power = max(0, min(most, was + by)); return power !== was; },
    get magnified() { return power; }, set magnified(n) { power = max(0, Math.round(n)); },   // which of `zooms` it is, for somebody who does as somebody else
    // For picture.scope, null = the eye is not in it. angle = tangent of half of the angle of view, shadow = [right, up] where the dark edge comes from when the eye is not right behind it
    get glass() { const open = person.scoped; return open ? { open, angle: Math.tan(camera.fov * PI / 360), shadow, reticle: pose.scope.reticle } : null; },
    // Puts another camera where these eyes are and gives what they have in front of them: { scoped, glass } as above. Also for somebody seen from the outside, whose own camera never goes into a scope. In it (scoped from 0.5) they must not be drawn themselves
    see(eyes) {
      const scoped = opened();
      eyes.position.copy(camera.position); eyes.quaternion.copy(camera.quaternion); eyes.fov = camera.fov;
      if (!scopes && scoped >= 0.5) { eyes.quaternion.multiply(item.quaternion); eyes.fov = magnifiedFov(); shade(); }
      return { scoped, glass: scoped ? { open: scoped, angle: Math.tan(eyes.fov * PI / 360), shadow: [...shadow], reticle: pose.scope.reticle } : null };
    },
    get speed() { return Math.hypot(vx, vz); },
    leaning: 0,                         // where the player wants to lean: -1 left, 0 straight, 1 right. Hurrying straightens the body
    get lean() { return lean; },        // how far it is now, a wall at the side stops it
    get tuck() { return tuck; },        // 1 = a wall is right in front, the hand is pulled back
    // Turns the head by pixels of the mouse. While aiming it is slower by as much as the view is closer
    look(dx, dy) {
      if (person.focus) { person.focus.look?.(dx, dy); return; }
      if (bent > 0.5) return;
      const k = turning();
      person.yaw -= dx * k;
      person.pitch = max(-1.45, min(1.45, person.pitch - dy * k));
      const heavy = pose?.heavy ?? 1;
      lagX.v += dx * k * 1.5 * heavy; lagY.v += dy * k * 1.5 * heavy;
    },
    // Something the body cannot pass through: an object of the scene or { min: [x, y, z], max: [x, y, z], surface, stair, clear }. surface = what it is made of, for sounds, stays on the box. clear = one sees through it, for whoever asks the boxes about that. stair = one step of stairs, up to 24 cm over the one before it: one walks and runs up and down it
    solid(o, surface = o.surface) {
      const b = o.isObject3D ? new THREE.Box3().setFromObject(o) : new THREE.Box3(new THREE.Vector3(...o.min), new THREE.Vector3(...o.max));
      if (o.stair) b.stair = true;
      if (o.clear === true) b.clear = true;   // every object of three.js has a function of that name
      if (surface) b.surface = surface;
      walls.push(b);
      return b;
    },
    truth: false,                       // true = first person from inside of the body, whenever there is one, see figure.js. What the player chose
    turned: new THREE.Quaternion(),     // how the whole view is turned by a roll or a flip
    calm: false,                        // true = the eyes go after the head only slowly, so they do not go up and down with steps
    get embodied() { return outside && !whole; },   // it is so now
    inhabit(on) {
      if (whole || outside === !!on) return;
      outside = !!on; if (inside) { inside = null; moved.identity(); }
      for (const g of still) g.set(0);
      if (item) person.hold(item, worn);
    },
    // Every frame, after update() and once the body stands: matrix = what the body does to the hands in the world, eyes = where the eyes of its head are.
    // At the hip the view is from the head and looks where the player looks. Over the sights it goes with the weapon, so they stay in line whatever the body does. From then until the next update() place() knows about it
    embody(matrix, eyes, dt) {
      if (!person.embodied) return;
      inside = null; place();
      // From the eyes the person has to those of the head, as seen from the person, so that looking around is not late
      const p = camera.position, s = sin(person.yaw), c = cos(person.yaw), x = eyes.x - p.x, y = eyes.y - p.y, z = eyes.z - p.z, to = [x * c - z * s, y, x * s + z * c];
      still.forEach((g, i) => { g.time = person.calm ? EYES.calm : EYES.time; g.step(to[i], dt); });
      inside = matrix;
      place();
    },
    // A matrix in the world without what the body does to the hands
    unmoved(m) { return m.premultiply(unmoved.copy(moved).invert()); },
    // Puts a thing to the hand, null = empty. The thing points to -Z, up is +Y.
    // hip = where it is from the eyes, turn = its angles there, sight = the point of its rear sight, relief = distance of the sight from the eye while aiming, length = how far it reaches in front of its origin, wrist = the point around which a kick turns it,
    // heavy = 1 as usual, more = it stays behind the eyes more and comes up to them later. steady = share of the sway that is left
    // scope = { zooms: [how many times closer it shows things, more of them = the player can choose, see magnify], reticle: 'cross' (as it is) or 'chevrons' }, `sight` is then the middle of its rear lens and `relief` how far the eye is behind it
    // butt = the middle of the end of the stock. Whoever is seen from the outside has it at the shoulder, at the hip and aimed, whatever `hip` and `relief` the player has: those are only for a good look from the inside
    // blade = how far the body stands sideways behind it, the left shoulder ahead, so that the left hand reaches the front of a long thing with a bent arm, rad
    // walk, run, slide, vault, work = how it is carried on the way, in a slide, over a thing and while hands work on it: { at: [right, up, back] added to hip, turn: [up, left, roll] added to turn, swing: how much steps move it }
    hold(object, how = {}) {
      worn = how;
      let { hip = [0.13, -0.15, -0.38], turn = [0.02, 0.06, 0], sight = ORIGIN, relief = 0.42, length = 0.2, wrist = ORIGIN, heavy = 1, steady = 1, scope = null, butt = null, blade = 0, walk = {}, run = {}, slide = {}, vault = {}, work = {} } = how;
      if (item) hand.remove(item);
      item = object;
      if (outside && butt) { ({ hip, relief } = shouldered(butt, turn, sight)); if (work.at) work = { ...work, at: [work.at[0], 0, whole ? max(work.at[2], AWAY) : work.at[2]] }; }   // at the shoulder there is no need to raise it before the eyes. That of somebody else does not leave the shoulder, the player needs to see what the hands do
      pose = { hip, turn, sight, relief, length, wrist, heavy, steady, scope, blade, walk: { at: ORIGIN, turn: ORIGIN, swing: 1, ...walk }, run: { at: [-0.045, 0.012, 0.03], turn: [-0.34, 0.5, 0.2], swing: 2.2, ...run }, slide: { at: [-0.02, 0.03, 0.03], turn: [0.05, 0.05, 0.42], ...slide }, vault: { at: [0.02, 0.035, 0.05], turn: [0.2, 0.1, 0.3], ...vault }, work: { at: [-0.06, 0.1, -0.03], turn: [0.32, 0.16, -0.6], swing: 1, ...work } };
      if (item) hand.add(item);
    },
    // Where the thing in the hand points: { from, way } in the world. While aiming it is exactly what is seen over the sights
    sightLine() {
      const o = item ?? hand;
      o.updateWorldMatrix(true, false);
      return { from: new THREE.Vector3(...(pose?.sight ?? ORIGIN)).applyMatrix4(o.matrixWorld), way: new THREE.Vector3(0, 0, -1).transformDirection(o.matrixWorld) };
    },
    // Things in the hand are drawn by a camera with another angle. Where in the world a point of theirs appears to be, and how many times larger it looks there
    seen(point) {
      if (outside) return point;
      const k = person.larger;
      point.applyMatrix4(camera.matrixWorldInverse);
      point.x *= k; point.y *= k;
      return point.applyMatrix4(camera.matrixWorld);
    },
    get larger() { return outside ? 1 : Math.tan(camera.fov * PI / 360) / Math.tan(heldCamera.fov * PI / 360); },
    // move = { x, y } from the controls, y down is back. run = in a hurry, aiming is stronger
    update(dt, move = { x: 0, y: 0 }, aiming = false, run = false) {
      if (inside) { inside = null; moved.identity(); }
      if (person.focus) { move = STILL; aiming = run = false; person.leaning = 0; person.crouching = false; }
      for (let left = min(dt, 0.25); left > 1e-6; left -= 1 / 120) step(min(left, 1 / 120), move, aiming, run && !aiming && !!(move.x || move.y));
      place();
    },
    resize(aspect) { camera.aspect = heldCamera.aspect = aspect; place(); },
    place
  };
  const turning = () => person.sense * (person.scoped >= 0.5 ? 1 / person.power : mix(1, 1 / person.zoom, aimSeen));

  function step(dt, move, aiming, run) {
    time += dt;
    // Crouching. Starting to hurry stands up, there must be room for the head
    slideRest -= dt; caught -= dt; wish = run; wx = move.x; wz = move.y;
    const { led } = person;
    if (vault && (person.focus || !led && (person.position.x !== over.to.x || person.position.z !== over.to.z))) { vault = null; slideWish = false; }   // somebody put the person elsewhere
    if (led) { person.crouching = led.crouching; person.leaning = led.leaning; if (led.sliding !== sliding) { if (led.sliding) { sliding = true; person.onSlide?.(Math.hypot(led.vx, led.vz)); } else endSlide(); } if (!!led.vaulting !== !!vault) { if (led.vaulting) followVault(led); else if (!letGo(true)) endVault(); } }
    else if (sliding && (!person.crouching || person.speed < (run ? max(slip.up, slip.least) : slip.least))) { if (run) person.crouching = false; endSlide(); }
    hopRest -= dt; hopWish -= dt; against -= dt;
    if (led) { if (!!led.dodging !== !!hop) { if (led.dodging) { const v = Math.hypot(led.vx, led.vz) || 1; beginHop(led.vx / v, led.vz / v); } else endHop(hop.t > hop.time * 0.8); } } else if (hopWish > 0 && !air && !hop && hopRest <= 0) startHop();
    if (hop && !led && (air || person.focus || (hop.t += dt) >= hop.time)) endHop(!air); else if (hop && led) hop.t = min(hop.time, hop.t + dt);
    if (!sliding) { if (run && !hurried && !led) person.crouching = false; hurried = run || (air > 0 || leaping > 0) && hurried; }   // whoever jumped out of a run flies on, also while aiming
    if (slideWish && !air && !vault && !led) { asked -= dt; if (canSlide()) startSlide(); else if (!run || asked <= 0) { slideWish = false; if (run) person.crouching = true; } }
    if (!sliding && !air) fresh = min(1, fresh + dt / slip.again);
    if (led) thrown = led.thrown ? 0.1 : 0; else thrown = max(0, thrown - dt);
    reeling += ((thrown > 0 ? 1 : 0) - reeling) * (1 - exp(-dt * (thrown > 0 ? 22 : 9)));
    if (led && !tumble?.wakes && !!led.falls !== !!tumble) { if (led.falls) startFall(led.onBack ? 'back' : fallOf(person.yaw, led.vx, led.vz), led.vary); else if (tumble.t > 0.5 && !led.lying) tumble = null; }
    if (person.focus) tumble = null;
    if (tumble) roll(dt);
    const held = led || tumble ? null : person.held;
    if (held) {
      if (sliding) endSlide();
      if (hop) endHop();
      run = hurried = slideWish = person.crouching = false; person.leaning = hopWish = 0;
      const off = Math.atan2(person.position.x - held.x, person.position.z - held.z) - person.yaw, turn = off - Math.round(off / (2 * PI)) * 2 * PI;
      if (abs(turn) > HELD.free) person.yaw += (turn - Math.sign(turn) * HELD.free) * (1 - exp(-dt * HELD.turns));
    }
    if (thrown > 0 || tumble) { aiming = run = false; person.leaning = 0; }
    if (ledge.k.x > 0.05 || vault?.plan.climb && vault.t < vault.plan.at.over) aiming = false;
    if (blow) swing(dt);
    trickOn(dt, led); if (act) { run = false; if (!act.kind.aims) aiming = false; if (!led) person.leaning = 0; }
    if (blow) { aiming = run = false; if (!led) person.leaning = 0; }
    guard += ((blow ? blow.kind.guard ?? 1 : max(tucked, 0.55 * sin(PI * flat.k))) - guard) * (1 - exp(-dt * (blow || act ? 18 : 9)));
    if (run && hastes && flat.on) getUp();
    hastes = !run; falls -= dt; dazed -= dt;
    if (!air && !act) pushes = 0;
    if (offWish) { const { move } = offWish; if ((offWish.left -= dt) < 0 || !air || led) offWish = null; else if (canPush() && push(move)) offWish = null; }
    if (falls > 0 && !flat.on && !(act && !stuntFree(act)) && !blow && !(thrown > 0 && !tumble) && !(tumble && !(tumble.landed && tumble.t > tumble.fall.ground + 0.1))) goDown();
    if (led && !!led.lying !== flat.on) { if (led.lying) goDown(led.axis); else if (dazed <= 0) flat.on = false; }
    if (person.focus || vault || act && flat.on) { flat.clear(); lay = 0; }
    if (flat.k > 0 || flat.on) lieOn(dt, move, aiming, led);
    wallOn(dt, led, move);
    if (person.crouching || squat.x > 0.4 || flat.on) run = false;
    const down = person.crouching || flat.on || flat.k > 0.45 || act && act.loose > 0.5 && act.kind.of === 'roll' || roof() < person.position.y + person.eye + 0.1 ? 1 : 0;
    squat.x -= down; squat.step(dt); squat.x += down;
    // Walking: quick to start, quicker to stop, in the air the body only flies on
    const s = sin(person.yaw), c = cos(person.yaw), squatted = max(0, min(1, squat.x)), usual = mix(run ? runSpeed : speed, aimSpeed, aimSeen) * mix(1, lowSpeed / speed, squatted), top = (air || leaping > 0) && hurried || flow && wish && !down ? max(usual, person.speed) : usual, tx = (move.x * c + move.y * s) * top, tz = (-move.x * s + move.y * c) * top;
    const k = 1 - exp(-dt * (air ? 1.2 : move.x || move.y ? 9 : 13));
    if (led) { vx = led.vx; vz = led.vz; }
    else if (flat.k > 0 && !vault && !act?.plan && !(thrown > 0)) crawl(dt, tx / top, tz / top);
    else if (vault) goOver(dt);
    else if (wallrun) alongWall(dt);
    else if (act?.plan) rollOver();
    else if (tumble) {   // flies, stops on the ground, and the weight goes forward over the feet when it gets up
      const { fall } = tumble, slow = exp(-dt * (tumble.landed ? 6 : tumble.met ? 2.4 : 0.8)), up = tumble.t > fall.up + 0.2 && tumble.t < fall.time - 0.1 ? fall.over / (fall.time - fall.up - 0.3) : 0;
      if (up) { vx = -sin(tumble.yaw) * up; vz = -cos(tumble.yaw) * up; } else { vx *= slow; vz *= slow; }
    }
    else if (thrown > 0) { const slow = exp(-dt * (air ? 0.6 : 2.6)); vx *= slow; vz *= slow; }
    else if (act?.wall && !act.off) hugWall(dt);
    else if (act) { if (act.wall && air) bendOff(dt, tx, tz); const v = act.speed * (act.kind.pace?.(act) ?? 1), q = 1 - exp(-dt * (air ? 4 : 14)); vx += (act.x * v - vx) * q; vz += (act.z * v - vz) * q; }
    else if (hop) { const v = mix(dodge.speed, dodge.out, soft(hop.t / hop.time)), q = 1 - exp(-dt * 45); vx += (hop.x * v - vx) * q; vz += (hop.z * v - vz) * q; }
    else if (blow && !air) {   // the body goes into the strike, only after it the controls count again
      const { go = 1, way: [wx, wz] = [-s, -c] } = blow.kind, ahead = blow.landed ? 0 : go, share = blow.landed ? 0.45 : 0, q = 1 - exp(-dt * 11);
      vx += (tx * share + wx * ahead - vx) * q; vz += (tz * share + wz * ahead - vz) * q;
    }
    else if (sliding) glideOn(dt, move.x * c + move.y * s, -move.x * s + move.y * c);
    else if ((air || leaping > 0) && hurried && (flow || slideWish) && vx * tx + vz * tz >= 0) {   // the controls only bend the way, none of the speed is lost and none is won
      const v = person.speed;
      if (tx || tz) { vx += (tx - vx) * k; vz += (tz - vz) * k; const now = person.speed; if (now > 0.01) { vx *= v / now; vz *= v / now; } }
    }
    else if (held && !air) { vx += (tx * HELD.steps + (held.vx ?? 0) - vx) * k; vz += (tz * HELD.steps + (held.vz ?? 0) - vz) * k; }
    else { vx += (tx - vx) * k; vz += (tz - vz) * k; }
    if (flow && !hop && !led && !vault && person.speed > runSpeed) { const v = person.speed, q = (runSpeed + (v - runSpeed) * exp(-dt * 0.9)) / v; vx *= q; vz *= q; }   // what is over the run fades, so jumping from slide to slide does not keep the push
    const p = person.position, ox = p.x, oz = p.z, meant = person.speed;
    if (led) { p.x = led.x; p.z = led.z; if (vault) { vault.t = vault.plan.climb ? climbTime(vault.plan, led.x, led.y, led.z, vault.t, dt) : max(vault.t, timeAt(vault.plan, led.x, led.z)); measure(); } } else if (!vault && !act?.plan) { p.x += vx * dt; p.z += vz * dt; }
    let stopped = false;
    const feet = footing(), most = air ? overhead() - 0.1 : mix(person.eye, low, squat.x) + 0.1, tall = p.y + mix(most, FLAT, lay);
    if (!led && !vault && !act?.plan) for (let round = 0; round < 2; round++) for (const b of walls) {
      if (b.min.y > tall || b.max.y < feet + rises(b)) continue;
      if (b.min.y > p.y + low - 0.05 && Math.hypot(ox - max(b.min.x, min(ox, b.max.x)), oz - max(b.min.z, min(oz, b.max.z))) < radius - 1e-3) continue;   // a ceiling it already was under: that is over the head and never beside it
      const nx = max(b.min.x, min(p.x, b.max.x)), nz = max(b.min.z, min(p.z, b.max.z)), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz);
      if (d >= radius) continue;
      stopped = true;
      if (d > 1e-6) { p.x = nx + dx / d * radius; p.z = nz + dz / d * radius; continue; }
      const out = [[p.x - b.min.x, -1, 0], [b.max.x - p.x, 1, 0], [p.z - b.min.z, 0, -1], [b.max.z - p.z, 0, 1]].sort((a, b) => a[0] - b[0])[0];   // inside: out by the shortest way
      p.x += out[1] * (out[0] + radius); p.z += out[2] * (out[0] + radius);
    }
    if (act?.wall) farOf();
    if (stopped && air && !led && vaults && caught <= 0 && !(act?.wall && !act.off)) { vx = (p.x - ox) / dt; vz = (p.z - oz) / dt; caught = 0.05; if (!canVault(meant, hurried)) caught = 0.1; }
    else if (!led && !vault && !act?.plan) { vx = (p.x - ox) / dt; vz = (p.z - oz) / dt; }
    const v = person.speed;
    if (v > meant * 1.01) { vx *= meant / v; vz *= meant / v; }   // pushed out of a wall, not walking
    if (stopped && hop && v < dodge.out * 0.4) { endHop(); against = 0.3; }   // against a wall
    bumped = stopped && air && meant - v > 1 ? 0.3 : bumped - dt;
    if (stopped && thrown > 0 && !slammed && meant - v > 1.5) { slammed = true; person.onSlam?.(meant); }
    if (led) flyLed(dt, led); else if (!vault && !act?.plan) fly(dt);
    since = air ? since + dt : 0; stood = air ? 0 : stood + dt; flipped.rest -= dt;
    if (flow && !sliding && !air && !vault && squat.x <= 0.4) flow = false;
    moving += ((air || sliding || hop || flat.k > 0.3 ? 0 : min(1, v / speed)) * (act && act.loose > 0.3 ? 0 : 1) - moving) * (1 - exp(-dt * 8));
    haste += (max(0, min(1, (v - speed) / (runSpeed - speed))) * !sliding * !flat.k - haste) * (1 - exp(-dt * 8));
    if (!air && !sliding && !hop && !vault && flat.k < 0.3 && !(act && (act.loose > 0.1 || act.landed >= 0 || act.t < 0.1))) phase += min(v, meant) * dt / (outside ? stepLength(v, squatted) : stride * mix(1, 0.8, squatted) * max(1, v / speed) ** 0.7) * PI;   // quicker steps are longer too
    if (Math.floor(phase / PI) !== foot) { foot = Math.floor(phase / PI); if (v > 0.25) { dip.v -= 0.16 + 0.12 * min(v, 4); person.onStep?.(foot & 1, v); } }
    const swell = hop ? sin(PI * min(1, hop.t / hop.time * 0.8 + 0.2)) : 0;
    toss[0] = hop ? (hop.x * c - hop.z * s) * swell : 0; toss[1] = hop ? (-hop.x * s - hop.z * c) * swell : 0; toss[2] = hop ? 1 : 0;
    tossed.forEach((g, i) => { g.x -= toss[i]; g.step(dt); g.x += toss[i]; });
    dip.step(dt); knees.step(dt); slid.time = sliding ? 0.3 : 0.42; slid.step(+sliding, dt);
    rise += (vy + squat.v * (low - person.eye) - rise) * (1 - exp(-dt * 14));
    // Hurrying lowers the thing in the hand, it comes up quicker than it goes down
    const lowered = run && !person.ready && !vault && !wallrun && !flow && !hop && !act ? haste : 0;
    carry += (lowered - carry) * (1 - exp(-dt * (lowered > carry ? 7 : 13)));
    // The hands are late behind the body when it starts, stops or goes aside
    const q = 1 - exp(-dt * 6);
    side3 += ((vx * c - vz * s) / speed - side3) * q; ahead += ((-vx * s - vz * c) / speed - ahead) * q;
    // Leaning to the side, as far as there is room for the head
    if ((run || vault || wallrun) && !led) person.leaning = 0;
    room += (sideRoom(person.leaning || lean) - room) * (1 - exp(-dt * 40));
    leanSpeed += ((person.leaning * room - lean) * 256 - leanSpeed * 32) * dt;
    lean += leanSpeed * dt;
    // Aiming, and a wall in front that pushes the hand back
    if (vault) over.much += ((vault.plan.climb ? 0.15 : vault.plan.back ? 0.35 : 1) - over.much) * (1 - exp(-dt * 25));
    over.w.time = vault ? 0.2 : 0.26; over.w.step(vault && vault.left > 0.1 ? 1 : 0, dt); over.side.step(vault && vault.plan.kind !== 'climb' && vault.t > vault.plan.at.near * 0.4 && vault.left > 0.16 ? 1 : 0, dt);
    ledge.k.step(vault?.plan.climb && !person.working ? climbLeans(vault.plan, vault.t) : 0, dt);
    const near = vault || wallrun || act && !(act.wall && !(act.kind.flips && act.off)) ? 0 : reach();
    tuck += (near - tuck) * (1 - exp(-dt * 10));
    aim = max(0, min(1, aim + (aiming && item && near < 0.3 && !person.working ? dt : -dt) * person.sharp / (0.24 * (pose?.heavy ?? 1))));
    aimSeen = soft(aim);
    tilted.forEach((s, i) => { s.x -= person.tilt[i]; s.step(dt); s.x += person.tilt[i]; });
    for (const of in shifted) shifted[of].forEach((g, i) => g.step(shift[of][i], dt));
    work = max(0, min(1, work + (person.working && item ? dt : -dt) / 0.34));
    if (person.focus) focus = person.focus;
    bent = max(0, min(1, bent + (person.focus ? dt : -dt) / 0.55));
    lagX.step(dt); lagY.step(dt);
  }
  // --- On the ground
  // The head where the body goes, so whoever goes back comes down on the back. Out of a slide the feet are in front already, and after a fall it stays as it fell
  function goDown(axis = null, at = 0) {
    const v = person.speed, y = person.height, was = headAt(new THREE.Vector3());
    falls = 0; hastes = false;
    if (tumble) { axis ??= tumble.yaw + (tumble.name === 'front' ? 0 : PI); at = 1; tumble = null; blow = null; }
    axis ??= v > 0.8 ? Math.atan2(-vx, -vz) + (sliding ? PI : 0) : person.yaw;
    if (act?.fails && act.off) { axis ??= act.yaw + act.axis; at = 1; }
    if (act) endStunt();
    if (hop) endHop();
    if (sliding) endSlide();
    person.crouching = slideWish = hurried = flow = false; person.leaning = leaping = 0;
    flat.begin(axis, person.yaw, person.pitch, at);
    if (!at) return;
    squat.x = 1; squat.v = 0; lay = 1;
    rest.x = rest.y = rest.z = 0;
    const now = headAt(new THREE.Vector3());
    rest.x = was.x - now.x; rest.z = was.z - now.z; rest.y = y - person.height;
  }
  function getUp() { if (dazed > 0 || roof() < person.position.y + low + 0.05) return; flat.on = false; person.crouching = false; }
  // m from there that way to the next wall that is not lower than a step
  function freeOf(x, z, dx, dz, most) {
    ray.origin.set(x, person.position.y + 0.25, z); ray.direction.set(dx, 0, dz);
    let d = most;
    for (const b of walls) if (b.min.y < person.position.y + 0.4 && b.max.y > person.position.y + STEP && ray.intersectBox(box.copy(b).expandByScalar(0.08), hit)) d = min(d, hit.distanceTo(ray.origin));
    return d;
  }
  function lieOn(dt, move, aiming, led) {
    const s = sin(person.yaw), c = cos(person.yaw), was = flat.k, push = Math.floor(flat.phase / PI);
    flat.step(dt, { yaw: person.yaw, pitch: person.pitch, dx: move.x * c + move.y * s, dz: -move.x * s + move.y * c, v: person.speed, aiming, axis: led?.lying ? led.axis : null, spin: led?.spin ?? 0, free: !outside || abs(flat.right - flat.left) < 0.1 ? 0 : flat.right > flat.left ? 1 : -1, ease: outside && was ? mix(0.3, 1, max(0, min(1, (flat.room - 0.35) / 0.35))) : 1 });   // with the back at a wall the body first gets away from it
    lay = sinks(flat.k);
    if (was < 0.72 && flat.k >= 0.72) { dip.v -= 0.7; person.onLie?.(person.speed); }
    if (flat.k > 0.8 && flat.pace > 0.3 && Math.floor(flat.phase / PI) !== push) person.onCrawl?.(flat.state);
    person.leaning = 0;
    if (!led && person.pitch < flat.least && flat.k > 0.3) person.pitch += (flat.least - person.pitch) * (1 - exp(-dt * 10));
    // Room for the hips and the legs. Without it for the hips the body goes ahead, legs only fold
    const sa = sin(flat.axis), ca = cos(flat.axis), much = outside && was < 0.1 ? 1 : 1 - exp(-dt * 12), { x, z } = person.position;   // the legs know it before they are thrown back
    flat.room += (freeOf(x, z, sa, ca, 1.4) - flat.room) * much;
    const behind = min(0.6, flat.room);
    flat.right += (freeOf(x + sa * behind, z + ca * behind, ca, -sa, 1) - flat.right) * much; flat.left += (freeOf(x + sa * behind, z + ca * behind, -ca, sa, 1) - flat.left) * much;
  }
  // x, z = where the controls go. A dive is braked by the ground, then every push of a leg moves it a little
  function crawl(dt, x, z) {
    const v = person.speed, a = abs(flat.roll) / (PI / 2), pace = (a < 1 ? mix(LYING.belly, LYING.aside, a) : mix(LYING.aside, LYING.back, a - 1)) * mix(1, LYING.aim, aimSeen) * flat.pulse(), s = sin(flat.axis), c = cos(flat.axis);
    if (flat.spinning) { const { time, way } = LYING.spin, o = Math.sign(flat.spin), q = 1 - exp(-dt * 20); vx += (o * c * way / time - vx) * q; vz += (-o * s * way / time - vz) * q; return; }
    if (v > 1.3) { if (!air) { const k = max(0, 1 - LYING.brake * flat.k * dt / v); vx *= k; vz *= k; } return; }
    if (air) return;
    const share = pace * (flat.on ? soft((flat.k - 0.5) / 0.5) : 0) + speed * 0.6 * (flat.on ? 0 : 1 - lay), ahead = flat.room < 0.78 ? min(outside ? 1.6 : 0.8, (0.78 - flat.room) * (outside ? 8 : 5)) : 0, q = 1 - exp(-dt * 9);
    vx += (x * share - s * ahead - vx) * q; vz += (z * share - c * ahead - vz) * q;
  }
  // Flat on the ground after a flip that went wrong: the chest is where the middle of the body was not, so the eyes stay where they are
  function crash() {
    const { yaw, axis } = act, to = yaw + axis, p = person.position, led = !!person.led;
    todo = null; dazed = DAZE; spared = true;
    if (!led) { p.x -= sin(to) * 0.32; p.z -= cos(to) * 0.32; }
    goDown(to);
    if (!led) { rest.x += sin(to) * 0.32; rest.z += cos(to) * 0.32; }
    dip.v -= 1; knees.v -= 0.5;
    person.onFall?.('crash');
  }
  // --- Rolls and flips
  const upright = () => { const y = mix(person.eye, low, squat.x) - slid.x * slip.down; return lay ? mix(y, flat.eye, lay) : y; };
  // Where the controls want it: a unit vector in the world and where the front of the body looks. Without a direction it goes where the person looks, back, or to its side
  function wayTo({ way }, { x = 0, y = 0 }) {
    const s = sin(person.yaw), c = cos(person.yaw), long = Math.hypot(x, y), turn = (a, b) => ({ x: a * c + b * s, z: -a * s + b * c });
    if (way === 'aside') { const o = Math.sign(x) || 1, d = turn(o, 0); return { ...d, side: o, yaw: person.yaw }; }
    const d = long > 0.3 && (way === 'back') === (y > 0.3) ? turn(x / long, y / long) : turn(0, way === 'back' ? 1 : -1), o = way === 'back' ? 1 : -1;
    return { ...d, side: abs(x) > 0.3 ? Math.sign(x) : 0, yaw: Math.atan2(o * d.x, o * d.z) };
  }
  function trick(of, move) {
    const way = wayOf(of, move), fast = to => max(0, vx * to.x + vz * to.z), to = wayTo({ way }, move), speed = fast(to), low = squat.x > 0.5 || sliding, reach = 0.35 + max(speed, 3.4) * 0.5, thing = of === 'roll' && vaults && findRoll(walls, whence(to, way), reach + (hop ? 1.2 : 0));
    // In the dodge there is time to come closer
    if (thing && thing.near > reach) { todo = { what: 'roll', move: { ...move }, left: 0.2 }; return true; }
    const kind = pickStunt(of, way, thing ? { speed, high: 0, low, over: true } : { speed, high: fell, low }, lastAct);
    if (kind && begin(kind, to)) return true;
    if (of !== 'roll' || !vaults || !canVault()) return false;   // too high for a roll: with a hand on it
    return true;
  }
  // Room for the whole body that way, and over the head for whoever flies
  const whence = (to, way) => ({ ...person.position, dx: to.x, dz: to.z, eye: person.eye, low, radius, back: way === 'back' });
  function roomy(kind, to, v) {
    const p = person.position, flip = kind.of === 'flip', up = flip ? kind.leap ** 2 / 2 / G : 0;
    if (flip && roof() < p.y + person.eye + 0.15 + up) return false;
    const far = flip ? min(1.6, v * flightOf(kind.leap, 0) * 0.7) + 0.2 : 0.9;
    for (let d = 0.3; d <= far; d += 0.2) for (const b of walls) if (b.max.y > p.y + (flip ? 0.45 : STEP) && b.min.y < p.y + (flip ? 1.7 + up : 0.9) && Math.hypot(p.x + to.x * d - max(b.min.x, min(p.x + to.x * d, b.max.x)), p.z + to.z * d - max(b.min.z, min(p.z + to.z * d, b.max.z))) < radius * 0.8) return false;
    return true;
  }
  function begin(kind, to, vary = null, seed = null) {
    const { led } = person, flip = kind.of === 'flip';
    if (!led && (person.focus || flat.k > 0.05 || vault || tumble || thrown > 0 || act && !flung() || actRest > 0 && !flung() || air && !flip || blow && blow.t < (blow.kind.free ?? blow.kind.time))) return false;
    const v = min(max(vx * to.x + vz * to.z, kind.go), kind.most ?? runSpeed);
    const plan = !led && kind.over && vaults ? findRoll(walls, whence(to, kind.way), 0.35 + v * 0.55) : null;
    if (!led && !plan && !roomy(kind, to, v)) return false;
    if (act?.wall) endStunt();
    if (hop) endHop();
    if (sliding) endSlide();
    blow = todo = null; slideWish = false; if (!led) { person.crouching = false; person.leaning = 0; leaping = 0; }
    const y = person.height, s = sin(person.yaw), c = cos(person.yaw);
    if (seed === null || plan) seed = seedOf({ x: to.x * c - to.z * s, y: to.x * s + to.z * c }, seed === null ? Math.random() : seed % 1, plan && rollClock(plan, kind.over, v));
    const { flip: odds, onto } = person.clumsy, fails = !flip ? '' : led || seed >= 360 ? failOf(seed) : !unlucky(odds) ? '' : onto ? (kind.way === 'aside' ? 'back' : landsOn(kind, 'under')) === onto ? 'under' : 'over' : Math.random() < 0.65 ? 'under' : 'over';
    if (flip) { seed = failing(seed, fails); if (!fails) spared = false; }
    vary ??= seeded(seed).vary;
    act = startStunt(kind, { ...to, n: ++acts, seed, vary, side: to.side || (vary[0] < 0 ? -1 : 1), speed: v, high: fell, fails, clock: kind.over && (led || plan) ? clockOf(seed) : null });
    if (plan) { act.plan = plan; Object.assign(over.to, { x: person.position.x, z: person.position.z }); air = 0; vy = 0; }
    lastAct = kind.id;
    eyesNow(); rest.y = y - gaze.y;
    if (air && !led) { act.off = true; vy = Math.sqrt(max(vy * vy, kind.leap ** 2 - 2 * G * person.above)); }   // out of a jump: as high as from the ground
    person.onStunt?.(act);
    return true;
  }
  // --- Off a wall
  const flung = () => !!act?.wall && act.off && air > 0 && stuntFree(act);   // in the air after it, so anything else may begin
  const canPush = () => !person.led && air > 0 && since > 0.05 && vy > -7 && pushes < OFFWALL.high.length && !person.focus && !vault && !tumble && !(thrown > 0) && flat.k < 0.05 && (!act || flung()) && !(blow && blow.t < (blow.kind.free ?? blow.kind.time));
  // The best wall around: near, and the controls or the flight go to it or along it. exact = the one behind somebody who goes that way, for whoever only follows
  function wallFor(cx, cz, exact) {
    const p = person.position, last = walled.at(-1), v = person.speed;
    if (wallrun) return { ...wallrun, tx: wallrun.x, tz: wallrun.z, from: -1, to: wallrun.ahead, into: 0, along: v, wants: 0 };   // the one under the feet
    let best = null, most = -Infinity;
    for (let i = 0; i < 8; i++) {
      const a = i * PI / 4, wall = wallAt(walls, { ...p, dx: sin(a), dz: cos(a), reach: 1.4, low: 0.2, tall: 1.1 });
      if (!wall || wall.from > -0.12 || wall.to < 0.12) continue;
      const { nx, nz, d } = wall, into = max(-vx * nx - vz * nz, bumped > 0 && d < radius + 0.1 ? 2 : -9), along = abs(vx * nz - vz * nx), wants = -cx * nx - cz * nz;
      if (d > OFFWALL.reach + (exact ? 0.5 : OFFWALL.more * max(0, min(1, into / 4)))) continue;
      if (!exact && (last && last.nx === nx && last.nz === nz || !(into > 0.6 || wants > 0.3 && into > -0.6 || along > 2.2 && into > -0.6 && wants > -0.35))) continue;
      const good = exact ? -wants - d : into / 5 + wants * 0.4 - d;
      if (good > most) { most = good; best = Object.assign(wall, { into, along, wants }); }
    }
    return best;
  }
  // kind = null: the one that fits. seed = the one of somebody else, then `move` is where that one went
  function push({ x = 0, y = 0 }, kind = null, seed = null, vary = null) {
    const { led } = person, s = sin(person.yaw), c = cos(person.yaw), long = Math.hypot(x, y), cx = long > 0.3 ? (x * c + y * s) / long : 0, cz = long > 0.3 ? (y * c - x * s) / long : 0;
    let wall = wallFor(cx, cz, seed !== null);
    if (!wall) { if (!led) return false; wall = { box: null, nx: cx, nz: cz, d: OFFWALL.reach, from: -1, to: 1 }; }
    const { nx, nz, d, box } = wall, facing = -s * nx - c * nz, way = facing < -0.55 ? 'back' : facing > 0.6 ? 'ahead' : 'aside', right = -(nx * c - nz * s) > 0 ? 1 : -1;
    if (kind && !led && kind.way !== way) return false;
    // Along it where the body goes, or where it looks
    let tx = -nz, tz = nx, slide = vx * tx + vz * tz;
    if (slide < -0.5 || abs(slide) <= 0.5 && -s * tx - c * tz < 0) { tx = -tx; tz = -tz; slide = -slide; }
    const onto = tx * wall.tx + tz * wall.tz > 0 ? wall.to : -wall.from;
    if (!kind) {
      const flips = way === 'back' && -cx * nx - cz * nz < -0.3 && wall.into > 1 && roof() > person.position.y + person.eye + 1;
      const list = Object.values(STUNTS).filter(k => k.of === 'wall' && k.way === way && !!k.flips === flips && (k.fits?.({ along: slide, into: wall.into, room: onto }) ?? true)), other = list.filter(k => k.id !== lastAct), of = other.length ? other : list;
      let left = Math.random() * of.reduce((sum, k) => sum + k.odds, 0);
      kind = of.find(k => (left -= k.odds) < 0) ?? of[0];
      if (!kind) return false;
    }
    // Where it goes from there: straight away from the wall, on along it, and a little where the controls want
    const most = Math.sqrt(OFFWALL.fast ** 2 - kind.out ** 2), t = max(-most, min(most, slide * kind.keeps + (cx * tx + cz * tz) * (kind.flips ? 0 : 1.4))), gx = nx * kind.out + tx * t, gz = nz * kind.out + tz * t, v = Math.hypot(gx, gz);
    const to = seed === null ? { x: gx / v, z: gz / v } : { x: cx, z: cz };
    if (wallrun) endWall();
    if (act) endStunt();
    if (hop) endHop();
    actRest = 0; blow = todo = null; slideWish = false; leaping = 0; if (!led) { person.crouching = false; person.leaning = 0; walled.push({ nx, nz }); pushes++; caught = 0.3; }
    const height = person.height;
    seed ??= seedOf({ x: to.x * c - to.z * s, y: to.x * s + to.z * c }, Math.random());
    vary ??= seeded(seed).vary;
    act = Object.assign(startStunt(kind, { ...to, yaw: person.yaw, n: ++acts, seed, vary, side: way === 'aside' ? right : vary[0] < 0 ? -1 : 1, speed: v }), { wall: box ?? {}, nx, nz, tx, tz, slide, gap: d, along: 0, rise: 0, from: { x: person.position.x, y: person.position.y, z: person.position.z, d } });
    lastAct = kind.id;
    eyesNow(); rest.y = height - gaze.y;
    person.onStunt?.(act);
    return true;
  }
  // The leg takes over what was left of the speed at the wall, along it the body goes on
  function hugWall(dt) {
    const { kind, nx, nz, tx, tz, slide, gap } = act, q = 1 - exp(-dt * 30), out = max(-5.5, min(3, (kind.gap - gap) * 15)), t = slide * mix(1, kind.keeps, min(1, act.t / kind.off));
    vx += (nx * out + tx * t - vx) * q; vz += (nz * out + tz * t - vz) * q;
  }
  function bendOff(dt, tx, tz) {
    const long = Math.hypot(tx, tz);
    if (act.air < act.kind.free || long < 0.1 || act.kind.flips) return;
    const a = Math.atan2(act.x * tz - act.z * tx, act.x * tx + act.z * tz), k = max(-BEND * dt, min(BEND * dt, a)) * (abs(a) < 2 ? 1 : 0), x = act.x;
    act.x = x * cos(k) - act.z * sin(k); act.z = act.z * cos(k) + x * sin(k);
  }
  function farOf() {
    const p = person.position, { from, nx, nz, tx, tz } = act, x = p.x - from.x, z = p.z - from.z;
    act.gap = from.d + x * nx + z * nz; act.along = x * tx + z * tz; act.rise = p.y - from.y;
  }
  // The feet leave it
  function leaveOff() {
    act.off = true;
    if (!person.led) { vy = act.kind.leap * OFFWALL.high[pushes - 1]; vx = act.x * act.speed; vz = act.z * act.speed; }
    dip.v += 0.35;
    person.onWall?.(act, true);
  }
  // Over a thing it goes a way that is known from the beginning, nothing stops it. With the feet down behind it the rest of the roll goes on as ever
  function rollOver() {
    const { plan, clock, kind, speed, real } = act, { to } = over, goes = rollAt(plan, kind.over, clock, speed, real, to);
    person.position.set(to.x, to.y, to.z); vx = to.vx; vz = to.vz; vy = 0; air = 0;
    if (goes) return;
    act.plan = null; act.speed = person.speed / max(0.5, kind.pace?.(act) ?? 1);
    const fall = Math.sqrt(2 * G * max(0, plan.top - plan.floor));
    knees.v -= fall * 0.25; dip.v -= fall * 0.2;
    person.onStuntLand?.(kind, fall);
  }
  // Whoever is broken off keeps the eyes where they are for a moment, the turn goes on the shorter way
  function endStunt(whole = false) {
    const { kind } = act, y = person.height, wrap = a => a - Math.round(a / (2 * PI)) * 2 * PI;
    if (kind.of === 'flip') { flipped.way = kind.way; flipped.rest = AGAIN; }
    act = null; actRest = 0.25;
    rest.x += gaze.x; rest.z += gaze.z; for (const k of ['pitch', 'yaw', 'roll']) rest[k] = wrap(rest[k] + gaze[k]);
    for (const k in gaze) gaze[k] = 0;
    rest.y = y - upright();
    person.onStuntEnd?.(kind, whole);
  }
  function eyesNow() {
    eyesOf(act, gaze, person.eye);
    const { x, z } = gaze, s = sin(act.yaw), c = cos(act.yaw), far = Math.hypot(x, z);
    gaze.x = x * c + z * s; gaze.z = z * c - x * s;
    if (!person.around && !outside && act.kind.of === 'flip') { gaze.y = mix(person.eye, gaze.y, 0.15); gaze.x *= 0.15; gaze.z *= 0.15; }   // a level view does not go around the body
    if (far > 0.05 && walls.length) {   // as far from the feet as there is room for the head
      ray.origin.set(person.position.x, person.position.y + max(0.2, gaze.y), person.position.z); ray.direction.set(gaze.x / far, 0, gaze.z / far);
      let d = far;
      for (const b of walls) if (ray.intersectBox(box.copy(b).expandByScalar(0.14), hit)) d = min(d, hit.distanceTo(ray.origin));
      gaze.x *= d / far; gaze.z *= d / far;
    }
  }
  function trickOn(dt, led) {
    actRest -= dt;
    const fade = exp(-dt * (dazed > 0 ? 7 : 13));   // whoever crashed sees where they are only slowly
    for (const k in rest) { rest[k] *= fade; if (abs(rest[k]) < 1e-4) rest[k] = 0; }
    if (todo) {
      todo.left -= dt;
      const { what, move } = todo;
      if (todo.left < 0 || led) todo = null;
      else if (!(act && !stuntFree(act)) && !(air && (!act || act.wall))) { todo = null; if (what === 'roll') trick('roll', move); else person[what](); }
    }
    if (act && (person.focus || tumble || vault || sliding || act.plan && (person.position.x !== over.to.x || person.position.z !== over.to.z))) endStunt();
    if (act) {
      const { kind } = act, t = act.t;
      if (kind.of === 'flip' && !act.off && (led ? air || t > kind.off + 0.25 : t >= kind.off)) { act.off = true; if (!led) { vy = kind.leap; air = dt; person.onJump?.(); } }
      if (act.wall && !act.off && t >= kind.off) leaveOff();
      const on = stepStunt(act, dt, led ? !!led.air || act.air < 0.25 : air > 0, vy, person.above);
      act.seen = person.around && !outside;
      if (kind.touches) for (const at of kind.touches) if (t < at && act.t >= at) { dip.v -= 0.45; knees.v -= 0.4; person.onWall?.(act, false); }
      if (kind.down && t < kind.down && act.t >= kind.down) person.onStuntDown?.(kind);
      if (stuntFree(act)) { let off = person.yaw - act.yaw; off -= Math.round(off / (2 * PI)) * 2 * PI; act.yaw += off * (1 - exp(-dt * 9)); }   // whoever gets up turns to where they look
      if (on) eyesNow(); else if (act.fails) crash(); else { if (!led) hurried = hurried || wish; endStunt(true); }
    }
    tucked += ((act ? act.fails && act.landed >= 0 ? 0.9 : act.kind.tuck?.(act) ?? 0 : ledge.k.x > 0.15 ? 1 : flat.spinning || dazed > 0.15 ? 1 : 0) - tucked) * (1 - exp(-dt * 20));
  }
  // --- Along a wall
  const wallFree = () => air > 0 && !(person.focus || vault || tumble || blow || sliding || flat.on || thrown > 0 || act && !(act.off && stuntFree(act)));
  function wallOn(dt, led, move) {
    if (!air && !led && !act) walled.length = 0;
    const s = sin(person.yaw), c = cos(person.yaw), x = move.x * c + move.y * s, z = -move.x * s + move.y * c, { position: p } = person;
    if (wallrun) {
      const before = Math.floor(wallrun.steps), on = stepWallrun(wallrun, dt, walls, { x: p.x, y: p.y, z: p.z, wx: x, wz: z, v: led ? led.vx * wallrun.x + led.vz * wallrun.z : vx * wallrun.x + vz * wallrun.z, led: !!led }), now = Math.floor(wallrun.steps);
      if (now > before) { dip.v -= 0.3; person.onWallStep?.(wallrun, now & 1); }
      astray = on ? 0 : astray + dt;
      if (led ? !led.walling && wallrun.t > 0.25 || !led.air && wallrun.t > 0.25 : !wallFree() || astray > (wallrun.t < wallrun.time ? 0.05 : 0)) endWall();
    } else if (wallruns && !(act?.wall && !act.off) && (led ? led.walling : wish && hurried && air > WALL.after && vy > -WALL.falls && wallFree())) {
      const wall = findWallrun(walls, { x: p.x, y: p.y, z: p.z, vx, vz, wx: led ? vx : x, wz: led ? vz : z, radius, walled: led ? [] : walled, sure: !!led });
      if (wall) beginWall(pickWallrun({ side: wall.side, speed: person.speed, low: squat.x > 0.3 || slid.x > 0.1, fell: max(0, -vy) }, lastWall), wall, Math.random());
    }
    onWall.step(+!!wallrun, dt);
    if (wallrun) wallTilt += ((wallrun.nz * s - wallrun.nx * c) - wallTilt) * (1 - exp(-dt * (onWall.x < 0.05 ? 60 : 12)));   // 1 = the wall is to the right of where the eyes look
  }
  function beginWall(kind, wall, seed) {
    if (act) endStunt();
    if (hop) endHop();
    blow = todo = null; slideWish = false; hopWish = astray = 0;
    if (!person.led) { person.crouching = false; person.leaning = leaping = 0; walled.push({ nx: wall.nx, nz: wall.nz }); }
    const v = min(max(person.speed, speed * 1.6), runSpeed * 1.12);
    wallrun = startWallrun(kind, wall, { speed: v, n: ++wallCount, seed });
    lastWall = kind.id;
    if (!person.led) vy = riseOf(wallrun, vy);
    person.onWallRun?.(wallrun);
  }
  function endWall() {
    const was = wallrun;
    wallrun = null; since = 9;
    if (!person.led && air) { vx += was.nx * WALL.lets; vz += was.nz * WALL.lets; hurried = true; }
    person.onWallRunEnd?.(was);
  }
  function offWall() {
    const { nx, nz } = wallrun, [up, away] = WALL.jump;
    endWall();
    vx += nx * (away - WALL.lets); vz += nz * (away - WALL.lets); vy = max(vy, up); since = 0;
    person.onJump?.();
  }
  // Along it as quickly as it came, and to the distance from which the feet reach it
  function alongWall(dt) {
    const { x, z, nx, nz, d, off } = wallrun, v = paceOf(wallrun), q = 1 - exp(-dt * 10), side = clampTo((off - d) * 7, 2.2);
    vx += (x * v + nx * side - vx) * q; vz += (z * v + nz * side - vz) * q;
  }
  const clampTo = (v, most) => max(-most, min(most, v));
  // --- A dodge
  function startHop() {
    if (squat.x > 0.02 && roof() < person.position.y + person.eye + 0.1) return false;
    const s = sin(person.yaw), c = cos(person.yaw), long = Math.hypot(hopMove.x, hopMove.y), x = long > 0.3 ? hopMove.x / long : 0, z = long > 0.3 ? hopMove.y / long : 1;
    if (sliding) endSlide();
    person.crouching = slideWish = false; person.leaning = 0;
    beginHop(x * c + z * s, -x * s + z * c);
    return true;
  }
  function beginHop(x, z) {
    hopWish = 0;
    hop = { x, z, t: 0, time: dodge.time, n: ++hops };
    dip.v -= 0.5;
    person.onDodge?.(dodge.speed);
  }
  // What comes right after it gets no more speed than a slide has
  function endHop(whole = false) {
    const v = person.speed, most = runSpeed * slip.push;
    hop = null; hopRest = dodge.rest;
    if (!person.led && v > most) { vx *= most / v; vz *= most / v; }
    person.onDodgeEnd?.(whole);
  }
  function swing(dt) {
    if (vault || sliding || person.focus) { blow = null; return; }
    const { kind } = blow;
    blow.t += dt;
    // One with `until` waits so long for somebody to come to it
    if (!blow.landed && blow.t >= kind.lands) {
      const met = person.onStrikeLand?.(kind);
      if (!blow) return;
      if (met || blow.t >= (kind.until ?? 0)) { blow.landed = true; dip.v -= 0.35; }
      if (met && tumble) { tumble.met = true; vx *= 0.25; vz *= 0.25; }   // the body stays where it hit
    }
    if (blow && blow.t >= kind.time) blow = null;
  }
  // --- Off the feet
  const WAKES = 0.35, LATE = 0.5;   // s somebody still lies there before getting up in wake(), s the end of it may come later from another game
  function startFall(name, vary = [0, 0, 0], stays = false) {
    if (hop) endHop();
    if (sliding) endSlide();
    if (act) endStunt();
    person.crouching = slideWish = hurried = false;
    tumble = { name, fall: FALLS[name], t: 0, n: ++blows, vary, yaw: person.yaw, landed: false, met: false, stays };
    fallAt(name, 0, lies);
  }
  function roll(dt) {
    const { name, fall } = tumble;
    if (!air || tumble.t + dt < fall.ground - 0.08) tumble.t += dt;   // it does not lie down before the ground is there
    if (tumble.stays && tumble.landed && tumble.t > fall.ground + 0.24) { dazed = DAZE - 0.24; goDown(); return; }
    if (tumble.t >= fall.time) { if (!tumble.wakes || !person.led?.falls || tumble.t > fall.time + LATE) tumble = null; return; }   // who is led hears later that it is over, and does not fall again meanwhile
    if (!tumble.landed && tumble.t >= fall.ground) { tumble.landed = true; dip.v -= 1; person.onFall?.(name); }
    fallAt(name, tumble.t, lies);
    // The body stays as it fell, only the chest goes after the eyes. Further than that it turns with them, and whoever gets up turns to where they look
    let off = person.yaw - tumble.yaw; off -= Math.round(off / (2 * PI)) * 2 * PI;
    tumble.yaw += off * (tumble.t > fall.up ? 1 - exp(-dt * 7) : 0) + (abs(off) > TWIST ? off - Math.sign(off) * TWIST : 0);
    // As far behind the feet as there is room for the head
    if (abs(lies.back) > 0.02) {
      const s = Math.sign(lies.back);
      ray.origin.set(person.position.x, person.position.y + max(0.2, person.height), person.position.z); ray.direction.set(s * sin(tumble.yaw), 0, s * cos(tumble.yaw));
      let d = Infinity;
      for (const b of walls) if (ray.intersectBox(box.copy(b).expandByScalar(0.16), hit)) d = min(d, hit.distanceTo(ray.origin));
      lies.back = s * min(abs(lies.back), d);
    }
  }
  // --- Over a thing: the way is known from the beginning, nothing stops it
  // Only towards where the controls go, and that is where the eyes look or right behind the back
  function canVault(v = person.speed, up = true) {
    if (thrown > 0 || tumble || flat.k > 0) return false;
    const s = sin(person.yaw), c = cos(person.yaw), long = Math.hypot(wx, wz);
    let dx = wx * c + wz * s, dz = -wx * s + wz * c;
    if (sliding) { dx = vx; dz = vz; } else if (long < 0.3) return false;
    const d = Math.hypot(dx, dz);
    dx /= d; dz /= d;
    const facing = -dx * s - dz * c, back = facing < 0;
    if (abs(facing) < 0.5) return false;
    const plan = findVault(walls, { ...person.position, dx, dz, speed: air ? max(v, 1.5) : max(0, vx * dx + vz * dz), eye: person.eye, low, radius, onward: true, back, highest: highestTop(dx, dz) });
    if (plan && !outOf(plan)) { startVault(plan); return true; }
    return up && canClimb();
  }
  // From something high one gets over walls that nobody gets over from the ground, so the end of such a way may not be out of the place either
  function outOf({ x, z, dx, dz, land }) {
    const { min: a, max: b } = person.climbs?.within ?? {}, SPARE = 0.12;
    if (!a) return false;
    const tx = x + dx * land, tz = z + dz * land;
    return tx < a[0] - SPARE || tx > b[0] + SPARE || tz < a[1] - SPARE || tz > b[1] + SPARE;
  }
  // From a thing one gets up onto the next one as from the ground, where climbing is allowed and nobody leaves the place by it
  function highestTop(dx, dz) {
    const { climbs: may } = person, { x, z } = person.position, inside = (v, i) => v > may.within.min[i] && v < may.within.max[i];
    return may && (!may.within || inside(x + dx * 1.6, 0) && inside(z + dz * 1.6, 1)) ? may.highest ?? CLIMB.highest : undefined;
  }
  // Up onto something higher, when the controls go to it and the person looks there too
  function canClimb() {
    if (!person.climbs || !vaults || person.led || vault || person.focus || person.working || thrown > 0 || tumble || flat.k > 0 || blow || act && !stuntFree(act) || air && vy < -5.5) return false;
    const s = sin(person.yaw), c = cos(person.yaw), long = Math.hypot(wx, wz), dx = (wx * c + wz * s) / long, dz = (-wx * s + wz * c) / long;
    if (long < 0.3 || -dx * s - dz * c < 0.5) return false;
    const plan = findClimb(walls, { ...person.position, dx, dz, vx, vy, vz, air: air > 0, eye: person.eye, radius, ...person.climbs, onward: wish, last: climbed, id: person.climbAs });
    if (!plan) return false;
    climbed = plan.climb;
    if (wallrun) endWall();
    startVault(plan);
    return true;
  }
  // Off the edge again, as long as the body hangs in front of it. Falls, and does not catch it again at once
  function letGo(led = false) {
    if (!vault?.plan.climb || !led && vault.t >= vault.plan.at.over || led && vault.left < 0.12) return false;
    const { plan } = vault;
    vault = null; slideWish = false; air = 1e-3; since = 1; caught = 0.4; vy = min(vy, 0); vx = -plan.dx * 0.6; vz = -plan.dz * 0.6; hurried = false;
    person.onLetGo?.(plan);
    return true;
  }
  function startVault(plan) {
    if (hop) endHop();
    if (sliding) endSlide();
    if (act) endStunt();
    person.crouching = slideWish = false; leaping = air = 0;
    // It can go wrong too: a foot stays on the thing and the person falls on the chest behind it, or the feet slip away on the landing. Backwards it is always the back
    let fails = '';
    if (!person.led && plan.kind !== 'climb' && !plan.falls) { const { vault: odds, onto } = person.clumsy; if (unlucky(odds)) fails = plan.back ? 'back' : onto ?? (Math.random() < 0.65 ? 'belly' : 'back'); else spared = false; }
    vault = { plan, t: 0, u: 0, left: plan.time, fails }; Object.assign(over.to, { x: person.position.x, z: person.position.z });
    dip.v -= 0.35;
    person.onVault?.(plan);
  }
  // The same for somebody who is led. They stand in the same place among the same walls, so it is the same plan
  function followVault(led) {
    const v = Math.hypot(led.vx, led.vz), dx = v > 0.2 ? led.vx / v : -sin(person.yaw), dz = v > 0.2 ? led.vz / v : -cos(person.yaw), back = -dx * sin(person.yaw) - dz * cos(person.yaw) < 0, from = { x: led.x, y: led.y, z: led.z, dx, dz, back };
    const up = led.climb ? findClimb(walls, { ...from, vx: led.vx, vy: led.vy, vz: led.vz, air: led.y > floor() + 0.05, eye: person.eye, radius, onward: true, seed: led.climb }) : null;
    if (up) { startVault(up); return; }
    const plan = findVault(walls, { ...from, speed: v, eye: person.eye, low, radius, onward: true, highest: led.climb ? 0 : person.climbs?.highest }) ?? { ...from, kind: back ? 'sit' : 'step', sits: back, near: 0.4, far: 0.9, top: led.y + 0.9, land: 1.5, floor: 0, time: 0.7, speed: v, out: v, peak: led.y + 0.3, hand: true, at: { near: 0.25, far: 0.5 } };
    startVault(plan);
  }
  function measure() { const { plan, t } = vault; vault.u = placeAt(plan, t, over.at ??= {}).u; vault.left = plan.time - t; }
  function goOver(dt) {
    const { plan } = vault, { to } = over;
    leaping -= dt;
    vault.t = min(plan.time, vault.t + dt);
    placeAt(plan, vault.t, to);
    person.position.set(to.x, to.y, to.z); vx = to.vx; vz = to.vz; vy = to.vy;
    vault.u = to.u; vault.left = plan.time - vault.t;
    if (vault.fails === 'belly' && to.u > plan.far + radius) { vault = null; air = dt; slideWish = false; crashOver(plan, 'front'); }
    else if (vault.t >= plan.time) { const { fails } = vault; if (fails) slideWish = false; endVault(); if (fails) crashOver(plan, 'back'); }
  }
  // m/s it goes on at least, so that the legs come down behind the thing too
  function crashOver({ dx, dz }, name) {
    const v = max(2.6, person.speed);
    spared = true; todo = null; vx = dx * v; vz = dz * v;
    startFall(name, [0, 0, 0].map(() => Math.random() * 2 - 1), true);
  }
  function endVault() {
    const { plan } = vault, fall = plan.kind === 'climb' ? 0.6 : 1.9;
    vault = null; vy = 0; air = 0;
    if (plan.climb) { knees.v -= 0.3; if (person.led) person.position.y = plan.top; }
    if (plan.falls) { air = 1e-3; since = 1; vy = -1.5; person.onVaultEnd?.(plan); return; }   // over a railing, now it falls
    // The first foot is on the ground, the steps go on from it: the right one after a swing, the left one otherwise
    phase = (Math.ceil(phase / (2 * PI)) + (plan.kind === 'swing' ? 0 : 0.5)) * 2 * PI + 0.01; foot = Math.floor(phase / PI);
    knees.v -= fall * 0.5; dip.v -= fall * 0.3;
    person.onVaultEnd?.(plan);
    if (slideWish) { slideWish = false; hurried = hurried || wish; if (canSlide()) startSlide(); else if (!wish) person.crouching = true; }
  }
  // A slide: out of a run, forward or aside, not backwards
  const sideways = () => -vx * sin(person.yaw) - vz * cos(person.yaw) > person.speed * -0.35;
  function canSlide() { return !person.focus && !flat.k && hurried && slideRest <= 0 && person.speed > mix(speed, runSpeed, 0.6) && sideways(); }
  function startSlide() {
    // One right after another begins only as quickly as the run, so a chain of them keeps its speed but nobody gets quicker and quicker
    const v = person.speed, k = max(1, runSpeed * mix(1, slip.push, fresh) / v);
    sliding = person.crouching = flow = true; slideWish = false; slideTime = fresh = 0;
    vx *= k; vz *= k;
    knees.v -= 0.5; dip.v -= 0.7;   // the body drops, the hands a little more
    person.onSlide?.(v * k);
  }
  function endSlide() { sliding = false; slideRest = slip.rest; person.onSlideEnd?.(); }
  // It goes on where it went, first nearly as quickly, then it brakes. The eyes may look elsewhere, the controls bend the way only a little
  function glideOn(dt, wx, wz) {
    const v = person.speed;
    if (air || !v) return;
    const a = (vx * wz - vz * wx) / v * slip.steer * dt, k = max(0, 1 - mix(slip.drag, slip.brake, soft(max(0, min(1, (slideTime - slip.hold) / 0.25)))) * dt / v), x = vx;
    slideTime += dt;
    vx = (x * cos(a) - vz * sin(a)) * k; vz = (vz * cos(a) + x * sin(a)) * k;
  }
  // Feet: on the ground, on top of a solid thing, or in the air
  function fly(dt) {
    const p = person.position, on = under(), ground = on?.max.y ?? 0;
    if (air) stairs = false; else if (on || p.y < 0.02) { stairs = !!on?.stair; tread = ground; }   // the last step ends on the ground
    const settled = stood >= (hurried ? SETTLE.run : SETTLE.stand);
    if (air || settled) leaping -= dt;   // on the ground the key waits for the legs
    if (!air && leaping > 0 && settled) { leaping = 0; vy = leap; air = dt; if (sliding) { person.crouching = false; endSlide(); } person.onJump?.(); }
    else if (!air && p.y > ground + (stairs ? 2 * STAIR : STEP)) air = dt;   // walked over an edge
    if (!air) { p.y += (ground - p.y) * (1 - exp(-dt * (stairs ? 26 : 18))); return; }
    air += dt;
    if (act?.wall && !act.off) vy += (act.kind.climbs - vy) * (1 - exp(-dt * 26)); else vy -= (wallrun ? pullOf(wallrun) : G) * dt;   // the foot on the wall holds it
    const top = roof() - overhead();
    p.y += vy * dt;
    if (p.y > top) { p.y = max(ground, top); vy = min(vy, 0); }
    if (p.y > ground || vy > 0) return;
    p.y = ground; air = 0;
    if (!tumble && act?.fails !== 'under') { knees.v += vy * 0.55; dip.v += vy * 0.28; person.onLand?.(-vy); }   // the body gives way, the hands more
    vy = 0;
    if (slideWish) { slideWish = false; if (leaping <= 0 && canSlide()) startSlide(); }   // a jump asked for later goes first
  }
  // The same for somebody who is led: only what is heard and how the body gives way
  function flyLed(dt, led) {
    const p = person.position;
    vy = led.vy; p.y = led.y;
    if (led.air) { if (!air) { fell = 0; if (vy > 0.5) person.onJump?.(); } air += dt; fell = max(fell, -vy); }
    else if (air) { air = 0; fell = min(fell, 8); knees.v -= fell * 0.55; dip.v -= fell * 0.28; person.onLand?.(fell); }
    if (!led.air) vy = 0;
  }
  const overhead = () => max(low, person.height) + 0.1;   // m from the feet to a ceiling at least, in the air. Never less than what roof() looks from, or it would be lost in a flip
  const footing = () => { const { y } = person.position; return stairs && !air ? max(y, min(tread, y + 2 * STAIR)) : y; };
  const rises = b => b.stair ? STAIR : STEP;
  const above = b => { const p = person.position; return Math.hypot(p.x - max(b.min.x, min(p.x, b.max.x)), p.z - max(b.min.z, min(p.z, b.max.z))) < radius - 0.01; };
  // The highest thing under the feet and the lowest over the head
  function under() { const from = footing(); let y = 0, on = null; for (const b of walls) if (b.max.y > y && b.max.y <= from + rises(b) && above(b)) { y = b.max.y; on = b; } return on; }
  function floor() { return under()?.max.y ?? 0; }
  function roof() { const head = person.position.y + (flat.k > 0.5 ? FLAT : low); let y = Infinity; for (const b of walls) if (b.min.y < y && b.min.y >= head && above(b)) y = b.min.y; return y; }
  // The middle of the head without steps and breath, `far` = how much it leans
  function headAt(to, far = lean) {
    const p = person.position, side = far * tilt[0], back = tumble ? lies.back : 0, ahead = lay ? aheadOf() * lay : 0;
    return to.set(p.x + gaze.x + rest.x + side * cos(person.yaw) + (back && back * sin(tumble.yaw)) - (ahead && ahead * sin(flat.axis)), p.y + person.height - far * far * tilt[1], p.z + gaze.z + rest.z - side * sin(person.yaw) + (back && back * cos(tumble.yaw)) - (ahead && ahead * cos(flat.axis)));
  }
  // How far the head is in front of the chest of somebody who lies, as far as there is room for it
  function aheadOf() {
    pivot.copy(ray.origin); way.copy(ray.direction);
    ray.origin.set(person.position.x, person.position.y + max(0.2, flat.eye), person.position.z); ray.direction.set(-sin(flat.axis), 0, -cos(flat.axis));
    let d = flat.ahead;
    for (const b of walls) if (ray.intersectBox(box.copy(b).expandByScalar(0.14), hit)) d = min(d, hit.distanceTo(ray.origin));
    ray.origin.copy(pivot); ray.direction.copy(way);
    return d;
  }
  // How much of the whole lean to a side fits between the walls, 0 to 1
  function sideRoom(side) {
    if (!side) return 1;
    const s = Math.sign(side);
    headAt(ray.origin, 0);
    ray.direction.set(s * cos(person.yaw), 0, -s * sin(person.yaw));
    let d = Infinity;
    for (const b of walls) if (ray.intersectBox(box.copy(b).expandByScalar(0.13), hit)) d = min(d, hit.distanceTo(ray.origin));
    return max(0, min(1, d / tilt[0]));
  }
  // 0 = room enough, 1 = something is right in front of the eyes
  function reach() {
    if (!item) return 0;
    const need = pose.relief + pose.length + 0.06;
    headAt(ray.origin);
    ray.direction.copy(way.set(-sin(person.yaw) * cos(person.pitch), sin(person.pitch), -cos(person.yaw) * cos(person.pitch)));
    let d = Infinity;
    for (const b of walls) if (ray.intersectBox(box.copy(b), hit)) d = min(d, hit.distanceTo(ray.origin));
    return max(0, min(1, (need - d) / 0.3));
  }
  function place() {
    const free = 1 - aimSeen, w = person.sway * (pose?.steady ?? 1), walk = outside ? 0 : moving * (1 + haste * 0.7) * mix(1, 0.3, aimSeen), up = abs(sin(phase)), side = cos(phase);
    const breath = sin(time * 1.5) * w, slow = (sin(time * 0.83 + 1) + sin(time * 1.37) * 0.6 + sin(time * 2.9) * 0.18) * w, other = (sin(time * 0.71) + sin(time * 1.13 + 2) * 0.7 + sin(time * 3.3) * 0.15) * w;
    // The ground is felt in a slide, the more the quicker it is
    const fast = min(1, person.speed / runSpeed), rough = sliding && !air ? (sin(time * 61) + sin(time * 97 + 1) * 0.7) * slid.x * fast * w * mix(1, 0.3, aimSeen) : 0;
    headAt(camera.position).add(way.set(side * 0.009 * walk * cos(person.yaw), breath * 0.0015 + (lay && !outside ? sin(2 * flat.phase) * 0.009 * flat.pace * lay * mix(1, 0.3, aimSeen) : 0) - (1 - up) * 0.022 * walk + max(-0.2, knees.x) + rough * 0.0035, -side * 0.009 * walk * sin(person.yaw)));
    const kick = person.kick, head = kick?.head ?? ORIGIN, view = !outside && blow?.kind.view || ORIGIN, much = view === ORIGIN ? 0 : swell(blow.kind, blow.t);
    camera.rotation.set(person.pitch + breath * 0.0008 + head[0] + view[0] * much - over.w.x * over.much * 0.1 * mix(1, 0.25, aimSeen), person.yaw + head[1] + view[1] * much, side * 0.0022 * walk - lean * tilt[2] + onWall.x * wallTilt * 0.15 * mix(1, 0.4, aimSeen) + slid.x * slip.roll * mix(1, 0.4, aimSeen) + (vault?.plan.climb && !whole ? climbRoll() : 0) - tossed[0].x * dodge.roll * mix(1, 0.4, aimSeen) + (lay && lay * (-sin(flat.roll) * 0.09 + sin(flat.phase) * 0.014 * flat.pace - (flat.spin && sin(flat.spin) * 0.16)) * mix(1, 0.35, aimSeen)) + over.side.x * over.much * 0.1 * mix(1, 0.4, aimSeen) + rough * 0.0025 + head[2] + view[2] * much);
    if (tumble && !outside) { const { vary } = tumble; camera.rotation.x += lies.pitch * (1 + 0.3 * vary[2]); camera.rotation.z += lies.roll * (vary[0] < 0 ? -1 : 1) * (1 + 0.5 * vary[1]); }
    if (!whole && (act || rest.pitch || rest.roll || rest.yaw)) {   // the whole view goes around with the body, or only nods
      const much = a => person.around ? a : sin(a) * 0.08, yaw = act ? act.yaw : person.yaw;
      kicked.setFromEuler(angles.set(0, yaw, 0, 'YXZ')); spun.setFromEuler(angles.set(much(gaze.pitch + rest.pitch), much(gaze.yaw + rest.yaw), much(gaze.roll + rest.roll), 'YXZ')); kicked.multiply(spun).multiply(spun.setFromEuler(angles.set(0, -yaw, 0, 'YXZ')));
      person.turned.copy(kicked); round = true;
      if (!outside) camera.quaternion.premultiply(kicked);
    } else if (round) { person.turned.copy(LEVEL); round = false; }
    const b = focus ? soft(bent) : 0;
    if (b) {
      camera.position.lerp(way.set(...focus.eye).add(hit.set(0, breath * 0.0012, 0)), b);
      const off = (focus.yaw ?? 0) - person.yaw;
      camera.rotation.set(mix(camera.rotation.x, focus.pitch ?? 0, b), camera.rotation.y + (off - Math.round(off / (2 * PI)) * 2 * PI) * b, camera.rotation.z * (1 - b));
    }
    const seen = f => Math.atan(Math.tan(f * PI / 360) / mix(1, person.zoom, aimSeen)) * 360 / PI;
    camera.fov = seen(person.fov + slip.wide * slid.x * fast + dodge.wide * max(0, tossed[1].x) * (1 - aimSeen));
    // With the same angle for both while aiming, a thing seen over the sights lies exactly where they point
    heldCamera.fov = outside ? camera.fov : mix(person.heldFov, camera.fov, aimSeen);   // arms that belong to the body are seen as the body is
    if (b) { camera.fov = mix(camera.fov, focus.fov ?? person.heldFov, b); heldCamera.fov = mix(heldCamera.fov, focus.fov ?? person.heldFov, b); }
    for (const c of [camera, heldCamera]) c.updateProjectionMatrix();
    camera.updateMatrixWorld();
    heldCamera.position.copy(camera.position);
    heldCamera.quaternion.copy(camera.quaternion);
    heldCamera.updateMatrixWorld();
    hand.position.copy(camera.position);
    hand.quaternion.copy(camera.quaternion);
    if (inside) lookOut(1 - b);
    if (!item) return;
    const { hip, turn, sight, relief, walk: slowly, run: quickly, slide: lowered, vault: close, work: raised } = pose, lx = max(-0.12, min(0.12, lagX.x)), ly = max(-0.12, min(0.12, lagY.x)), loose = mix(0.25, 1, free), t = soft(tuck), r = soft(carry) * free, h = soft(work), l = slid.x * free * (1 - h), o = max(over.w.x * over.much, guard) * free * (1 - h), on = moving * free * (1 - r) * (1 - h);
    // Steps: the hands draw a lying eight, a little behind the feet, and dip when a foot lands
    const swing = mix(slowly.swing, quickly.swing, r) * moving * mix(1, 0.12, aimSeen), wave = cos(phase - 0.55), eight = sin(2 * phase - 0.9), drop = dip.x * mix(1, 0.12, aimSeen) * mix(slowly.swing, quickly.swing, r);
    const by = (of, i) => slowly[of][i] * on + quickly[of][i] * r + lowered[of][i] * l + close[of][i] * o + raised[of][i] * h;
    // Angles: resting at the hip, late behind the eyes, unsteady, up when there is no room
    const rx = turn[0] * free + by('turn', 0) + ly * 0.9 * loose + breath * 0.004 * free + slow * 0.0011 + drop * 1.1 + eight * 0.006 * swing - rise * 0.016 * loose + t * 0.95 + tilted[0].x * free + shifted.turn[0].x * free;
    const ry = turn[1] * free + by('turn', 1) + lx * 0.9 * loose + other * mix(0.0011, 0.003, free) - wave * 0.014 * swing + t * 0.12 + tilted[1].x * free + shifted.turn[1].x * free;
    const rz = turn[2] * free + by('turn', 2) - lx * 0.8 * free - wave * 0.017 * swing - side3 * 0.035 * free + leanSpeed * 0.012 + tilted[2].x * free + shifted.turn[2].x * free;   // the thing comes to the side a little later than the eyes
    item.rotation.set(rx, ry, rz, 'YXZ');
    // Aiming turns the thing around its rear sight, so the eye stays behind it
    way.set(...sight).applyMatrix4(matrix.makeRotationFromEuler(item.rotation));
    item.position.set(
      mix(hip[0] + sight[0], 0, aimSeen) - way.x + by('at', 0) + shifted.at[0].x * free + lx * 0.12 * free + wave * 0.0085 * swing - side3 * 0.006 * free - t * 0.03,
      mix(hip[1] + sight[1], 0, aimSeen) - way.y + by('at', 1) + shifted.at[1].x * free - ly * 0.1 * free + breath * 0.0022 * free + drop * 0.55 + eight * 0.0028 * swing - rise * 0.006 * free - t * 0.05,
      mix(hip[2] + sight[2], -relief, aimSeen) - way.z + by('at', 2) + shifted.at[2].x * free + ahead * 0.008 * free - eight * 0.004 * swing + t * 0.14);
    if (kick) {
      kicked.setFromEuler(angles.set(...kick.turn, 'YXZ'));
      pivot.set(...pose.wrist).applyQuaternion(item.quaternion).add(item.position);
      item.position.sub(pivot).applyQuaternion(kicked).add(pivot).add(way.set(...kick.push));
      item.quaternion.premultiply(kicked);
    }
    if (ledge.k.x > 1e-3) {   // on its side on the edge, the right hand leans on it
      const { plan } = vault ?? {};
      if (plan?.climb) {
        const { x, z, dx, dz, near, aside, top, vary } = plan, u = near + LEANS.in, o = aside + LEANS.aside + 0.02 * vary[2];
        ledge.at.set(x + dx * u - dz * o, top + LEANS.over, z + dz * u + dx * o);
        ledge.turn.setFromEuler(angles.set(LEANS.turn[0], Math.atan2(-dx, -dz) + LEANS.turn[1] + 0.12 * vary[2], LEANS.turn[2], 'YXZ'));
      }
      const s = ledge.k.x;
      kicked.copy(hand.quaternion).invert();
      item.quaternion.slerp(spun.copy(kicked).multiply(ledge.turn), s);
      pivot.set(...pose.wrist).applyQuaternion(ledge.turn);
      item.position.lerp(way.copy(ledge.at).sub(pivot).sub(hand.position).applyQuaternion(kicked), s);
    }
    if (person.lay?.k > 0) {
      const { at, turn, k } = person.lay, s = soft(k);
      kicked.copy(hand.quaternion).invert();
      item.position.lerp(way.copy(at).sub(hand.position).applyQuaternion(kicked), s);
      item.quaternion.slerp(kicked.multiply(turn), s);
    }
    if (person.scoped >= 0.5) lookThrough();
  }
  function climbRoll() {
    const { plan: { climb, at, side }, t } = vault, { view } = CLIMBS[climb], p = [[0, 0], [at.catch, view[0]], [at.pull, view[1]], [at.over, view[2]], [at.far, 0]];
    let i = 0;
    while (i < 3 && t > p[i + 1][0]) i++;
    return side * mix(p[i][1], p[i + 1][1], soft(min(1, (t - p[i][0]) / (p[i + 1][0] - p[i][0])))) * mix(1, 0.3, aimSeen);
  }
  // The hands go with the body and the eyes are in its head. k = how much of it there is, less for whoever bends over some work
  function lookOut(k) {
    hand.updateMatrix(); unmoved.copy(hand.matrix).invert(); hand.matrix.premultiply(inside).decompose(aimedAt, aimedTurn, hit);
    const p = camera.position, s = sin(person.yaw), c = cos(person.yaw), [x, y, z] = still.map(g => g.x);
    eyeAt.set(p.x + x * c + z * s, p.y + y, p.z + z * c - x * s);
    const far = way.subVectors(eyeAt, p).length();
    if (far > 1e-4) {   // never into a wall
      ray.origin.copy(p); ray.direction.copy(way).divideScalar(far);
      let d = far;
      for (const w of walls) { box.copy(w).expandByScalar(EYES.wall); if (!box.containsPoint(p) && ray.intersectBox(box, hit)) d = min(d, hit.distanceTo(p)); }
      eyeAt.copy(p).addScaledVector(ray.direction, d);
    }
    eyeTurn.copy(person.turned).multiply(camera.quaternion);
    if (tumble && person.around) { const { vary } = tumble; eyeTurn.multiply(spun.setFromEuler(angles.set(lies.pitch * (1 + 0.3 * vary[2]), 0, lies.roll * (vary[0] < 0 ? -1 : 1) * (1 + 0.5 * vary[1]), 'YXZ'))); }
    eyeAt.lerp(aimedAt, aimSeen); eyeTurn.slerp(aimedTurn, aimSeen);
    hand.position.lerp(aimedAt, k); hand.quaternion.slerp(aimedTurn, k);
    hand.updateMatrix(); moved.multiplyMatrices(hand.matrix, unmoved);
    camera.position.lerp(eyeAt, k); camera.quaternion.slerp(eyeTurn, k);
    camera.updateMatrixWorld();
    heldCamera.position.copy(camera.position); heldCamera.quaternion.copy(camera.quaternion); heldCamera.updateMatrixWorld();
  }
  function opened() { return item && pose.scope ? max(0, min(1, (aim - SCOPE) / (1 - SCOPE))) : 0; }
  function magnifiedFov() { return Math.atan(Math.tan(person.fov * PI / 360) / person.power) * 360 / PI; }
  function shade() { const { x, y } = item.quaternion, far = v => max(-0.3, min(0.3, v * 6)); shadow[0] = far(-y); shadow[1] = far(x); }
  // The view turns with the thing in the hand, so what is in the middle of the scope is where it points. The dark edge comes from the side when it runs away from the eye
  function lookThrough() {
    shade();
    if (inside) camera.quaternion.copy(hand.quaternion);
    camera.quaternion.multiply(item.quaternion);
    camera.fov = magnifiedFov();
    heldCamera.fov = camera.fov; heldCamera.quaternion.copy(camera.quaternion);
    for (const c of [camera, heldCamera]) { c.updateProjectionMatrix(); c.updateMatrixWorld(); }
  }
  return person;
}
