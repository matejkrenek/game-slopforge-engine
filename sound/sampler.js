// Playback of adaptive sounds (adaptive.js), with the echo of the place and other sounds held down after a loud one.
//   const sfx = createSampler(); sfx.room('range');
//   sfx.play('slide-front', { force: 0.8 });                       // values the layers follow; { delay, pan, vol } as the third argument
//   sfx.play('groan', { distance }, { at: () => head });           // from a place in the world, a point { x, y, z } or a function that says where it is now. It stays there while it sounds, also when the player turns
//   sfx.listen(camera.matrixWorldInverse);                         // every frame, where the ears are. Needed only for { at }
//   sfx.ears(0.5, 0.2);                                            // after loud shots, 0 to 1, every frame: quieter sounds are dull and they ring (ringing.js), by the second number if it is given. sfx.calm() ends it
//   createSampler({ from: () => ({ vol: 0.3, pan: -0.5 }) })      // everything it plays comes from a place: how loud it is there and from which side, asked again for every sound
//   sfx.fade('id', 0.12);                                          // the rest of a sound goes silent
//   const rub = sfx.loop('slide-move'); rub.set({ speed: 0.3 }); rub.stop();   // set() in every frame: without it the sound goes silent, so that nothing rubs on while the game is paused. { stays: true } = one set() is enough
import { CUES, ROOMS, TAKES, createBag, heard, plan, settle } from './adaptive.js';
import { createRinging } from './ringing.js';
import { RATE, render } from './synth.js';
import { sounds } from './sounds.js';
import { later } from '../lib/pace.js';
import { openStore } from '../lib/store.js';
import { onSound, sharedAudio, soundAllowed } from './allowed.js';

const files = new Map();   // address: a promise with the bytes, shared by all samplers
const load = url => files.get(url) ?? files.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }).catch(e => { files.delete(url); throw e; })).get(url);
// Where many small files lie in one, see --parts in tools/pack.mjs, which also joins the engine into engine/engine.js: { address: [address of the one, from, to] }
const home = import.meta.url.replace(/engine\/[^/]*$/, ''), parts = new Map(Object.entries(JSON.parse(globalThis.document?.getElementById?.('parts')?.textContent || '{}')).map(([as, [file, from, to]]) => [new URL(as, home).href, [new URL(file, home).href, from, to]]));
const bytes = url => { const part = parts.get(url); return part ? load(part[0]).then(b => b.slice(part[1], part[2])) : load(url); };
// One recording out of the address of a take. '#t=0.52,1.04' at its end is a piece of the file in seconds, so many takes can be in one file
function piece(ctx, whole, span) {
  if (!span) return whole;
  const [from, to] = span.split(',').map(s => Math.round(s * whole.sampleRate)), part = ctx.createBuffer(whole.numberOfChannels, to - from, whole.sampleRate);
  for (let c = 0; c < whole.numberOfChannels; c++) part.copyToChannel(whole.getChannelData(c).subarray(from, to), c);
  return part;
}
export const isCue = c => c?.kind === 'cue' && typeof c.id === 'string' && Array.isArray(c.layers) && c.layers.every(l => typeof (l?.take ?? l?.sound) === 'string' && (l.by ?? []).every(b => Array.isArray(b.curve) && b.curve.length > 0 && b.curve.every(p => p.every(Number.isFinite))));

// Echo of a room, computed and always the same for the same room.
// A room with a size has true reflections from its walls, for ears at `at`, and then a tail: bass rings longer than treble
const echoes = new WeakMap();   // of a room, by the rate, { buffer, wait }: it takes a tenth of a second to compute and every sampler asks for the same one
// done(buffer) = once it is there. A page that plays computes it a little at a time and has no echo until then, now = at once
function echo(ctx, room, done, now) {
  const known = echoes.get(room) ?? {}, one = known[ctx.sampleRate] ??= { buffer: null, wait: null };
  echoes.set(room, known);
  if (one.buffer) return done(one.buffer);
  const end = buffer => { one.buffer ??= buffer; for (const f of one.wait?.splice(0) ?? []) f(one.buffer); };
  if (now) { let step; for (const work = compute(ctx, room); !(step = work.next()).done;); end(step.value); return done(one.buffer); }
  if (one.wait) { one.wait.push(done); return; }
  one.wait = [done];
  later(function* () { end(yield* compute(ctx, room)); }());
}
function* compute(ctx, room) {
  const rate = ctx.sampleRate, n = Math.max(1, Math.ceil(room.time * 1.3 * rate)), buffer = ctx.createBuffer(2, n, rate);
  const [W, H, L] = room.size ?? [], [X, Y, Z] = room.at ?? [W / 2, H * 0.6, L / 2], full = room.size ? 0.035 * Math.cbrt(W * H * L) / 6 : 0.02;   // s until the tail is dense
  let energy = 0;
  for (let side = 0; side < 2; side++) {
    const d = buffer.getChannelData(side);
    let a = 7 + side * 131;
    const rnd = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2147483648 - 1; };
    // Tail: three bands of noise, each dies out at its own speed
    const begin = Math.round((room.first[0] ?? 0) / 1000 * rate), k1 = 1 - Math.exp(-2 * Math.PI * 350 / rate), k2 = 1 - Math.exp(-2 * Math.PI * room.tone / rate);
    let low = 0, mid = 0;
    for (let i = begin; i < n; i++) {
      if (!(i % 4096)) yield;
      const t = i / rate, x = rnd();
      low += (x - low) * k1; mid += (x - mid) * k2;
      d[i] = (low * 2.2 * Math.exp(-6.9 * t / (room.time * 1.3)) + (mid - low) * Math.exp(-6.9 * t / room.time) + (x - mid) * 0.35 * Math.exp(-6.9 * t / (room.time * 0.4))) * Math.min(1, (i - begin) / (full * rate)) * Math.min(1, (n - i) / (0.05 * rate));
    }
    // Reflections: the sound seen in the mirrors of the walls. A wall takes more of the treble, so each one is duller
    const put = (s, loud, dull) => { let y = 0; const k = 1 - Math.exp(-2 * Math.PI * dull / rate); for (let i = Math.round(s * rate), j = 0; j < 90 && i + j < n; j++) { y += ((j < 3 ? 1 / 3 : 0) - y) * k; d[i + j] += y * loud; } };
    let sum = 0;
    for (const v of d) sum += v * v;
    const tail = Math.sqrt(sum), early = [];
    yield;
    if (room.size) {
      const R = 5, image = (i, size, at) => (i % 2 ? (i + 1) * size - 2 * at : i * size);   // how far the mirrored source is from the ears
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -2; k <= 2; k++) {
        const x = image(i, W, X), y = image(j, H, Y), z = image(k, L, Z), far = Math.hypot(x, y, z), times = Math.abs(i) + Math.abs(j) + Math.abs(k);
        if (!times || far > 26) continue;
        const pan = x / far * (side ? 1 : -1);
        early.push([far / 343 + (side ? -1 : 1) * x / far * 0.0003, 0.8 ** times / Math.max(1, far) * (1 + pan * 0.55) * (rnd() > -0.12 ? 1 : -1), room.tone * 2.4 / times ** 0.7]);
      }
    } else room.first.forEach((ms, k) => early.push([ms * (1 + side * 0.07) / 1000, 0.6 * 0.75 ** k, room.tone]));
    const power = Math.sqrt(early.reduce((s, [, l]) => s + l * l, 0)) || 1;
    for (const [s, loud, dull] of early) put(s, loud / power * tail * (room.size ? 2.6 : 1.6), dull);
    for (const v of d) energy += v * v;
  }
  const k = energy ? 1 / Math.sqrt(energy / 2) : 0;
  for (let side = 0; side < 2; side++) { const d = buffer.getChannelData(side); for (let i = 0; i < n; i++) d[i] *= k; }
  return buffer;
}
// Quiet sounds pass as they are, loud ones are squeezed, as ears and microphones do it. That makes the echo of a shot dense
const LAPSE = 0.15;   // s without set() after which a lasting sound goes silent
// Sounds with a place: both ears hear what a head and its ears make of that direction (HRTF), which costs something, so the ones over MANY only have a side. What is behind is duller, down to BEHIND Hz
const MANY = 16, BEHIND = 4500, OPEN = 20000;
const RING = 0.016, BREATH = 140;   // loudness of ringing ears, how narrow the noise around their tones is
const SQUEEZE = Float32Array.from({ length: 4097 }, (_, i) => { const x = i / 2048 - 1; return Math.tanh(x * 4.4) / 2.2; });

// ctx = another audio context than the usual one, such as an OfflineAudioContext
export function createSampler({ room = Object.keys(ROOMS)[1], volume = 1, random = Math.random, ctx: given = null, from = null } = {}) {
  const pick = createBag(random), buffers = new Map(), buses = new Map(), loops = new Set(), last = new Map(), live = new Set(), spots = new Set(), watchers = new Set();
  let ctx = given, out, master, send, wet, own = new Map(), ownSounds = new Map(), place = ROOMS[room] ? room : 'dry', loading = null;
  let hurt = 0, ringing = null, slow = 1, view = null, heads = 0;   // view = the world as the ears have it, numbers of a matrix. heads = how many sounds with HRTF there are now
  const base = new Map(sounds.map(s => [s.id, s]));
  const cueOf = id => own.get(id) ?? CUES.find(c => c.id === id), soundOf = id => ownSounds.get(id) ?? base.get(id);
  if (!given) {
    openStore(list => { own = new Map(list.map(c => [c.id, c])); }, () => {}, 'adaptive', isCue);
    openStore(list => { ownSounds = new Map(list.map(s => [s.id, s])); }, () => {}, 'sounds', c => typeof c?.name === 'string' && Array.isArray(c.layers) && c.layers.length > 0);
  }

  function open() {
    if (out) return;
    ctx ??= sharedAudio();
    master = new GainNode(ctx, { gain: volume });
    // A limiter: only the loudest shots reach it
    out = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 2, ratio: 20, attack: 0.001, release: 0.09 });
    out.connect(master).connect(ctx.destination);
    wet = new GainNode(ctx, { gain: 0 });
    send = new ConvolverNode(ctx, { disableNormalization: true });
    const ear = new WaveShaperNode(ctx, { curve: SQUEEZE }), into = new GainNode(ctx, { gain: 0.5 });   // together 1 for quiet sounds, 0.45 at most
    send.connect(wet).connect(into).connect(ear).connect(out);
    new PannerNode(ctx, { panningModel: 'HRTF' });   // the browser loads what it needs for it with the first one, which is silent until then
    putRoom();
  }
  function putRoom() {
    const r = ROOMS[place];
    wet.gain.value = r.wet;
    send.buffer = null;
    if (r.time > 0) echo(ctx, r, buffer => { if (r === ROOMS[place]) send.buffer = buffer; }, !!given);
  }
  // Sounds of one bus are held down together. The echo goes through the bus as well
  function bus(name = 'weapon') {
    if (!buses.has(name)) {
      const dry = new GainNode(ctx), side = new GainNode(ctx), ear = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: ctx.sampleRate / 2, Q: 0.5 });
      dry.connect(ear).connect(out);
      side.connect(send);
      buses.set(name, { dry, side, ear, loud: false });
      if (hurt) dull(buses.get(name));
    }
    return buses.get(name);
  }
  // Hearing after loud sounds. A bus that holds the others down is loud itself and stays as it is, only the rest is dull
  function dull(b) { b.ear.frequency.setTargetAtTime(b.loud || !hurt ? ctx.sampleRate / 2 : 14000 * 0.12 ** hurt, ctx.currentTime, 0.05); }
  // Called every frame. What rings and how is in ringing.js: a tone with a breath of noise around it for every voice
  function ears(level, rings = level) {
    level = Math.max(0, Math.min(1, level));
    rings = Math.min(level, Math.max(0, rings));
    if ((!level && !ringing && !hurt) || !ctx || ctx.state === 'closed') return;
    open();
    const t = ctx.currentTime;
    if (level !== hurt) { hurt = level; for (const b of buses.values()) dull(b); }
    if (!ringing) {
      if (!rings) return;
      const n = Math.round(ctx.sampleRate * 3), hiss = ctx.createBuffer(1, n, ctx.sampleRate), d = hiss.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = random() * 2 - 1;
      ringing = { model: createRinging({ random }), last: t - 1 / 60, voices: null };
      ringing.voices = ringing.model.voices.map(() => {
        const gain = new GainNode(ctx, { gain: 0 }), side = new StereoPannerNode(ctx), tone = new OscillatorNode(ctx), noise = new AudioBufferSourceNode(ctx, { buffer: hiss, loop: true });
        const bands = [0, 1].map(() => new BiquadFilterNode(ctx, { type: 'bandpass', Q: BREATH })), breath = new GainNode(ctx, { gain: 0 });
        tone.connect(new GainNode(ctx, { gain: 0.5 })).connect(gain);
        noise.connect(bands[0]).connect(bands[1]).connect(breath).connect(gain);
        gain.connect(side).connect(master);
        tone.start(); noise.start(0, random() * 3);
        return { gain, side, tone, noise, bands, breath, was: 0 };
      });
    }
    const dt = Math.min(0.1, t - ringing.last);
    if (!(dt > 0)) return;
    ringing.last = t;
    ringing.model.step(rings, dt).forEach((v, i) => {
      const n = ringing.voices[i], fresh = !n.was && v.gain;
      if (v.gain || n.was) n.gain.gain.setTargetAtTime(RING * v.gain, t, 0.02);
      n.was = v.gain;
      if (!v.gain) return;
      // A new pitch is set while nothing is heard, later it only glides
      for (const p of [n.tone.frequency, n.bands[0].frequency, n.bands[1].frequency]) if (fresh) { p.cancelScheduledValues(t); p.setValueAtTime(v.pitch, t); } else p.setTargetAtTime(v.pitch, t, 0.03);
      n.breath.gain.value = 0.7 * Math.sqrt(ctx.sampleRate * BREATH / v.pitch);   // about as loud whatever the width of the band
      n.side.pan.setTargetAtTime(v.pan, t, 0.03);
    });
    if (!rings && ringing.model.silent) { for (const n of ringing.voices) { n.tone.stop(t + 0.3); n.noise.stop(t + 0.3); } ringing = null; }
  }
  // At once, when nobody will call ears() any more
  function calm() {
    if (hurt) { hurt = 0; for (const b of buses.values()) dull(b); }
    if (!ringing) return;
    const t = ctx.currentTime;
    for (const n of ringing.voices) { n.gain.gain.cancelScheduledValues(t); n.gain.gain.setTargetAtTime(0, t, 0.08); n.tone.stop(t + 0.6); n.noise.stop(t + 0.6); }
    ringing = null;
  }
  // After a loud sound the ears need a moment: everything of the other buses is quiet and comes back slowly. { to, hold, back } = loudness, s, s
  function duck({ to = 0.2, hold = 0.1, back = 0.8 }, mine, t) {
    for (const [name, b] of buses) if (name !== mine) for (const g of [b.dry.gain, b.side.gain]) {
      g.cancelScheduledValues(t);
      g.setTargetAtTime(to, t, 0.004);
      g.setTargetAtTime(1, t + hold, back / 3);
    }
  }

  async function decode(key, make) {
    if (!buffers.has(key)) buffers.set(key, null);
    buffers.set(key, await make());
  }
  // Everything is ready before it is needed, a sound that has not arrived yet is left out
  // only = takes it will ever need, [ids], for a sampler of a few sounds that must not wait for all recordings of the game
  function prepare(only = null) {
    return loading ??= (async () => {
      open();
      const wholes = new Map(), whole = file => wholes.get(file) ?? wholes.set(file, bytes(file).then(b => ctx.decodeAudioData(b.slice(0)))).get(file);
      const jobs = Object.entries(TAKES).filter(([id]) => !only || only.includes(id)).flatMap(([id, t]) => t.files.map((url, n) => decode(id + '/' + n, async () => { const [file, span] = url.split('#t='); return piece(ctx, await whole(file), span); })));
      const failed = (await Promise.allSettled(jobs)).filter(r => r.status === 'rejected');
      for (const f of failed) console.error(f.reason);
      loading = failed.length ? null : loading;   // the next prepare() tries again
      return failed.length;
    })();
  }
  function bufferOf({ take, sound, n = 0 }) {
    if (take) return buffers.get(take + '/' + n);
    const s = soundOf(sound), old = buffers.get('=' + sound);
    if (!s || old?.from === s) return old?.buffer;
    const data = render(s), buffer = ctx.createBuffer(1, data.length, RATE);
    buffer.copyToChannel(data, 0);
    buffers.set('=' + sound, { from: s, buffer });
    return buffer;
  }
  // One sound at a place: all its layers go through it. put() moves it to where it is now
  function spot(at, to) {
    const full = heads < MANY, side = new PannerNode(ctx, { panningModel: full ? 'HRTF' : 'equalpower', rolloffFactor: 0 }), shade = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN, Q: 0.5 }), dry = new GainNode(ctx), echoed = new GainNode(ctx);   // how loud it is in the distance is up to the layers
    const wide = new StereoPannerNode(ctx), echoSide = new StereoPannerNode(ctx);   // wide = the side a little stronger than in a head, for loudspeakers
    let left = 0;
    dry.connect(shade).connect(side).connect(wide).connect(to.dry);
    echoed.connect(echoSide).connect(to.side);   // walls send it from everywhere, only a little more from its side: what still rings cannot turn with the player
    if (full) heads++;
    const s = {
      dry, side: echoed,
      put(first = false) {
        const p = typeof at === 'function' ? at() : at, m = view;
        if (!p) return;
        const x = m ? m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12] : p.x, y = m ? m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13] : p.y, z = m ? m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14] : p.z, far = Math.hypot(x, y, z);
        if (!Number.isFinite(far)) return;
        const near = far > 0.05, back = near ? Math.max(0, z / far) : 0, dull = Math.min(OPEN * (BEHIND / OPEN) ** back, ctx.sampleRate / 2), pan = near ? x / far : 0;
        side.positionX.value = near ? x : 0; side.positionY.value = near ? y : 0; side.positionZ.value = near ? z : -1;
        if (full) wide.pan.value = 0.5 * pan;
        if (first) { shade.frequency.value = dull; echoSide.pan.value = 0.2 * pan; } else { shade.frequency.setTargetAtTime(dull, ctx.currentTime, 0.03); echoSide.pan.setTargetAtTime(0.2 * pan, ctx.currentTime, 0.03); }
      },
      hold() { left++; },
      drop() { if (--left) return; spots.delete(s); if (full) heads--; for (const n of [dry, shade, side, wide, echoed, echoSide]) n.disconnect(); }
    };
    s.put(true);
    spots.add(s);
    return s;
  }
  // Recording, filters, loudness and side of one layer
  function chain(buffer, p, to, pan, loop) {
    const src = new AudioBufferSourceNode(ctx, { buffer, loop, playbackRate: p.rate * slow }), gain = new GainNode(ctx, { gain: p.vol }), echoed = new GainNode(ctx, { gain: p.room });
    let node = src, low = null;
    if (loop || p.lp < 19000) node = node.connect(low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: Math.min(p.lp, ctx.sampleRate / 2), Q: 0.5 }));
    if (p.hp > 25) node = node.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: p.hp, Q: 0.5 }));
    node = node.connect(gain);
    if (pan) node = node.connect(new StereoPannerNode(ctx, { pan }));
    node.connect(to.dry);
    node.connect(echoed).connect(to.side);
    return { src, gain, low, echoed, rate: p.rate };
  }
  const withRoom = values => ({ ...ROOMS[place], ...values });

  function play(id, values = {}, { delay = 0, pan = 0, vol = 1, at = null, cue = cueOf(id) } = {}) {
    if (!cue || cue.loop || !awake()) return null;
    const place = from?.();
    if (place) { vol *= place.vol; pan = place.pan; if (vol < 0.002) return null; }
    const t = ctx.currentTime + Math.max(0, delay);
    if (t - (last.get(id) ?? -1) < (cue.gap ?? 0.01)) return null;
    last.set(id, t);
    const b = bus(cue.bus), notes = plan(cue, withRoom(values), { pick, random });
    let to = null;
    for (const p of notes) {
      const buffer = bufferOf(p);
      if (!buffer) continue;
      to ??= at ? spot(at, b) : b;
      if (at) to.hold();
      const c = chain(buffer, { ...p, vol: p.vol * vol, room: place ? p.room * Math.min(4, Math.max(0.05, place.vol) ** -0.45) : p.room }, to, at ? 0 : pan, false), from = to;
      c.id = id;
      live.add(c);
      c.src.onended = () => { live.delete(c); c.gain.disconnect(); c.echoed.disconnect(); if (at) from.drop(); };
      c.src.start(t + p.at);
    }
    if (cue.duck && notes.length) { if (!b.loud) { b.loud = true; dull(b); } duck(cue.duck, cue.bus ?? 'weapon', t); }
    for (const fn of watchers) fn({ id, values, notes, delay });
    return notes;
  }
  // What is left of a sound goes silent in `time` s, for one that belongs to a move which was broken off
  function fade(id, time = 0.12) { for (const c of live) if (c.id === id) { c.gain.gain.setTargetAtTime(0, ctx.currentTime, time / 4); c.echoed.gain.setTargetAtTime(0, ctx.currentTime, time / 4); c.src.stop(ctx.currentTime + time * 2); } }
  // A sound that lasts and follows its values all the time. Until sound is allowed it waits silently
  function loop(id, { stays = false } = {}) {
    let nodes = null, ended = false;
    const handle = {
      set(values = {}, pan = 0) {
        const cue = cueOf(id);
        if (ended || !cue || !awake()) return;
        if (nodes?.cue !== cue) {
          drop();
          const b = bus(cue.bus);
          nodes = { cue, layers: cue.layers.map(layer => {
            const buffer = bufferOf({ take: layer.take, sound: layer.sound });
            if (!buffer) return null;
            const c = chain(buffer, { rate: 1, vol: 0, room: 0, lp: 20000, hp: layer.hp ?? 20 }, b, pan, true);
            c.src.start(0, random() * buffer.duration);
            return { layer, ...c };
          }) };
          if (nodes.layers.includes(null)) { drop(); return; }   // recordings are still on their way
        }
        const v = withRoom(values), t = ctx.currentTime, far = from?.().vol ?? 1;
        for (const { layer, src, gain, low, echoed } of nodes.layers) {
          const s = settle(layer, v);
          gain.gain.cancelScheduledValues(t);
          gain.gain.setTargetAtTime(heard(layer, v) ? s.vol * far : 0, t, 0.012);
          if (!stays) gain.gain.setTargetAtTime(0, t + LAPSE, 0.03);   // planned ahead, so it works also when no frame comes any more
          src.playbackRate.setTargetAtTime(2 ** (s.pitch / 12) * slow, t, 0.02);
          low.frequency.setTargetAtTime(Math.min(s.lp, ctx.sampleRate / 2), t, 0.02);
          echoed.gain.setTargetAtTime(s.room, t, 0.02);
        }
      },
      stop() { ended = true; loops.delete(handle); drop(); }
    };
    function drop() {
      if (nodes) for (const n of nodes.layers) if (n) { n.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01); n.src.stop(ctx.currentTime + 0.1); }
      nodes = null;
    }
    loops.add(handle);
    return handle;
  }

  // At once where the browser allows it, otherwise after the first click or key
  const wake = () => { open(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };
  const awake = () => { if (given) { open(); return true; } if (!ctx || ctx.state !== 'running') { if (soundAllowed()) wake(); } return ctx?.state === 'running'; };
  const deaf = given ? null : onSound(wake);
  if (!given) for (const type of ['pointerdown', 'keydown']) addEventListener(type, wake, true);
  return {
    prepare, play, fade, loop, cueOf, ears, calm,
    get output() { open(); return out; },   // all of it as a node, before the loudness the player chose. To be connected elsewhere too, such as into a video
    // Id of the place. Echoes that are still ringing are cut
    room(id) { if (id !== undefined && ROOMS[id] && id !== place) { place = id; if (out) putRoom(); } return place; },
    // Slow motion as it is heard: everything is that much lower and longer, 1 = as usual. For every frame
    pace(v) { if (v === slow) return; slow = v; for (const c of live) c.src.playbackRate.setTargetAtTime(c.rate * slow, ctx.currentTime, 0.02); },
    // Where the ears are, for every frame: matrixWorldInverse of the camera. Everything with a place is heard from there from now on
    listen(matrix) { view = matrix.elements; for (const s of spots) s.put(); },
    volume(v) { volume = v; master?.gain.setTargetAtTime(v, ctx.currentTime, 0.03); },
    on(fn) { watchers.add(fn); return () => watchers.delete(fn); },   // what has just been played: { id, values, notes, delay }
    buffer: (take, n = 0) => buffers.get(take + '/' + n) ?? null,
    get context() { open(); return ctx; },
    stop() { calm(); for (const l of [...loops]) l.stop(); for (const c of live) try { c.src.stop(); } catch {} },
    // For good, for a sampler of one view
    async dispose() { this.stop(); if (!given) { deaf(); for (const type of ['pointerdown', 'keydown']) removeEventListener(type, wake, true); master?.disconnect(); } }
  };
}

// What a sequence sounds like, computed at once: list = [[time, id, values, options], ...]. Returns [left, right]
export async function renderAdaptive(list, { room, seconds, cueOf = null, random } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), sfx = createSampler({ ctx, room, random });
  await sfx.prepare();
  for (const [t, id, values, o] of list) sfx.play(id, values, { delay: t, cue: cueOf?.(id) ?? sfx.cueOf(id), ...o });
  const done = await ctx.startRendering();
  return [done.getChannelData(0), done.getChannelData(1)];
}
