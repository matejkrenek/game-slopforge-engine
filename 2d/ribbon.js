// A thin ribbon left behind a moving point: tips of wings, blades, comets. Every step add(x, y, strength 0 to 1) and update(dt), in draw() ribbon.draw(g, alpha)
// colors: over its life, width: in pixels
export function createRibbon({ life = 0.5, colors = ['#ffffff'], width = 1, alpha = 1, add = 1 } = {}) {
  let points = [];
  const ribbon = {
    colors,
    add(x, y, strength = 1) {
      if (!(strength > 0.02)) { if (!points.length || !points[points.length - 1].s) return; strength = 0; }   // the end of a piece
      points.push({ x, y, s: strength, t: 0 });
    },
    update(dt) { for (const p of points) p.t += dt; let n = 0; while (n < points.length && points[n].t >= life) n++; if (n) points.splice(0, n); },
    clear() { points = []; },
    draw(g, blend = 1) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], u = b.t / life, k = i === points.length - 1 ? blend : 1;   // its end keeps to the thing drawn between two steps
        if (!a.s || !g.camera.sees(b.x, b.y, 40)) continue;
        g.line(a.x, a.y, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, ribbon.colors[Math.min(ribbon.colors.length - 1, Math.floor(u * ribbon.colors.length))], { width, add, alpha: alpha * b.s * (1 - u) });
      }
    }
  };
  return ribbon;
}
