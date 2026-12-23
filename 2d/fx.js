// Effects and animations together with their sounds. An effect ({ parts, sound, vol }) or an animated sprite ({ frames, sound, vol }) says
// what is heard with it, both are chosen in the Sprites view. Every stage has it as stage.fx: fx.play(id, x, y), fx.stream(id, x, y, dt)
import { effectOf } from './particles.js';
import { spriteOf } from './sprites.js';

export function createFx(particles, sfx) {
  const lasting = new Map();   // key: { sound, loop, idle }
  // A sound lasts for as long as this is called every step
  function hold(key, sound, o) {
    let l = lasting.get(key);
    if (l && l.sound !== sound) { l.loop.stop(); lasting.delete(key); l = null; }
    if (!sound || l?.idle === 0) return;   // more of the same in one step (two engines) sound as one
    if (l) { l.idle = 0; l.loop.set(o); } else lasting.set(key, { sound, loop: sfx.loop(sound, o), idle: 0 });
  }
  // level 0 to 1 = how strong it is: the volume, and a little of the pitch
  const strong = (key, it, x, y, level = 1) => hold(key, it?.sound, { x, y, vol: (it?.vol ?? 1) * level, rate: 0.85 + 0.15 * level });
  const effect = id => typeof id === 'object' ? id : effectOf(id), once = (it, x, y) => { if (it?.sound) sfx.play(it.sound, { x, y, vol: it.vol ?? 1 }); };
  return {
    // One burst with its sound. o as in particles.play
    play(id, x, y, o) { particles.play(id, x, y, o); once(effect(id), x, y); },
    // Every step while it lasts (an engine, a drill), the sound lasts too. o as in particles.stream and level, see strong(). quiet: true = without the sound, the game plays it by hold()
    stream(id, x, y, dt, o) { particles.stream(id, x, y, dt, o); if (o?.quiet) return; const e = effect(id); strong('effect ' + (e?.id ?? id), e, x, y, o?.level); },
    // A sound that lasts while this is called every step, o as in sfx.loop. Several keys at once are tracks that the game mixes, like those of an engine
    hold,
    // The sound of an animated sprite: animate() every step while a repeating one is shown, start() when one that stops at the end begins
    animate(id, x, y, level) { strong('sprite ' + id, spriteOf(id), x, y, level); },
    start(id, x, y) { once(spriteOf(id), x, y); },
    // Called by the stage after every step: what nobody asked for goes quiet
    step(dt) { for (const [key, l] of lasting) { if (l.idle > 0.07) { l.loop.stop(); lasting.delete(key); } l.idle += dt; } },
    clear() { for (const l of lasting.values()) l.loop.stop(); lasting.clear(); }
  };
}
