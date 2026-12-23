// Damped spring that returns to 0, exact for any step length. hard = strength, damp = braking: below 2 * sqrt(hard) it swings, above it only creeps back,
// so a kick goes out quickly and comes home slowly
export function spring(hard, damp) {
  const k = damp / 2, q = hard - k * k, w = Math.sqrt(Math.max(1e-6, Math.abs(q))), swings = q > 0;
  const s = { x: 0, v: 0, step(dt) {
    // Two exponentials instead of cosh, which overflows after a long pause
    const a = swings ? Math.exp(-k * dt) : Math.exp((w - k) * dt), b = swings ? a : Math.exp(-(w + k) * dt), { x, v } = s;
    const c = swings ? a * Math.cos(w * dt) : (a + b) / 2, n = (swings ? a * Math.sin(w * dt) : (a - b) / 2) / w;
    s.x = x * c + (v + k * x) * n;
    s.v = v * c - (k * v + hard * x) * n;
  } };
  return s;
}
