// Computes waves of sounds away from the game, in a worker, because a long one takes tens of milliseconds. Every sound is computed once for all who play it.
// Where a worker is not allowed, sounds are computed here, one at a time
import { RATE, render, seamless } from './synth.js';

const made = new WeakMap(), waiting = [];   // made: sound => { sound, data, buf, loop, done }, data = null until it is ready. waiting: { w, message: for the worker, here(): the same without it, take(samples) }
let worker = null, broken = false, busy = null, timer = null;

function open() {
  if (worker || broken) return worker;
  try {
    worker = new Worker(new URL('./synth.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const job = busy; busy = null; job.take(e.data ?? job.here()); next(); };
    worker.onerror = e => { e.preventDefault?.(); broken = true; worker = null; const job = busy; busy = null; if (job) waiting.unshift(job); next(); };
  } catch { broken = true; }
  return worker;
}
function next() {
  if (busy || !waiting.length) return;
  if (open()) { busy = waiting.shift(); try { worker.postMessage(busy.message()); } catch (e) { console.error(e); const job = busy; busy = null; job.take(job.here()); next(); } return; }
  timer ??= setTimeout(() => { timer = null; const job = waiting.shift(); job?.take(job.here()); next(); }, 40);
}
function buffer(data) {
  const buf = new AudioBuffer({ length: data.length, sampleRate: RATE, numberOfChannels: 1 });
  buf.copyToChannel(data, 0);
  return buf;
}
const tell = w => { for (const fn of w.done.splice(0)) fn(w); };
function first(w) { const i = waiting.findIndex(job => job.w === w); if (i > 0) waiting.unshift(...waiting.splice(i, 1)); }

// The wave of a sound, `data` in it is null until it is ready, then done(wave) is called. soon = before all that only wait ahead
// looped = also with `loop`, the same without a gap between its end and its beginning
export function waveOf(sound, { soon = false, looped = false, done } = {}) {
  let w = made.get(sound);
  if (!w) {
    made.set(sound, w = { sound, data: null, buf: null, loop: null, melts: false, done: [] });
    waiting.push({ w, message: () => ({ sound }), here: () => render(sound), take(data) { w.buf = buffer(data); w.data = w.buf.getChannelData(0); if (!w.melts) tell(w); else melt(w); } });
  }
  if (looped && !w.loop && !w.melts) { w.melts = true; if (w.data) melt(w); }
  if (w.data && !(looped && !w.loop)) { done?.(w); return w; }
  if (done && !w.done.includes(done)) w.done.push(done);
  if (soon) first(w);
  next();
  return w;
}
function melt(w) { waiting.unshift({ w, message: () => ({ melt: w.data }), here: () => seamless(w.data), take(data) { w.loop = buffer(data); tell(w); } }); next(); }
