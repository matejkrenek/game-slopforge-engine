// Sound playback. Anyone in the app: createPlayer().play(sound)
import { RATE, render, masterOf } from './synth.js';
import { wakeUp } from './allowed.js';

export function createPlayer() {
  let ctx, live = null;
  const stop = () => { const s = live; live = null; if (s) { s.src.onended = null; try { s.src.stop(); } catch {} } };
  return {
    stop,
    // data = an already computed wave; vary = a slightly different pitch each time
    play(sound, { data = render(sound), vary = true, loop = false, onEnd } = {}) {
      stop();
      ctx ??= wakeUp(new AudioContext());
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      const m = masterOf(sound), buf = ctx.createBuffer(1, data.length, RATE), src = ctx.createBufferSource();
      buf.copyToChannel(data, 0);
      src.buffer = buf;
      src.loop = loop;
      const rate = Math.pow(2, (vary && !loop ? (Math.random() * 2 - 1) * m.vary : 0) / 12);
      src.playbackRate.value = rate;
      src.connect(ctx.destination);
      const now = live = { src, rate, loop, start: ctx.currentTime, length: data.length / RATE };
      src.onended = () => { if (live === now) { live = null; onEnd?.(); } };
      src.start();
    },
    // Where it is playing right now, in seconds of the wave; null = silence
    at() { if (!live) return null; const t = Math.max(0, ctx.currentTime - live.start) * live.rate; return live.loop ? t % live.length : Math.min(t, live.length); }
  };
}
