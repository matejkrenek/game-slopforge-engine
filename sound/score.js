// Music that follows how much is going on. Situations of one song with a `level` (0 = nothing happens, 1 = the worst) are its steps, everything between two steps is mixed from both.
//   const score = createScore(); score.play('hall'); score.level(0.6) every frame; score.play('street') = into another song, slowly
import { SITUATIONS, createMusic } from './music.js';
import { openStore } from '../lib/store.js';
import { onSound, soundAllowed } from './allowed.js';

const { abs, exp, min, max } = Math;
const EVERY = 0.4, FINE = 0.015;   // s between two changes of the mix, the smallest change worth it

// The mix of a song at a level, null = no situation of it has one. edits = mixes changed in the Sounds view by the id of the situation
export function mixAt(song, level, situations = SITUATIONS, edits = {}) {
  const steps = situations.filter(s => s.mix.song === song && Number.isFinite(s.level)).sort((a, b) => a.level - b.level);
  if (!steps.length) return null;
  const up = steps.find(s => s.level >= level) ?? steps.at(-1), down = steps.findLast(s => s.level <= level) ?? steps[0];
  const a = { ...down.mix, ...edits[down.id] }, b = { ...up.mix, ...edits[up.id] }, k = up === down ? 0 : (level - down.level) / (up.level - down.level), mix = { song };
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key === 'song') continue;
    const x = a[key] ?? 0, y = b[key] ?? 0;
    mix[key] = key === 'tone' ? x * (y / x) ** k : x + (y - x) * k;   // treble in octaves, so that it opens evenly
  }
  return mix;
}

// rise, fall = seconds in which the level follows up and down, blend = seconds one song takes to go into another, keep = songs in memory (a minute with six stems is about 120 MB)
export function createScore({ rise = 2, fall = 8, blend = 8, keep = 2 } = {}) {
  const music = createMusic({ keep }), off = new AbortController();
  let edits = {}, song = null, wanted = 0, now = 0, heard = -1, wait = 0, on = false, asked = false, loud = 0.8;
  openStore(list => { edits = Object.fromEntries(list.map(d => [d.situation, d.mix])); if (song) send(1); }, () => {}, 'sounds', d => d?.kind === 'music' && !!d.mix);
  // At once where the browser allows it, otherwise after the first click or key
  const wake = () => { if (on && song && !asked && soundAllowed()) { asked = true; music.play().catch(e => { console.error(e); asked = false; }); } };
  const deaf = onSound(wake);
  for (const type of ['pointerup', 'keydown']) addEventListener(type, wake, { capture: true, signal: off.signal });
  document.addEventListener('visibilitychange', () => music.volume(document.hidden ? 0 : loud), { signal: off.signal });
  function send(seconds) {
    const mix = mixAt(song, now, SITUATIONS, edits);
    if (!mix) return;
    // While another song still comes in, a change must not cut the old one off
    music.linger(music.song && music.song !== song ? blend : seconds);
    music.set({ mix });
    heard = now; wait = EVERY;
  }
  return {
    get song() { return song; }, get now() { return now; },
    // Into a song by its id, at a level at once if it is given. The same song goes on
    play(id, level) {
      if (level !== undefined) wanted = now = level;
      on = true;
      if (id !== song) { song = id; send(blend); }
      wake();
    },
    level(k) { wanted = max(0, min(1, k)); },
    // Every frame, real seconds
    update(dt) {
      now += (wanted - now) * (1 - exp(-dt / (wanted > now ? rise : fall)));
      if ((wait -= dt) <= 0 && song && abs(now - heard) > FINE) send(2);
    },
    // Loads a song ahead
    prepare(id) { const s = SITUATIONS.find(s => s.mix.song === id); if (s && asked) music.prepare([s.id]); },
    muffle: music.muffle,
    volume(v) { loud = v; if (!document.hidden) music.volume(v); },
    stop() { on = asked = false; music.stop(); },
    dispose() { off.abort(); deaf(); this.stop(); }
  };
}
