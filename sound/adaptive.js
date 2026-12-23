// Adaptive sounds: made of layers of recordings and computed sounds, every layer follows values such as the force of a hit.
// This file is only data and arithmetic and runs in Node, playback is in sampler.js. Format in README.md, Adaptive sounds.
import { along } from '../weapon/pose.js';

// Everything comes from the game: extend({ takes, adaptive, rooms })
export const TAKES = {};      // sets of recordings of the same thing: { id: { name, files: [addresses, see piece() in sampler.js], source } }
export const CUES = [];       // { id, name, folder, loop, bus, duck, gap, test, layers }
export const ROOMS = {        // where it sounds: time = length of the echo in s, wet = its loudness, tone = its treble in Hz, first = first reflections in ms, or size = [width, height, length] in m and at = [x, y, z] of the ears for true reflections. The rest are values for layers
  dry: { name: 'No echo', time: 0, wet: 0, tone: 18000, first: [], open: 0 }
};
export function addAdaptive({ takes = {}, adaptive = {}, rooms = {} }) {
  Object.assign(TAKES, takes);
  Object.assign(ROOMS, rooms);
  for (const [folder, list] of Object.entries(adaptive)) for (const c of list) {
    const i = CUES.findIndex(x => x.id === c.id), cue = { folder, ...c };
    if (i < 0) CUES.push(cue); else CUES[i] = cue;
  }
}

// Default values of a layer, data only needs what differs. `take` = id of a set of recordings or `sound` = id of a computed sound
export const CUE_LAYER = {
  vol: 1, pitch: 0, lp: 20000, hp: 20,   // pitch in semitones, filters in Hz
  room: 0.3, at: 0,                      // how much goes to the echo; delay in s
  vary: 0.6, loud: 1.5,                  // random differences: pitch in semitones, loudness in dB, both up and down
  by: [], when: null                     // by: [{ value, to: 'vol' | 'pitch' | 'lp' | 'room' | 'at', curve: [[value, amount], ...] }], when: { value: what it must be, or a list }
};
// What a value can move: vol and room multiply, pitch adds semitones, lp and at replace the treble and the delay
export const TARGETS = { vol: ['Volume', 0, 2], pitch: ['Pitch', -12, 12], lp: ['Treble', 100, 20000], room: ['Echo', 0, 2], at: ['Delay', 0, 0.2] };
const fits = (want, v) => Array.isArray(want) ? want.includes(v) : want === v;
export const heard = (layer, values) => !layer.mute && Object.entries(layer.when ?? {}).every(([k, want]) => fits(want, values[k] ?? false));

// Numbers of one layer for the given values, without anything random. A value that is not there counts as 0
export function settle(layer, values) {
  const l = { ...CUE_LAYER, ...layer }, out = { vol: l.vol, pitch: l.pitch, lp: l.lp, hp: l.hp, room: l.room, at: l.at };
  for (const { value, to, curve } of l.by) {
    const n = along(curve, Number(values[value] ?? 0));
    if (to === 'vol' || to === 'room') out[to] *= n; else if (to === 'pitch') out.pitch += n; else out[to] = n;
  }
  return out;
}

// Picks recordings so that no one is heard twice in a row and all of them get their turn
export function createBag(random = Math.random) {
  const bags = new Map(), last = new Map();
  return (id, count) => {
    if (count < 2) return 0;
    let bag = bags.get(id);
    if (!bag?.length) bags.set(id, bag = Array.from({ length: count }, (_, i) => i));
    let i = Math.floor(random() * bag.length);
    if (bag[i] === last.get(id)) i = (i + 1) % bag.length;
    const [n] = bag.splice(i, 1);
    // The only one left would repeat: a new round begins without it
    if (n === last.get(id)) { const rest = Array.from({ length: count }, (_, k) => k).filter(k => k !== n); const next = rest.splice(Math.floor(random() * rest.length), 1)[0]; bags.set(id, [...rest, n]); last.set(id, next); return next; }
    last.set(id, n);
    return n;
  };
}

// What to play for one event: [{ take | sound, n: which recording, vol, rate, lp, hp, room, at }]
export function plan(cue, values, { pick, random = Math.random } = {}) {
  const swing = by => (random() * 2 - 1) * by;
  return cue.layers.flatMap(layer => {
    if (!heard(layer, values)) return [];
    const l = { ...CUE_LAYER, ...layer }, s = settle(layer, values), count = l.take ? TAKES[l.take]?.files.length ?? 0 : 1;
    if (!count || s.vol < 0.002) return [];
    return [{ take: l.take, sound: l.sound, n: l.n ?? (pick ? pick(l.take ?? l.sound, count) : 0), vol: s.vol * 10 ** (swing(l.loud) / 20), rate: 2 ** ((s.pitch + swing(l.vary)) / 12), lp: s.lp * 2 ** swing(0.15), hp: s.hp, room: s.room, at: s.at }];
  });
}
