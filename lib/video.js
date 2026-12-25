// A video of what a game draws, with sound, made by the browser itself while it plays: nothing is loaded and nothing leaves the page. It lasts as long as it is recorded.
//   const kind = videoKind();                                              { type, ext: 'mp4' or 'webm' }, null = this browser cannot do it
//   const video = createVideo({ width: 1280, height: 720, bits: 5e6 });
//   sfx.output.connect(video.sound);                                       any node of sharedAudio()
//   in every picture, right after the game was drawn: video.draw(g => g.drawImage(stage.canvas, 0, 0, 1280, 720));
//   const blob = await video.stop();   video.cancel() = nobody wants it. In a tab that nobody sees it waits
import { sharedAudio } from '../sound/allowed.js';

// MP4 with H.264 and AAC opens everywhere, others only in some players, so they come after it
const KINDS = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4d0028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export function videoKind() {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
  const type = KINDS.find(t => MediaRecorder.isTypeSupported(t));
  return type ? { type, ext: type.slice(6).match(/^\w+/)[0] } : null;
}

export function createVideo({ width = 1280, height = 720, fps = 60, bits = 6e6, kind = videoKind() } = {}) {
  if (!kind) throw new Error('This browser cannot make a video');
  const canvas = Object.assign(document.createElement('canvas'), { width, height }), g = canvas.getContext('2d', { alpha: false, desynchronized: false });
  const ctx = sharedAudio(), sound = ctx.createMediaStreamDestination(), stream = canvas.captureStream(fps);
  for (const track of sound.stream.getAudioTracks()) stream.addTrack(track);
  const parts = [], recorder = new MediaRecorder(stream, { mimeType: kind.type, videoBitsPerSecond: bits, audioBitsPerSecond: 160000 });
  let due = 0, failed = null;
  recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  recorder.onerror = e => { failed = e.error ?? new Error('The video failed'); };
  const seen = () => { if (document.hidden) { if (recorder.state === 'recording') recorder.pause(); } else if (recorder.state === 'paused') recorder.resume(); };
  document.addEventListener('visibilitychange', seen);
  function close() { document.removeEventListener('visibilitychange', seen); for (const t of stream.getTracks()) t.stop(); }
  return {
    canvas, sound, ...kind,
    // paint(g) draws the whole picture. More pictures than the video has are left out
    draw(paint, now = performance.now()) {
      if (now < due) return;
      due = Math.max(due + 1000 / fps, now - 1000 / fps);
      g.save(); paint(g); g.restore();
      if (recorder.state === 'inactive' && !failed && !parts.length) recorder.start(1000);
    },
    stop: () => new Promise((ok, no) => {
      const done = () => { close(); if (failed || !parts.length) no(failed ?? new Error('The video is empty')); else ok(new Blob(parts, { type: kind.type.split(';')[0] })); };
      if (recorder.state === 'inactive') return done();
      recorder.onstop = done;
      recorder.stop();
    }),
    cancel() { recorder.ondataavailable = null; if (recorder.state !== 'inactive') recorder.stop(); close(); }
  };
}
