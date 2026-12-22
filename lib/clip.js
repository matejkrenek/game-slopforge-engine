// A custom animation or face (kind: 'face' uses only face): { id, model, name, length, keys: [{ t, pose: {bone: [x,y,z]}, move: [x,y,z], face: {} }] }
const ZERO = [0, 0, 0];
const mix = (a, b, u) => a + (b - a) * u;
const mix3 = (a = ZERO, b = ZERO, u) => a.map((v, i) => mix(v, b[i], u));

// Pose at time t. After the last keyframe the animation returns smoothly to the first.
export function sample(clip, t, neutral = {}) {
  const { keys, length } = clip;
  let i = keys.length - 1;
  while (i >= 0 && keys[i].t > t + 1e-4) i--;
  const a = keys[i] ?? keys.at(-1), b = keys[i + 1] ?? keys[0];
  const from = i < 0 ? a.t - length : a.t, to = i + 1 < keys.length ? b.t : b.t + length;
  const x = to - from > 1e-4 ? Math.min(1, Math.max(0, (t - from) / (to - from))) : 0;
  const u = x * x * (3 - 2 * x);
  const pose = { move: mix3(a.move, b.move, u) }, face = {};
  for (const n of new Set([...Object.keys(a.pose), ...Object.keys(b.pose)])) pose[n] = mix3(a.pose[n], b.pose[n], u);
  for (const n in neutral) face[n] = mix(a.face?.[n] ?? neutral[n], b.face?.[n] ?? neutral[n], u);
  return { pose, face };
}

export const toKey = (t, { pose, face }) => {
  const { move = ZERO, ...rest } = pose;
  return JSON.parse(JSON.stringify({ t, pose: rest, move, face }, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
};

// Folders in the left panel: { id, model, kind: 'folders', of: 'anim' | 'face', list: [names], place: { name or id: folder } }
export const isFolders = c => c?.kind === 'folders' && Array.isArray(c.list) && !!c.place;

export const valid = c => isFolders(c) || c && typeof c.name === 'string' && c.length > 0 && Array.isArray(c.keys) && c.keys.length > 0
  && c.keys.every(k => Number.isFinite(k?.t) && k.pose && typeof k.pose === 'object');
