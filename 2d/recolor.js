// A drawing in another main colour. The other strong colours turn by the same step, so they keep going together, and greys take a hint of the new one
const LIMIT = 0.3, clamp = (v, a, b) => Math.max(a, Math.min(b, v));   // below this saturation a colour counts as grey
export function toHsl(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = !d ? 0 : max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return [(h * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
export function fromHsl(h, s, l) {
  const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
}
const strong = c => { const [, s, l] = toHsl(c); return s >= LIMIT && l > 0.06 && l < 0.95; };
// The main colour of a drawing: the chosen one, or the strong colour it uses most. weights = how many pixels each colour has
export const mainOf = (colors, weights, chosen) => colors.includes(chosen) ? chosen : colors.filter(strong).sort((a, b) => weights[colors.indexOf(b)] - weights[colors.indexOf(a)])[0] ?? null;
// { colors, main }. A nearly grey, black or white main colour is pulled back a little, otherwise its shades could not be told apart
export function recolor(colors, from, to) {
  const [h0, s0, l0] = toHsl(from), [h, s1, l1] = toHsl(to), s = Math.max(s1, LIMIT + 0.05), l = clamp(l1, 0.2, 0.85);
  const one = c => {
    if (c === from) return fromHsl(h, s, l);
    const [u, v, w] = toHsl(c), rest = c.slice(7);
    if (!strong(c)) return fromHsl(h, v * 0.6, w) + rest;
    const shade = Math.abs((u - h0 + 540) % 360 - 180) < 25;   // a shade of the main colour also follows how dark and how rich it is
    return fromHsl((u + h - h0 + 360) % 360, shade ? clamp(v + s - s0, LIMIT + 0.02, 1) : v, shade ? clamp(w + l - l0, 0.08, 0.94) : w) + rest;
  };
  return { colors: colors.map(one), main: one(from) };
}
