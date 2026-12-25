// Spoken voices: any text is said aloud by a synthetic voice made in the browser, so lines may be written or put together while the game runs. voices.js says what a voice is, voice-model.js computes it in a worker.
// The game brings the pack with the model (tools/speech-pack.py, over 100 MB). It is downloaded once, only after load(), and kept by the browser. Until it is ready, or where it cannot run, nothing is said and the game has to do without: talk.state is 'late'.
// Sentences that must be heard at once, such as those of an opening film, can be made ahead by tools/speak.mjs, these need no model
import { sentences } from './words.js';
import { tend } from '../sound/allowed.js';
import { hashOf, settle } from './voices.js';

const KEPT = 90;   // how many sentences are remembered
const WAIT = 3;   // seconds that a talk waits for its first sentence
const GAP = 0.14;   // of silence between sentences (s)
const HERE = 'speech-';   // the start of the name of our cache in the browser

// What the model is asked for. The same text and voice give the same wave every time
export function jobsOf(text, voice, { lang = 'en', fit = 0 } = {}) {
  const all = sentences(text, lang), rate = Math.round(2 ** (voice.pitch / 12) * 1000) / 1000;
  let from = 0;
  return all.map(s => {
    const share = s.until - from, job = { text: s.text, lang, mix: voice.mix, speed: voice.speed, rate, fit: fit ? Math.round(Math.max(0.5, (fit - GAP * (all.length - 1)) * share) * 100) / 100 : 0, seed: hashOf(s.text) % 100000 };
    const piece = { job, key: hashOf(JSON.stringify(job)).toString(36) + hashOf(JSON.stringify(job) + '+').toString(36), from, until: s.until };
    from = s.until;
    return piece;
  });
}

// pack = address of the folder with the model, made = address of a module from tools/speak.mjs or '', volume() = 0 to 1, asked again for every talk
export function createSpeech({ pack: folder, made: bank = '', lang = 'en', volume = () => 1 }) {
  const waves = new Map(), waiting = [];   // waves: key => { buf, wants: functions waiting for it }, the oldest first. waiting: jobs { key, job, soon }
  let ctx = null, worker = null, busy = null, pack = null, state = 'off', got = 0, ids = 0, ready = null, ahead = null, now = null, held = false;
  const listeners = new Set(), tell = s => { state = s; for (const fn of listeners) fn(); };

  // --- The model
  async function part(url, cache) {
    const kept = await cache?.match(url);
    if (kept) return new Uint8Array(await kept.arrayBuffer());
    const r = await fetch(url, { priority: 'low' });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const data = await r.arrayBuffer();
    await cache?.put(url, new Response(data.slice(0))).catch(() => {});   // no room for it, then it is downloaded the next time
    return new Uint8Array(data);
  }
  function load() {
    return ready ??= (async () => {
      tell('loading');
      const at = new URL(folder + '/', location.href);
      pack = (await import(new URL('pack.js', at).href)).default;
      const cache = await globalThis.caches?.open(HERE + pack.id).catch(() => null), sum = pack.parts.reduce((a, b) => a + b, 0), parts = [];
      for (const name of await globalThis.caches?.keys().catch(() => []) ?? []) if (name.startsWith(HERE) && name !== HERE + pack.id) caches.delete(name);
      for (const [i, size] of pack.parts.entries()) {
        const data = await part(new URL(`pack-${i}.bin`, at).href, cache);
        if (data.length !== size) { cache?.delete(new URL(`pack-${i}.bin`, at).href); throw new Error(`pack-${i}.bin is damaged`); }
        parts.push(data);
        got += size / sum; tell('loading');
      }
      await new Promise((done, fail) => {
        worker = new Worker(new URL('./voice-model.js', import.meta.url), { type: 'module' });
        worker.onerror = e => { e.preventDefault?.(); fail(new Error(e.message || 'The worker of voices has failed')); lost(); };
        worker.onmessage = ({ data }) => { if (data.ready === undefined) take(data); else if (data.ready) done(); else fail(new Error('The model of voices cannot run here')); };
        worker.postMessage({ pack, parts, ort: new URL('ort.js', at).href }, parts.map(p => p.buffer));
      });
      tell('ready');
      next();
    })().catch(e => { console.error('Voices', e); lost(); });
  }
  function lost() { worker?.terminate(); worker = busy = null; tell('failed'); for (const j of waiting.splice(0)) forget(j.key); }
  function forget(key) { const w = waves.get(key); if (!w || w.buf) return; waves.delete(key); for (const fn of w.wants) fn(null); }
  function next() {
    if (busy || state !== 'ready' || !waiting.length) return;
    busy = waiting.shift(); busy.id = ++ids;
    worker.postMessage({ id: busy.id, job: busy.job });
  }
  function take({ id, wave }) {
    if (busy?.id !== id) return;
    const j = busy; busy = null;
    if (wave?.length) keep(j.key, bufferOf(wave)); else if (j.again) { j.again = false; waiting.push(j); } else forget(j.key);
    next();
  }
  function bufferOf(wave) { const buf = new AudioBuffer({ length: wave.length, sampleRate: pack.rate, numberOfChannels: 1 }); buf.copyToChannel(wave, 0); return buf; }
  function keep(key, buf) {
    const w = waves.get(key) ?? { wants: [] }, { wants } = w;
    waves.delete(key); waves.set(key, w);
    w.buf = buf; w.wants = [];
    for (const [k, old] of waves) { if (waves.size <= KEPT) break; if (old.buf && k !== key) waves.delete(k); }
    for (const fn of wants) fn(buf);
  }

  // --- Sentences made ahead
  const loadBank = () => ahead ??= bank ? (async () => {
    const at = new URL(bank, location.href), { default: { file, lines } } = await import(at.href), r = await fetch(new URL(file, at));
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return { data: await r.arrayBuffer(), lines };
  })().catch(e => { console.error('Voices made ahead', e); return null; }) : Promise.resolve(null);
  async function want({ key, job }, soon, done) {
    const w = waves.get(key);
    if (w) {
      if (w.buf) return done?.(w.buf);
      if (done) w.wants.push(done);
      const i = waiting.findIndex(j => j.key === key);
      if (soon && i >= 0) { const [j] = waiting.splice(i, 1); j.soon = true; hurry(j); }
      return;
    }
    waves.set(key, { buf: null, wants: done ? [done] : [] });
    const has = await loadBank(), at = has?.lines[key];
    if (at) try { return keep(key, await new OfflineAudioContext(1, 1, 44100).decodeAudioData(has.data.slice(at[0], at[0] + at[1]))); } catch (e) { console.error(e); }
    if (state === 'off' || state === 'failed') return forget(key);
    const j = { key, job, soon };
    if (soon) hurry(j); else { waiting.push(j); next(); }
  }
  // Before all that is only made ahead, even the one being computed
  function hurry(j) {
    const i = waiting.findIndex(o => !o.soon);
    waiting.splice(i < 0 ? waiting.length : i, 0, j);
    if (busy && !busy.soon && !busy.again) { busy.again = true; worker.postMessage({ stop: busy.id }); }
    next();
  }

  // --- Sound
  const start = () => { if (!ctx) try { ctx = tend(new AudioContext(), () => held); } catch (e) { console.error(e); return false; } if (ctx.state === 'suspended' && !held) ctx.resume().catch(() => {}); return true; };
  function say(text, voice = settle(), { fit = 0, wait = WAIT } = {}) {
    now?.stop();
    const pieces = jobsOf(text, voice, { lang, fit }), loud = volume(), asked = performance.now();
    let state = 'waiting', shown = 0, at = -1, src = null, began = 0, timer = 0, chain = null;
    const end = s => { if (state === 'over' || state === 'late') return; state = s; clearTimeout(timer); if (now === talk) now = null; if (s === 'over') shown = 1; setTimeout(() => chain?.out.disconnect(), 1500); };
    function piece(i) {
      if (i >= pieces.length) return end('over');
      const p = pieces[i];
      want(p, true, buf => {
        if (state === 'over' || state === 'late') return;
        if (!buf) return end(i ? 'over' : 'late');
        chain ??= effect(ctx, voice.effect, loud);
        src = new AudioBufferSourceNode(ctx, { buffer: buf, playbackRate: p.job.rate });
        src.connect(chain.into);
        at = i; state = 'on'; began = ctx.currentTime;
        src.onended = () => { if (state !== 'on' || at !== i) return; shown = p.until; src = null; if (i + 1 >= pieces.length) end('over'); else timer = setTimeout(piece, GAP * 1000, i + 1); };
        src.start();
      });
      if (pieces[i + 1]) want(pieces[i + 1], true);
    }
    const talk = {
      // 'waiting' for the first sentence, 'on', 'over', or 'late' = nothing was said and nothing will be
      get state() { if (state === 'waiting' && performance.now() - asked > wait * 1000) end('late'); return state; },
      // How much of the text has been said, 0 to 1
      get shown() { if (src) { const p = pieces[at]; return Math.min(p.until, p.from + (p.until - p.from) * (ctx.currentTime - began) * p.job.rate / src.buffer.duration); } return shown; },
      stop() { end('over'); if (src) { chain.fade(ctx.currentTime); src.stop(ctx.currentTime + 0.1); src = null; } }
    };
    if (!pieces.length || !loud || state === 'failed' || !start()) state = 'late'; else { now = talk; piece(0); }
    return talk;
  }
  return {
    load, say,
    // 'off', 'loading', 'ready' or 'failed'
    get state() { return state; },
    // How much of the pack is here, 0 to 1
    get loaded() { return got; },
    onState(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // Makes a text ahead, so that say() with the same text, voice and fit is heard at once
    prepare(text, voice = settle(), { fit = 0 } = {}) { for (const p of jobsOf(text, voice, { lang, fit })) want(p, false); },
    get speaking() { return !!now; },
    stop() { now?.stop(); },
    // Everything said waits, such as while the game is paused
    hold(yes) { held = yes; if (ctx) (yes ? ctx.suspend() : ctx.resume()).catch(() => {}); }
  };
}

// What the voice goes through: { into, out, fade(t) }
function effect(ctx, id, loud) {
  const out = new GainNode(ctx, { gain: loud }), into = new GainNode(ctx), filter = (type, frequency, Q = 0.7, gain = 0) => new BiquadFilterNode(ctx, { type, frequency, Q, gain });
  const row = (...nodes) => nodes.reduce((a, b) => a.connect(b)), bend = k => new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * k) / Math.tanh(k)) });
  const echo = (time, gain, detune = 0) => { const d = new DelayNode(ctx, { delayTime: time, maxDelayTime: 1 }); if (detune) { const o = new OscillatorNode(ctx, { frequency: 0.7 + time * 20 }), g = new GainNode(ctx, { gain: detune }); o.connect(g).connect(d.delayTime); o.start(); o.stop(ctx.currentTime + 60); } row(into, d, new GainNode(ctx, { gain }), out); return d; };
  if (id === 'radio') row(into, filter('highpass', 330), filter('peaking', 1700, 0.8, 5), bend(2.2), filter('lowpass', 3300), new GainNode(ctx, { gain: 0.75 }), out);
  else if (id === 'machine') {
    const ring = new GainNode(ctx, { gain: 0 }), o = new OscillatorNode(ctx, { type: 'triangle', frequency: 58 });
    o.connect(ring.gain); o.start(); o.stop(ctx.currentTime + 60);
    row(into, ring, new GainNode(ctx, { gain: 0.9 }), out); row(into, new GainNode(ctx, { gain: 0.5 }), out);
    echo(0.011, 0.45);
  } else if (id === 'cave') {
    const long = Math.round(ctx.sampleRate * 1.3), room = new AudioBuffer({ length: long, sampleRate: ctx.sampleRate, numberOfChannels: 2 });
    for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); for (let i = 0; i < long; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / long) ** 3; }
    row(into, new GainNode(ctx, { gain: 0.8 }), out); row(into, filter('lowpass', 2600), new ConvolverNode(ctx, { buffer: room }), new GainNode(ctx, { gain: 0.55 }), out);
  } else if (id === 'double') { row(into, new GainNode(ctx, { gain: 0.65 }), out); echo(0.028, 0.5, 0.004); echo(0.061, 0.35, 0.006); }
  else into.connect(out);
  out.connect(ctx.destination);
  return { into, out, fade(t) { out.gain.setTargetAtTime(0, t, 0.02); } };
}
