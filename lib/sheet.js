// A large picture to show around: groups of pixel pictures with names, 3840 px wide at most. Colours and font: extend({ project: { sheet } })
import { PROJECT } from '../project.js';
import { canvasOf } from '../ui/pixels.js';

const WIDTH = 3840, EDGE = 140, INNER = WIDTH - EDGE * 2, GAP = 90;
export async function sheetLook() {
  const s = { back: '#17171c', ink: '#e4e4e4', main: '#ffffff', dim: '#a3a3a3', line: '#3a3a3a', font: 'Inter, system-ui, sans-serif', ...PROJECT.sheet };
  await document.fonts.load('40px ' + s.font).catch(() => {});
  return s;
}
// Whole multiples, so that pixels stay sharp
export function enlarged(canvas, k = 16) {
  const c = canvasOf(canvas.width * k, canvas.height * k), g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(canvas, 0, 0, c.width, c.height);
  return c;
}

// groups: [{ name, items: [{ name, canvas }], big }], big = a row of its own, as large as it fits
export async function drawSheet(title, groups) {
  const look = await sheetLook(), pen = canvasOf(1, 1).getContext('2d');
  const wide = (text, size) => { pen.font = `${size}px ${look.font}`; return Math.ceil(pen.measureText(text).width); };
  const blocks = groups.filter(g => g.items.length).map(g => {
    const text = g.big ? 56 : 38, gap = g.big ? GAP : 60, tall = Math.max(...g.items.map(i => i.canvas.height)), most = Math.max(...g.items.map(i => i.canvas.width));
    const free = INNER - gap * (g.items.length - 1), sum = g.items.reduce((n, i) => n + i.canvas.width, 0);
    const k = Math.max(1, Math.floor(g.big ? Math.min(32, 1400 / tall, Math.max(free / sum, 300 / most)) : Math.min(12, 700 / tall, INNER / most)));
    const cells = g.items.map(i => ({ ...i, w: Math.max(i.canvas.width * k, wide(i.name, text)) })), lines = [];
    for (const c of cells) { const l = lines.at(-1); if (l && l.w + gap + c.w <= INNER) { l.w += gap + c.w; l.cells.push(c); } else lines.push({ w: c.w, cells: [c] }); }
    for (const l of lines) l.tall = Math.max(...l.cells.map(c => c.canvas.height * k));
    const head = g.name ? 130 : 0;
    return { ...g, k, text, gap, head, lines, w: Math.max(wide(g.name ?? '', 46), ...lines.map(l => l.w)), h: head + lines.reduce((n, l) => n + l.tall + text * 1.2 + 34 + 60, -60) };
  });
  const rows = [];
  for (const b of blocks) { const r = rows.at(-1); if (r && !b.big && !r[0].big && r.reduce((n, x) => n + x.w + GAP, b.w) <= INNER) r.push(b); else rows.push([b]); }
  const width = Math.ceil(Math.min(WIDTH, EDGE * 2 + Math.max(wide(title, 110), 900, ...rows.map(r => r.reduce((n, b) => n + b.w + GAP, -GAP))))), inner = width - EDGE * 2;
  const heights = rows.map(r => Math.max(...r.map(b => b.h))), canvas = canvasOf(width, Math.ceil(EDGE * 2 + 110 + heights.reduce((n, h) => n + 100 + h, 0))), g = canvas.getContext('2d');
  const write = (text, x, y, size, color, align = 'left') => { g.font = `${size}px ${look.font}`; g.fillStyle = color; g.textAlign = align; g.fillText(text, x, y); };
  g.fillStyle = look.back; g.fillRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingEnabled = false;
  g.textBaseline = 'top';
  write(title, EDGE, EDGE, 110, look.main);
  let y = EDGE + 110;
  rows.forEach((r, i) => {
    y += 100;
    const spare = Math.max(0, inner - r.reduce((n, b) => n + b.w + GAP, -GAP)) / r.length;
    let x = EDGE;
    for (const b of r) {
      const w = b.w + spare;
      if (b.name) { g.fillStyle = look.line; g.fillRect(x, y, w, 3); write(b.name, x, y + 28, 46, look.dim); }
      let v = y + b.head;
      for (const l of b.lines) {
        const gap = b.big && l.cells.length > 1 ? Math.min(b.gap * 3, b.gap + (w - l.w) / (l.cells.length - 1)) : b.gap;
        let u = x;
        for (const c of l.cells) {
          const cw = c.canvas.width * b.k, ch = c.canvas.height * b.k;
          g.drawImage(c.canvas, Math.round(u + (c.w - cw) / 2), v + l.tall - ch, cw, ch);
          write(c.name, u + c.w / 2, v + l.tall + 34, b.text, look.ink, 'center');
          u += c.w + gap;
        }
        v += l.tall + b.text * 1.2 + 34 + 60;
      }
      x += w + GAP;
    }
    y += heights[i];
  });
  return canvas;
}
