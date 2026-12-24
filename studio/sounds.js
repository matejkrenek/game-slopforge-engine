// Sounds of the logo of the studio, in the order they are heard: the hall wakes up, three slams, the camera flies away. A game adds them by extend({ soundFolders: { 'Studio': studioSounds } })
import { hiss, ring, s, thump, tone } from '../sound/parts.js';

export const IDS = { hall: 'studio-hall', slams: 'studio', dive: 'studio-dive' };
export const studioSounds = [
  s('studio-hall', 'Logo of the studio, the hall wakes up', { vary: 0, vol: 0.7, crush: 0.1, room: 0.45, roomSize: 0.8 }, [0.3, 0.75, 1.2].flatMap((at, i) => [thump(210, 80, at, 0.12, 0.8, { drive: 0.3, name: 'Switch ' + (i + 1) }), ring(290 + i * 40, at, 0.5, 0.22, { name: 'Lamp ' + (i + 1) })]), tone('saw', 27.5, 55, 0, 1.75, 0.4, { attack: 1.2, fade: 0, lp: 160, lpTo: 900, rough: 0.2, name: 'Fan' }), hiss(200, 2600, 0, 1.7, 0.3, { attack: 1.5, fade: 0, name: 'Air' }), hiss(1500, 2600, 0.2, 0.02, 0.3, { times: 12, every: 0.12, hp: 500, name: 'Gears' })),
  s('studio', 'Logo of the studio', { vary: 0, vol: 0.9, crush: 0.15, room: 0.4, roomSize: 0.8 }, ...[0.3, 0.95, 1.55].flatMap((at, i) => [thump(150 - i * 25, 34 - i * 5, at, 0.4 + i * 0.5, 1, { drive: 0.4, name: 'Slam ' + (i + 1) }), hiss(5000, 300, at, 0.12 + i * 0.1, 0.5, { name: 'Dust ' + (i + 1) })]), tone('saw', 55, 54, 1.55, 2, 0.35, { fade: 1.1, lp: 1400, lpTo: 160, name: 'Chord, root' }), tone('saw', 82.4, 82, 1.55, 2, 0.25, { fade: 1.1, lp: 1400, lpTo: 200, name: 'Chord, fifth' })),
  s('studio-dive', 'Logo of the studio, the camera flies away', { vary: 0, vol: 0.7, crush: 0.1, room: 0.3, roomSize: 0.8 }, hiss(300, 7000, 0, 1, 0.6, { attack: 0.75, fade: 1.5, name: 'Rush' }), tone('saw', 55, 165, 0, 0.95, 0.3, { attack: 0.7, fade: 1, lp: 300, lpTo: 2400, name: 'Pull' }), thump(110, 28, 0.85, 0.9, 0.8, { name: 'Dark' }))
];
