// Three levels of quality. scale = share of the screen's resolution, dpr = the most pixels per point of the screen, samples = smoothing of edges,
// ao = samples of the shading of corners (0 = off), shadow = size of the shadow maps, bloom = levels of the glow, air = steps in which beams of light are looked for (0 = off, see air.js)
export const QUALITY = {
  low: { name: 'Low', scale: 0.75, dpr: 1, samples: 2, ao: 0, shadow: 1024, bloom: 3, air: 0 },
  medium: { name: 'Medium', scale: 1, dpr: 1.25, samples: 4, ao: 8, shadow: 2048, bloom: 4, air: 6 },
  high: { name: 'High', scale: 1, dpr: 2, samples: 4, ao: 16, shadow: 4096, bloom: 5, air: 8 }
};
const ORDER = ['high', 'medium', 'low'];
// What a player may set apart from the rest, each to one of the levels above: which of their values belong together
export const DETAILS = { resolution: ['scale', 'dpr'], edges: ['samples'], shadows: ['shadow'], corners: ['ao'], glow: ['bloom', 'air'] };
// Values of a mixture { resolution: 'high', shadows: 'low', ... }. What it does not name is of the middle level
export function mix(details) {
  const q = { ...QUALITY.medium, name: 'Custom' };
  for (const [detail, keys] of Object.entries(DETAILS)) for (const key of keys) q[key] = (QUALITY[details?.[detail]] ?? QUALITY.medium)[key];
  return q;
}

export const FULL = 100000;
// Pixels drawn for one point of the screen. h = points of the picture from top to bottom, dpr = pixels the screen has for a point. Never more than those
export const sharpness = (q, lines, h, dpr) => lines > 0 ? Math.min(dpr, lines / h) : Math.min(dpr, q.dpr) * q.scale;

// What the player has chosen for the picture, one for all stages of the page and remembered in the browser:
//   graphics.quality   'auto', a level, 'custom' (a mixture by `details`) or null = nothing chosen yet, the stage decides
//   graphics.fps       the most frames per second, 0 = no limit
//   graphics.film      whether a picture with `film` in its look has the colours of one, true until the player says otherwise
//   graphics.grain     how strong the grain of the picture is, 1 = as its look says, 0 = none. The only one that is not remembered here, a game keeps it with its other sliders
//   graphics.lines     rows of pixels the world is drawn in whatever the quality is, 0 = as the quality says, FULL = all the screen has
export function createGraphics(store = globalThis.localStorage) {
  const read = key => { try { return store.getItem(key); } catch { return null; } }, write = (key, value) => { try { store.setItem(key, value); } catch {} };
  const known = id => id === 'auto' || id === 'custom' || Object.hasOwn(QUALITY, id), heard = new Set(), tell = () => { for (const f of heard) f(graphics); };
  const all = level => Object.fromEntries(Object.keys(DETAILS).map(detail => [detail, level]));
  let quality = read('quality3d'), fps = Number(read('fps3d')), lines = Number(read('lines3d')), film = read('film3d') !== 'off', details = all('medium'), grain = 1;
  if (!known(quality)) quality = null;
  if (!(fps > 0 && fps < 1000)) fps = 0;
  if (!(lines >= 100 && lines <= FULL)) lines = 0;
  try { for (const [detail, level] of Object.entries(JSON.parse(read('details3d')) ?? {})) if (details[detail] && Object.hasOwn(QUALITY, level)) details[detail] = level; } catch {}
  const graphics = {
    get quality() { return quality; },
    get fps() { return fps; },
    get lines() { return lines; },
    get film() { return film; },
    get grain() { return grain; },
    // The level of every detail, now = the level that is drawn when the quality is automatic
    details: (now = 'high') => quality === 'custom' ? { ...details } : all(QUALITY[quality] ? quality : now),
    choose(id) { if (!known(id)) return; quality = id; write('quality3d', id); tell(); },
    // One detail apart from the others, they stay as they are drawn now. What is the same as a whole level is that level again
    set(detail, level, now) {
      if (!DETAILS[detail] || !QUALITY[level]) return;
      details = { ...graphics.details(now), [detail]: level };
      write('details3d', JSON.stringify(details));
      const mixed = mix(details);
      graphics.choose(ORDER.find(one => Object.values(DETAILS).flat().every(key => QUALITY[one][key] === mixed[key])) ?? 'custom');
    },
    limit(most) { fps = most > 0 ? most : 0; write('fps3d', String(fps)); tell(); },
    resolve(rows) { lines = rows >= 100 ? Math.min(rows, FULL) : 0; write('lines3d', String(lines)); tell(); },
    filmed(on) { film = !!on; write('film3d', film ? 'on' : 'off'); tell(); },
    grained(much) { grain = much > 0 ? much : 0; tell(); },
    on(f) { heard.add(f); return () => heard.delete(f); }
  };
  return graphics;
}
export const graphics = createGraphics();

// Goes one level down when the picture is slower than `least()` frames per second for two seconds. Never back up: whether there is room to spare cannot be told from a steady 60
export function createWatch(picture, least = () => 50) {
  let time = 0, frames = 0, rest = 3;
  return dt => {
    if (dt > 0.09) return;   // a hidden tab or loading, not a slow picture
    if (rest > 0) { rest -= dt; return; }
    time += dt; frames++;
    if (time < 2) return;
    const next = ORDER[ORDER.indexOf(picture.quality) + 1];
    if (frames / time < least() && next) { picture.setQuality(next); rest = 3; }
    time = frames = 0;
  };
}
