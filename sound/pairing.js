// Default pairing of sounds with animations. User edits are in the artifact database, collection `cues`, and win.
// Animation: [loop length, [[time, sound, volume]], { idle: true = the character makes sounds by itself }]
// A sound is an id from sounds.js, or a role '@attack': it takes the sound of that character (<model>-attack). '@swing' depends on the weapon in hand.
import { sounds } from './sounds.js';
import { CHEST_PAIRS, CHEST_SOUNDS } from './crates.js';

const known = new Set(), exists = { has: id => { if (known.size !== sounds.length) for (const s of sounds) known.add(s.id); return known.has(id); } };
export const beats = (from, step, n, id, vol) => Array.from({ length: n }, (_, i) => [+(from + i * step).toFixed(3), id, vol]);

// Animations of characters of type `enemy` and steps by character (null = no steps), filled by the game: extend({ cues, steps })
export const ENEMY = {}, STEPS = {};
const PAIRS = {
  sheep: {
    'Idle': [8, [], { idle: true }],
    'Walk': [Math.PI / 3, [], { idle: true }],
    'Run': [Math.PI * 4 / 3, [[0.3, '@hop', 0.6]]],
    'Graze': [3.6, [[0, 'sheep-chew', 0.8], [1.8, 'sheep-chew', 0.8]]],
    'Bleats': [2, [[0.2, 'sheep', 1]]],
    'Jump': [1 / 1.1, [[0.3, 'jump', 0.6], [0.32, '@hop', 0.7], [0.82, 'landing', 0.6]]],
    'Dance': [4, [[0.2, '@laugh', 0.8], ...beats(1.25, 0.5, 5, '@hop', 0.5)]],
    'Shake off': [3, [[0.15, 'shakeOff', 0.9], [1.7, '@pant', 0.8]]]
  }
};

export const ROLES = {
  '@swing': 'Swing by weapon', '@attack': 'Attack', '@hop': 'Grunt', '@roar': 'Roar', '@raging': 'Rage', '@pain': 'Pain', '@death': 'Death',
  '@laugh': 'Laughter', '@mumble': 'Mumbling', '@swear': 'Swears', '@ask': 'Asks', '@growl': 'Growl', '@pant': 'Panting', '@yawn': 'Yawn'
};
export const isBeing = model => model.type === 'enemy' || model.id in PAIRS;
// Voices of a model: all sounds prefixed with its id
export const voicesOf = model => sounds.filter(s => s.id.startsWith(model.id + '-') || model.id === 'sheep' && s.id === 'sheep').map(s => s.id);
const LOUD = /-(roar|raging|attack|hop|pain|death|cheer)$/;
export const idleOf = model => voicesOf(model).filter(id => !LOUD.test(id));

// Role to an actual sound, '' = the character has none
export function resolve(ref, model, gear = {}) {
  if (!ref?.startsWith('@')) return ref ?? '';
  if (ref === '@swing') return !gear.weapon ? 'swing-light' : gear.weapon.hands === 2 ? 'swing-heavy' : 'swing-sword';
  const id = model.id + '-' + ref.slice(1);
  return exists.has(id) ? id : '';
}
// custom = length of a custom animation, not given for built-in ones
export function defaults(model, anim, custom) {
  const [length, cues, { idle = false } = {}] = (model.type === 'enemy' ? ENEMY : PAIRS[model.id] ?? CHEST_PAIRS[model.id])?.[anim] ?? [custom ?? model.fx?.[anim]?.length ?? 4, []];
  const step = !isBeing(model) ? '' : model.id in STEPS ? STEPS[model.id] ?? '' : 'step-grass';
  return { length, cues: cues.map(([t, s, v = 1]) => ({ t, s, v })), step, swing: custom && isBeing(model) ? '@swing' : '', idle };
}

// Sounds of the items themselves (Armor and Weapons tabs)
const MAGIC = ['charging', 'fireball', 'lightning', 'ice', 'healing', 'leech', 'summon'], BOW = ['bow-draw', 'bow-shot', 'hit-slash', 'hit-wood'];
export function itemSounds(m) {
  if (m.type === 'crate') return CHEST_SOUNDS;
  if (m.type === 'weapon') {
    if (m.hit?.spell || /wand|staff|staves/i.test(m.kind + ' ' + m.name)) return [...MAGIC, 'swing-light'];
    if (/bow/i.test(m.kind + ' ' + m.name)) return BOW;
    if (m.hit?.move === 'shot') return ['explosion', 'hit-body', 'hit-wood'];
    return [...(m.hands === 2 ? ['swing-heavy', 'crushing-blow'] : ['swing-sword', 'swing-light', 'draw-sword']), 'windmill', 'hit-slash', 'hit-body', 'hit-metal', 'hit-wood'];
  }
  if (m.type === 'shield') return ['block-shield', 'hit-metal', 'hit-wood', 'wear-armor'];
  return m.parts ? ['wear-armor', 'hit-metal', ...(m.type === 'boots' ? ['step-stone', 'step-heavy', 'step-grass'] : ['hit-body'])] : ['pickup', 'roll', 'landing', 'break'];
}

// A hit (the `impact` event): by wound and material
const BLOW = { fire: 'explosion', lightning: 'lightning', rock: 'crushing-blow' }, HIT = { metal: 'hit-metal', wood: 'hit-wood', stone: 'crushing-blow', bone: 'broken-bone' };
export const hitSound = ({ how, material }) => BLOW[how] ?? HIT[material] ?? (how === 'blunt' ? 'hit-body' : 'hit-slash');
