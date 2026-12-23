// Playing several sounds at once. Waves are computed ahead and remembered until the sound changes.
import { RATE, render, masterOf } from './synth.js';

export function createMixer(get) {
  let ctx, out, master, volume = 1, live = [], queue = [], timer = null;
  const cache = new Map(), loops = new Set();   // cache = id: { sound, data, buf, loop }
  const start = () => {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createDynamicsCompressor();   // overlapping sounds do not clip
      master = new GainNode(ctx, { gain: volume });
      out.connect(master).connect(ctx.destination);
    }
    return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
  };
  // The browser allows audio only after the first click or key
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => start().catch(() => {}), true);

  // A view opened by a click is made after it, then the audio can start by itself
  const awake = () => { if (!ctx && navigator.userActivation?.hasBeenActive) start().catch(() => {}); return ctx?.state === 'running'; };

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
  // rate = pitch (1 = as made), pan = -1 left to 1 right
  function begin(id, { vol = 1, voice = false, rate: pitch = 1, pan = 0 } = {}) {
    const w = wave(id);
    if (!w) return;
    if (!w.buf) { w.buf = ctx.createBuffer(1, w.data.length, RATE); w.buf.copyToChannel(w.data, 0); }
    if (voice) stop(s => s.voice);   // one mouth, one voice
    const src = ctx.createBufferSource(), gain = ctx.createGain(), rate = pitch * Math.pow(2, (Math.random() * 2 - 1) * masterOf(w.sound).vary / 12);
    src.buffer = w.buf;
    src.playbackRate.value = rate;
    gain.gain.value = vol;
    if (pan) src.connect(gain).connect(new StereoPannerNode(ctx, { pan })).connect(out); else src.connect(gain).connect(out);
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
  // The end of the wave melts into its beginning, so that the loop has no gap
  function seamless(data) {
    let end = data.length, peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    while (end > 2000 && Math.abs(data[end - 1]) < peak * 0.05) end--;
    const mix = Math.floor(end * 0.25), from = Math.floor(end * 0.05), n = end - from - mix, buf = ctx.createBuffer(1, n, RATE), to = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { const k = Math.min(1, i / mix); to[i] = data[from + i] * Math.sqrt(k) + (i < mix ? data[from + n + i] * Math.sqrt(1 - k) : 0); }
    return buf;
  }
  // A sound that lasts: const engine = mixer.loop('engine'); engine.set({ vol, rate, pan }) any time, engine.stop(). Before the first click it waits silently
  // Given at the start: lp = a low pass filter in Hz that set() can move (muffled to bright), anywhere: true = begins at a random place, so that it is not the same every time
  function loop(id, o = {}) {
    let now = { vol: 1, rate: 1, pan: 0, ...o }, nodes = null, ended = false;
    const open = () => {
      const w = !nodes && !ended && awake() && wave(id);
      if (!w) return;
      const src = new AudioBufferSourceNode(ctx, { buffer: w.loop ??= seamless(w.data), loop: true, playbackRate: now.rate }), gain = new GainNode(ctx, { gain: 0 }), side = new StereoPannerNode(ctx, { pan: now.pan });
      const low = now.lp ? new BiquadFilterNode(ctx, { type: 'lowpass', frequency: now.lp, Q: 0.7 }) : null;
      (low ? src.connect(low) : src).connect(gain).connect(side).connect(out);
      src.start(0, now.anywhere ? Math.random() * w.loop.duration : 0);
      gain.gain.setTargetAtTime(now.vol, ctx.currentTime, 0.04);
      nodes = { src, gain, side, low };
      loops.add(handle);
    };
    const handle = {
      set(next) {
        now = { ...now, ...next };
        open();
        if (!nodes) return;
        const t = ctx.currentTime;
        nodes.gain.gain.setTargetAtTime(now.vol, t, 0.04); nodes.src.playbackRate.setTargetAtTime(now.rate, t, 0.04); nodes.side.pan.setTargetAtTime(now.pan, t, 0.04);
        nodes.low?.frequency.setTargetAtTime(now.lp, t, 0.04);
      },
      stop() { ended = true; loops.delete(handle); if (!nodes) return; nodes.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04); nodes.src.stop(ctx.currentTime + 0.25); nodes = null; }
    };
    open();
    return handle;
  }
  return {
    loop,
    stopLoops() { for (const l of [...loops]) l.stop(); },
    volume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.03); },
    prepare(ids) { queue = [...new Set(ids)].filter(Boolean); if (queue.length) timer ??= setTimeout(work, 40); },
    play(id, o) { if (awake()) begin(id, o); },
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
