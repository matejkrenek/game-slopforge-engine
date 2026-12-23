// Effects and animations together with their sounds. An effect ({ parts, sound, vol }) or an animated sprite ({ frames, sound, vol }) says
// what is heard with it, both are chosen in the Sprites view. Every stage has it as stage.fx: fx.play(id, x, y), fx.stream(id, x, y, dt)
import { effectOf } from './particles.js';
import { spriteOf } from './sprites.js';

export function createFx(particles, sfx) {
  const lasting = new Map();   // key: { sound, loop, idle }
  // Its sound lasts for as long as this is called every step. level 0 to 1 = how strong it is: the volume, and a little of the pitch
  function hold(key, it, x, y, level = 1) {
    let l = lasting.get(key);
    if (l && l.sound !== it?.sound) { l.loop.stop(); lasting.delete(key); l = null; }
    if (!it?.sound || l?.idle === 0) return;   // more of the same in one step (two engines) sound as one
    const o = { x, y, vol: (it.vol ?? 1) * level, rate: 0.85 + 0.15 * level };
    if (l) { l.idle = 0; l.loop.set(o); } else lasting.set(key, { sound: it.sound, loop: sfx.loop(it.sound, o), idle: 0 });
  }
  const effect = id => typeof id === 'object' ? id : effectOf(id), once = (it, x, y) => { if (it?.sound) sfx.play(it.sound, { x, y, vol: it.vol ?? 1 }); };
  return {
    // One burst with its sound. o as in particles.play
    play(id, x, y, o) { particles.play(id, x, y, o); once(effect(id), x, y); },
    // Every step while it lasts (an engine, a drill), the sound lasts too. o as in particles.stream and level, see hold()
    stream(id, x, y, dt, o) { particles.stream(id, x, y, dt, o); const e = effect(id); hold('effect ' + (e?.id ?? id), e, x, y, o?.level); },
    // The sound of an animated sprite: animate() every step while a repeating one is shown, start() when one that stops at the end begins
    animate(id, x, y, level) { hold('sprite ' + id, spriteOf(id), x, y, level); },
    start(id, x, y) { once(spriteOf(id), x, y); },
    // Called by the stage after every step: what nobody asked for goes quiet
    step(dt) { for (const [key, l] of lasting) { if (l.idle > 0.07) { l.loop.stop(); lasting.delete(key); } l.idle += dt; } },
    clear() { for (const l of lasting.values()) l.loop.stop(); lasting.clear(); }
  };
}
