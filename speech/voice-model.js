// The voice itself: a neural model (Supertonic 3) that turns a sentence into a wave, computed by ONNX Runtime. speech.js runs this file as a worker, tools/speak.mjs runs it in Node. It must not import anything, tools/pack.mjs lays it next to the joined script alone
// A pack = folder made by tools/speech-pack.py: pack.js (what is in it), ort.js (the runtime) and pack-0.bin, pack-1.bin… (its program, the models and the voices, one after another)
const HEAD = 48, STYLES = 10, LONG = [50, 256], SHORT = [8, 16];   // the file with voices: its head in bytes, how many voices, the size of the two halves of each
const CHUNK = 3072, QUIET = 0.012, EDGE = 0.03;   // samples in one step of the wave, what counts as silence at the ends, how much of it stays (s)
const LOUD = 0.12;   // all sentences are made equally loud (RMS)
const NAMES = ['duration', 'text', 'vector', 'vocoder'];

// The files of a pack from its parts: { name: Uint8Array }
export function unpack(pack, parts) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)), files = {};
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  for (const [name, [from, size]] of Object.entries(pack.files)) files[name] = all.subarray(from, from + size);
  return files;
}

export async function createVoiceModel(ort, pack, files) {
  const run = {}, letters = new Int32Array(files.letters.slice().buffer), voices = new Float32Array(files.voices.slice(HEAD).buffer), size = ([a, b]) => a * b;
  for (const name of NAMES) run[name] = await ort.InferenceSession.create(files[name], { executionProviders: ['wasm'] });
  const floats = (data, dims) => new ort.Tensor('float32', data, dims), one = v => floats(new Float32Array([v]), [1]);
  // mix = the share of each of the ten voices of the model, together 1
  function blend(mix, from, dims) {
    const n = size(dims), out = new Float32Array(n);
    mix.forEach((k, v) => { if (k) for (let i = 0; i < n; i++) out[i] += k * voices[from + v * n + i]; });
    return floats(out, [1, ...dims]);
  }
  function noise(n, seed) {
    let a = seed >>> 0;
    const next = () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    return Float32Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(6.283185307 * next()));
  }
  return {
    // job: { text, lang, mix, speed: 1 = as people speak, fit: seconds it must not be longer than if that is possible, hurry: how much faster it may get for that, rate: how fast the wave will be played, seed }. stopped() is asked between the steps, true = the result is not needed any more, then it returns null
    async say({ text, lang, mix, speed = 1, fit = 0, hurry = 1.35, rate = 1, seed = 1 }, stopped = () => false) {
      const ids = [...`<${lang}>${text.normalize('NFKD')}</${lang}>`].map(c => letters[c.codePointAt(0)] ?? -1).filter(id => id >= 0), n = ids.length;
      const text_ids = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, n]), text_mask = floats(new Float32Array(n).fill(1), [1, 1, n]);
      const style_ttl = blend(mix, 0, LONG), style_dp = blend(mix, STYLES * size(LONG), SHORT);
      let long = (await run.duration.run({ text_ids, style_dp, text_mask })).duration.data[0] / speed;
      if (fit && long > fit) long = Math.max(fit, long / hurry);
      long *= rate;
      const { text_emb } = await run.text.run({ text_ids, style_ttl, text_mask });
      const steps = Math.max(1, Math.ceil(long * pack.rate / CHUNK)), dims = [1, 144, steps], latent_mask = floats(new Float32Array(steps).fill(1), [1, 1, steps]), total_step = one(pack.steps);
      let x = floats(noise(144 * steps, seed), dims);
      for (let i = 0; i < pack.steps; i++) {
        if (await stopped()) return null;
        x = (await run.vector.run({ noisy_latent: x, text_emb, style_ttl, latent_mask, text_mask, current_step: one(i), total_step })).denoised_latent;
      }
      if (await stopped()) return null;
      return trimmed((await run.vocoder.run({ latent: x })).wav_tts.data.slice(0, Math.floor(long * pack.rate)), pack.rate);
    }
  };
}
// Without the silence around it, and as loud as all others
function trimmed(w, rate) {
  let a = 0, b = w.length - 1, sum = 0, n = 0, most = 0;
  while (a < b && Math.abs(w[a]) < QUIET) a++;
  while (b > a && Math.abs(w[b]) < QUIET) b--;
  const edge = Math.round(EDGE * rate), out = w.slice(Math.max(0, a - edge), b + edge);
  for (const v of out) { most = Math.max(most, Math.abs(v)); if (Math.abs(v) > QUIET) { sum += v * v; n++; } }
  const k = most ? Math.min(LOUD / Math.sqrt(sum / n), 0.95 / most) : 1, soft = Math.min(edge, out.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] *= k * Math.min(1, i / soft, (out.length - 1 - i) / soft);
  return out;
}

// As a worker it gets { pack, ort: address of the runtime, parts } once, answers { ready }, and then for each { id, job } sends { id, wave }, null = it was stopped by { stop: id } or failed
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  let model = null, queue = Promise.resolve();
  const stops = new Set();
  const breathe = () => new Promise(done => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });   // messages that wait are read
  onmessage = ({ data: m }) => {
    if (m.stop) { stops.add(m.stop); return; }
    queue = queue.then(async () => {
      try {
        if (m.pack) {
          const ort = await import(m.ort), files = unpack(m.pack, m.parts);
          ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency ?? 2) >> 1)) : 1;
          ort.env.wasm.wasmBinary = files.runtime.slice().buffer;
          model = await createVoiceModel(ort, m.pack, files);
          postMessage({ ready: true });
          return;
        }
        const wave = await model.say(m.job, async () => { await breathe(); return stops.has(m.id); });
        stops.delete(m.id);
        postMessage({ id: m.id, wave }, wave ? [wave.buffer] : []);
      } catch (e) {
        console.error(e);
        postMessage(m.pack ? { ready: false } : { id: m.id, wave: null, failed: true });
      }
    });
  };
}
