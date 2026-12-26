// The intro of RATOS Games, flat, white on black: a mouse, a cheese that falls on it, one bite too many. In the end it is the logo of the studio with the mouse on top.
// Everything is counted from the time alone, so any moment can be drawn. The sound (sounds.js) begins at 0 and follows the same times
import { random } from '../../world/helpers.js';
import { CHEESE, FLOOR, LETTERS, WIDTH } from './brand.js';
import { EDGE, draw as drawMouse, ink } from './mouse.js';
import { FLIGHT, LANDS, T } from './times.js';

const { sin, cos, exp, PI, max, min, abs } = Math;
const HINGE = [6, 93], TOP = [178, 187], CATCH = [234, 150];   // the lid turns around it; the top of the cheese and the bite, x and height
const clamp = v => max(0, min(1, v)), ease = v => v * v * (3 - 2 * v), mix = (a, b, k) => a + (b - a) * k;
const EASES = { s: ease, in: v => v * v, out: v => 1 - (1 - v) ** 2, l: v => v, back: v => 1 + 2.7 * (v - 1) ** 3 + 1.7 * (v - 1) ** 2 };
// Values in time: [when, value, how it gets there]
function key(t, ...keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const [a, from] = keys[i - 1], [b, to, how = 's'] = keys[i], k = EASES[how]((t - a) / (b - a)); return Array.isArray(from) ? from.map((v, n) => mix(v, to[n], k)) : mix(from, to, k); }
  return keys.at(-1)[1];
}
const spring = (t, at, fast = 26, calm = 7) => t < at ? 0 : exp(-(t - at) * calm) * sin((t - at) * fast);
const during = (t, a, b, edge = 0.08) => ease(clamp((t - a) / edge)) * ease(clamp((b - t) / edge));

// The way of the balloon: x and height
const WAY = [[318, 0], [372, 40], [430, 130], [340, 215], [190, 190], [110, 222], TOP];
function balloon(k) {
  const n = WAY.length - 1, f = clamp(k) * n, i = min(n - 1, Math.floor(f)), u = f - i, at = j => WAY[max(0, min(n, j))];
  return [0, 1].map(c => { const [a, b, d, e] = [at(i - 1)[c], at(i)[c], at(i + 1)[c], at(i + 2)[c]]; return 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u ** 3); });
}

// --- What the mouse does at t
function act(t) {
  const p = { tail: sin(t * 5) }, blink = at => during(t, at, at + 0.15, 0.06);
  p.nose = t * 34 * during(t, T.stop + 0.2, T.whistle + 0.1) + t * 40 * during(t, 4, T.hop);
  if (t < T.lift - 0.1) {
    // Runs in, stops, smells something, looks up
    const run = 1 - ease(clamp((t - T.stop + 0.12) / 0.12)), step = t * 34, up = key(t, [T.up, 0], [T.up + 0.2, 1, 'back']), fear = key(t, [T.up + 0.2, 0], [T.up + 0.3, 1]);
    p.x = key(t, [0, 520], [T.stop, 132, 'l'], [T.stop + 0.18, 120, 'out']) + fear * sin(t * 90) * 0.8; p.up = run * abs(sin(step)) * 7;
    p.spin = -run * 0.16 + spring(t, T.stop, 20, 9) * 0.3; p.lean = -run * 9;
    p.fl = [-13 * (1 - run) + run * cos(step) * 24, run * max(0, sin(step)) * 14]; p.fr = [13 * (1 - run) - run * cos(step) * 24, run * max(0, -sin(step)) * 14]; p.toeL = run * cos(step) * 0.5; p.toeR = -run * cos(step) * 0.5;
    p.hl = [mix(-24, -8 - cos(step) * 20, run), 34]; p.hr = [mix(24, 8 + cos(step) * 20, run), 34]; p.tailUp = run * 0.8;
    p.turn = key(t, [T.stop, -1], [T.stop + 0.25, 0, 'back'], [T.stop + 0.3, 0], [T.stop + 0.42, -0.7], [T.stop + 0.55, 0.7], [T.whistle, 0]);
    p.nod = key(t, [T.stop, 0], [T.stop + 0.25, 0.35], [T.whistle, 0.2], [T.up, 0]) + up * 0.85 + sin(t * 30) * 0.12 * during(t, T.stop + 0.25, T.whistle); p.lookX = p.turn * 0.8; p.lookY = -up;
    p.smile = mix(0.7, -1, fear); p.open = key(t, [T.up, 0], [T.up + 0.15, 0.35], [T.up + 0.3, 0.28]); p.wide = mix(1, 0.75, fear); p.ear = fear * 0.9; p.eye = 1 + up * 0.12 + fear * 0.12; p.pupil = mix(1, 0.45, fear); p.lid = blink(1.2); p.brow = fear;
    p.tall = 1 - spring(t, T.stop, 20, 9) * 0.14 + up * 0.08 - key(t, [T.up + 0.3, 0], [T.crash - 0.05, 0.24]);
    p.hl = p.hl.map((v, i) => mix(v, [-9, 46][i], fear)); p.hr = p.hr.map((v, i) => mix(v, [9, 46][i], fear)); p.hush = fear > 0.5 ? 1 : 0;
    p.hidden = t > T.crash;
  } else if (t < T.hop) {
    // Looks out between both halves
    const out = key(t, [T.lift, 0], [T.lift + 0.2, 1, 'back']), dizzy = 1 - ease(clamp((t - T.aha + 0.35) / 0.25)), aha = key(t, [T.aha, 0], [T.aha + 0.14, 1, 'back']), down = during(t, 4.0, T.aha + 0.02);
    p.x = 178; p.up = mix(-30, 51, out); p.inside = true; p.tailUp = -1; p.tall = 1 + spring(t, T.lift + 0.1, 28, 8) * 0.12;
    p.tilt = dizzy * sin(t * 9) * 0.16; p.turn = -down * 0.4; p.nod = -down * 0.6 + aha * 0.15; p.dizzy = dizzy; p.lookX = -down * 0.7; p.lookY = down * 0.9; p.lid = blink(4.0); p.lidR = 0; p.low = 0; p.pupil = mix(1, 1.22, aha); p.eye = 1 - aha * 0.04;
    p.smile = mix(-0.4, 1.3, aha); p.open = mix(0, 0.5, aha); p.wide = mix(0.7, 1.15, aha); p.ear = mix(1.05, 0.85, aha); p.grip = true; p.hl = [-34, 46]; p.hr = [34, 46];
  } else if (t < T.jump) {
    // Out and down beside the cheese, looks up at it
    const k = clamp((t - T.hop) / (T.down - T.hop)), low = key(t, [T.down + 0.12, 0], [T.jump - 0.03, 1], [T.jump, 0.7]), air = during(t, T.hop, T.down);
    p.x = mix(178, 312, k); p.up = mix(51, 0, k) + 4 * 95 * k * (1 - k); p.pivot = 45; p.spin = ease(k) * PI * 2;
    p.turn = key(t, [T.down, 0.2], [T.down + 0.16, -1, 'back']); p.nod = key(t, [T.down, 0], [T.down + 0.2, 0.35]); p.lookX = -0.8; p.lookY = -0.7; p.tall = 1 - spring(t, T.down, 22, 9) * 0.32 - low * 0.26; p.smile = 1.1; p.open = 0.4; p.pupil = 1.05; p.eye = 1;
    p.hl = [-26 - air * 12, 34 + air * 34 - low * 8]; p.hr = [26 + air * 12, 34 + air * 34 - low * 8];
  } else if (t < T.pop) {
    // Jumps, bites and hangs by its teeth: it turns around its mouth
    const k = clamp((t - T.jump) / (T.bite - T.jump)), hang = t - T.bite, on = clamp(hang * 9);
    p.pivot = 55; const swing = hang > 0 ? spring(t, T.bite, 13, 1.6) * 0.5 : 0, tug = during(t, T.bite + 0.35, T.pop) * sin(t * 38);
    p.x = mix(312, CATCH[0] + 21, EASES.out(k)); p.up = mix(0, CATCH[1] - 55, EASES.out(k)); p.spin = -0.12 * k - swing - tug * 0.07; p.tall = 1 + 0.2 * during(t, T.jump, T.bite) + clamp(hang / 0.4) * 0.09;
    p.turn = -1; p.nod = mix(0.6, 0.1, k); p.open = hang < -0.03 ? 1.1 : 0; p.smile = 0; p.wide = 0.8; const kick = on * sin(t * 24); p.fl = [-8 + kick * 13, max(0, kick) * 9 - 3]; p.fr = [10 - kick * 13, max(0, -kick) * 9 - 3];
    p.hl = [-16, 40 + sin(t * 26) * 8]; p.hr = [26, 40 - sin(t * 26) * 8]; p.lid = key(t, [T.bite - 0.02, 0], [T.bite + 0.03, 1], [T.bite + 0.25, 1], [T.bite + 0.33, 0]);
    p.lookX = key(t, [T.bite + 0.35, -0.5], [T.bite + 0.5, 0.9]); p.lookY = key(t, [T.bite + 0.35, 0], [T.bite + 0.5, 0], [T.bite + 0.7, 1]); p.pupil = hang > 0.3 ? 0.65 : 1; p.eye = 1.12; p.brow = hang > 0.3 ? 0.6 : 0; p.tailUp = 0.6;
  } else if (t < T.burp) {
    // Sits on the floor with a full mouth, chews, swallows, something moves in it
    const k = clamp((t - T.pop) / (T.sit - T.pop)), chew = during(t, T.sit + 0.12, T.gulp - 0.08, 0.1), c = sin((t - T.sit) * 21), gulp = during(t, T.gulp, T.gulp + 0.22, 0.09), full = key(t, [T.gulp + 0.12, 0], [T.gulp + 0.3, 0.45, 'back'], [T.full, 0.45], [T.burp - 0.08, 1.15]), inhale = key(t, [T.full + 0.1, 0], [T.burp - 0.06, 1]), worry = key(t, [T.full, 0], [T.full + 0.08, 1]);
    p.x = mix(CATCH[0] + 21, WAY[0][0], k); p.up = mix(CATCH[1] - 55, 0, k * k) + 22 * sin(k * PI); p.spin = key(t, [T.pop, -0.3], [T.sit, 0]); p.tall = 1 - spring(t, T.sit, 24, 8) * 0.32 + gulp * 0.12 + inhale * 0.1; p.sits = t > T.sit - 0.1 ? 1 : 0;
    p.fl = [-24, 0]; p.fr = [24, 0]; p.toeL = spring(t, T.sit, 24, 6) * 0.3; p.toeR = -p.toeL; const stuffed = key(t, [T.pop, 0], [T.pop + 0.06, 1.15], [T.gulp, 1], [T.gulp + 0.1, 0]);
    p.cheek = stuffed + chew * c * 0.16 + inhale * 0.9; p.cheekR = -chew * c * 0.32; p.tilt = chew * c * 0.05; p.neck = gulp * 5 + chew * abs(c) * 1.6; p.turn = key(t, [T.pop, -0.8], [T.sit, 0], [T.burp - 0.2, 0], [T.burp - 0.05, 0.75]); p.nod = key(t, [T.gulp - 0.05, 0], [T.gulp + 0.08, 0.6], [T.gulp + 0.3, 0], [T.burp - 0.25, -0.1], [T.burp - 0.05, 0.6]);
    p.smile = mix(key(t, [T.gulp, 0.2], [T.gulp + 0.25, 1]), -0.8, worry); p.wide = mix(0.75, 0.5, max(inhale, chew * 0.7)); p.lid = chew * 0.42 + (gulp > 0.5 ? 1 : 0); p.low = chew * 0.4; p.pupil = mix(1.1, 0.5, worry); p.eye = 1 + worry * 0.14; p.lookY = worry * 0.8 * (1 - inhale); p.brow = worry; p.ear = worry * 0.5;
    p.belly = full + during(t, T.gulp + 0.3, T.burp) * sin(t * 45) * 0.08; const b = during(t, T.full - 0.05, T.burp + 0.1, 0.12); p.hl = [mix(-25, -17, b), mix(20, 24, b)]; p.hr = [mix(25, 17, b), mix(20, 24, b)];
  } else if (t < T.top) {
    // The burp begins on the floor, then it throws the mouse through the air like a balloon
    const k = clamp((t - T.away) / (T.top - T.away)), loud = during(t, T.burp, T.top - 0.2, 0.05), air = during(t, T.away, T.top, 0.1), flap = sin(t * 60) * air;
    [p.x, p.up] = balloon(k); p.pivot = 45; p.spin = key(k, [0, 0], [0.25, -0.6], [1, -PI * 4, 'out']); p.x += (1 - air) * loud * sin(t * 80) * 0.9; p.turn = key(k, [0, 0.75], [0.75, 0.75], [1, 0]); p.nod = 0.5 * loud; p.belly = key(t, [T.burp, 1.15], [T.top - 0.1, 0]) + sin(t * 70) * 0.07 * loud; p.tall = 1 + 0.12 * loud - spring(t, T.burp, 30, 9) * 0.18;
    p.open = loud * (1.35 + sin(t * 95) * 0.12); p.wide = mix(0.7, 1.35, loud); p.smile = 0.1; p.lid = t > T.burp + 0.02 && t < T.top - 0.25 ? 1 : 0; p.pupil = 0.7; p.ear = 0.4; p.flap = flap * 0.15 - air * 0.3; p.sits = air < 0.5 ? 1 : 0;
    p.hl = [-34, 44 + flap * 8]; p.hr = [34, 44 - flap * 8]; p.fl = [-22 + flap * 3, 0]; p.fr = [22 + flap * 3, 0];
  } else {
    // On top of the logo. Oops
    const oops = key(t, [T.oops, 0], [T.oops + 0.13, 1, 'back'], [T.oops + 0.95, 1], [T.oops + 1.12, 0]), hic = during(t, T.oops - 0.04, T.oops + 0.14, 0.05), glad = key(t, [T.oops + 0.95, 0], [T.oops + 1.12, 1]), legs = sin(t * 5.5) * 3 * clamp((t - T.oops - 0.9) * 4), wink = during(t, T.oops + 1.25, T.oops + 1.6, 0.06);
    [p.x, p.up] = TOP; p.up -= 3; p.sits = 1; p.fl = [-17, -9 + legs]; p.fr = [17, -9 - legs]; p.tall = 1 - spring(t, T.top, 22, 7) * 0.3 + hic * 0.14; p.neck = hic * 4; p.hl = [-25, 13]; p.hr = [mix(25, 3, oops), mix(13, 52, oops)]; p.hush = oops > 0.5 ? 1 : 0;
    p.lid = t < T.oops - 0.12 ? 0.5 : max(blink(T.oops + 0.35), blink(T.oops + 0.6)); p.lidR = wink; p.eye = 1 + oops * 0.12; p.pupil = mix(1, 0.7, oops); p.brow = oops * 0.8; p.lookX = key(t, [T.oops + 0.4, 0], [T.oops + 0.5, 0.8], [T.oops + 0.8, 0.8], [T.oops + 0.95, 0]); p.turn = p.lookX * 0.4; p.tilt = glad * 0.12; p.ear = oops * 0.8; p.smile = mix(0.1, 1.2, glad); p.open = hic * 0.3 + glad * 0.4; p.wide = mix(0.6, 1.1, glad); p.tailUp = 0.3;
  }
  return p;
}

// When, what is in the middle (x, height), how much is seen from top to bottom
const CAMERA = [[0, 190, 62, 235], [T.stop, 128, 56, 200], [T.whistle, 122, 56, 175], [T.up + 0.15, 122, 72, 200], [T.crash, 125, 80, 270], [T.knock[0], 128, 82, 262], [T.lift + 0.1, 160, 112, 225], [T.aha + 0.1, 172, 114, 195], [T.down, 245, 88, 270], [T.bite, 235, 104, 245], [T.pop - 0.1, 240, 104, 225], [T.sit, 300, 62, 225], [T.gulp, 312, 54, 172], [T.burp - 0.1, 318, 56, 162], [T.away - 0.02, 324, 58, 170], [T.away + 0.32, WIDTH / 2, 112, 440], [T.top, WIDTH / 2, 118, 450], [T.top + 2.3, WIDTH / 2, 118, 430]];
// A smooth way through the points, without going past them
function along(keys, t, i) {
  let n = 0; while (n < keys.length - 2 && t > keys[n + 1][0]) n++;
  const step = k => (keys[k + 1][i] - keys[k][i]) / (keys[k + 1][0] - keys[k][0]), slope = k => { if (k <= 0 || k >= keys.length - 1) return 0; const a = step(k - 1), b = step(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const [a, b] = [keys[n], keys[n + 1]], d = b[0] - a[0], u = clamp((t - a[0]) / d), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[i] + (u3 - 2 * u2 + u) * d * slope(n) + (3 * u2 - 2 * u3) * b[i] + (u3 - u2) * d * slope(n + 1);
}

export function createScene() {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), rnd = random('mouse');
  const path = d => new Path2D(d), base = path(CHEESE.base), buttons = CHEESE.buttons.map(path), whole = path(CHEESE.whole), bitten = path(CHEESE.bitten), hole = path(CHEESE.hole);
  const letters = LETTERS.map((l, i) => ({ ...l, i, shape: path(l.path), low: FLOOR - l.y }));   // low = how high its bottom is
  const dot = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, PI * 2); return p; };
  const dust = [
    ...Array.from({ length: 34 }, (_, i) => { const side = i % 2 ? 1 : -1, w = rnd(); return { at: T.crash, x: 125 + side * 122, vx: side * (12 + w * 95), vy: (1 - w) * rnd() * 46, size: 8 + (1 - w) * 13, long: 0.32 + rnd() * 0.25 }; }),
    ...[-1, 1, -1, 1, -1, 1].map(side => ({ at: T.sit, x: WAY[0][0] + side * 24, vx: side * (10 + rnd() * 40), vy: rnd() * 12, size: 4 + rnd() * 5, long: 0.35 })),
    ...Array.from({ length: 11 }, (_, i) => ({ at: 0.06 + i * 0.065, x: 500 - i * 33, vx: 26, vy: 5, size: 3.5 + rnd() * 3, long: 0.3 })),
    ...letters.slice(5).flatMap(l => [-1, 1].map(side => ({ at: LANDS[l.i], x: l.x + side * 24, vx: side * 34, vy: 6, size: 5.5, long: 0.3 })))
  ];
  const crumb = (at, x, y, n, power) => Array.from({ length: n }, () => ({ at, x, y, vx: (rnd() - 0.35) * power, vy: 30 + rnd() * power, size: 1.4 + rnd() * 2.6 }));
  const crumbs = [...crumb(T.bite, 220, 152, 6, 130), ...crumb(T.pop, 220, 152, 7, 170), ...[0, 1, 2].flatMap(i => crumb(T.sit + 0.2 + i * 0.25, WAY[0][0], 48, 2, 90))];
  const star = new Path2D(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.48 : 1, a = i * PI / 5 - PI / 2; star[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r); } star.closePath();
  const bubbles = Array.from({ length: 14 }, (_, i) => ({ at: T.burp + 0.02 + i * 0.05, dx: 30 + rnd() * 50, dy: rnd() * 60 - 24, size: 3 + rnd() * 6 }));
  const mouthAt = t => { const [x, up] = balloon((t - T.away) / (T.top - T.away)); return [x + 22, up + 58]; };

  // From here everything is in the units of the logo with 0 on the floor, y down
  function lid(t) {
    const knock = T.knock.reduce((s, at) => s + spring(t, at, 40, 14), 0), torn = spring(t, T.pop, 26, 7);
    const open = max(0, spring(t, T.crash + 0.04, 20, 6) * 0.22) + abs(knock) * 0.1 + key(t, [T.lift, 0], [T.lift + 0.2, 0.4, 'back'], [T.aha, 0.39], [T.aha + 0.12, 0.43], [T.hop + 0.1, 0.45], [T.hop + 0.3, 0, 'in']) + max(0, spring(t, T.hop + 0.3, 30, 9)) * 0.08 + max(0, -torn) * 0.06 + max(0, spring(t, T.top + 0.03, 22, 7)) * 0.05;
    g.save(); g.translate(0, -FLOOR); g.translate(...HINGE); g.rotate(-open); g.translate(-HINGE[0], -HINGE[1]);
    ink(g, [t < T.pop ? whole : bitten], open > 0.002 || t < T.sit ? EDGE : 0); g.fillStyle = '#000'; g.fill(hole); g.restore();
  }
  function bottom() { g.save(); g.translate(0, -FLOOR); ink(g, [base]); g.fillStyle = '#000'; for (const b of buttons) g.fill(b); g.restore(); }
  function cheese(t, inside) {
    const fall = clamp((t - T.whistle) / (T.crash - T.whistle)), drop = (1 - fall ** 2.6) * 1500, tug = during(t, T.bite, T.pop) * sin(t * 38), tall = 1 + (t < T.crash ? fall * 0.2 : -spring(t, T.crash, 24, 7) * 0.26 - spring(t, T.top, 24, 7) * 0.08), wide = 1 / Math.sqrt(tall);
    g.save(); g.translate(125 + tug * 0.7, -drop); g.rotate(spring(t, T.pop, 26, 7) * 0.02 - T.knock.reduce((s, at) => s + spring(t, at, 40, 14), 0) * 0.014); g.scale(wide, tall); g.translate(-125, 0);
    lid(t); inside?.(); bottom();
    g.restore();
  }
  function rest(t) {
    // Toes and the tail look out from below
    const twitch = spring(t, T.crash + 0.32, 30, 7) + T.knock.reduce((s, at) => s + spring(t, at - 0.06, 34, 10), 0);
    const tail = new Path2D(); tail.moveTo(238, -3); tail.bezierCurveTo(268, -4, 292, -3 - abs(twitch) * 10, 322, -4 - max(0, twitch) * 34); g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 4.4; g.stroke(tail);
    for (const side of [-1, 1]) { g.save(); g.translate(116 + side * 17, 1); g.rotate(side * (0.12 + max(0, twitch * side) * 0.5)); const f = new Path2D(); f.ellipse(0, -9 - max(0, twitch * side) * 4, 7, 11, 0, 0, PI * 2); ink(g, [f]); for (const i of [-1, 1]) { g.strokeStyle = '#000'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(i * 2.3, -19); g.lineTo(i * 2.1, -15); g.stroke(); } g.restore(); }
  }
  function mouse(t, p) {
    drawMouse(g, p);
    if (p.dizzy > 0.4) {   // spirals instead of pupils
      g.save(); g.translate(p.x, -p.up - 68); g.rotate(p.tilt);
      for (const side of [-1, 1]) { g.save(); g.translate(side * 11, -6); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 8.6, 0, PI * 2); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 2.1; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * PI * 4.4 + t * 13 * side, r = 0.6 + i / 40 * 7.2; g.lineTo(cos(a * side) * r, sin(a * side) * r); } g.stroke(); g.restore(); }
      g.restore();
    }
  }
  function pose(t, w, h) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const p = act(t), a = act(t - 0.035), b = act(t - 0.085), cut = abs(p.x - b.x) + abs(p.up - b.up) > 90 && t < T.burp;
    p.flap = (p.flap ?? 0) + (cut ? 0 : max(-0.5, min(0.5, (a.up - b.up) * -0.02)));   // ears are late
    const near = 1 - ease(clamp((t - T.away) / 0.3)), [x, up, high] = [1, 2, 3].map(i => along(CAMERA, t, i)), aspect = w / h, seen = high * mix(max(1, 1.68 / aspect), max(1, 1.1 / aspect), near), k = h / seen;
    const shake = (t > T.crash ? 13 * exp(-(t - T.crash) * 7) : 0) + during(t, T.burp, T.burp + 0.85) * 2 + (t > T.top ? 4 * exp(-(t - T.top) * 8) : 0);
    g.setTransform(k, 0, 0, k, w / 2 - (x + sin(t * 97) * shake) * k, h / 2 + (up + cos(t * 83) * shake) * k);

    for (const d of dust) { const u = (t - d.at) / d.long; if (u <= 0 || u >= 1) continue; const far = 1 - (1 - u) ** 3; ink(g, [dot(d.x + d.vx * far, -d.size * 0.6 - d.vy * far, d.size * sin(PI * u ** 0.45))], 1.5); }
    const behind = !p.inside && !(t < T.crash);
    if (t < T.crash && !p.hidden) mouse(t, p);
    if (t > T.whistle) cheese(t, p.inside ? () => mouse(t, { ...p, hl: [-34, p.up < 30 ? 30 : 37], hr: [34, p.up < 30 ? 30 : 37] }) : null);
    if (p.inside && p.up > 34) for (const side of [-1, 1]) { const f = new Path2D(); f.ellipse(p.x + side * 36, -86, 7.5, 6, 0, 0, PI * 2); ink(g, [f]); }   // hands hold the edge
    if (t > T.crash && t < T.lift) rest(t);
    letters.forEach(l => {
      const u = clamp((t - LANDS[l.i] + FLIGHT) / FLIGHT); if (!u) return;
      const [fx, fy] = mouthAt(LANDS[l.i] - FLIGHT), q = 1 - u, bounce = spring(t, LANDS[l.i], 25, 8), wave = max(0, spring(t, T.top + 0.04 + (l.x - 270) * 0.00025, 24, 8)) * 7, size = mix(0.08, 1, EASES.out(u)) + sin(u * PI) * 0.35, tall = 1 - bounce * 0.26, half = 42 * q;
      g.save(); g.translate(q * q * fx + 2 * q * u * ((fx + l.x) / 2 + 30) + u * u * l.x, -(q * q * fy + 2 * q * u * (max(fy, l.low) + 90) + u * u * l.low + wave) - half * size); g.rotate(q * q * 5 * (l.i % 2 ? 1 : -1) + bounce * 0.05); g.scale(size / Math.sqrt(tall), size * tall); g.translate(-l.x, -l.y + half); ink(g, [l.shape], u < 1 ? EDGE : 0); g.restore();
    });
    for (const s of bubbles) { const u = (t - s.at) / 0.5; if (u <= 0 || u >= 1) continue; const [mx, my] = mouthAt(s.at), far = EASES.out(u); g.strokeStyle = '#fff'; g.lineWidth = 2.6 * (1 - u); g.beginPath(); g.arc(mx + s.dx * far, -(my + s.dy * far), s.size * (0.4 + u), 0, PI * 2); g.stroke(); }
    if (behind && !p.hidden) mouse(t, p);
    for (const c of crumbs) { const u = t - c.at; if (u <= 0 || t > T.burp + 0.4) continue; const G = 640, hit = (c.vy + Math.sqrt(c.vy * c.vy + 2 * G * c.y)) / G, v = min(u, hit), size = c.size * clamp((T.burp + 0.4 - t) * 4); ink(g, [dot(c.x + c.vx * v, -max(c.size, c.y + c.vy * v - G / 2 * v * v), size)], 1.2); }
    const birds = during(t, T.lift + 0.12, T.aha - 0.1, 0.15); if (birds) for (let i = 0; i < 4; i++) { const c = t * 5 + i * PI / 2; g.save(); g.translate(174 + cos(c) * 48, -152 + sin(c) * 9); g.rotate(sin(t * 4 + i) * 0.4); g.scale(birds * (6.5 + sin(c) * 1.5), birds * (6.5 + sin(c) * 1.5)); ink(g, [star], 0.45); g.restore(); }
  }
  return {
    ready: Promise.resolve(),
    // Draws the moment t in the size of w x h and returns the canvas
    render(t, w, h) {
      w = max(2, Math.round(w)); h = max(2, Math.round(h));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      pose(t, w, h); return canvas;
    },
    close() { canvas.width = canvas.height = 0; }
  };
}
