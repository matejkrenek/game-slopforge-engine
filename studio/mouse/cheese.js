// The short intro of RATOS Games without the mouse, flat, white on black: the cheese falls, its top half works as a mouth and burps out the letters, then somebody takes a bite. It ends as the logo.
// Everything is counted from the time alone, so any moment can be drawn
import { random } from '../../world/helpers.js';
import { CHEESE, FLOOR, LETTERS, WIDTH } from './brand.js';
import { EDGE, ink } from './mouse.js';

export const T = { fall: 0.1, crash: 0.5, full: 0.95, burp: 1.4, shut: 2.3, bite: 2.95 }, LONG = 4.8;
const { sin, cos, exp, PI, max, min } = Math, HINGE = [6, 93], FLIGHT = 0.52;
const LANDS = [9, 4, 8, 3, 7, 2, 6, 1, 5, 0].reduce((all, l, i) => { all[l] = T.burp + 0.05 + i * 0.06 + FLIGHT; return all; }, []);   // from the far end
const clamp = v => max(0, min(1, v)), ease = v => v * v * (3 - 2 * v), mix = (a, b, k) => a + (b - a) * k, out = v => 1 - (1 - v) ** 2;
const spring = (t, at, fast = 26, calm = 7) => t < at ? 0 : exp(-(t - at) * calm) * sin((t - at) * fast);
const during = (t, a, b, edge = 0.08) => ease(clamp((t - a) / edge)) * ease(clamp((b - t) / edge));

export function createScene() {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), rnd = random('cheese'), path = d => new Path2D(d);
  const base = path(CHEESE.base), buttons = CHEESE.buttons.map(path), whole = path(CHEESE.whole), bitten = path(CHEESE.bitten), hole = path(CHEESE.hole), letters = LETTERS.map((l, i) => ({ ...l, i, shape: path(l.path), low: FLOOR - l.y }));
  const dot = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, PI * 2); return p; };
  const dust = [
    ...Array.from({ length: 30 }, (_, i) => { const side = i % 2 ? 1 : -1, w = rnd(); return { at: T.crash, x: 125 + side * 122, vx: side * (12 + w * 90), vy: (1 - w) * rnd() * 46, size: 8 + (1 - w) * 13, long: 0.32 + rnd() * 0.22 }; }),
    ...letters.slice(5).flatMap(l => [-1, 1].map(side => ({ at: LANDS[l.i], x: l.x + side * 24, vx: side * 34, vy: 6, size: 5.5, long: 0.3 })))
  ];
  const crumbs = Array.from({ length: 11 }, () => ({ vx: rnd() * 120 - 25, vy: 30 + rnd() * 120, size: 1.6 + rnd() * 3 }));

  function pose(t, w, h) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const wide = ease(clamp((t - T.burp) / 0.4)), aspect = w / h, seen = mix(300 * max(1, 1.2 / aspect), 400 * max(1, 1.86 / aspect), wide), k = h / seen, loud = during(t, T.burp, T.shut - 0.15, 0.06);
    const shake = (t > T.crash ? 11 * exp(-(t - T.crash) * 7) : 0) + loud * 1.6 + (t > T.bite ? 4 * exp(-(t - T.bite) * 9) : 0);
    g.setTransform(k, 0, 0, k, w / 2 - (mix(125, WIDTH / 2, wide) + sin(t * 97) * shake) * k, h / 2 + (FLOOR / 2 + cos(t * 83) * shake) * k);
    for (const d of dust) { const u = (t - d.at) / d.long; if (u <= 0 || u >= 1) continue; const far = 1 - (1 - u) ** 3; ink(g, [dot(d.x + d.vx * far, -d.size * 0.6 - d.vy * far, d.size * sin(PI * u ** 0.45))], 1.5); }

    // The cheese: falls, swells, burps, shuts, loses a bite
    const fall = clamp((t - T.fall) / (T.crash - T.fall)), full = ease(clamp((t - T.full) / (T.burp - T.full))) * (t < T.burp ? 1 : 0), rumble = during(t, T.full, T.burp, 0.1) * sin(t * 70);
    const tall = 1 + (t < T.crash ? fall * 0.18 : 0) - spring(t, T.crash, 24, 7) * 0.26 - full * 0.14 + loud * (0.07 + sin(t * 60) * 0.025) - spring(t, T.shut, 26, 9) * 0.07;
    const open = max(0, spring(t, T.crash + 0.04, 20, 6)) * 0.24 + Math.abs(rumble) * 0.03 + loud * (0.5 + sin(t * 75) * 0.03) + max(0, spring(t, T.shut, 28, 9)) * 0.09 + max(0, -spring(t, T.bite, 26, 7)) * 0.05;
    if (t > T.fall) {
      g.save(); g.translate(125 + rumble * 1.2, -(1 - fall ** 1.8) * 420); g.rotate(spring(t, T.bite, 26, 7) * 0.03 - loud * 0.03); g.scale(1 / Math.sqrt(tall), tall); g.translate(-125, -FLOOR);
      g.save(); g.translate(...HINGE); g.rotate(-open); g.translate(-HINGE[0], -HINGE[1]); ink(g, [t < T.bite ? whole : bitten], open > 0.002 ? EDGE : 0); g.fillStyle = '#000'; g.fill(hole); g.restore();
      ink(g, [base], open > 0.002 ? EDGE : 0); g.fillStyle = '#000'; for (const b of buttons) g.fill(b);
      g.restore();
    }
    letters.forEach(l => {
      const u = clamp((t - LANDS[l.i] + FLIGHT) / FLIGHT); if (!u) return;
      const fx = 205, fy = 104, q = 1 - u, bounce = spring(t, LANDS[l.i], 25, 8), size = mix(0.1, 1, out(u)) + sin(u * PI) * 0.3, high = 1 - bounce * 0.26, half = 42 * q;
      g.save(); g.translate(q * q * fx + 2 * q * u * ((fx + l.x) / 2 + 20) + u * u * l.x, -(q * q * fy + 2 * q * u * (max(fy, l.low) + 85) + u * u * l.low) - half * size); g.rotate(q * q * 5 * (l.i % 2 ? 1 : -1) + bounce * 0.05); g.scale(size / Math.sqrt(high), size * high); g.translate(-l.x, -l.y + half); ink(g, [l.shape], u < 1 ? EDGE : 0); g.restore();
    });
    const u = t - T.bite; if (u > 0) for (const c of crumbs) { const G = 640, hit = (c.vy + Math.sqrt(c.vy * c.vy + 2 * G * 152)) / G, v = min(u, hit), size = c.size * clamp((1.1 - u) * 4); if (size > 0) ink(g, [dot(220 + c.vx * v, -max(c.size, 152 + c.vy * v - G / 2 * v * v), size)], 1.2); }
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
