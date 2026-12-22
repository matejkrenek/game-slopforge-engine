// Timeline: ruler, curves, keyframes and playhead
const $ = id => document.getElementById(id);
const PAD = 20, RULER = 24, KEYS = 32;   // PAD must match the padding of #line in style.css

export const same = (a, b) => Math.abs(a - b) < 0.026;
export const snap = t => Math.round(t * 20) / 20;

// curves() returns [{ color, at: t => number }]
export function createTimeline({ onSeek, onDrag, onDrop, curves }) {
  const line = $('line'), canvas = $('graph'), g = canvas.getContext('2d');
  let clip = null, t = 0;
  const timeAt = x => { const b = line.getBoundingClientRect(); return Math.min(clip.length, Math.max(0, snap((x - b.left) / b.width * clip.length))); };

  function drag(e, move, end) {
    const done = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', done); removeEventListener('pointercancel', done); end?.(); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', done);
    addEventListener('pointercancel', done);
  }
  line.addEventListener('pointerdown', e => {
    if (!clip || e.button || e.target.closest('#keys button')) return;
    onSeek(timeAt(e.clientX));
    drag(e, m => clip && onSeek(timeAt(m.clientX)));
  });

  function drawKeys() {
    $('keys').replaceChildren(...clip.keys.map(k => {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.title = 'Keyframe ' + k.t.toFixed(2) + ' s';
      b.setAttribute('aria-label', b.title);
      b.style.left = k.t / clip.length * 100 + '%';
      b.addEventListener('pointerdown', e => {
        if (e.button) return;
        const x0 = e.clientX;
        let moved = false;
        onSeek(k.t);
        drag(e, m => {
          if (!clip || !moved && Math.abs(m.clientX - x0) < 4) return;
          const next = timeAt(m.clientX);
          if (clip.keys.some(o => o !== k && same(o.t, next))) return;
          onDrag(k, next, !moved);
          moved = true;
          b.style.left = next / clip.length * 100 + '%';
        }, () => moved && clip && onDrop());
      });
      b.key = k;
      return b;
    }));
    move(t);
  }

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 2);
    if (!clip || !w || !h) return;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#1b1b1b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f2f2f';
    g.fillRect(0, RULER, w, KEYS);
    const span = w - 2 * PAD, x = s => PAD + s / clip.length * span;
    // Ruler labels keep at least 56 px apart
    const step = [0.25, 0.5, 1, 2, 5, 10, 20].find(s => s / clip.length * span >= 56) ?? 30;
    g.font = '12px Inter, system-ui, sans-serif';
    g.textAlign = 'center';
    for (let i = 0; i * step / 5 <= clip.length + 1e-6; i++) {
      const px = Math.round(x(i * step / 5)) + 0.5, big = i % 5 === 0;
      g.strokeStyle = big ? '#6a6a6a' : '#444';
      g.beginPath(); g.moveTo(px, big ? 17 : 20); g.lineTo(px, RULER); g.stroke();
      if (!big) continue;
      g.strokeStyle = '#292929';
      g.beginPath(); g.moveTo(px, RULER + KEYS); g.lineTo(px, h); g.stroke();
      g.fillStyle = '#a3a3a3';
      g.fillText(+(i * step / 5).toFixed(2) + ' s', px, 13);
    }
    const top = RULER + KEYS + 10, bottom = h - 10, n = Math.min(400, Math.ceil(span / 3));
    const lines = curves().map(c => ({ color: c.color, v: Array.from({ length: n + 1 }, (_, i) => c.at(i / n * clip.length)) }));
    const all = lines.flatMap(l => l.v), mid = (Math.max(...all) + Math.min(...all)) / 2;
    const range = Math.max(Math.max(...all) - Math.min(...all), 0.2);
    g.lineWidth = 1.75;
    for (const l of lines) {
      g.strokeStyle = l.color;
      g.beginPath();
      l.v.forEach((v, i) => g.lineTo(PAD + i / n * span, (top + bottom) / 2 - (v - mid) / range * (bottom - top)));
      g.stroke();
    }
    g.lineWidth = 1;
  }
  new ResizeObserver(draw).observe(canvas);

  function move(now) {
    t = now;
    $('head').style.left = t / clip.length * 100 + '%';
    for (const b of $('keys').children) b.classList.toggle('on', same(b.key.t, t));
    line.setAttribute('aria-valuemax', clip.length);
    line.setAttribute('aria-valuenow', t.toFixed(2));
    line.setAttribute('aria-valuetext', t.toFixed(2) + ' s');
  }
  return { set(c) { clip = c; if (c) { drawKeys(); draw(); } }, move, draw };
}
