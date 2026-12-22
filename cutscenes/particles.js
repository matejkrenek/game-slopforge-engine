// Particle effects of a cutscene, drawn by lib/fx.js. first = the starting moment, u = 0 to 1 over the effect
const FIRE = ['#ffe27a', '#e0401c'], SMOKE = ['#8a8580', '#4b4744'], MAGIC = ['#c9f0ff', '#4a7dff'], GOLD = ['#fff3b8', '#ffb52e'];
export const EFFECTS = {
  fromBlack: { name: 'From black', group: 'Picture', len: 1.2 },
  toBlack: { name: 'To black', group: 'Picture', len: 1.2 },
  bars: { name: 'Film bars', group: 'Picture', len: 6 },
  flash: { name: 'Flash', group: 'Picture', len: 0.4, force: true },
  red: { name: 'Red edge', group: 'Picture', len: 1.5, force: true },
  shake: { name: 'Shake', group: 'Picture', len: 0.7, force: true },
  explosion: { name: 'Explosion', group: 'On stage', len: 1, force: true, run(fx, p, f, first) {
    if (!first) return;
    fx.slam(p, f);
    fx.emit(p.clone().setY(0.6), { n: 60 * f, spread: 4.5, v: [0, 3, 0], life: 0.7, size: 0.2, color: FIRE, glow: true, drag: 2.5 });
    fx.emit(p.clone().setY(0.8), { n: 30 * f, spread: 2, v: [0, 2, 0], life: 1.3, size: 0.26, color: SMOKE, drag: 2 });
  } },
  dust: { name: 'Dust', group: 'On stage', len: 0.6, force: true, run(fx, p, f, first) { if (first) fx.slam(p, f); } },
  sparks: { name: 'Sparks', group: 'On stage', len: 1, force: true, run(fx, p, f) { fx.emit(p.clone().setY(1.2), { n: fx.chance(70 * f), spread: 2.6, v: [0, 2, 0], life: 0.5, size: 0.05, color: GOLD, glow: true, g: 8, stretch: 0.03 }); } },
  fire: { name: 'Fire', group: 'On stage', len: 3, force: true, run(fx, p, f) {
    fx.emit(p.clone().setY(0.1), { n: fx.chance(55 * f), v: [0, 2.2, 0], spread: 0.35, jitter: 0.35 * f, life: 0.7, size: 0.17, color: FIRE, glow: true });
    fx.emit(p.clone().setY(1.2), { n: fx.chance(8 * f), v: [0, 1.6, 0], spread: 0.3, jitter: 0.3, life: 1.2, size: 0.16, color: SMOKE });
  } },
  smoke: { name: 'Smoke', group: 'On stage', len: 2, force: true, run(fx, p, f) { fx.emit(p.clone().setY(0.4), { n: fx.chance(50 * f), v: [0, 0.8, 0], spread: 0.9, jitter: 0.6, life: 1.4, size: 0.3, color: SMOKE, drag: 1 }); } },
  magic: { name: 'Magic', group: 'On stage', len: 2, force: true, run(fx, p, f) {
    const a = fx.t * 5;
    for (const s of [0, Math.PI]) { const q = p.clone(); q.x += Math.sin(a + s) * 0.9; q.z += Math.cos(a + s) * 0.9; q.y = 0.2 + (fx.t * 0.9) % 2; fx.emit(q, { n: fx.chance(60 * f), v: [0, 0.8, 0], spread: 0.2, life: 0.7, size: 0.08, color: MAGIC, glow: true }); }
  } },
  ash: { name: 'Floating ash', group: 'On stage', len: 6, force: true, run(fx, p, f) { const q = p.clone(); q.x += (Math.random() - 0.5) * 9; q.z += (Math.random() - 0.5) * 9; q.y = 0.2 + Math.random() * 3; fx.emit(q, { n: fx.chance(40 * f), v: [0.3, 0.45, 0], spread: 0.25, life: 2.2, size: 0.045, color: FIRE, glow: true }); } }
};
