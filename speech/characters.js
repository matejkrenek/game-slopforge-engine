// Who speaks with what voice: extend({ characters }) = rows of a table edited in the Story view, half Voices.
// Row: { id, name, sex, color, pitch, speed, effect (voices.js), says: [ids in the tree of dialogues whose lines, with all under them, are theirs], group: true = many people, each gets a voice of their own from their name and the numbers of the row only shift it, women: [names in the group that are women, others are men when sex is 'any'] }
import { rowOf, rowsOf } from '../lib/tables.js';
import { roots, walk } from '../story/dialogues.js';
import { createSpeech } from './speech.js';
import { EFFECTS, SEXES, settle } from './voices.js';

const options = o => Object.entries(o);
export const CHARACTERS = {
  id: 'characters', name: 'Voices', one: 'Voice', view: 'story', rows: [], fields: [
    { k: 'sex', label: 'Man or woman', type: 'select', options: options(SEXES) },
    { k: 'color', label: 'Whose voice', type: 'range', min: 0, max: 100, step: 1, when: r => !r.group },
    { k: 'pitch', label: 'Pitch', type: 'range', min: -8, max: 8, step: 0.5 },
    { k: 'speed', label: 'Speed', type: 'range', min: 0.6, max: 1.6, step: 0.05 },
    { k: 'effect', label: 'Effect', type: 'select', options: options(EFFECTS) }
  ]
};
export const fresh = (id, name, says) => { const v = settle({}, name); return { id, name, sex: v.sex, color: Math.abs([...name].reduce((h, c) => h * 31 + c.codePointAt(0) | 0, 7)) % 101, pitch: 0, speed: 1, effect: 'none', says }; };

// The voice of a character, ready for speech.say(). name = whose it is in a group. An unknown character has a voice too, by its name
export function voiceOf(id, name = id) {
  const r = rowOf('characters', id);
  if (!r) return settle({}, name);
  if (!r.group) return settle(r, r.id);
  const own = settle({ sex: r.sex === 'any' && r.women ? r.women.includes(name) ? 'woman' : 'man' : r.sex, effect: r.effect }, name);
  return { ...own, pitch: own.pitch + (r.pitch ?? 0), speed: own.speed * (r.speed ?? 1) };
}
// The row of the character who says what is under this id in the tree of dialogues, the nearest one above it
export function speakerOf(dialogue) {
  const up = new Map(), rows = rowsOf('characters');
  walk(roots(), (n, parent) => up.set(n.id, parent?.id));
  for (let id = dialogue; id; id = up.get(id)) { const r = rows.find(r => r.says?.includes(id)); if (r) return r; }
  return null;
}

// One model for the whole page. SPEECH = what the game gave to extend({ speech }), see createSpeech
export const SPEECH = {};
let speech = null;
export const openSpeech = () => speech ??= SPEECH.pack ? createSpeech(SPEECH) : null;
