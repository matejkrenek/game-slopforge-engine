// Building parts of sounds, shared by sounds.js and voices. Values are described by LAYER in synth.js
export const L = (wave, at, len, vol, more) => ({ wave, at, len, vol, ...more });
export const tone = (wave, from, to, at, len, vol, more) => L(wave, at, len, vol, { from, to, ...more });
export const thump = (from, to, at, len, vol, more) => tone('sine', from, to, at, len, vol, { speed: 3, fade: 2.5, name: 'Blow', ...more });
export const hiss = (lp, lpTo, at, len, vol, more) => L('noise', at, len, vol, { lp, lpTo, name: 'Noise', ...more });
export const swing = (top, at, len, vol, more) => L('noise', at, len, vol, { lp: top, lpTo: 250, follow: true, attack: len * 0.45, fade: 2, res: 0.45, hp: 150, name: 'Swing', ...more });
export const ring = (hz, at, len, vol, more) => tone('metal', hz, hz, at, len, vol, { fade: 4, name: 'Ringing', ...more });
export const crack = (from, to, at, len, vol, more) => tone('crackle', from, to, at, len, vol, { name: 'Crackle', ...more });
export const voice = (from, to, at, len, vol, mouth, mouthTo, more) => tone('voice', from, to, at, len, vol, { mouth, mouthTo, attack: 0.03, fade: 1.2, rough: 0.35, name: 'Voice', ...more });
export const notes = (wave, list, step, len, vol, more) => list.map((hz, i) => tone(wave, hz, hz, i * step, len, vol, { name: 'Tone ' + (i + 1), ...more }));
export const s = (id, name, master, ...layers) => ({ id, name, master, layers: layers.flat() });
