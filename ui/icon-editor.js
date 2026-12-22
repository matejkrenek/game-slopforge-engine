// Icon editor in the model library: rotation, resolution, colours and hand drawing pixel by pixel
import { createPainter, iconStore, SIZES, toCanvas, withPaint } from './icons.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const TOOLS = [['turn', 'Rotate', 'V'], ['move', 'Move', 'M'], ['pen', 'Pencil', 'B'], ['rub', 'Eraser', 'E'], ['pick', 'Eyedropper', 'I']];
const SLIDERS = [
  ['ry', 'Turn', -180, 180, 1, 180 / Math.PI], ['rx', 'Tilt', -90, 90, 1, 180 / Math.PI], ['rz', 'Roll', -180, 180, 1, 180 / Math.PI],
  ['zoom', 'Zoom', 0.5, 4, 0.02, 1], ['colors', 'Number of colours', 2, 32, 1, 1], ['light', 'Brightness', 0.5, 2, 0.02, 1], ['sat', 'Saturation', 0, 2, 0.02, 1]
];

export function createIconEditor(root) {
  root.innerHTML = `
    <div class="ik-main"><div class="ik-tools"></div><div class="ik-board"><canvas></canvas></div><div class="ik-colors"></div></div>
    <div class="ik-side"><div class="ik-shows"></div><div class="ik-set"></div><div class="ik-foot"></div></div>`;
  const $ = s => root.querySelector(s), board = $('canvas'), g = board.getContext('2d');
  let painter = null, def = null, face = false, look = null, base = [], cells = [], tool = 'turn', color = '#e8e0d0', undo = [], timer = null, drag = null, asked = false, hover = -1, sure = false, wheel = 0;

  const flush = () => { if (!timer) return; clearTimeout(timer); timer = null; iconStore.save(def, face, look); };
  const later = () => { clearTimeout(timer); timer = setTimeout(flush, 400); };
  const mark = () => { undo.push(JSON.stringify(look)); if (undo.length > 100) undo.shift(); };
  const back = () => { if (!undo.length) return; look = JSON.parse(undo.pop()); later(); panel(); redraw(); };
  const redraw = () => { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; if (def && !root.hidden) paint(true); }); };

  function paint(again) {
    if (again) base = painter.shot(look, look.res, face);
    cells = withPaint(base, look.paint);
    const n = look.res, box = $('.ik-board'), dpr = Math.min(devicePixelRatio || 1, 2), k = Math.max(2, Math.floor(Math.min(box.clientWidth - 24, box.clientHeight - 24) * dpr / n)), size = n * k;
    if (board.width !== size) { board.width = board.height = size; board.style.width = board.style.height = size / dpr + 'px'; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = cells[y * n + x] || ((x + y) % 2 ? '#4b4b4b' : '#545454'); g.fillRect(x * k, y * k, k, k); }
    if (hover >= 0 && tool !== 'turn' && tool !== 'move') { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(hover % n * k + 1, Math.floor(hover / n) * k + 1, k - 2, k - 2); }
    const img = toCanvas(cells, n);
    for (const c of $('.ik-shows').children) { const q = c.getContext('2d'); q.imageSmoothingEnabled = false; q.clearRect(0, 0, c.width, c.height); q.drawImage(img, (c.width - n * c.k) / 2, (c.height - n * c.k) / 2, n * c.k, n * c.k); }
    if (again || drag) swatches();
  }
  function swatches() {
    const list = [...new Set(cells.filter(Boolean))].sort((a, b) => parseInt(a.slice(3, 5), 16) - parseInt(b.slice(3, 5), 16)), sign = list + color;
    const box = $('.ik-colors');
    if (box.sign === sign) return;
    box.sign = sign;
    const own = el('input', { type: 'color', value: color, title: 'Custom colour' });
    own.setAttribute('aria-label', 'Custom colour');
    own.addEventListener('input', () => { color = own.value; tools('pen'); });
    own.addEventListener('change', swatches);
    box.replaceChildren(own, ...list.map(c => {
      const b = el('button', { type: 'button', title: c });
      b.style.background = c;
      b.setAttribute('aria-label', 'Colour ' + c);
      b.setAttribute('aria-pressed', c === color);
      b.addEventListener('click', () => { color = c; tools('pen'); swatches(); });
      return b;
    }));
  }
  function tools(next = tool) {
    tool = next;
    const undoButton = el('button', { type: 'button', textContent: 'Undo', title: 'Undo (Ctrl+Z)' });
    undoButton.addEventListener('click', back);
    $('.ik-tools').replaceChildren(...TOOLS.map(([id, name, key]) => {
      const b = el('button', { type: 'button', textContent: name, title: `${name} (${key})` });
      b.setAttribute('aria-pressed', id === tool);
      b.addEventListener('click', () => tools(id));
      return b;
    }), undoButton);
    board.style.cursor = tool === 'turn' || tool === 'move' ? 'grab' : 'crosshair';
  }

  // --- Properties ---
  const field = (name, control) => el('label', { className: 'ik-field' }, el('span', { textContent: name }), control);
  const pick = (options, value, change) => { const s = el('select', { className: 'on' }, ...options.map(([v, t]) => new Option(t, v))); s.value = value; s.addEventListener('change', () => change(s.value)); return s; };
  const button = (name, click, off) => { const b = el('button', { type: 'button', textContent: name, disabled: !!off }); b.addEventListener('click', click); return b; };
  const change = patch => { mark(); Object.assign(look, patch); later(); redraw(); };
  function panel() {
    const being = !def.parts, sliders = SLIDERS.map(([k, name, min, max, step, unit]) => {
      const i = el('input', { type: 'range', min, max, step }), out = el('b');
      const show = () => { i.value = look[k] * unit; out.textContent = unit !== 1 ? Math.round(look[k] * unit) + '°' : k === 'colors' ? look[k] : Math.round(look[k] * 100) + '%'; };
      i.show = show;
      show();
      let held = false;
      i.addEventListener('input', () => { if (!held) { mark(); held = true; } look[k] = i.value / unit; show(); later(); redraw(); });
      i.addEventListener('change', () => { held = false; });
      return el('label', { className: 'ik-field' }, el('span', { textContent: name }), i, out);
    });
    const moment = el('input', { type: 'range', min: 0, max: 4, step: 0.02, value: look.t });
    moment.addEventListener('pointerdown', mark);
    moment.addEventListener('input', () => { look.t = +moment.value; later(); redraw(); });
    const edge = el('input', { type: 'color', value: look.edge || '#17111a' }), edged = el('input', { type: 'checkbox', checked: !!look.edge });
    edge.setAttribute('aria-label', 'Outline colour');
    edge.addEventListener('focus', mark);
    edge.addEventListener('input', () => { look.edge = edge.value; edged.checked = true; later(); redraw(); });
    edged.addEventListener('change', () => change({ edge: edged.checked ? edge.value : '' }));
    $('.ik-set').replaceChildren(...[
      def.closeup && field('Icon', pick([['', 'Whole character'], ['1', 'Face']], face ? '1' : '', v => { flush(); face = !!v; start(); })),
      field('Resolution', pick(SIZES.map(s => [s, `${s} × ${s}`]), look.res, v => { change({ res: +v, paint: null }); panel(); })),
      ...sliders,
      field('Outline', el('span', { className: 'ik-edge' }, edged, edge)),
      being && field('Pose', pick(Object.keys(def.anims).map(n => [n, n]), def.anims[look.anim] ? look.anim : Object.keys(def.anims)[0], v => change({ anim: v }))),
      being && field('Moment', moment),
      being && def.faces && field('Face', pick([['', 'By the pose'], ...Object.keys(def.faces).map(n => [n, n])], look.face, v => change({ face: v })))
    ].filter(Boolean));
    foot();
  }
  function foot() {
    $('.ik-foot').replaceChildren(
      button('Delete drawing', () => { change({ paint: null }); foot(); }, !look.paint),
      button(sure ? 'Really?' : 'Look for the whole kind', () => {
        if (!sure) { sure = true; foot(); setTimeout(() => { sure = false; foot(); }, 3000); return; }
        sure = false; flush(); iconStore.saveKind(def, face, look); foot();
      }),
      button('Restore original', () => { mark(); clearTimeout(timer); timer = null; iconStore.reset(def, face); look = { ...iconStore.of(def, face) }; panel(); redraw(); }),
      el('span', { textContent: iconStore.status }));
  }

  // --- Canvas ---
  const cellAt = e => { const b = board.getBoundingClientRect(), n = look.res, x = Math.floor((e.clientX - b.left) / b.width * n), y = Math.floor((e.clientY - b.top) / b.height * n); return x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x; };
  function dot(i) {
    if (i < 0) return;
    look.paint = { ...look.paint, [i]: tool === 'rub' ? '' : color };
    if (look.paint[i] === base[i]) delete look.paint[i];
  }
  // A stroke without gaps even when moving fast
  function stroke(a, b) {
    if (b < 0) return;
    if (a < 0) a = b;
    const n = look.res, [x0, y0, x1, y1] = [a % n, Math.floor(a / n), b % n, Math.floor(b / n)], steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) dot(Math.round(y0 + (y1 - y0) * s / steps) * n + Math.round(x0 + (x1 - x0) * s / steps));
  }
  board.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    const i = cellAt(e);
    if (tool === 'pick') { if (cells[i]) { color = cells[i]; tools('pen'); swatches(); } return; }
    mark();
    drag = { x: e.clientX, y: e.clientY, at: i, look: { ...look } };
    if (tool === 'pen' || tool === 'rub') { stroke(i, i); paint(); }
  });
  board.addEventListener('pointermove', e => {
    const i = cellAt(e);
    if (!drag) { if (i !== hover) { hover = i; paint(); } return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, wide = board.clientWidth, turn = v => Math.atan2(Math.sin(v), Math.cos(v));
    hover = i;
    if (tool === 'turn') { look.ry = turn(drag.look.ry + dx / wide * 4); look.rx = Math.max(-1.57, Math.min(1.57, drag.look.rx + dy / wide * 4)); }
    else if (tool === 'move') { look.x = Math.round((drag.look.x + dx / wide) * look.res) / look.res; look.y = Math.round((drag.look.y + dy / wide) * look.res) / look.res; }
    else { stroke(drag.at, i); drag.at = i; return paint(); }
    $('.ik-set').querySelectorAll('input[type=range]').forEach(s => s.show?.());
    redraw();
  });
  const end = () => { if (!drag) return; drag = null; later(); foot(); swatches(); };
  board.addEventListener('pointerup', end);
  board.addEventListener('pointercancel', end);
  board.addEventListener('pointerleave', () => { if (!drag && def) { hover = -1; paint(); } });
  board.addEventListener('wheel', e => {
    e.preventDefault();
    if (Date.now() - wheel > 600) mark();
    wheel = Date.now();
    look.zoom = Math.max(0.5, Math.min(4, look.zoom * Math.exp(-e.deltaY * 0.001)));
    $('.ik-set').querySelectorAll('input[type=range]').forEach(s => s.show?.());
    later();
    redraw();
  }, { passive: false });
  addEventListener('keydown', e => {
    if (root.hidden || !def || document.body.classList.contains('covered') || e.target.matches?.('input[type=text],input[type=search]')) return;
    const k = e.key.toLowerCase(), hit = TOOLS.find(t => t[2].toLowerCase() === k), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') back(); else if (!mod && hit) tools(hit[0]); else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('pagehide', flush);
  new ResizeObserver(() => { if (def && look && !root.hidden) paint(); }).observe($('.ik-board'));
  iconStore.onChange(() => {
    if (!def || root.hidden) return;
    if (!timer && !drag) { const next = iconStore.of(def, face); if (JSON.stringify(next) !== JSON.stringify(look)) { look = { ...next }; panel(); redraw(); return; } }
    foot();
  });

  function start() {
    look = { ...iconStore.of(def, face) };
    undo = [];
    hover = -1;
    const shows = $('.ik-shows');
    shows.replaceChildren(...[1, 2, 3].map(k => { const c = el('canvas', { width: 64 * k, height: 64 * k }); c.k = k; return c; }).slice(0, 2));
    panel();
    redraw();
  }
  tools();
  return {
    show(next) {
      const was = root.hidden;
      root.hidden = false;
      if (next === def && !was) return;
      painter ??= createPainter();
      if (next !== def) { flush(); painter.load(next); def = next; }
      face = face && !!def.closeup;
      start();
    },
    hide() { flush(); root.hidden = true; }
  };
}
