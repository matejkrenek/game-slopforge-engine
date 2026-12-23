// Particle effects of a 2D game as data. Defaults are here, a game adds its own with extend({ effects }), the effect editor changes both
export const PART = {
  shape: 'dot',            // dot, disc, glow, ring, line (along the flight) or sprite
  sprite: '',
  n: 10,                   // how many at once (fx.play)
  rate: 40,                // how many per second (fx.stream)
  at: 0,                   // delay in seconds
  speed: [40, 120],        // from, to
  dir: 0, spread: 360,     // degrees, dir is added to the angle given by the game
  life: [0.3, 0.6],        // from, to
  size: [2, 1],            // at the start, at the end
  width: 1,                // of the stroke, for rings and lines
  colors: ['#ffffff'],     // over its life
  alpha: [1, 1],           // at the start, at the end
  add: 0,                  // 0 paint, 1 light
  drag: 2, gravity: 0, area: 0,   // slowing down, pull downwards, radius of the place where they start
  inherit: 0,              // how much of the speed of the source they take over
  spin: 0                  // turns per second, for sprites
};
// An effect: { id, name, folder, parts: [part], sound: id of a sound played with it, vol: its volume, lasting: true = made for stream(), only for the preview }
export const SHAPES = { dot: 'Dot', disc: 'Disc', glow: 'Glow', ring: 'Ring', line: 'Line', sprite: 'Sprite' };
const FIRE = ['#fff6c8', '#ffd24a', '#ff7a2a', '#8a2a2a'], SMOKE = ['#6a6470', '#45404c', '#2b2733'];
export const EFFECTS = [
  { id: 'explosion', name: 'Explosion', parts: [
    { shape: 'glow', n: 1, speed: [0, 0], life: [0.25, 0.25], size: [60, 20], colors: ['#ffb84a'], add: 1, alpha: [0.9, 0] },
    { shape: 'disc', n: 8, speed: [10, 60], life: [0.25, 0.5], size: [9, 1], colors: FIRE, area: 6, drag: 3 },
    { shape: 'line', n: 14, speed: [120, 260], life: [0.2, 0.45], size: [7, 2], colors: FIRE, add: 1, drag: 3 },
    { shape: 'disc', n: 8, at: 0.12, speed: [8, 36], life: [0.5, 1], size: [5, 1], colors: SMOKE, area: 8 }
  ] },
  { id: 'sparks', name: 'Sparks', parts: [{ shape: 'line', n: 8, rate: 60, speed: [80, 200], spread: 80, life: [0.12, 0.35], size: [5, 1], colors: ['#fff6c8', '#ffc24a', '#d8622a'], add: 1, drag: 4 }] },
  { id: 'smoke', name: 'Smoke', parts: [{ shape: 'disc', n: 6, rate: 24, speed: [4, 20], life: [0.5, 1.1], size: [2, 6], colors: SMOKE, alpha: [0.8, 0], area: 3 }] },
  { id: 'trail', name: 'Engine trail', parts: [{ shape: 'dot', n: 3, rate: 70, speed: [50, 100], dir: 180, spread: 18, life: [0.15, 0.4], size: [3, 1], colors: ['#eafcff', '#6ad4ff', '#2a62c8'], add: 1, inherit: 1 }] },
  { id: 'shockwave', name: 'Shockwave', parts: [{ shape: 'ring', n: 1, rate: 3, speed: [0, 0], life: [0.4, 0.4], size: [4, 70], colors: ['#ffffff', '#9adcff'], alpha: [1, 0], add: 1 }] },
  { id: 'debris', name: 'Debris', parts: [{ shape: 'dot', n: 12, rate: 20, speed: [20, 90], life: [0.4, 1], size: [3, 1], colors: ['#a49a90', '#6a625c', '#443f3c'], drag: 1.5 }] }
];
const edits = new Map();
export const setEffectEdits = list => { edits.clear(); for (const e of list) edits.set(e.id, e); ready.clear(); };
export const defaultEffect = id => EFFECTS.find(e => e.id === id);
export const effectOf = id => edits.get(id) ?? defaultEffect(id);
export const allEffects = () => [...EFFECTS.map(e => effectOf(e.id)), ...[...edits.values()].filter(e => !defaultEffect(e.id))];
const ready = new Map();
const partsOf = id => { let p = ready.get(id); if (!p) { const e = typeof id === 'object' ? id : effectOf(id); if (!e) console.error('Unknown effect: ' + id); p = (e?.parts ?? []).map(x => ({ ...PART, ...x })); if (typeof id === 'object') return p; ready.set(id, p); } return p; };

const F = 8;   // x, y, vx, vy, age, life, angle, scale
export function createParticles({ limit = 12000, seed = 1 } = {}) {
  const data = new Float32Array(limit * F), kinds = new Array(limit), tints = new Array(limit);
  let n = 0, a = seed | 0, words = [];
  const rnd = () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, between = ([x, y]) => x + (y - x) * rnd();
  function emit(part, count, x, y, { angle = 0, vx = 0, vy = 0, scale = 1, tint } = {}) {
    for (let i = 0; i < count && n < limit; i++) {
      const k = n++ * F, dir = angle + (part.dir + (rnd() - 0.5) * part.spread) * Math.PI / 180, v = between(part.speed) * scale, out = part.area ? Math.sqrt(rnd()) * part.area * scale : 0, way = rnd() * 6.2832;
      data[k] = x + Math.cos(way) * out; data[k + 1] = y + Math.sin(way) * out;
      data[k + 2] = Math.cos(dir) * v + vx * part.inherit; data[k + 3] = Math.sin(dir) * v + vy * part.inherit;
      data[k + 4] = -part.at; data[k + 5] = between(part.life); data[k + 6] = part.shape === 'sprite' ? (part.spin ? rnd() * 6.2832 : dir) : dir; data[k + 7] = scale;
      kinds[n - 1] = part; tints[n - 1] = tint;
    }
  }
  return {
    get size() { return n; },
    seed(v) { a = v | 0; },
    clear() { n = 0; words = []; },
    // One burst. o: { angle (radians), vx, vy (of the source), scale, tint (one colour instead of the effect's own) }
    play(id, x, y, o) { for (const p of partsOf(id)) emit(p, p.n, x, y, o); },
    // Call every step while it lasts: an engine, a drill, a fire
    stream(id, x, y, dt, o) { for (const p of partsOf(id)) { const want = p.rate * dt; emit(p, Math.floor(want) + (rnd() < want % 1), x, y, o); } },
    // Flying text: damage, picked up things
    say(text, x, y, { color = '#ffffff', font = 'text', life = 0.8, rise = 26, scale = 1 } = {}) { if (words.length > 200) words.shift(); words.push({ text, x: x + (rnd() - 0.5) * 8, y, color, font, life, rise, scale, t: 0 }); },
    update(dt) {
      for (let i = 0; i < n; i++) {
        let k = i * F;
        data[k + 4] += dt;
        if (data[k + 4] >= data[k + 5]) { n--; const last = n * F; for (let j = 0; j < F; j++) data[k + j] = data[last + j]; kinds[i] = kinds[n]; tints[i] = tints[n]; i--; continue; }
        if (data[k + 4] < 0) continue;
        const p = kinds[i], slow = Math.exp(-p.drag * dt);
        data[k + 2] *= slow; data[k + 3] = data[k + 3] * slow + p.gravity * dt;
        data[k] += data[k + 2] * dt; data[k + 1] += data[k + 3] * dt;
        if (p.spin) data[k + 6] += p.spin * 6.2832 * dt;
      }
      for (const w of words) w.t += dt;
      if (words[0]?.t >= words[0]?.life) words = words.filter(w => w.t < w.life);
    },
    draw(g) {
      for (let i = 0; i < n; i++) {
        const k = i * F, age = data[k + 4], x = data[k], y = data[k + 1];
        if (age < 0) continue;
        const p = kinds[i], u = age / data[k + 5], size = (p.size[0] + (p.size[1] - p.size[0]) * u) * data[k + 7];
        if (!g.camera.sees(x, y, size)) continue;
        const o = { alpha: p.alpha[0] + (p.alpha[1] - p.alpha[0]) * u, add: p.add, width: p.width }, color = tints[i] ?? p.colors[Math.min(p.colors.length - 1, Math.floor(u * p.colors.length))];
        if (p.shape === 'dot') { const s = Math.max(1, Math.round(size)); g.rect(x - s / 2, y - s / 2, s, s, color, o); }
        else if (p.shape === 'line') { const vx = data[k + 2], vy = data[k + 3], v = Math.hypot(vx, vy) || 1; g.line(x, y, x - vx / v * size, y - vy / v * size, color, o); }
        else if (p.shape === 'sprite') { o.rot = data[k + 6]; o.scale = size; o.tint = color; o.t = age; g.sprite(p.sprite, x, y, o); }
        else g[p.shape](x, y, size, color, o);
      }
    },
    // Separately, so that numbers can be above everything
    drawText(g) { for (const w of words) { const u = w.t / w.life; g.text(w.text, w.x, w.y - w.rise * (1 - (1 - u) ** 2), { color: w.color, font: w.font, scale: w.scale, alpha: u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1 }); } }
  };
}
