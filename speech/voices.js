// What a voice is and how everybody gets one of their own.
// Voice, all of it optional: { sex: 'man' | 'woman' | 'any', color: 0 to 100 = which of the endless voices of that sex, pitch: semitones, speed: 1 = usual, effect: one of EFFECTS }
// What is missing is made up from the name, always the same for the same name
export const SEXES = { any: 'By the name', man: 'Man', woman: 'Woman' };
export const EFFECTS = { none: 'None', radio: 'Radio', machine: 'Machine', cave: 'Large space', double: 'Two at once' };
const VOICES = { woman: [0, 1, 2, 3, 4], man: [5, 6, 7, 8, 9] };   // of the model
const PITCH = 1.5;   // how far up and down the made up pitch goes (semitones), what the voices themselves differ in comes on top

export function hashOf(text) { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619); h = Math.imul(h ^ h >>> 15, 2246822507); return (h ^ h >>> 13) >>> 0; }
const part = (text, salt) => hashOf(salt + ':' + text) / 4294967296;

// Shares of the voices of the model, mostly of one or two of them so that people differ. seed = anything
function mixOf(sex, seed) {
  const from = VOICES[sex], raw = from.map(v => (0.02 + part(seed, 'voice' + v)) ** 5), sum = raw.reduce((a, b) => a + b), mix = new Array(10).fill(0);
  from.forEach((v, i) => { mix[v] = Math.round(raw[i] / sum * 1000) / 1000; });
  return mix;
}
// The complete voice: { mix, pitch, speed, effect, sex }
export function settle(voice = {}, name = '') {
  const given = voice.color ?? '', seed = given === '' ? name : 'color ' + given, sex = VOICES[voice.sex] ? voice.sex : part(name, 'sex') < 0.5 ? 'woman' : 'man';
  return { sex, mix: mixOf(sex, seed), pitch: voice.pitch ?? Math.round((part(name, 'pitch') * 2 - 1) * PITCH * 10) / 10, speed: voice.speed ?? Math.round((0.95 + part(name, 'speed') * 0.15) * 100) / 100, effect: EFFECTS[voice.effect] ? voice.effect : 'none' };
}
