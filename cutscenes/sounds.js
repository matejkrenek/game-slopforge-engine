// Cutscene audio: effects and voices exactly by the timeline (it can start in the middle of a sound) and music by situation
import { PROJECT } from '../project.js';
import { RATE, render, dryLength } from '../sound/synth.js';
import { sounds } from '../sound/sounds.js';
import { defaults, resolve, voicesOf } from '../sound/pairing.js';
import { createMusic, SITUATIONS } from '../sound/music.js';
import { wakeUp } from '../sound/allowed.js';
import { openStore } from '../lib/store.js';
import { valid as validClip, isFolders } from '../lib/clip.js';
import { worlds } from '../world/rules.js';
import { HIDDEN, active, clamp } from './timing.js';

const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').toLowerCase();

// What the user edited in the other views: sounds, their pairing with animations, music, custom animations and faces
export function openContent(changed) {
  const data = { sounds: new Map(), cues: [], moods: {}, clips: [], lands: [] };
  const quiet = () => {}, base = new Map(sounds.map(s => [s.id, s]));
  openStore(list => {
    data.sounds = new Map(list.filter(s => Array.isArray(s.layers) && s.layers.length).map(s => [s.id, s]));
    data.moods = Object.fromEntries(list.filter(s => s.kind === 'music' && s.mix).map(s => [s.situation, s.mix]));
    changed();
  }, quiet, 'sounds', s => !!s);
  openStore(list => { data.cues = list; changed(); }, quiet, 'cues', c => c?.kind === 'cues' && Array.isArray(c.cues));
  openStore(list => { data.clips = list.filter(c => !isFolders(c)); changed(); }, quiet, 'anims', validClip);
  openStore(list => { data.lands = list; changed(); }, quiet, 'worlds', w => typeof w?.name === 'string' && !!w.rules);
  return Object.assign(data, {
    worlds: () => [...worlds.map(w => data.lands.find(x => x.id === w.id) ?? w), ...data.lands.filter(x => !worlds.some(w => w.id === x.id))],
    sound: id => data.sounds.get(id) ?? base.get(id),
    customSounds: () => [...data.sounds.values()].filter(s => !base.has(s.id)),
    mix: id => ({ ...(SITUATIONS.find(s => s.id === id) ?? SITUATIONS[0])?.mix, ...data.moods[id] })
  });
}

// Sounds of an animation: [{ t, s, v }], step and swing. Same rules as the sound panel next to the 3D
export function soundPlan(content, model, anim) {
  const custom = content.clips.find(c => c.id === anim)?.length, d = defaults(model, anim, custom), find = id => content.cues.find(c => c.id === `cues-${id}-${slug(anim)}`);
  const mine = find(model.id), doc = mine ?? (model.type === 'enemy' && !custom ? find(PROJECT.hero) : null);
  return doc ? { ...d, cues: doc.cues, step: mine ? doc.step ?? '' : d.step, swing: doc.swing ?? '' } : d;
}
// All sounds of the cutscene in time: [{ t, id, vol, who }], who = whose mouth moves
export function soundEvents(cut, models, content) {
  const out = [];
  for (const a of cut.actors) {
    const model = models.find(m => m.id === a.model);
    if (!model) continue;
    const gear = { weapon: models.find(m => m.id === a.gear?.weapon) }, voices = voicesOf(model);
    for (const c of a.anims) {
      if (c.quiet || c.anim === HIDDEN) continue;
      const plan = soundPlan(content, model, c.anim), speed = c.speed ?? 1, off = c.off ?? 0;
      for (let k = 0; k < 80 && (k * plan.length - off) / speed < c.len; k++) for (const q of plan.cues) {
        const at = (k * plan.length + q.t - off) / speed, id = resolve(q.s, model, gear);
        if (id && at >= 0 && at < c.len) out.push({ t: c.t + at, id, vol: q.v ?? 1, who: voices.includes(id) ? a.id : null });
      }
    }
    for (const x of cut.texts) if (x.who === a.id && x.voice) { const id = resolve('@' + x.voice, model, gear); if (id) out.push({ t: x.t, id, vol: 0.9, who: a.id }); }
  }
  for (const s of cut.sounds) out.push({ t: s.t, id: s.sound, vol: s.vol ?? 1, who: cut.actors.find(a => s.sound.startsWith(a.model + '-'))?.id ?? null });
  return out.sort((a, b) => a.t - b.t);
}

export function createSound(content) {
  let ctx, out, live = [], queue = [], timer = null, done = null;
  const cache = new Map();
  function wave(id) {
    const sound = content.sound(id), old = cache.get(id);
    if (!sound || old?.sound === sound) return old;
    const data = render(sound), w = { sound, data, length: data.length / RATE, buf: null };
    cache.set(id, w);
    return w;
  }
  const ready = id => { const w = cache.get(id); return w && w.sound === content.sound(id) ? w : null; };
  function work() {
    timer = null;
    const id = queue.shift();
    if (id && !ready(id)) wave(id);
    if (queue.length) timer = setTimeout(work, 20); else done?.();
  }
  const music = createMusic();
  let song = false, mood = null, loud = -1;
  const api = {
    ready,
    length: id => { const w = ready(id), s = content.sound(id); return w?.length ?? (s ? dryLength(s) : 0.5); },
    prepare(ids, then) { done = then; queue = [...new Set(ids)].filter(id => content.sound(id) && !ready(id)); if (queue.length) timer ??= setTimeout(work, 20); },
    // Where the browser blocks audio before the first click or key, it starts with that
    wake() {
      if (!ctx) { ctx = wakeUp(new AudioContext()); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination); }
      return ctx.state === 'running' ? Promise.resolve() : ctx.resume().catch(() => {});
    },
    play(id, vol = 1, from = 0) {
      const w = wave(id);
      if (!w || !ctx || from >= w.length) return;
      if (!w.buf) { w.buf = ctx.createBuffer(1, w.data.length, RATE); w.buf.copyToChannel(w.data, 0); }
      const src = new AudioBufferSourceNode(ctx, { buffer: w.buf }), gain = new GainNode(ctx, { gain: vol });
      src.connect(gain).connect(out);
      live.push(src);
      src.onended = () => { live = live.filter(s => s !== src); };
      src.start(0, Math.max(0, from));
    },
    // Loudness of a sound at a given point, it drives how far the mouth opens
    level(id, at) {
      const w = ready(id), i = Math.floor(at * RATE);
      if (!w || at < 0 || i >= w.data.length) return 0;
      let peak = 0;
      for (let k = Math.max(0, i - 700); k < Math.min(w.data.length, i + 700); k += 7) peak = Math.max(peak, Math.abs(w.data[k]));
      return Math.min(1, peak * 1.5);
    },
    music(cut, t) {
      const c = active(cut.music, t);
      if (!song && cut.music.length) { song = true; music.volume(0); loud = 0; music.play().catch(e => { console.error(e); song = false; }); }
      if (!song) return;
      if (c && mood !== c.mood) { music.set({ mix: content.mix(c.mood) }, mood === null || !loud); mood = c.mood; }
      const f = c?.fade ?? 0.8, v = c ? (c.vol ?? 0.8) * clamp(Math.min(1, f ? Math.min(joins(cut, c.t) ? 1 : (t - c.t) / f, joins(cut, c.t + c.len) ? 1 : (c.t + c.len - t) / f) : 1), 0, 1) : 0;
      if (Math.abs(v - loud) > 0.004 || !v && loud) { music.volume(v); loud = v; }
    },
    stop() { for (const s of live) try { s.stop(); } catch {} live = []; music.stop(); song = false; mood = null; }
  };
  const joins = (cut, at) => cut.music.filter(c => Math.abs(c.t - at) < 0.06 || Math.abs(c.t + c.len - at) < 0.06).length > 1;   // music that continues only changes shape
  return api;
}
