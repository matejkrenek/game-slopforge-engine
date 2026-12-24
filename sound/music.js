// Game music. A song = a loop of matching tracks that always run together; a situation picks the song and how much each track is heard.
// In a game: const music = createMusic(); await music.play(); music.set(SITUATIONS.find(s => s.id === 'combat'))
import { RATE } from './synth.js';
import { wakeUp } from './allowed.js';

// Songs and situations come from the game: extend({ songs, situations }).
// Song: { id, dir: address of the folder with recordings, file: start of the file name, name, title, bpm, fresh: always plays from the beginning, credit: text about its origin, stems: [{ id, name, color }] }, track file = dir + file + id + .ogg
// Situation: { id, name, level: 0 to 1, only for score.js, mix: { song, <track>: 0 to 1.5, tone: treble in Hz, pixel: pixelation 0 to 1 } }
export const SONGS = [], SITUATIONS = [];
export const songOf = mix => SONGS.find(s => s.id === mix.song) ?? SONGS[0];

const KEEP = 5;   // how many songs stay in memory, if the game does not say
const MUFFLED = 1200 * Math.log2(600 / (RATE / 2));   // muffled music has treble only up to 600 Hz. In cents, so that the way there and back sounds even
// From tracks to the output: pixelation, treble, muffling (open at half of the sample rate, where it changes nothing), volume, a limiter
async function chain(ctx, mix, volume) {
  const out = new GainNode(ctx, { gain: volume * 2.4 }), tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: mix.tone, Q: 0.5 }), muffle = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: RATE / 2, Q: 0.5 });
  const limit = new DynamicsCompressorNode(ctx, { threshold: -6, ratio: 12, knee: 6, attack: 0.004, release: 0.2 });
  tone.connect(muffle).connect(out).connect(limit).connect(ctx.destination);
  let into = tone, pixel;
  try {
    await ctx.audioWorklet.addModule(new URL('./pixels.js', import.meta.url));
    into = new AudioWorkletNode(ctx, 'pixels', { outputChannelCount: [2] });
    pixel = into.parameters.get('amount');
    pixel.value = mix.pixel;
    into.connect(tone);
  } catch (e) { console.error(e); }   // without pixelation it plays on
  return { into, out, tone, muffle, pixel };
}
const fetchStems = (ctx, s) => Promise.all(s.stems.map(async x => {
  const r = await fetch(new URL(`${s.file}${x.id}.ogg`, s.dir));
  if (!r.ok) throw new Error(`${s.file}${x.id}: ${r.status}`);
  return ctx.decodeAudioData(await r.arrayBuffer());
}));
// What a mix sounds like, computed at once: the loop from its beginning to its end and a fade into its next round. Returns [left, right]
export async function renderMusic(mix, fade = 3) {
  const s = songOf(mix), buffers = await fetchStems(new OfflineAudioContext(2, 1, RATE), s), length = buffers[0].duration + fade, ctx = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE), { into, out } = await chain(ctx, mix, 0.8);
  s.stems.forEach((x, i) => { const src = new AudioBufferSourceNode(ctx, { buffer: buffers[i], loop: true }); src.connect(new GainNode(ctx, { gain: mix[x.id] ?? 0 })).connect(into); src.start(); });
  out.gain.setValueAtTime(out.gain.value, length - fade);
  out.gain.linearRampToValueAtTime(0, length);
  const done = await ctx.startRendering();
  return [done.getChannelData(0), done.getChannelData(1)];
}

export function createMusic({ keep = KEEP } = {}) {
  let ctx, out, pixel, tone, muffle, muffled = false, ready = null, mix = SITUATIONS[0]?.mix ?? { tone: 18000, pixel: 0 }, volume = 0.8, playing = false, deck = null, tail = null, turn = 0, cue = null;   // cue: where the next song begins, once
  const loaded = new Map(), places = new Map();   // song: a promise with recordings; where it stopped playing

  const open = () => ready ??= (async () => {
    ctx = wakeUp(new AudioContext({ sampleRate: RATE }));
    let into;
    ({ into, out, tone, muffle, pixel } = await chain(ctx, mix, volume));
    if (muffled) muffle.detune.value = MUFFLED;
    return into;
  })();
  // Recordings of a song { track: AudioBuffer }
  function load(s = songOf(mix)) {
    const old = loaded.get(s.id);
    if (old) { loaded.delete(s.id); loaded.set(s.id, old); return old; }
    const p = (async () => {
      await open();
      const all = await fetchStems(ctx, s);
      return Object.fromEntries(s.stems.map((x, i) => [x.id, all[i]]));
    })();
    p.catch(() => { if (loaded.get(s.id) === p) loaded.delete(s.id); });
    loaded.set(s.id, p);
    for (const id of [...loaded.keys()].slice(0, -keep)) if (id !== deck?.song.id) loaded.delete(id);
    return p;
  }

  const at = () => deck ? Math.max(0, deck.offset + ctx.currentTime - deck.started) % deck.length : null;
  const to = (p, v, when, fade) => { if (p) { p.cancelScheduledValues(0); p.setTargetAtTime(v, when, fade); } };
  function level(d, when, fade) { for (const s of d.song.stems) to(d.gains[s.id].gain, mix[s.id] ?? 0, when, fade); to(tone.frequency, mix.tone, when, fade); to(pixel, mix.pixel, when, fade); }
  function hush(d, fade) {
    if (!d) return;
    to(d.bus.gain, 0, ctx.currentTime, fade);
    for (const s of d.sources) s.stop(ctx.currentTime + fade * 6);
    d.sources[0].onended = () => { d.bus.disconnect(); if (tail === d) tail = null; };
  }
  function drop(d, fade) { if (!d) return; places.set(d.song.id, at()); hush(d, fade); }
  // Starts a song by `mix`; the old one keeps playing and then they cross-fade
  async function start() {
    const mine = ++turn;
    await null;   // set() right after play() can still pick another song
    if (mine !== turn) return;
    const s = songOf(mix), buffers = await load(s), into = await open();
    if (mine !== turn || !playing) return;
    const old = deck, length = buffers[s.stems[0].id].duration, offset = (cue ?? (s.fresh ? 0 : places.get(s.id) ?? 0)) % length;
    cue = null;
    const slow = (old?.linger ?? 0) / 4;   // the old song rings out, the new one comes in under its end
    hush(tail, 0.25);
    drop(old, slow || 0.25);
    tail = slow ? old : null;
    const bus = new GainNode(ctx, { gain: old ? 0 : 1 }), started = ctx.currentTime + 0.05, gains = {};
    bus.connect(into);
    bus.gain.setTargetAtTime(1, started + slow * 1.4, slow || (old ? 0.12 : 0.01));
    ctx.resume().catch(() => {});
    const sources = s.stems.map(x => {
      gains[x.id] = new GainNode(ctx, { gain: mix[x.id] ?? 0 });
      gains[x.id].connect(bus);
      const src = new AudioBufferSourceNode(ctx, { buffer: buffers[x.id], loop: true });
      src.connect(gains[x.id]);
      src.start(started, offset);
      return src;
    });
    deck = { song: s, bus, gains, sources, started, offset, length };
    level(deck, ctx.currentTime, slow || (old ? 0.12 : 0.01));
  }
  return {
    load, at,
    get song() { return deck?.song.id ?? null; },   // what plays now, not what is still being loaded
    // Loads songs ahead so a transition does not wait for a download
    async prepare(ids) { for (const id of new Set(ids)) { const s = SITUATIONS.find(s => s.id === id); if (s) await load(songOf(s.mix)).catch(e => console.error(e)); } },
    async play() { if (playing && deck || !SONGS.length) return; playing = true; await start().catch(e => { playing = !!deck; throw e; }); },
    stop() { turn++; playing = false; cue = null; hush(tail, 0.01); drop(deck, 0.01); deck = null; places.clear(); },
    // Before play(): the song begins this many seconds from its start, whatever it does otherwise
    from(seconds) { cue = Math.max(0, seconds); },
    // The song that plays now goes away this slowly, once: about so many seconds into another song or another mix of itself. Called right before the set() it is for
    linger(seconds) { if (deck) deck.linger = seconds; },
    // now = immediately (dragging a slider), otherwise on the next beat
    set(next, now = false) {
      mix = next.mix ?? next;
      if (!playing) return;
      if (deck?.song !== songOf(mix)) { start().catch(e => console.error(e)); return; }
      turn++;   // the song that was being loaded is no longer needed
      const beat = 60 / deck.song.bpm, slow = deck.linger / 4;
      if (slow) { deck.linger = 0; level(deck, ctx.currentTime, slow); return; }
      level(deck, ctx.currentTime + (now ? 0 : beat - at() % beat), now ? 0.03 : Math.min(0.4, beat / 2));   // a change settles in about a bar
    },
    // Without treble, as if from behind a wall, while the game is interrupted. Works over any situation, comes and goes smoothly
    muffle(yes) {
      if (yes === muffled) return;
      muffled = yes;
      to(muffle?.detune, yes ? MUFFLED : 0, ctx?.currentTime, yes ? 0.15 : 0.3);
    },
    volume(v) { volume = v; if (out) out.gain.setTargetAtTime(v * 2.4, ctx.currentTime, 0.02); }
  };
}
