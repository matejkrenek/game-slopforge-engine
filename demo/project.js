// The engine without a game: editors with demo content. Also the smallest example of building a game on it
import { start, extend, createElement, VERSION } from '../engine.js';
import { bugs, screens2d } from './bugs.js';
import { screens3d } from './room.js';
import { screensDuel } from './duel.js';

const E = (type, name, a, x, y, w, h, more) => createElement(type, { name, a, x, y, w, h, ...more });
const K = (cam, target, fov = 40) => ({ cam, target, fov });
extend({
  views: [{ id: 'bugs', name: '2D demo', icon: 'pad', root: 'bugs', load: () => import('./bugs.js').then(m => m.createBugsView) },
    { id: 'room', name: '3D demo', icon: 'pad', root: 'room', load: () => import('./room.js').then(m => m.createRoomView) },
    { id: 'duel', name: '1v1 demo', icon: 'pad', root: 'duel', load: () => import('./duel.js').then(m => m.createDuelView) }],
  sprites: bugs,
  talkActions: { shop: 'Open the shop' },
  dialogues: [{ id: 'sheep', name: 'Sheep', kids: [
    { id: 'sheep-idle', name: 'Alone', note: 'Now and then, when nobody is near', lines: ['Baa.', 'Nice grass today.'] },
    { id: 'sheep-talk', name: 'Conversation', lines: ['Oh, a visitor.', 'Hello there.'], asks: [
      { id: 'sheep-from', ask: 'Where are you from?', lines: ['From the meadow behind the hill.'], asks: [{ id: 'sheep-hill', ask: 'What is behind the hill?', lines: ['I told you. The meadow.'] }] },
      { id: 'sheep-shop', ask: 'What do you sell?', lines: ['Wool. Only wool.'], do: 'shop' }
    ] }
  ] }],
  project: { hero: 'sheep', extras: ['crate-rare', 'knot'] },
  worlds: [{ id: 'demo', name: 'Demo world', seed: '1204', rules: { terrain: { size: 56 }, biomes: { mix: { meadow: 60, forest: 35, cliffs: 12 } } } }],
  screens: () => [{
    id: 'demo', name: 'Demo', under: '', pan: 0, music: '', v: VERSION,
    els: [
      E('image', 'Portrait', 'lt', 8, 8, 40, 40, { icon: 'live:sheep', frame: true }),
      E('bar', 'Health', 'lt', 50, 9, 116, 15, { value: 'hp', label: '{hp}' }),
      E('bar', 'Energy', 'lt', 50, 25, 86, 10, { value: 'energy', color: '#e0a83c' }),
      E('text', 'Heading', 'ct', 0, 4, 240, 28, { text: 'Demo', font: 'title', align: 0.5, edge: 'outline' }),
      E('slot', 'Roll', 'cb', -17, -14, 30, 30, { icon: 'icon:roll', cd: 'cd2', key: '2' }),
      E('slot', 'Spell', 'cb', 17, -14, 30, 30, { icon: 'icon:fire', cd: 'cd3', key: '3' })
    ].map((e, i) => ({ id: 'demo-' + i, ...e }))
  }, ...screens2d(), ...screens3d(), ...screensDuel()],
  cutscenes: [{
    id: 'demo', kind: 'cutscene', name: 'Sheep and crate', place: 'world:demo',
    actors: [
      { id: 'ov', model: 'sheep', name: 'Sheep', gear: {}, path: [{ t: 0, x: -4, z: 1, yaw: 1.5 }, { t: 3, x: -1.2, z: 0.4, yaw: 1.5 }], anims: [{ id: 'a1', t: 0, len: 3, anim: 'Walk' }, { id: 'a2', t: 3.4, len: 2, anim: 'Bleats' }], faces: [] },
      { id: 'be', model: 'crate-rare', name: 'Crate', gear: {}, path: [{ t: 0, x: 1.4, z: 0, yaw: -0.5 }], anims: [{ id: 'b1', t: 0, len: 4.2, anim: 'Idle' }, { id: 'b2', t: 4.2, len: 3, anim: 'Opens' }], faces: [] }
    ],
    camera: [{ id: 'k1', t: 0, len: 7.2, a: K([-1, 2.4, 9], [-1, 1, 0]), b: K([0.6, 1.8, 6], [0.2, 0.9, 0], 38), hand: 0.2 }],
    texts: [{ id: 'x1', t: 0.6, len: 2, text: 'Demo', big: true }],
    effects: [{ id: 'e1', t: 0, len: 1, fx: 'fromBlack' }], sounds: [], music: []
  }]
});
start();
