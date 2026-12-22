// Cutscene data and what happens at time t. Pure functions: same time = same picture, so the timeline can be scrubbed freely.
// Cutscene: { id, kind: 'cutscene', name, place, actors, camera, texts, effects, sounds, music }
//   actors:  { id, model, name, gear: { slot: item id }, scale, turn, path: [{ t, x, z, yaw }], anims: [{ id, t, len, anim, speed, off, quiet }], faces: [{ id, t, len, face }] }
//   camera:  { id, t, len, a, b, look, ride, ease, hand }, a and b = { cam: [x, y, z], target: [x, y, z], fov }
//   texts:   { id, t, len, text, who, big, voice }      effects: { id, t, len, fx, at, force }
//   sounds:  { id, t, sound, vol }                      music:   { id, t, len, mood, vol, fade }
import { sample } from '../lib/clip.js';

export const HIDDEN = 'hidden';   // "animation" during which the actor is not on stage
export const BLEND = 0.25;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = u => u * u * (3 - 2 * u);
export const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const mix = (a, b, u) => a + (b - a) * u, mix3 = (a, b, u) => a.map((v, i) => mix(v, b[i], u));
const turnTo = (a, b, u) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;

export const valid = c => c?.kind === 'cutscene' && typeof c.name === 'string'
  && ['actors', 'camera', 'texts', 'effects', 'sounds', 'music'].every(k => Array.isArray(c[k]))
  && c.actors.every(a => a?.model && ['path', 'anims', 'faces'].every(k => Array.isArray(a[k])));
export const empty = name => ({ id: uid('c'), kind: 'cutscene', name, place: 'cave', actors: [], camera: [], texts: [], effects: [], sounds: [], music: [] });

export const active = (list, t) => list.find(c => t >= c.t && t < c.t + c.len);
export const lengthOf = (c, soundLength = () => 0.5) => Math.max(1, ...[c.camera, c.texts, c.effects, c.music, ...c.actors.flatMap(a => [a.anims, a.faces])].flat().map(k => k.t + k.len),
  ...c.sounds.map(s => s.t + soundLength(s.sound)), ...c.actors.flatMap(a => a.path.map(k => k.t)));

// --- Actor ---
// Ground height under the feet, set by the place (stage.js); 0 on a plane
export const land = { at: () => 0 };
const stand = p => ({ ...p, y: land.at(p.x, p.z) });
export function placeOf(actor, t) {
  const path = actor.path, last = path.at(-1);
  if (!last) return stand({ x: 0, z: 0, yaw: 0 });
  let i = path.findIndex(k => k.t > t);
  if (i < 0) return stand({ x: last.x, z: last.z, yaw: last.yaw });
  if (!i) return stand({ x: path[0].x, z: path[0].z, yaw: path[0].yaw });
  const a = path[i - 1], b = path[i], u = (t - a.t) / (b.t - a.t), yaw = turnTo(a.yaw, b.yaw, smooth(u));
  const walk = actor.turn !== false && Math.hypot(b.x - a.x, b.z - a.z) > 0.2;   // faces the walking direction
  const w = walk ? smooth(clamp(Math.min(t - a.t, b.t - t) / 0.3, 0, 1)) : 0;
  return stand({ x: mix(a.x, b.x, u), z: mix(a.z, b.z, u), yaw: turnTo(yaw, Math.atan2(b.x - a.x, b.z - a.z), w) });
}
// What plays at time t and since when: a clip, or idle between clips
function source(list, t) {
  const on = active(list, t);
  if (on) return { clip: on, from: on.t };
  return { clip: null, from: Math.max(0, ...list.filter(c => c.t + c.len <= t).map(c => c.t + c.len)) };
}
const idleName = model => model.anims['Idle'] ? 'Idle' : Object.keys(model.anims)[0];
const calm = model => Object.keys(model.faces ?? {})[0];

// customs = custom animations and faces from the database. Returns the pose, the pose it blends from, and the face
export function actorAt(actor, model, gear, customs, t) {
  const custom = id => customs.find(c => c.id === id && c.model === model.id);
  const poseOf = s => {
    const c = s.clip, name = c?.anim ?? idleName(model), local = c ? Math.max(0, (t - c.t) * (c.speed ?? 1) + (c.off ?? 0)) : t, mine = custom(name);
    if (mine) return { ...sample(mine, local % mine.length, model.neutral), local, name: null };
    const key = model.anims[name] ? name : idleName(model), pose = model.anims[key](local);
    return { pose: model.hold?.(pose, gear, key, local) ?? pose, local, name: key, face: null };
  };
  const now = source(actor.anims, t), main = poseOf(now);
  let from = null, k = 1;
  if (now.from > 0 && t - now.from < BLEND) {
    const prev = source(actor.anims, now.from - 0.001);
    if (prev.clip?.anim !== HIDDEN) { from = poseOf(prev).pose; k = smooth((t - now.from) / BLEND); }
  }
  const faceOf = s => {
    const own = s.clip && custom(s.clip.face);
    if (own) return sample(own, (t - s.clip.t) % own.length, model.neutral).face;
    if (!s.clip && main.face) return main.face;
    return { ...model.neutral, ...(model.faces?.[s.clip?.face ?? model.animFace?.[main.name] ?? calm(model)] ?? model.faces?.[calm(model)])?.(s.clip ? t - s.clip.t : t) };
  };
  const mood = source(actor.faces, t), face = faceOf(mood);
  if (mood.from > 0 && t - mood.from < 0.18) {
    const old = faceOf(source(actor.faces, mood.from - 0.001)), u = (t - mood.from) / 0.18;
    for (const n in face) face[n] = mix(old[n] ?? face[n], face[n], u);
  }
  return { ...placeOf(actor, t), hidden: now.clip?.anim === HIDDEN, pose: main.pose, from, k, face, anim: main.name, local: main.local };
}

// --- Camera ---
export const shotAt = (c, t) => active(c.camera, t) ?? c.camera.filter(s => s.t <= t).sort((a, b) => b.t - a.t)[0] ?? [...c.camera].sort((a, b) => a.t - b.t)[0];
const polar = ([x, y, z]) => { const r = Math.hypot(x, y, z) || 1e-3; return [r, Math.atan2(x, z), Math.asin(clamp(y / r, -1, 1))]; };
// Where one end of a shot (key = 'a' | 'b') points once the followed actor is counted in
export function endAt(c, shot, key, t) {
  const { cam, target, fov } = shot[key], who = c.actors.find(a => a.id === shot.look);
  if (!who) return { cam, target, fov };
  const p = placeOf(who, t), p0 = placeOf(who, shot.t), ride = shot.ride ? [p.x - p0.x, p.y - p0.y, p.z - p0.z] : [0, 0, 0];
  return { cam: cam.map((v, i) => v + ride[i]), target: [p.x, target[1] + p.y, p.z], fov };
}
export function cameraAt(c, t) {
  const s = shotAt(c, t);
  if (!s) return { cam: [5, 3.2, 7.5], target: [0, 1.2, 0], fov: 40 };
  const a = endAt(c, s, 'a', t), b = endAt(c, s, 'b', t), raw = clamp((t - s.t) / s.len, 0, 1), u = s.ease === 'line' ? raw : smooth(raw);
  const target = mix3(a.target, b.target, u), A = polar(a.cam.map((v, i) => v - a.target[i])), B = polar(b.cam.map((v, i) => v - b.target[i]));
  const r = mix(A[0], B[0], u), yaw = turnTo(A[1], B[1], u), up = mix(A[2], B[2], u);   // around the target in an arc
  const cam = [target[0] + Math.sin(yaw) * Math.cos(up) * r, target[1] + Math.sin(up) * r, target[2] + Math.cos(yaw) * Math.cos(up) * r];
  const h = (s.hand ?? 0) * 0.12, sway = (k, f) => (Math.sin(t * f + k) + Math.sin(t * f * 1.7 + k * 3) * 0.6) * h;
  return { cam: [cam[0] + sway(1, 1.3), cam[1] + sway(2, 1.6), cam[2] + sway(3, 1.1)], target: [target[0] + sway(4, 1.5), target[1] + sway(5, 1.2), target[2]], fov: mix(a.fov, b.fov, u) };
}

// --- Screen effects ---
export function screenAt(c, t) {
  const o = { black: 0, white: 0, red: 0, bars: 0, shake: 0 };
  for (const e of c.effects) {
    if (t < e.t || t >= e.t + e.len) continue;
    const u = (t - e.t) / e.len, f = e.force ?? 1;
    if (e.fx === 'fromBlack') o.black = Math.max(o.black, 1 - smooth(u));
    if (e.fx === 'toBlack') o.black = Math.max(o.black, smooth(clamp(u * 1.15, 0, 1)));
    if (e.fx === 'flash') o.white = Math.max(o.white, (1 - u) ** 2 * f);
    if (e.fx === 'red') o.red = Math.max(o.red, Math.sin(u * Math.PI) * f);
    if (e.fx === 'bars') o.bars = Math.max(o.bars, smooth(clamp(Math.min(t - e.t, e.t + e.len - t) / 0.5, 0, 1)));
    if (e.fx === 'shake') o.shake = Math.max(o.shake, (1 - u) * f);
  }
  return o;
}
