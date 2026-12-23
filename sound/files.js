// Sounds and music as files: MP3 and a video that plays a list of sounds with their names. The encoders are downloaded only when needed
import { breathe } from '../lib/download.js';
import { sheetLook } from '../lib/sheet.js';
import { canvasOf } from '../ui/pixels.js';
import { RATE } from './synth.js';

const LAME = 'https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/dist/lamejs.js', MEDIA = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs';

// channels: one or two Float32Array
export async function toMp3(channels, kbps = channels.length > 1 ? 160 : 128) {
  const { Mp3Encoder } = await import(LAME), lame = new Mp3Encoder(channels.length, RATE, kbps), out = [], STEP = 1152 * 40;
  const whole = channels.map(c => Int16Array.from(c, x => Math.max(-1, Math.min(1, x)) * 32767));
  for (let i = 0; i < whole[0].length; i += STEP) {
    out.push(lame.encodeBuffer(...whole.map(c => c.subarray(i, i + STEP))));
    if (i) await breathe();
  }
  out.push(lame.flush());
  return new Blob(out, { type: 'audio/mpeg' });
}

export const canFilm = typeof VideoEncoder === 'function' && typeof AudioEncoder === 'function';
const W = 1920, H = 1080, EDGE = 60, FPS = 10;
// groups: [{ name, items: [{ name, data }] }]. A list of all sounds, the one that plays is lit
export async function film(title, groups, say = () => {}) {
  const M = await import(MEDIA), look = await sheetLook(), canvas = canvasOf(W, H), g = canvas.getContext('2d');
  const video = await M.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: W, height: H }), audio = await M.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 1, sampleRate: RATE });
  if (!video || !audio) throw new Error('This browser cannot make a video');
  const font = size => { g.font = `${size}px ${look.font}`; };
  // Folders in columns, in the largest letters that fit
  const TOP = 350, column = [];
  let size = 22, line, wide, all;
  for (; ; size--) {
    font(size); line = Math.round(size * 1.8);
    const rows = Math.max(3, Math.floor((H - TOP - EDGE) / line));
    wide = Math.max(...groups.flatMap(f => [f.name, ...f.items.map(i => i.name)]).map(t => g.measureText(t).width)) + size * 2;
    all = [];
    let c = -1;
    for (const f of groups) for (let i = 0; i < f.items.length; i++) { const r = i % (rows - 1); if (!r) { c++; column[c] = i ? '' : f.name; } all.push({ ...f.items[i], folder: f.name, c, r: r + 1 }); }
    if ((c + 1) * wide <= W - EDGE * 2 + size * 2 || size < 9) { wide = Math.max(wide, (W - EDGE * 2) / (c + 1)); column.length = c + 1; break; }
  }
  const base = canvasOf(W, H), back = base.getContext('2d');
  back.fillStyle = look.back; back.fillRect(0, 0, W, H);
  back.textBaseline = 'middle';
  const print = (q, text, x, y, px, color) => { q.font = `${px}px ${look.font}`; q.fillStyle = color; q.fillText(text, x, y); };
  print(back, title, EDGE, 74, 34, look.dim);
  column.forEach((name, c) => { if (!name) return; print(back, name, EDGE + c * wide, TOP + line / 2, size, look.main); back.fillStyle = look.line; back.fillRect(EDGE + c * wide, TOP + line - 3, wide - size * 2, 2); });
  for (const s of all) print(back, s.name, EDGE + s.c * wide, TOP + (s.r + 0.5) * line, size, look.dim);
  g.textBaseline = 'middle';

  const output = new M.Output({ format: new M.Mp4OutputFormat(), target: new M.BufferTarget() }), pictures = new M.CanvasSource(canvas, { codec: video, bitrate: 3e6 }), sound = new M.AudioBufferSource({ codec: audio, bitrate: 160e3 });
  output.addVideoTrack(pictures, { frameRate: FPS });
  output.addAudioTrack(sound);
  await output.start();
  let frame = 0;
  for (const [n, s] of all.entries()) {
    say(`${n + 1} of ${all.length}`);
    const long = s.data.length / RATE, frames = Math.ceil(Math.max(0.9, long + 0.5) * FPS), buffer = new AudioBuffer({ length: Math.round(frames / FPS * RATE), numberOfChannels: 1, sampleRate: RATE });
    buffer.copyToChannel(s.data, 0, Math.round(0.1 * RATE));
    await sound.add(buffer);
    const bars = Array.from({ length: 180 }, (_, i) => { let top = 0; for (let j = Math.floor(i / 180 * s.data.length); j < (i + 1) / 180 * s.data.length; j++) top = Math.max(top, Math.abs(s.data[j])); return Math.max(3, top * 200); });
    for (let f = 0; f < frames; f++, frame++) {
      g.drawImage(base, 0, 0);
      g.fillStyle = look.main; g.fillRect(EDGE + s.c * wide - size / 2, TOP + s.r * line, wide - size, line);
      print(g, s.name, EDGE + s.c * wide, TOP + (s.r + 0.5) * line, size, look.back);
      print(g, s.name, EDGE, 170, 72, look.ink);
      print(g, s.folder, EDGE, 245, 30, look.dim);
      const at = (f / FPS - 0.1) / long * 180;
      bars.forEach((h, i) => { g.fillStyle = i <= at ? look.main : look.line; g.fillRect(W - EDGE - 720 + i * 4, 180 - h / 2, 3, h); });
      await pictures.add(frame / FPS, 1 / FPS);
    }
  }
  say('Finishing…');
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
