// Playing several sounds at once. Waves are computed ahead and remembered until the sound changes.
import { RATE, render, masterOf } from './synth.js';

export function createMixer(get) {
  let ctx, out, live = [], queue = [], timer = null;
  const cache = new Map();   // id: { sound, data, buf }
  const start = () => {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createDynamicsCompressor();   // overlapping sounds do not clip
      out.connect(ctx.destination);
    }
    return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
  };
  // The browser allows audio only after the first click or key
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => start().catch(() => {}), true);

  function wave(id) {
    const sound = get(id), old = cache.get(id);
    if (!sound || old?.sound === sound) return old;
    const entry = { sound, data: render(sound), buf: null };
    cache.set(id, entry);
    return entry;
  }
  function work() {
    timer = null;
    let id;
    while ((id = queue.shift()) && cache.get(id)?.sound === get(id)) ;
    if (id) wave(id);
    if (queue.length) timer = setTimeout(work, 40);
  }
  function begin(id, { vol = 1, voice = false } = {}) {
    const w = wave(id);
    if (!w) return;
    if (!w.buf) { w.buf = ctx.createBuffer(1, w.data.length, RATE); w.buf.copyToChannel(w.data, 0); }
    if (voice) stop(s => s.voice);   // one mouth, one voice
    const src = ctx.createBufferSource(), gain = ctx.createGain(), rate = Math.pow(2, (Math.random() * 2 - 1) * masterOf(w.sound).vary / 12);
    src.buffer = w.buf;
    src.playbackRate.value = rate;
    gain.gain.value = vol;
    src.connect(gain).connect(out);
    const s = { src, gain, voice, rate, data: w.data, at: ctx.currentTime };
    live.push(s);
    src.onended = () => { live = live.filter(x => x !== s); };
    src.start();
  }
  function stop(which = () => true) {
    for (const s of live.filter(which)) {
      s.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      s.src.stop(ctx.currentTime + 0.08);
    }
    live = live.filter(s => !which(s));
  }
  return {
    prepare(ids) { queue = [...new Set(ids)].filter(Boolean); if (queue.length) timer ??= setTimeout(work, 40); },
    play(id, o) { if (ctx?.state === 'running') begin(id, o); },
    // On a click: waits until the browser wakes the audio up
    async click(id, o) { try { await start(); begin(id, o); } catch (e) { console.error(e); } },
    stop,
    get talking() { return live.some(s => s.voice); },
    // Loudness of the voice playing now, 0 to 1, it drives how far the mouth opens
    level() {
      const s = live.findLast(x => x.voice);
      if (!s) return 0;
      const i = Math.floor((ctx.currentTime - s.at) * s.rate * RATE);
      let peak = 0;
      for (let k = Math.max(0, i - 700); k < Math.min(s.data.length, i + 700); k += 7) peak = Math.max(peak, Math.abs(s.data[k]));
      return Math.min(1, peak * 1.5);
    }
  };
}
