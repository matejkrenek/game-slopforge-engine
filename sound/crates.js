// Crate sounds: the rarer, the longer, deeper and fuller. The order on opening is driven by the game; do not change ids
import { tone, thump, hiss, ring, crack, voice, notes, swing, s } from './parts.js';

const C = { vary: 0, crush: 0.1 };
const brass = (list, at, len, vol = 0.2, more) => list.map(hz => tone('saw', hz, hz, at, len, vol, { attack: 0.025, fade: 0.9, lp: 3800, lpTo: 900, name: 'Brass', ...more }));
const choir = (list, at, len, vol = 0.22) => list.map(hz => voice(hz, hz, at, len, vol, 0.5, 0.6, { rough: 0.04, vib: 0.2, vibRate: 5, attack: 0.18, fade: 0.8, size: 1.05, name: 'Choir' }));
const timpani = (hz, at, vol = 0.9) => [thump(hz * 1.6, hz, at, 0.6, vol, { drive: 0.25, name: 'Timpani' }), hiss(900, 200, at, 0.12, vol * 0.5)];
const cymbal = (at, len, vol = 0.4) => hiss(15000, 5000, at, len, vol, { hp: 3500, fade: 2.2, name: 'Cymbal' });
const bells = (list, step, at, vol = 0.16) => list.map((hz, i) => tone('triangle', hz, hz, at + i * step, 0.7, vol, { fade: 2.6, name: 'Bells' }));
// Rising tension before opening
const charge = (id, name, len, from, to, k) => s(id, name, { vary: 0, crush: 0.25, room: 0.1 + k * 0.1 },
  tone('saw', from, to, 0, len, 0.28 + k * 0.05, { attack: len * 0.8, fade: 0.35, rough: 0.25, lp: 300, lpTo: 2600 + k * 1500, res: 0.55, name: 'Tension' }),
  k && tone('saw', from * 1.5, to * 1.5, 0, len, 0.2, { attack: len * 0.85, fade: 0.3, lp: 400, lpTo: 4500, name: 'Fifth' }),
  hiss(400, 7000 + k * 3000, 0, len, 0.25 + k * 0.1, { attack: len * 0.9, fade: 0.3, res: 0.5 }),
  crack(20, 200 + k * 200, 0, len, 0.35, { attack: len * 0.7, fade: 0.4, hp: 1400 }),
  k > 1 && voice(from * 2, to, 0, len, 0.3, 0.1, 0.6, { rough: 0.1, attack: len * 0.8, fade: 0.4 })
);
const clean = x => ({ ...x, layers: x.layers.filter(Boolean) });

export const CHESTS = [
  s('crate-pad', 'Falls', { vary: 0, vol: 0.55 }, tone('sine', 1500, 320, 0, 0.55, 0.45, { attack: 0.08, fade: 0.5, name: 'Whistle' }), hiss(3500, 900, 0, 0.55, 0.3, { attack: 0.4, fade: 0.5 })),
  s('crate-landing', 'Landing', { crush: 0.3, room: 0.2 }, thump(130, 34, 0, 0.5, 1, { drive: 0.35 }), hiss(2400, 200, 0, 0.25, 0.8), tone('triangle', 330, 170, 0, 0.12, 0.6, { name: 'Wood' }), ring(620, 0.02, 0.35, 0.25), crack(260, 40, 0.05, 0.3, 0.4)),
  s('crate-rattle', 'Rattles', { crush: 0.25, vary: 2 }, tone('triangle', 420, 240, 0, 0.07, 0.8, { times: 4, every: 0.075, name: 'Wood' }), ring(1250, 0.02, 0.12, 0.3, { times: 4, every: 0.075 }), thump(170, 80, 0, 0.09, 0.6, { times: 2, every: 0.15 })),
  clean(charge('crate-tension-common', 'Tension: common', 0.7, 65, 165, 0)),
  clean(charge('crate-tension-uncommon', 'Tension: uncommon', 0.8, 73, 205, 0)),
  clean(charge('crate-tension-rare', 'Tension: rare', 1.05, 80, 240, 0)),
  clean(charge('crate-tension-epic', 'Tension: epic', 1.4, 90, 360, 1)),
  clean(charge('crate-tension-legendary', 'Tension: legendary', 1.9, 98, 588, 2)),
  s('crate-heart', 'Heartbeat before a legendary', { vary: 0, room: 0.3 }, thump(95, 38, 0, 0.2, 1, { drive: 0.3 }), thump(80, 34, 0.17, 0.3, 0.8, { drive: 0.3 })),
  s('crate-promote-uncommon', 'Promotes to uncommon', { ...C, room: 0.15 }, thump(180, 60, 0, 0.25, 0.8, { drive: 0.2 }), hiss(6000, 1500, 0, 0.25, 0.3), bells([523, 659, 784], 0.05, 0, 0.24)),
  s('crate-promote-rare', 'Promotes to rare', { ...C, room: 0.22 }, thump(185, 50, 0, 0.35, 0.9, { drive: 0.3 }), cymbal(0, 0.5, 0.25), brass([196, 294, 392], 0, 0.45, 0.15), bells([784, 988, 1175, 1568], 0.045, 0.02, 0.18)),
  s('crate-promote-epic', 'Promotes to epic', { ...C, room: 0.3 }, thump(190, 40, 0, 0.5, 1, { drive: 0.4 }), cymbal(0, 0.8), brass([220, 277, 330, 440], 0, 0.7, 0.18), bells([880, 1109, 1319, 1760], 0.05, 0.04)),
  s('crate-promote-legendary', 'Promotes to legendary', { ...C, crush: 0.2, room: 0.45, roomSize: 0.8 }, thump(170, 24, 0, 1.3, 1, { drive: 0.6 }), hiss(14000, 300, 0, 0.5, 0.9, { hp: 200 }), tone('saw', 2200, 60, 0, 0.3, 0.4, { rough: 1, drive: 0.5, name: 'Lightning' }), crack(700, 30, 0.04, 0.9, 0.6, { hp: 900 }), cymbal(0, 1.8, 0.5), brass([131, 196, 262, 330, 392], 0.04, 1.5, 0.17), choir([392, 523], 0.05, 1.5, 0.2)),
  s('crate-open-common', 'Opening: common', { ...C, room: 0.12 }, tone('saw', 95, 210, 0, 0.26, 0.4, { rough: 0.9, lp: 1800, res: 0.6, name: 'Creak' }), thump(150, 70, 0.05, 0.18, 0.8), hiss(3000, 700, 0.05, 0.25, 0.3), bells([523, 784], 0.08, 0.1, 0.2)),
  s('crate-open-uncommon', 'Opening: uncommon', { ...C, room: 0.2 }, tone('saw', 110, 240, 0, 0.22, 0.35, { rough: 0.8, lp: 2200, res: 0.6, name: 'Creak' }), thump(170, 60, 0.03, 0.25, 0.9), hiss(6000, 1200, 0.03, 0.4, 0.4), bells([523, 659, 784, 1047], 0.06, 0.06, 0.22)),
  s('crate-open-rare', 'Opening: rare', { ...C, crush: 0.15, room: 0.25, roomSize: 0.5 }, thump(170, 46, 0, 0.45, 1, { drive: 0.3 }), hiss(7500, 800, 0, 0.5, 0.6), cymbal(0, 0.8, 0.3), brass([196, 294, 392], 0.02, 0.6, 0.17), bells([784, 988, 1175, 1568], 0.055, 0.06, 0.2)),
  s('crate-open-epic', 'Opening: epic', { ...C, crush: 0.2, room: 0.3, roomSize: 0.6 }, thump(170, 34, 0, 0.7, 1, { drive: 0.45 }), hiss(9000, 400, 0, 0.6, 0.8), cymbal(0, 1.4), brass([220, 330, 440, 554], 0.02, 0.9), swing(6000, 0, 0.5, 0.5), bells([880, 1109, 1319, 1760, 2217], 0.05, 0.08, 0.18)),
  s('crate-open-legendary', 'Opening: legendary', { ...C, crush: 0.2, room: 0.5, roomSize: 0.9 }, thump(150, 20, 0, 1.6, 1, { drive: 0.65 }), thump(70, 26, 0.09, 1.4, 0.8, { drive: 0.4 }), hiss(13000, 200, 0, 1.1, 1, { drive: 0.2 }), crack(600, 20, 0.05, 1.3, 0.5, { hp: 700 }), cymbal(0, 2.4, 0.55), brass([131, 262, 330, 392, 523], 0.03, 1.7, 0.18), choir([392, 523, 659], 0.05, 1.9, 0.2), bells([1047, 1319, 1568, 2093, 2637, 3136], 0.05, 0.1, 0.16)),
  s('crate-draw-rare', 'Drawing: rare', { ...C, vol: 0.5, room: 0.12 }, notes('square', [196, 247, 294, 392, 294, 392, 494, 392, 220, 277, 330, 440, 330, 440, 554, 440], 0.1, 0.13, 0.22, { fade: 1.6, lp: 3000 }), [0, 0.8].map(at => thump(100, 48, at, 0.18, 0.5))),
  s('crate-draw-epic', 'Drawing: epic', { ...C, vol: 0.6, room: 0.15 }, [0, 0.8, 1.6].flatMap((at, k) => notes('square', [[220, 277, 330, 440], [247, 311, 370, 494], [277, 330, 415, 554]][k].flatMap(x => [x, x * 2]), 0.1, 0.14, 0.24, { fade: 1.5, lp: 3500 }).map(l => ({ ...l, at: l.at + at }))), [0, 0.4, 0.8, 1.2, 1.6, 2].map(at => thump(110, 48, at, 0.2, 0.6))),
  s('crate-draw-legendary', 'Drawing: legendary', { ...C, vol: 0.7, room: 0.25, roomSize: 0.6 }, [[262, 330, 392], [294, 370, 440], [330, 415, 494], [349, 440, 523]].flatMap(([a, b, c], k) => notes('square', [a, b, c, a * 2, b * 2, a * 2, c, b], 0.1, 0.14, 0.2 + k * 0.02, { fade: 1.5, lp: 2800 + k * 900 }).map(l => ({ ...l, at: l.at + k * 0.8 }))), [0, 0.8, 1.6, 2.4].flatMap((at, k) => [...timpani([65, 73, 82, 87][k], at, 0.7), thump(110, 45, at + 0.4, 0.2, 0.6)]), [262, 294, 330, 349].map((hz, k) => tone('saw', hz / 2, hz / 2, k * 0.8, 0.85, 0.22, { attack: 0.05, fade: 0.4, lp: 700 + k * 500, name: 'Bass' })), hiss(500, 9000, 1.6, 1.9, 0.3, { attack: 1.8, fade: 0.2 })),
  s('crate-tick', 'Reel tick', { vary: 1, vol: 0.45 }, tone('square', 1250, 900, 0, 0.025, 0.5, { name: 'Tick' })),
  ...[523, 587, 659, 784, 1047].map((hz, i) => s('crate-thing-' + (i + 1), `Item ${i + 1}`, { ...C, room: 0.2 + i * 0.05 }, thump(160 + i * 10, 50 - i * 4, 0, 0.25 + i * 0.06, 0.8 + i * 0.05, { drive: 0.2 + i * 0.06 }), tone('square', hz, hz, 0, 0.3, 0.25, { fade: 2, lp: 5000, name: 'Tone' }), tone('triangle', hz * 1.5, hz * 1.5, 0.05, 0.45, 0.25, { fade: 2, name: 'Fifth' }), tone('triangle', hz * 2, hz * 2, 0.1, 0.6, 0.25, { fade: 2.4, name: 'Octave' }), ring(hz * 2, 0, 0.5, 0.15), i > 3 ? [cymbal(0, 1.2, 0.4), ...brass([262, 330, 392], 0, 0.6, 0.18)] : [])),
  s('crate-coins', 'Coins pouring', { vary: 1, vol: 0.55, crush: 0.1 }, ring(2100, 0, 0.18, 0.3, { times: 9, every: 0.07 }), ring(2750, 0.03, 0.15, 0.25, { times: 7, every: 0.09 }), crack(200, 60, 0, 0.7, 0.25, { hp: 3000 })),
  s('crate-fanfare-common', 'Fanfare: common', { ...C, vol: 0.55, room: 0.15 }, notes('square', [392, 523], 0.11, 0.22, 0.26, { fade: 1.6, lp: 3500 }), bells([1047], 0.1, 0.12)),
  s('crate-fanfare-uncommon', 'Fanfare: uncommon', { ...C, vol: 0.65, room: 0.22 }, notes('square', [392, 523, 659], 0.11, 0.2, 0.28, { fade: 1.5, lp: 4500 }), brass([262, 392, 523], 0.33, 0.6, 0.12), bells([1047, 1319], 0.09, 0.36)),
  s('crate-fanfare-rare', 'Fanfare: rare', { ...C, vol: 0.75, room: 0.3, roomSize: 0.5 }, brass([196, 247, 294], 0, 0.14), brass([196, 247, 294], 0.16, 0.14), brass([262, 330, 392], 0.32, 0.28), brass([196, 294, 392, 494, 587], 0.64, 1.1, 0.18), timpani(49, 0, 0.6), timpani(49, 0.64, 0.9), cymbal(0.64, 1.1, 0.3), bells([784, 988, 1175, 1568], 0.08, 0.68)),
  s('crate-fanfare-epic', 'Fanfare: epic', { ...C, vol: 0.85, room: 0.35, roomSize: 0.6 }, brass([220, 277, 330], 0, 0.16), brass([220, 277, 330], 0.18, 0.16), brass([294, 370, 440], 0.36, 0.34), brass([165, 330, 415, 494], 0.72, 0.34), brass([110, 220, 440, 554, 659], 1.08, 1.6), timpani(55, 0), timpani(82, 0.72), timpani(55, 1.08, 1), cymbal(1.08, 1.6), bells([880, 1109, 1319, 1760], 0.08, 1.12)),
  s('crate-fanfare-legendary', 'Fanfare: legendary', { ...C, vol: 0.95, room: 0.5, roomSize: 0.85 },
    brass([196, 262, 330], 0, 0.14), brass([196, 262, 330], 0.16, 0.14), brass([262, 330, 392], 0.32, 0.3), brass([175, 349, 440, 523], 0.66, 0.45), brass([233, 349, 466, 587], 1.14, 0.45), brass([196, 392, 494, 587, 784], 1.62, 0.5), brass([131, 262, 392, 523, 659, 1047], 2.16, 2.8, 0.18, { vib: 0.12, vibRate: 5 }),
    timpani(65, 0), timpani(87, 0.66), timpani(58, 1.14), timpani(98, 1.62), timpani(49, 1.92, 0.6), timpani(65, 2.16, 1), thump(120, 22, 2.16, 1.6, 0.9, { drive: 0.5 }),
    cymbal(0.66, 0.9, 0.25), cymbal(2.16, 2.8, 0.5), choir([349, 440], 0.66, 0.6), choir([392, 494], 1.62, 0.65), choir([392, 523, 659], 2.16, 2.8, 0.24), bells([1047, 1319, 1568, 2093, 1568, 2093, 2637, 3136], 0.09, 2.25, 0.17))
];
// Sounds for the crate model's animations, same shape as in pairing.js
const pairs = tier => ({
  'Idle': [4, []],
  'Lands': [2.4, [[0, 'crate-pad', 0.5], [0.45, 'crate-landing', 1]]],
  'Rattles': [1.8, [[0.05, 'crate-rattle', 0.4], [0.6, 'crate-rattle', 0.6], [1.2, 'crate-rattle', 0.9]]],
  'Opens': [4, [[0.1, 'crate-rattle', 0.6], [0.55, 'crate-rattle', 0.9], [0.9, 'crate-open-' + tier, 1], [1.2, 'crate-coins', 0.6]]]
});
export const CHEST_PAIRS = Object.fromEntries(['common', 'uncommon', 'rare', 'epic', 'legendary'].map(t => ['crate-' + t, pairs(t)]));
export const CHEST_SOUNDS = CHESTS.map(x => x.id);
