// Default sounds by folder. Sound: { id, name, layers: [layer], master }, values and defaults in synth.js (LAYER, MASTER).
// Game sounds are added by extend({ soundFolders }).
// Do not change ids: user edits and folder placement are stored by them.
import { L, tone, thump, hiss, swing, ring, crack, voice, notes, s } from './parts.js';
import { CHESTS } from './crates.js';
import { SHEEP } from './sheep.js';

export const FOLDERS = {
  'Swings': [
    s('swing-light', 'Light swing', {}, swing(5200, 0, 0.2, 0.9, { hp: 700 })),
    s('swing-sword', 'Sword swing', {}, swing(4200, 0, 0.28, 0.9, { hp: 400 }), ring(2100, 0.06, 0.3, 0.08, { attack: 0.05 })),
    s('swing-heavy', 'Heavy swing', { crush: 0.3 }, swing(1500, 0, 0.45, 1, { res: 0.6 }), tone('sine', 70, 130, 0, 0.4, 0.35, { attack: 0.18, name: 'Depth' })),
    s('windmill', 'Windmill', {}, swing(2600, 0, 0.3, 0.9, { times: 5, every: 0.24 })),
    s('bow-draw', 'Draw a bow', {}, tone('saw', 70, 210, 0, 0.6, 0.35, { rough: 0.9, attack: 0.15, fade: 0.7, lp: 1400, lpTo: 2600, res: 0.6, name: 'Creaking' })),
    s('bow-shot', 'Bow shot', { crush: 0.15 }, tone('triangle', 190, 120, 0, 0.22, 0.9, { vib: 1.5, vibRate: 28, name: 'Bowstring' }), swing(6500, 0.02, 0.24, 0.6, { hp: 900 })),
    s('draw-sword', 'Drawing a sword', {}, hiss(3000, 11000, 0, 0.28, 0.45, { attack: 0.12, fade: 1, hp: 1800, res: 0.5 }), ring(1650, 0.2, 0.8, 0.4))
  ],
  'Hits': [
    s('hit-body', 'Body hit', { crush: 0.35 }, thump(190, 50, 0, 0.2, 1, { drive: 0.3 }), hiss(2200, 300, 0, 0.13, 0.7)),
    s('hit-slash', 'Flesh cut', { crush: 0.3 }, hiss(7000, 700, 0, 0.09, 0.8, { hp: 600 }), thump(160, 55, 0.01, 0.16, 0.8), crack(260, 60, 0.03, 0.2, 0.7, { lp: 1800, lpTo: 700 })),
    s('hit-metal', 'Metal on metal', {}, ring(880, 0, 0.7, 0.6), ring(1340, 0, 0.45, 0.4), hiss(12000, 4000, 0, 0.05, 0.6, { hp: 2000 })),
    s('block-shield', 'Shield block', { crush: 0.3 }, thump(220, 80, 0, 0.18, 0.9), hiss(1400, 300, 0, 0.1, 0.8), ring(410, 0, 0.35, 0.35)),
    s('hit-wood', 'Wood hit', { crush: 0.25 }, tone('triangle', 420, 260, 0, 0.09, 0.9, { fade: 4, name: 'Wood' }), tone('square', 900, 500, 0, 0.04, 0.25, { name: 'Knock' }), hiss(3000, 600, 0, 0.06, 0.6)),
    s('crushing-blow', 'Crushing blow', { crush: 0.4, room: 0.25, roomSize: 0.4 }, thump(150, 28, 0, 0.6, 1, { drive: 0.45 }), hiss(3500, 150, 0, 0.35, 0.9), crack(420, 30, 0.05, 0.6, 0.7, { lp: 3000, lpTo: 600 })),
    s('kick', 'Kick', { crush: 0.35 }, swing(2400, 0, 0.12, 0.4), thump(240, 60, 0.09, 0.16, 1, { drive: 0.35 }), hiss(1800, 300, 0.09, 0.08, 0.7)),
    s('broken-bone', 'Broken bone', { crush: 0.3 }, crack(900, 80, 0, 0.12, 1, { hp: 500 }), thump(300, 90, 0, 0.08, 0.6), crack(200, 40, 0.1, 0.18, 0.6, { hp: 700 }))
  ],
  'Motion': [
    s('slide', 'Slide', { crush: 0.2 }, hiss(2200, 700, 0, 0.95, 0.7, { attack: 0.08, fade: 1.2, hp: 250 }), crack(220, 60, 0, 0.9, 0.5, { hp: 700, fade: 1.5 })),
    s('shakeOff', 'Shaking off', {}, swing(2600, 0, 0.13, 0.6, { times: 9, every: 0.12, hp: 400 })),
    s('step-grass', 'Step on grass', { vary: 2, vol: 0.6 }, hiss(3200, 900, 0, 0.11, 0.6, { attack: 0.02, hp: 500 }), crack(300, 60, 0.02, 0.1, 0.3, { hp: 900 }), thump(110, 60, 0, 0.07, 0.4)),
    s('step-stone', 'Step on stone', { vary: 2, vol: 0.6 }, thump(210, 90, 0, 0.06, 0.8), hiss(5000, 1200, 0, 0.05, 0.6, { hp: 400 })),
    s('step-heavy', 'Giant step', { vary: 1.5, crush: 0.35, room: 0.12 }, thump(95, 30, 0, 0.4, 1, { drive: 0.3 }), hiss(700, 150, 0, 0.2, 0.7)),
    s('jump', 'Jump', {}, tone('square', 170, 420, 0, 0.16, 0.35, { fade: 1.5, lp: 2500, lpTo: 1500, name: 'Hop' }), swing(2200, 0, 0.18, 0.35)),
    s('landing', 'Landing', { crush: 0.3 }, thump(140, 45, 0, 0.18, 1), hiss(1500, 250, 0, 0.16, 0.6)),
    s('roll', 'Roll', {}, hiss(900, 400, 0, 0.13, 0.7, { attack: 0.05, times: 3, every: 0.13 }), thump(100, 60, 0.12, 0.1, 0.5, { times: 2, every: 0.18 })),
    s('dodge', 'Dodge', {}, swing(1900, 0, 0.22, 0.8, { attack: 0.04 }), hiss(2500, 500, 0.14, 0.09, 0.3, { hp: 300 }))
  ],
  'Spells': [
    s('charging', 'Recharge', { crush: 0.3, room: 0.15 }, tone('saw', 70, 420, 0, 0.75, 0.4, { attack: 0.6, fade: 0.6, rough: 0.4, lp: 500, lpTo: 3500, res: 0.5, name: 'Tension' }), crack(30, 260, 0, 0.75, 0.5, { attack: 0.5, fade: 0.5, hp: 1500 })),
    s('fireball', 'Fireball', { crush: 0.3, room: 0.15 }, hiss(500, 3200, 0, 0.75, 0.8, { attack: 0.3, fade: 1.3, res: 0.4 }), tone('saw', 60, 160, 0, 0.7, 0.35, { attack: 0.3, rough: 0.7, lp: 900, lpTo: 500, name: 'Hum' }), crack(60, 220, 0.1, 0.7, 0.5, { hp: 900 })),
    s('explosion', 'Explosion', { crush: 0.45, room: 0.35, roomSize: 0.6 }, thump(130, 24, 0, 0.9, 1, { drive: 0.5 }), hiss(6000, 120, 0, 0.9, 1, { drive: 0.3 }), crack(500, 20, 0.08, 1, 0.6, { lp: 4000, lpTo: 800 })),
    s('lightning', 'Lightning', { crush: 0.4, room: 0.35, roomSize: 0.7 }, hiss(14000, 900, 0, 0.35, 0.9, { hp: 500 }), tone('saw', 1800, 70, 0, 0.25, 0.5, { rough: 1, drive: 0.6, name: 'Discharge' }), crack(900, 40, 0.03, 0.6, 0.8, { hp: 1200 }), thump(80, 30, 0.05, 0.8, 0.8)),
    s('ice', 'Ice', { crush: 0.1, room: 0.4, roomSize: 0.6 }, ring(2400, 0, 0.6, 0.35), ring(3150, 0.05, 0.5, 0.25), crack(700, 60, 0, 0.35, 0.6, { hp: 3000 })),
    s('healing', 'Healing', { crush: 0.1, room: 0.4, roomSize: 0.7, vary: 0 }, notes('triangle', [523, 659, 784, 1047], 0.09, 0.55, 0.35, { attack: 0.03, vib: 0.15 })),
    s('summon', 'Summoning', { crush: 0.35, room: 0.4, roomSize: 0.8 }, tone('saw', 45, 95, 0, 1.6, 0.5, { attack: 0.9, rough: 0.6, lp: 300, lpTo: 1600, res: 0.5, name: 'Darkness' }), voice(75, 110, 0.2, 1.4, 0.4, 0, 0.35, { size: 1.4, attack: 0.7, rough: 0.6 }), hiss(400, 5000, 0.4, 1.2, 0.3, { attack: 0.9, fade: 1, res: 0.6 })),
    s('leech', 'Life drain', { crush: 0.3, echo: 0.3, echoTime: 0.14 }, tone('sine', 620, 110, 0, 1.1, 0.6, { vib: 1.6, vibRate: 11, attack: 0.1, fade: 1, name: 'Suction' }), hiss(3500, 300, 0, 1.1, 0.4, { attack: 0.3, fade: 1, res: 0.75 })),
    s('earthquake', 'Earthquake', { crush: 0.45, room: 0.2 }, thump(110, 26, 0, 0.7, 1, { drive: 0.4 }), hiss(320, 90, 0, 1.8, 1, { attack: 0.1, fade: 1.3, drive: 0.5 }), crack(140, 25, 0.1, 1.6, 0.7, { lp: 1800, lpTo: 500 })),
    s('rage', 'Rage', { crush: 0.4, room: 0.25 }, voice(95, 190, 0, 1.3, 0.8, 0.3, 0.6, { rough: 1, size: 1.25, attack: 0.5, drive: 0.4, fade: 0.8 }), tone('saw', 50, 110, 0, 1.3, 0.4, { attack: 0.8, lp: 400, lpTo: 2000, name: 'Tension' }))
  ],
  'Items': [
    s('coins', 'Coin', { crush: 0.15 }, tone('square', 988, 988, 0, 0.08, 0.35, { fade: 0.5, name: 'Tone 1' }), tone('square', 1319, 1319, 0.08, 0.35, 0.35, { fade: 2.5, name: 'Tone 2' })),
    s('pickup', 'Pick up an item', { crush: 0.2 }, tone('triangle', 420, 840, 0, 0.13, 0.8, { fade: 1.5, name: 'Clink' }), hiss(4000, 2000, 0, 0.05, 0.3, { hp: 800 })),
    s('wear-armor', 'Put armor on', { crush: 0.25 }, ring(620, 0, 0.22, 0.4), hiss(2600, 700, 0, 0.14, 0.7), ring(840, 0.13, 0.25, 0.35), thump(170, 80, 0.13, 0.12, 0.7)),
    s('chest', 'Open a chest', { room: 0.2 }, tone('saw', 95, 175, 0, 0.55, 0.45, { rough: 0.8, lp: 1600, lpTo: 2400, res: 0.6, attack: 0.06, fade: 0.8, name: 'Creaking' }), thump(150, 60, 0.55, 0.16, 1), hiss(1500, 400, 0.55, 0.1, 0.5)),
    s('potion', 'Drink potion', {}, tone('sine', 240, 620, 0, 0.09, 0.8, { times: 4, every: 0.15, fade: 1.5, attack: 0.01, name: 'Glow' }), hiss(900, 500, 0, 0.08, 0.25, { times: 4, every: 0.15 })),
    s('break', 'Break a vessel', { crush: 0.2 }, hiss(9000, 2000, 0, 0.12, 0.7, { hp: 1200 }), crack(420, 40, 0, 0.5, 0.8, { hp: 1500 }), ring(1900, 0, 0.25, 0.3), ring(2700, 0.09, 0.2, 0.2))
  ],
  'Crates': CHESTS,
  'Interface': [
    s('hover', 'Hover', { vary: 1, vol: 0.35 }, tone('triangle', 900, 1100, 0, 0.03, 0.6, { name: 'Knock' })),
    s('open-window', 'Open a window', { vary: 0, vol: 0.6 }, hiss(1200, 4500, 0, 0.16, 0.4, { attack: 0.08, res: 0.3, hp: 300 }), tone('triangle', 260, 520, 0.02, 0.16, 0.6, { fade: 1.5, name: 'Up' })),
    s('close-window', 'Close a window', { vary: 0, vol: 0.6 }, hiss(4000, 900, 0, 0.14, 0.4, { attack: 0.03, res: 0.3, hp: 300 }), tone('triangle', 480, 240, 0, 0.14, 0.6, { fade: 1.5, name: 'Down' })),
    s('charged', 'Recharged', { vary: 0, vol: 0.6 }, notes('triangle', [880, 1319], 0.06, 0.16, 0.6, { fade: 2 })),
    s('heart', 'Heartbeat', { vary: 0 }, thump(85, 40, 0, 0.16, 1, { times: 3, every: 0.62 }), thump(70, 35, 0.2, 0.2, 0.8, { times: 3, every: 0.62 })),
    s('horn', 'War horn', { vary: 0, room: 0.35, roomSize: 0.7, crush: 0.25 }, tone('saw', 98, 147, 0, 0.35, 0.5, { attack: 0.06, fade: 0, lp: 500, lpTo: 1300, name: 'Rise' }), tone('saw', 147, 146, 0.34, 1.1, 0.6, { attack: 0.01, fade: 0.8, vib: 0.2, lp: 1300, lpTo: 600, name: 'Horn' })),
    s('click', 'Click', { vary: 0, vol: 0.6 }, tone('square', 700, 500, 0, 0.035, 0.6, { name: 'Click' })),
    s('confirm', 'Confirm', { vary: 0, vol: 0.6 }, notes('square', [523, 784], 0.07, 0.14, 0.5, { fade: 1.5, lp: 4000 })),
    s('back', 'Undo', { vary: 0, vol: 0.6 }, notes('square', [523, 349], 0.07, 0.14, 0.5, { fade: 1.5, lp: 3000 })),
    s('error', 'Error', { vary: 0, vol: 0.6, crush: 0.35 }, tone('square', 130, 120, 0, 0.11, 0.7, { times: 2, every: 0.15, fade: 0.5, lp: 2000, name: 'Buzz' })),
    s('new-level', 'New level', { vary: 0, room: 0.25 }, notes('square', [392, 523, 659, 784, 1047], 0.1, 0.32, 0.3, { fade: 1.8, lp: 5000 })),
    s('game-over', 'Game over', { vary: 0, room: 0.3, crush: 0.3 }, notes('square', [392, 330, 262, 196], 0.22, 0.45, 0.35, { fade: 1.5, lp: 2500, vib: 0.3 }))
  ],
  'Animals': [
    s('sheep', 'Sheep', { vary: 2 }, voice(390, 330, 0, 0.75, 0.9, 0.72, 0.65, { vib: 1.4, vibRate: 9, rough: 0.25, size: 0.85, attack: 0.06, fade: 0.7 })),
    ...SHEEP,
    s('wolf', 'Wolf howl', { room: 0.45, roomSize: 0.8, crush: 0.15 }, voice(240, 520, 0, 0.6, 0.6, 0.05, 0.12, { attack: 0.15, fade: 0, rough: 0.1, speed: 2 }), voice(520, 380, 0.594, 1.3, 0.6, 0.12, 0.02, { attack: 0.005, fade: 1, rough: 0.1, vib: 0.3 })),
    s('spider', 'Spider', { crush: 0.25 }, tone('crackle', 45, 90, 0, 0.6, 0.9, { hp: 2000, name: 'Little legs' }), hiss(8000, 5000, 0.1, 0.5, 0.25, { hp: 3000, attack: 0.1 }))
  ]
};
export const sounds = Object.values(FOLDERS).flat();
export const places = {};
// A folder that already exists gets the new sounds at its end, a sound with the id of a default one replaces it
export function addSounds(folders) {
  for (const [name, list] of Object.entries(folders)) {
    const ids = new Set(list.map(x => x.id)), keep = x => !ids.has(x.id);
    for (const f of Object.keys(FOLDERS)) { FOLDERS[f] = FOLDERS[f].filter(keep); places[f] = FOLDERS[f].map(x => x.id); }
    FOLDERS[name] = [...(FOLDERS[name] ?? []), ...list];
    places[name] = FOLDERS[name].map(x => x.id);
    sounds.splice(0, sounds.length, ...sounds.filter(keep), ...list);
  }
}
// Leaves only what the interface itself needs, for projects that start from nothing
const BASIC = ['hover', 'open-window', 'close-window', 'click', 'confirm', 'back', 'error'];
export function clearSounds() {
  const kept = FOLDERS.Interface.filter(x => BASIC.includes(x.id));
  for (const name of Object.keys(FOLDERS)) { delete FOLDERS[name]; delete places[name]; }
  sounds.length = 0;
  addSounds({ Interface: kept });
}
for (const [name, list] of Object.entries(FOLDERS)) places[name] = list.map(x => x.id);

// New layers offered in the editor
export const PARTS = {
  'Blow': thump(180, 50, 0, 0.2, 0.9), 'Swing': swing(3200, 0, 0.3, 0.8), 'Noise': hiss(4000, 600, 0, 0.2, 0.6), 'Tone': tone('square', 440, 440, 0, 0.2, 0.4, { name: 'Tone' }),
  'Voice': voice(200, 150, 0, 0.35, 0.8, 0.3, 0.6), 'Metal': ring(900, 0, 0.6, 0.5), 'Crackle': crack(300, 40, 0, 0.4, 0.8)
};
