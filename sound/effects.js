// Sounds of a game in space: by id, louder when near, left or right by position. Includes the user's edits from the Sounds view.
// const sfx = createEffects({ reach: 600, side: 320 }); sfx.ears(x, y) every step; sfx.play('laser', { x, y, vol, rate })
import { FOLDERS, sounds } from './sounds.js';
import { createMixer } from './mixer.js';
import { openStore } from '../lib/store.js';

// reach = where a sound fades out, side = distance at which it is fully on one side, gap = the same sound at most once per this many seconds
export function createEffects({ reach = 600, side = 400, gap = 0.035 } = {}) {
  let own = new Map(), ex = 0, ey = 0, loud = 1, muted = false;
  const last = new Map(), base = new Map(sounds.map(s => [s.id, s])), mixer = createMixer(id => own.get(id) ?? base.get(id));
  openStore(list => { own = new Map(list.map(s => [s.id, s])); }, () => {}, 'sounds', c => typeof c?.name === 'string' && Array.isArray(c.layers) && c.layers.length > 0);
  // Without x the sound has no place
  const heard = ({ x, y = ey, vol = 1, ...o }) => {
    if (x === undefined) return { ...o, vol };
    const k = Math.max(0, 1 - Math.hypot(x - ex, y - ey) / reach);
    return { ...o, vol: vol * k * k, pan: Math.max(-0.85, Math.min(0.85, (x - ex) / side)) };
  };
  return {
    ears(x, y) { ex = x; ey = y; },
    prepare: ids => mixer.prepare(ids),   // computes the waves ahead
    // o: { x, y, vol, rate (pitch) }
    play(id, o = {}) {
      const now = performance.now() / 1000, h = heard(o);
      if (h.vol < 0.02 || now - (last.get(id) ?? -1) < gap) return;
      last.set(id, now);
      mixer.play(id, h);
    },
    // A lasting sound: const l = sfx.loop('engine', { x, y, vol }); l.set({ x, y, vol, rate }) as it changes; l.stop()
    loop(id, o = {}) { let all = { vol: 1, ...o }; const l = mixer.loop(id, heard(all)); return { set(next) { all = { ...all, ...next }; l.set(heard(all)); }, stop: l.stop }; },
    nameOf: id => (own.get(id) ?? base.get(id))?.name ?? id,
    // All sounds to choose from: [[folder, [[id, name]]]], the user's own ones at the end
    folders() { const mine = [...own.values()].filter(s => !base.has(s.id)); return [...Object.entries(FOLDERS), ...(mine.length ? [['Own', mine]] : [])].map(([name, list]) => [name, list.map(s => [s.id, own.get(s.id)?.name ?? s.name])]); },
    volume(v) { loud = v; if (!muted) mixer.volume(v); },
    mute(on) { muted = on; mixer.volume(on ? 0 : loud); },   // a pause: lasting sounds go on silently
    stop() { mixer.stopLoops(); mixer.stop(); }
  };
}
