// Sheep voices
import { hiss, crack, voice, s } from './parts.js';

const h = (role, name, master, ...layers) => s(role, name, { crush: 0.3, ...master }, ...layers);
const baa = (from, to, at, len, vol, o) => voice(from, to, at, len, vol, 0.72, 0.65, { vib: 1.4, vibRate: 9, rough: 0.25, size: 0.85, attack: 0.05, fade: 0.8, ...o });
export const SHEEP = [
  h('sheep-mumble', 'Baas', { vary: 3, crush: 0.2 }, baa(360, 330, 0, 0.3, 0.6), baa(400, 340, 0.42, 0.4, 0.7)),
  h('sheep-mama', 'Calls', { vary: 2, crush: 0.2, room: 0.1 }, voice(300, 380, 0, 0.18, 0.6, 0, 0.3, { size: 0.85, fade: 0 }), baa(400, 320, 0.17, 1.1, 0.9)),
  h('sheep-hop', 'Hop', { vary: 2, crush: 0.2 }, baa(420, 520, 0, 0.16, 0.8)),
  h('sheep-pain', 'Pain', { vary: 2, crush: 0.2 }, baa(620, 380, 0, 0.5, 0.95, { rough: 0.5, vibRate: 12 })),
  h('sheep-laugh', 'Cheer', { vary: 2, crush: 0.2 }, baa(440, 400, 0, 0.12, 0.8, { times: 4, every: 0.17 })),
  h('sheep-chew', 'Chews', { vary: 2, crush: 0.15 }, crack(420, 160, 0, 0.13, 0.7, { hp: 900, lp: 5000, times: 4, every: 0.45 }), hiss(1600, 700, 0.18, 0.1, 0.35, { times: 4, every: 0.45, attack: 0.03 })),
  h('sheep-pant', 'Snorts', { vary: 2, crush: 0.15 }, hiss(2600, 1000, 0, 0.28, 0.7, { attack: 0.02, res: 0.4, hp: 300 }))
];
