// Generated sprites in the Sprites view: a row of a table with a `folder` (lib/tables.js). Instead of a drawing board it shows several shapes the same values give, the first one is the sprite itself
import { createRowEditor } from '../lib/row-editor.js';
import { frameCount, onSprite, picture } from './sprites.js';

export function createGenerated(stage, props, { changed, open }) {
  const canvas = document.createElement('canvas'), again = Object.assign(document.createElement('button'), { type: 'button', textContent: 'New shapes', className: 'again' }), ctx = canvas.getContext('2d');
  canvas.setAttribute('aria-label', 'Generated shapes');
  stage.append(canvas, again);
  let from = 1, looks = [], stale = true;
  again.addEventListener('click', () => { from += 100; stale = true; });
  onSprite(() => { stale = true; });
  const editor = createRowEditor(props, { redraw: () => { stale = true; changed(); }, open });
  const show = editor.show;
  function draw() {
    const { table, row } = editor;
    stale = false;
    looks = Array.from({ length: table.looks ?? 1 }, (_, i) => table.look(row, from + i)).map(s => ({ s, frames: [], w: s.w, h: s.h }));
    again.hidden = (table.looks ?? 1) < 2;
  }
  return Object.assign(editor, {
    show(...a) { from = 1; stale = true; show(...a); },
    tick(now) {
      const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(stage.clientWidth * dpr), h = Math.round(stage.clientHeight * dpr);
      if (!w || !h) return;
      if (stale) draw();
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; canvas.style.width = w / dpr + 'px'; canvas.style.height = h / dpr + 'px'; }
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#0a0d18'; ctx.fillRect(0, 0, w, h);
      const cw = Math.max(...looks.map(l => l.w)) + 6, ch = Math.max(...looks.map(l => l.h)) + 6, room = h - 50 * dpr;
      let cols = 1, k = 0;
      for (let c = 1; c <= looks.length; c++) { const z = Math.min(w / (c * cw), room / (Math.ceil(looks.length / c) * ch), 12 * dpr); if (z > k) { k = z; cols = c; } }
      if (k > 1) k = Math.floor(k);
      const lines = Math.ceil(looks.length / cols);
      looks.forEach((l, i) => {
        const f = Math.floor(now / 1000 * (l.s.fps ?? 8)) % frameCount(l.s), img = l.frames[f] ??= picture({ ...l.s, turns: 0 }, f), inLine = Math.min(cols, looks.length - Math.floor(i / cols) * cols);
        const x = w / 2 + (i % cols - (inLine - 1) / 2) * cw * k, y = room / 2 + (Math.floor(i / cols) - (lines - 1) / 2) * ch * k;
        ctx.drawImage(img, Math.round(x - img.width * k / 2), Math.round(y - img.height * k / 2), img.width * k, img.height * k);
      });
    }
  });
}
