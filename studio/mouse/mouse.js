// The mouse of RATOS Games, flat and white with black lines, as the logo. It stands on 0, 0 and is about 105 high (y down). draw() makes the whole of it from numbers, it remembers nothing
const WHITE = '#fff', BLACK = '#000', { PI, sin, cos, max, min, abs } = Math;
export const EDGE = 3.2;   // black around everything white, so that white things can lie on each other

// Everything at rest. Hands and feet are places around the body, `up` is a height
export const REST = {
  x: 0, up: 0, spin: 0, pivot: 0, tall: 1, lean: 0,              // where it is, turned around a point `pivot` above its feet, squash, how far the head is ahead of the body
  turn: 0, nod: 0, tilt: 0, neck: 0,                             // face to the side -1..1, up -1..1, head tilted, lifted
  lookX: 0, lookY: 0, lid: 0, lidR: 0, low: 0, brow: 0, pupil: 1, eye: 1,   // brow: + = worried, - = cross
  smile: 0.5, open: 0, wide: 1, cheek: 0, cheekR: 0, belly: 0, ear: 0, flap: 0, nose: 0,
  hl: [-24, 34], hr: [24, 34], fl: [-13, 0], fr: [13, 0], toeL: 0, toeR: 0, sits: 0, tail: 0, tailUp: 0, hush: 0
};

const ball = (x, y, rx, ry = rx, a = 0) => { const p = new Path2D(); p.ellipse(x, y, rx, ry, a, 0, PI * 2); return p; };
// White shapes that melt into one, with black around all of them
export function ink(g, shapes, edge = EDGE) {
  if (edge > 0) { g.strokeStyle = BLACK; g.lineJoin = 'round'; g.lineWidth = edge * 2; for (const p of shapes) g.stroke(p); }
  g.fillStyle = WHITE; for (const p of shapes) g.fill(p, 'evenodd');
}
function hose(g, width, points, edge = EDGE) {
  const p = new Path2D(); p.moveTo(...points[0]); if (points.length === 3) p.quadraticCurveTo(...points[1], ...points[2]); else p.bezierCurveTo(...points[1], ...points[2], ...points[3]);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (edge) { g.strokeStyle = BLACK; g.lineWidth = width + edge * 2; g.stroke(p); }
  g.strokeStyle = WHITE; g.lineWidth = width; g.stroke(p);
}
const line = (g, width, make) => { const p = new Path2D(); make(p); g.strokeStyle = BLACK; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = width; g.stroke(p); };

function eye(g, x, y, r, side, p) {
  const lid = max(0, min(1, p.lid + (side > 0 ? p.lidR : 0)));
  g.save(); g.translate(x, y);
  if (lid > 0.88) { line(g, 3.2, q => q.arc(0, -r * 0.25, r * 0.85, 0.15 * PI, 0.85 * PI)); g.restore(); return; }
  const round = ball(0, 0, r * 0.92, r);
  g.fillStyle = WHITE; g.fill(round);
  g.save(); g.clip(round);
  const pr = r * min(1.05, 0.84 * p.pupil), far = max(0.14, 0.95 - pr / r) * r, px = p.lookX * far, py = p.lookY * far;
  g.fillStyle = BLACK; g.fill(ball(px, py, pr, pr * 1.08)); g.fillStyle = WHITE; g.fill(ball(px - pr * 0.3 + p.lookX * pr * 0.2, py - pr * 0.36 + p.lookY * pr * 0.15, pr * 0.3)); if (p.pupil > 1.2) g.fill(ball(px + pr * 0.36, py + pr * 0.34, pr * 0.16));
  const slant = side * p.brow * r * 0.55, top = -r + lid * r * 2, low = r - p.low * r * 1.1;
  if (lid > 0.02 || p.brow) { const a = top + slant * 0.6 - abs(slant) * 0.2, b = top - slant * 0.6 - abs(slant) * 0.2; g.fillStyle = WHITE; const q = new Path2D(); q.moveTo(r, -r * 2); q.lineTo(-r, -r * 2); q.lineTo(-r, b); q.lineTo(r, a); q.closePath(); g.fill(q); line(g, 3, l => { l.moveTo(-r, b); l.lineTo(r, a); }); }
  if (p.low > 0.02) { g.fillStyle = WHITE; g.fillRect(-r, low, r * 2, r); line(g, 3, l => { l.moveTo(-r, low); l.quadraticCurveTo(0, low - 2.5, r, low); }); }
  g.restore();
  line(g, 2.4, q => q.ellipse(0, 0, r * 0.92, r, 0, 0, PI * 2));
  g.restore();
}

export function draw(g, own) {
  const p = { ...REST, ...own }, flat = 1 / Math.sqrt(p.tall);
  g.save();
  g.translate(p.x, -p.up); g.translate(0, -p.pivot); g.rotate(p.spin); g.translate(0, p.pivot); g.scale(flat, p.tall);

  const fat = 1 + p.belly * 0.55, headX = p.lean, headY = -68 - p.neck - p.belly * 5;
  // The tail, legs, the body
  const up = p.tailUp * 22, w = p.tail * 7; hose(g, 4.4, [[8, -7], [44, 7 - up * 0.3], [62 + w * 0.4, -8 - up], [50 + w, -42 - up]], EDGE);
  const belly = new Path2D(), bw = 24 * fat, by = -4; belly.moveTo(-13, -58); belly.bezierCurveTo(-18, -44, -bw - 5, -34, -bw, by - 12); belly.bezierCurveTo(-bw + 2, 2, bw - 2, 2, bw, by - 12); belly.bezierCurveTo(bw + 5, -34, 18, -44, 13, -58); belly.closePath();
  const leg = (f, side, toe) => {
    hose(g, 11, [[side * 12 * fat, -13], [(side * 12 * fat + f[0]) / 2 + side * 5, (-13 - f[1]) / 2 - 3], [f[0], -f[1] - 4]]);
    const q = new Path2D(); q.ellipse(0, 0, p.sits ? 7 : 12, p.sits ? 11 : 5.2, 0, 0, PI * 2);
    g.save(); g.translate(f[0] + (p.sits ? side * 1 : (side * 2 + p.turn * 4)), -f[1] - (p.sits ? 6 : 4.6)); g.rotate(p.sits ? side * 0.22 + toe : toe); ink(g, [q]);
    if (p.sits) for (const i of [-1, 1]) line(g, 1.8, l => { l.moveTo(i * 2.3, -10.5); l.lineTo(i * 2.1, -6.5); });
    g.restore();
  };
  if (!p.sits) { leg(p.fl, -1, p.toeL); leg(p.fr, 1, p.toeR); }
  ink(g, [belly]);
  if (p.sits) { leg(p.fl, -1, p.toeL); leg(p.fr, 1, p.toeR); }
  const arm = (h, side) => {
    const from = [side * 13 + p.lean * 0.4, -48], to = [h[0], -h[1]], far = Math.hypot(to[0] - from[0], to[1] - from[1]), out = max(4, 24 - far * 0.45);
    hose(g, 7.5, [from, [(from[0] + to[0]) / 2 + side * out, (from[1] + to[1]) / 2 + 5], to]); ink(g, [ball(to[0], to[1], 6.2)]); hose(g, 7.5, [from, from, from], 0);
  };
  if (!p.hush) { arm(p.hl, -1); arm(p.hr, 1); }

  // The head. Its face slides over it to the side it looks at
  g.save(); g.translate(headX, headY); g.rotate(p.tilt);
  for (const side of [-1, 1]) {
    g.save(); g.translate(side * 17 - p.turn * 5, -15); g.rotate(side * (0.5 + p.ear * 1.15) + p.flap * side); g.scale(1 - 0.16 * max(0, side * p.turn), 1);
    ink(g, [ball(0, -16, 19, 19.5)]); g.fillStyle = BLACK; g.fill(ball(p.turn * 1.5, -15.5, 12.8, 13.4)); g.restore();
  }
  const fx = p.turn * 15, fy = p.nod * -9, mx = fx * 1.25, my = 9 + fy * 1.1, jaw = p.open * 13;
  for (const side of [-1, 1]) for (const i of [-1, 0, 1]) hose(g, 1.7, [[mx + side * 10, my - 1 + i * 3], [mx + side * 26, my - 3 + i * 6], [mx + side * (40 + p.cheek * 6), my - 2 + i * 9 + sin(p.nose + i) * 1.5 + p.ear * 3]], 1.6);
  const cheeks = [[-1, p.cheek], [1, p.cheek + p.cheekR]].filter(([, k]) => k > 0.03).map(([side, k]) => ball(fx * 0.9 + side * (15 + 9 * k), 9 + fy, 9 + 7 * k, 8 + 6.5 * k));
  ink(g, [ball(0, 0, 28, 24), ball(mx * 0.95, my + 3, 17, 12), ...(jaw > 1 ? [ball(mx, my + 7 + jaw * 0.7, 9 + 7 * p.wide * min(1, p.open), 7 + jaw)] : []), ...cheeks]);
  for (const side of [-1, 1]) eye(g, fx * 0.85 + side * 11 * (1 - abs(p.turn) * 0.12), -6 + fy, 10 * p.eye * (1 - 0.14 * max(0, side * p.turn)), side, p);
  // Mouth and teeth
  const w2 = 11 * p.wide * (1 + 0.15 * abs(p.smile)), lipY = my + 8.5, bow = p.smile * 5.5;
  const lip = q => { q.moveTo(mx - w2, lipY - bow * 0.9); q.quadraticCurveTo(mx, lipY + bow, mx + w2, lipY - bow * 0.9); };
  if (p.open > 0.06) {
    const q = new Path2D(); lip(q); q.bezierCurveTo(mx + w2 * 1.05, lipY + jaw * 2.3, mx - w2 * 1.05, lipY + jaw * 2.3, mx - w2, lipY - bow * 0.9); q.closePath(); g.fillStyle = BLACK; g.fill(q); g.strokeStyle = BLACK; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke(q);
    if (p.open > 0.5) { g.save(); g.clip(q); g.fillStyle = WHITE; g.fill(ball(mx, lipY + jaw * 1.95, w2 * 0.55, jaw * 0.5)); g.restore(); }
  } else line(g, 2.8, lip);
  const th = 7.5 + min(1, p.open) * 2.5, ty = lipY + bow * 0.05; for (const side of [-1, 1]) { const q = new Path2D(); q.roundRect(mx + (side < 0 ? -6 : 0), ty, 6, th, [0, 0, 2, 2]); g.fillStyle = WHITE; g.fill(q); g.strokeStyle = BLACK; g.lineWidth = 1.9; g.stroke(q); }
  g.fillStyle = BLACK; g.fill(ball(mx * 1.04, my - 2.5 + sin(p.nose) * 0.9, 6, 4.4)); g.fillStyle = WHITE; g.fill(ball(mx * 1.04 - 2, my - 4, 1.5, 1));
  g.restore();
  if (p.hush) { arm(p.hl, -1); arm(p.hr, 1); }   // hands in front of the face
  g.restore();
}
