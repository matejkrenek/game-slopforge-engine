// The sound of the intro of RATOS Games, all of it in one, so that it cannot run away from the picture. Its times are those of T in scene.js. A game adds it by extend({ soundFolders: { 'Studio': mouseSounds } })
import { crack, hiss, ring, s, thump, tone, voice } from '../../sound/parts.js';
import { FIRE, LANDS, T } from './times.js';

export const ID = 'studio-mouse';
const pluck = (hz, at, vol, len = 0.35) => [tone('triangle', hz, hz, at, len, vol, { fade: 5, name: 'Pluck' }), tone('sine', hz * 4, hz * 4, at, 0.06, vol * 0.4, { fade: 3, name: 'Pluck, wood' })];
const squeak = (from, to, at, len, vol) => [tone('sine', from, to, at, len, vol, { attack: 0.01, fade: 1.2, vib: 0.7, vibRate: 28, name: 'Squeak' }), tone('triangle', from * 2, to * 2, at, len, vol * 0.18, { fade: 1.5, name: 'Squeak, edge' })];
const pop = (hz, at, vol) => tone('sine', hz, hz * 2.4, at, 0.07, vol, { fade: 1.5, name: 'Pop' });
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1567.98, 2093], order = [...LANDS].sort((a, b) => a - b);

export const mouseSounds = [s(ID, 'Mouse of the studio', { vary: 0, crush: 0, vol: 0.9, room: 0.16, roomSize: 0.35 },
  // Little feet and somebody sneaking on a bass
  hiss(3800, 1400, 0.03, 0.028, 0.35, { times: 9, every: 0.0924, hp: 700, name: 'Feet' }), tone('sine', 900, 600, 0.03, 0.03, 0.12, { times: 9, every: 0.0924, name: 'Feet, claws' }),
  [[131, 0.08], [165, 0.3], [196, 0.52], [262, T.stop]].map(([hz, at]) => tone('triangle', hz, hz, at, 0.24, 0.42, { fade: 4, name: 'Bass' })),
  tone('sine', 1500, 700, T.stop - 0.06, 0.18, 0.16, { rough: 0.3, name: 'Brakes' }),
  hiss(5200, 5200, T.stop + 0.3, 0.05, 0.2, { times: 4, every: 0.1, hp: 1800, attack: 0.02, name: 'Sniffs' }),
  // Something falls
  tone('sine', 1900, 330, T.whistle, T.crash - T.whistle, 0.3, { attack: 0.12, fade: 0, vib: 0.25, vibRate: 7, name: 'Whistle' }), squeak(1000, 1700, T.up + 0.2, 0.16, 0.24),
  thump(170, 38, T.crash, 0.6, 1, { drive: 0.35, name: 'Cheese' }), hiss(2600, 200, T.crash, 0.28, 0.75, { name: 'Cheese, slap' }), voice(300, 110, T.crash, 0.16, 0.4, 0.5, 0.1, { size: 0.8, name: 'Squish' }), tone('sine', 150, 95, T.crash + 0.06, 0.55, 0.35, { vib: 5, vibRate: 11, fade: 2, name: 'Wobble' }),
  squeak(1500, 900, T.crash + 0.34, 0.12, 0.13),
  T.knock.flatMap(at => [thump(260, 150, at, 0.09, 0.6, { name: 'Knock' }), hiss(1500, 500, at, 0.05, 0.25)]),
  // Out of the cheese, dizzy, in love
  tone('sine', 190, 760, T.lift - 0.02, 0.2, 0.5, { fade: 0.8, name: 'Lid' }), pop(420, T.lift + 0.14, 0.5), [0, 1, 2, 3, 4].map(i => ring(1900 + (i * 37 % 5) * 170, T.lift + 0.24 + i * 0.13, 0.26, 0.09, { name: 'Bird ' + (i + 1) })),
  hiss(5200, 5200, 4.06, 0.05, 0.2, { times: 3, every: 0.09, hp: 1800, attack: 0.02, name: 'Sniffs' }),
  [1046.5, 1318.5, 1568, 2093].flatMap((hz, i) => pluck(hz, T.aha + i * 0.055, 0.24)), squeak(1500, 2300, T.aha + 0.06, 0.22, 0.2),
  tone('sine', 260, 900, T.hop, 0.26, 0.38, { fade: 1, name: 'Hop' }), thump(210, 90, T.hop + 0.3, 0.14, 0.7, { name: 'Lid shuts' }), hiss(1800, 500, T.hop + 0.3, 0.06, 0.35), thump(240, 120, T.down, 0.1, 0.5, { name: 'Lands' }),
  // The bite
  tone('sine', 300, 1100, T.jump, 0.22, 0.36, { fade: 1, name: 'Jump' }), hiss(3600, 700, T.bite, 0.09, 0.8, { name: 'Chomp' }), crack(700, 150, T.bite, 0.16, 0.7, { name: 'Chomp, crumbs' }), thump(330, 140, T.bite, 0.09, 0.6, { name: 'Teeth' }),
  [0, 1, 2, 3, 4].map(i => tone('sine', 620 + i * 70, 760 + i * 90, T.bite + 0.3 + i * 0.125, 0.1, 0.17, { rough: 0.45, attack: 0.02, name: 'Rubs ' + (i + 1) })), squeak(1300, 1700, T.bite + 0.42, 0.14, 0.12),
  pop(500, T.pop, 0.8), crack(500, 90, T.pop, 0.2, 0.5), tone('sine', 1100, 300, T.pop + 0.03, 0.2, 0.25, { name: 'Falls' }), thump(150, 60, T.sit, 0.22, 0.85, { name: 'Bottom' }), tone('sine', 210, 150, T.sit + 0.02, 0.4, 0.28, { vib: 4, vibRate: 13, fade: 2, name: 'Bottom, wobble' }),
  [0, 1, 2, 3, 4, 5].flatMap(i => [crack(i % 2 ? 260 : 420, 80, T.sit + 0.16 + i * 0.13, 0.09, 0.42, { lp: 3500, lpTo: 900, name: 'Chews ' + (i + 1) }), voice(170, 140, T.sit + 0.16 + i * 0.13, 0.1, 0.2, 0.1, 0.35, { size: 0.7, name: 'Munch ' + (i + 1) })]),
  tone('sine', 230, 520, T.gulp, 0.07, 0.5, { fade: 0.7, name: 'Gulp' }), tone('sine', 480, 110, T.gulp + 0.07, 0.15, 0.7, { fade: 1.2, name: 'Gulp, down' }),
  voice(55, 85, T.full - 0.05, 0.42, 0.55, 0.05, 0.3, { size: 1.7, rough: 0.9, fade: 0.4, name: 'Belly' }), hiss(700, 4200, T.burp - 0.3, 0.27, 0.35, { attack: 0.22, hp: 500, name: 'Breath in' }), tone('sine', 300, 700, T.burp - 0.3, 0.27, 0.12, { attack: 0.2, name: 'Fills up' }),
  // BUUURP, letters pop out of it and land on a tune
  voice(128, 74, T.burp, 0.95, 1, 0.62, 0.35, { size: 1.35, rough: 0.85, fade: 0.35, drive: 0.3, name: 'Burp' }), tone('saw', 64, 40, T.burp, 0.9, 0.4, { rough: 1, lp: 800, lpTo: 300, fade: 0.4, name: 'Burp, belly' }),
  tone('saw', 210, 520, T.away + 0.05, T.top - T.away - 0.1, 0.13, { rough: 0.9, lp: 2400, fade: 0.5, attack: 0.05, name: 'Balloon' }),
  FIRE.map((at, i) => pop(300 + i * 35, at, 0.32)), order.flatMap((at, i) => [...pluck(SCALE[i], at, 0.32, 0.45), thump(200, 110, at, 0.07, 0.28, { name: 'Letter ' + (i + 1) })]),
  // On top, and once more
  thump(180, 80, T.top, 0.16, 0.7, { name: 'On top' }), [261.6, 329.6, 392, 523.25, 784].map((hz, i) => tone('triangle', hz, hz, T.top + i * 0.018, 1.1, 0.2, { fade: 3, name: 'Chord' })),
  voice(330, 520, T.oops, 0.1, 0.6, 0.55, 0.25, { size: 0.6, name: 'Hiccup' }), pop(700, T.oops + 0.02, 0.25),
  squeak(1250, 1900, T.oops + 1, 0.16, 0.2), [784, 1046.5].flatMap((hz, i) => pluck(hz, T.oops + 1.27 + i * 0.11, 0.3, 0.6)), ring(3136, T.oops + 1.3, 0.5, 0.1, { name: 'Wink' })
)];
