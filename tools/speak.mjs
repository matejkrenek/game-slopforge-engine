// Makes sentences of a game ahead with its own voices, for createSpeech({ made }): node tools/speak.mjs <folder of the game>
// The game says which in sound/voice/lines.mjs: export const lang, export default [{ text, voice: row of a character, fit }]. The result is sound/voice/spoken.js and spoken.bin, sentences in Ogg Vorbis one after another. Those that are there already are not made again. Needs ffmpeg
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { jobsOf } from '../speech/speech.js';
import { settle } from '../speech/voices.js';
import { createVoiceModel, unpack } from '../speech/voice-model.js';

const dir = resolve(process.argv[2] ?? '.', 'sound/voice'), load = file => import(pathToFileURL(join(dir, file)).href);
const { default: lines, lang } = await load('lines.mjs'), { default: pack } = await load('speech/pack.js'), ort = await load('speech/ort.js');
const files = unpack(pack, pack.parts.map((_, i) => readFileSync(join(dir, 'speech', `pack-${i}.bin`))));
ort.env.wasm.wasmBinary = files.runtime.slice().buffer;
ort.env.wasm.numThreads = 1;
const model = await createVoiceModel(ort, pack, files), made = {}, parts = [];
const was = existsSync(join(dir, 'spoken.js')) ? (await load('spoken.js')).default.lines : {}, had = existsSync(join(dir, 'spoken.bin')) ? readFileSync(join(dir, 'spoken.bin')) : null;
const add = (key, ogg) => { made[key] = [at, ogg.length]; parts.push(ogg); at += ogg.length; };
let at = 0;
for (const { text, voice, fit = 0 } of lines) for (const { job, key } of jobsOf(text, settle(voice, voice.id), { lang, fit })) {
  if (made[key]) continue;
  if (was[key] && had) { add(key, had.subarray(was[key][0], was[key][0] + was[key][1])); continue; }
  const wave = await model.say(job), ogg = execFileSync('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', pack.rate, '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '4', '-f', 'ogg', '-'], { input: Buffer.from(wave.buffer, wave.byteOffset, wave.byteLength), maxBuffer: 1e8 });
  add(key, ogg);
  console.log((wave.length / pack.rate / job.rate).toFixed(2) + ' s' + (job.fit ? ` of ${job.fit}` : ''), voice.id, job.text);
}
writeFileSync(join(dir, 'spoken.bin'), Buffer.concat(parts));
writeFileSync(join(dir, 'spoken.js'), `// Made by engine/tools/speak.mjs from lines.mjs: { key of a sentence: [where it begins in spoken.bin, bytes] }\nexport default ${JSON.stringify({ file: 'spoken.bin', lines: made })};\n`);
console.log(`${parts.length} sentences, ${Math.round(at / 1000)} kB`);
process.exit(0);
