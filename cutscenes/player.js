// Cutscene player: picture and sound on a shared clock. Used by the editor and by games.
// Game: await playCutscene(element, models, cutscene, { world, hero })   // Escape, Enter, space or a click skips it
import { createStage } from './stage.js';
import { openContent, createSound, soundEvents, soundPlan } from './sounds.js';
import { resolve } from '../sound/pairing.js';
import { HIDDEN, lengthOf, active } from './timing.js';

export function createCutscenePlayer(host, models, { onTick, onEnd, onContent, manual = () => false, world = null } = {}) {
  let content = null;
  const stage = createStage(host, models, id => world?.id === id ? world : content.worlds().find(w => w.id === id));
  let cut = null, t = 0, playing = false, dirty = true, on = true, events = [], last = 0, walked = 0;
  content = openContent(() => { if (cut) api.load(cut); onContent?.(); });
  const sound = createSound(content);
  const talk = id => {
    for (let i = events.length - 1; i >= 0; i--) { const v = events[i]; if (v.who === id && v.t <= t && t < v.t + 6) return sound.level(v.id, t - v.t); }
    return 0;
  };
  // Steps and swings are reported by the particles (lib/fx.js); here they belong to a cutscene actor, not to the model in the Models view
  const live = (key, vol) => ev => {
    if (!stage.acting) return;
    ev.stopImmediatePropagation();
    const a = cut.actors.find(x => x.id === stage.acting), actor = stage.actors.get(a.id), clip = active(a.anims, t);
    if (!playing || clip?.quiet) return;
    const now = performance.now();
    if (key === 'step') { if (now - walked < 60) return; walked = now; }
    const id = resolve(soundPlan(content, actor.def, clip?.anim ?? 'Idle')[key], actor.def, actor.items);
    if (id) sound.play(id, vol(ev));
  };
  addEventListener('step', live('step', ev => 0.2 + 0.6 * Math.min(1, ev.detail.power)), true);
  addEventListener('swing', live('swing', () => 0.9), true);

  const api = {
    stage, sound, content,
    get t() { return t; }, get playing() { return playing; },
    get length() { return cut ? lengthOf(cut, sound.length) : 0; },
    // Call after every data change, only what changed is rebuilt
    load(next, done) { cut = next; stage.sync(cut); events = soundEvents(cut, models, content); sound.prepare(events.map(v => v.id), done); dirty = true; },
    touch() { dirty = true; },
    seek(v) { const was = playing; if (was) api.pause(); t = Math.max(0, v); stage.clear(); dirty = true; if (was) api.play(); },
    async play() {
      if (t >= api.length - 0.02) { t = 0; stage.clear(); }
      playing = true;
      await sound.wake();
      if (!playing) return;
      for (const v of events) if (v.t < t && t - v.t < 6) sound.play(v.id, v.vol, t - v.t);   // sounds already playing
      last = 0;
    },
    pause() { playing = false; sound.stop(); dirty = true; },
    show(v) { on = v; if (!v && playing) api.pause(); dirty = true; },
    dispose() { api.pause(); stage.renderer.setAnimationLoop(null); stage.renderer.dispose(); host.replaceChildren(); }
  };
  new ResizeObserver(() => { if (stage.resize()) dirty = true; }).observe(host);
  stage.renderer.setAnimationLoop(now => {
    if (!on || !cut || !host.clientWidth) { last = 0; return; }
    const dt = playing && last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    if (!playing && !dirty) return;
    dirty = false;
    if (dt) {
      const from = t, end = api.length;
      t = Math.min(end, t + dt);
      for (const v of events) if (v.t >= from && v.t < t) sound.play(v.id, v.vol);
      sound.music(cut, t);
      onTick?.(t);
      if (t >= end) { api.pause(); onEnd?.(); }
    }
    stage.draw(cut, t, dt, { manual: manual(), peek: !playing && t === 0, customs: content.clips, talk: playing ? talk : undefined });
  });
  return api;
}

// Replaces the actor marked `hero` with the chosen hero and their gear. What the model cannot do becomes walking or idle
export function recast(cut, model, gear) {
  const anim = c => c.anim === HIDDEN || model.anims[c.anim] ? c : { ...c, anim: /Walk|Run|Sneak|Backs away|Sidestep/.test(c.anim) && model.anims['Walk'] ? 'Walk' : 'Idle' };
  return { ...cut, actors: cut.actors.map(a => a.hero ? { ...a, model: model.id, name: model.name, gear, anims: a.anims.map(anim) } : a) };
}

// world = the world including its seed, when it differs from the stored one. hero = { model, gear } the chosen character
export function playCutscene(host, models, cut, { world, hero } = {}) {
  return new Promise((done, fail) => {
    const end = () => { removeEventListener('keydown', key, true); host.removeEventListener('click', end); player.dispose(); done(); };
    const key = ev => { if (['Escape', 'Enter', ' '].includes(ev.key)) { ev.preventDefault(); ev.stopPropagation(); end(); } };
    const player = createCutscenePlayer(host, models, { onEnd: end, world });
    try { player.load(hero ? recast(cut, hero.model, hero.gear) : cut); } catch (e) { player.dispose(); return fail(e); }
    host.append(Object.assign(document.createElement('p'), { className: 'cs-skip', textContent: 'Esc to skip' }));
    addEventListener('keydown', key, true);
    host.addEventListener('click', end);
    player.play();
  });
}
