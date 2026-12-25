// Playing several sounds at once. Waves are computed in a worker (workshop.js), ahead or when they are needed, and remembered until the sound changes.
import { RATE, masterOf } from './synth.js';
import { waveOf } from './workshop.js';
import { onSound, sharedAudio, soundAllowed } from './allowed.js';

const LATE = 0.25;   // a sound whose wave was not ready in so many seconds is not played any more

export function createMixer(get) {
  let ctx, out, master, volume = 1, live = [], stops = 0;   // stops: how many times everything was stopped, so that nothing that still waits is heard after it
  const loops = new Set();
  const start = () => {
    if (!ctx) {
      ctx = sharedAudio();
      out = ctx.createDynamicsCompressor();   // overlapping sounds do not clip
      master = new GainNode(ctx, { gain: volume });
      out.connect(master).connect(ctx.destination);
    }
    return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
  };
  // At once where the browser allows it, otherwise after the first click or key
  onSound(() => start().catch(() => {}));
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => start().catch(() => {}), true);

  // A view opened by a click is made after it, then the audio can start by itself
  const awake = () => { if (!ctx && soundAllowed()) start().catch(() => {}); return ctx?.state === 'running'; };

  // The wave of a sound, or nothing when it is not ready, done() is then called once it is. looped = without a gap, for loop()
  function wave(id, done, looped = false) {
    const sound = get(id);
    if (!sound) return null;
    const w = waveOf(sound, { soon: true, looped });
    if (looped ? w.loop : w.data) return w;
    waveOf(sound, { soon: true, looped, done });
    return null;
  }
  // rate = pitch (1 = as made), pan = -1 left to 1 right
  function begin(id, o = {}, late = LATE) {
    const asked = performance.now(), then = stops, w = wave(id, () => { if (then === stops && performance.now() - asked < late * 1000) begin(id, o); });
    if (!w) return;
    const { vol = 1, voice = false, rate: pitch = 1, pan = 0 } = o;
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
  function stop(which) {
    if (!which) { stops++; which = () => true; }
    for (const s of live.filter(which)) {
      s.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      s.src.stop(ctx.currentTime + 0.08);
    }
    live = live.filter(s => !which(s));
  }
  // A sound that lasts: const engine = mixer.loop('engine'); engine.set({ vol, rate, pan }) any time, engine.stop(). Until sound is allowed it waits silently
  // Given at the start: lp = a low pass filter in Hz that set() can move (muffled to bright), anywhere: true = begins at a random place, so that it is not the same every time
  function loop(id, o = {}) {
    let now = { vol: 1, rate: 1, pan: 0, ...o }, nodes = null, ended = false;
    const open = () => {
      const w = !nodes && !ended && awake() && wave(id, open, true);
      if (!w) return;
      const src = new AudioBufferSourceNode(ctx, { buffer: w.loop, loop: true, playbackRate: now.rate }), gain = new GainNode(ctx, { gain: 0 }), side = new StereoPannerNode(ctx, { pan: now.pan });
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
    prepare(ids) { for (const id of new Set(ids)) { const sound = id && get(id); if (sound) waveOf(sound); } },
    // Before all that is only computed ahead. A promise, done when every one of them can be heard without a delay
    ready: ids => Promise.all([...new Set(ids)].map(id => id && get(id)).filter(Boolean).map(sound => new Promise(done => waveOf(sound, { soon: true, done })))),
    play(id, o) {
      if (awake()) return begin(id, o);
      if (!soundAllowed()) return;
      const asked = performance.now(), then = stops;   // the audio is just starting
      start().then(() => { if (then === stops && performance.now() - asked < LATE * 1000) begin(id, o); }).catch(() => {});
    },
    // On a click: waits until the browser wakes the audio up
    async click(id, o) { try { await start(); begin(id, o, 5); } catch (e) { console.error(e); } },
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
