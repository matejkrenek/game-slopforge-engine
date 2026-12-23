// Damped spring that returns to 0, exact for any step length. hard = strength (its square root is the speed in rad/s), damp = braking, below 2 * sqrt(hard) it swings
export function spring(hard, damp) {
  const s = { x: 0, v: 0, step(dt) { const w = Math.sqrt(hard - damp * damp / 4), e = Math.exp(-damp / 2 * dt), a = s.x, b = (s.v + damp / 2 * a) / w, c = Math.cos(w * dt), q = Math.sin(w * dt); s.x = e * (a * c + b * q); s.v = e * ((b * w - damp / 2 * a) * c - (a * w + damp / 2 * b) * q); } };
  return s;
}
