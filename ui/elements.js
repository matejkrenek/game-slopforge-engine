// Kinds of elements: how they are drawn and what can be set. New kind = one entry in ELEMENTS, a game adds its kinds with extend({ elements })
import { drawPanel, brackets, slash, raster, plot, step, disc, mix, drawText, glyph, glyph2, measure, wrap, keep, canvasOf, skinOf, FONTS, INK, DAGGER } from './pixels.js';
import { VALUES, ratio, fill } from './data.js';
import { cell, WEAR } from './dressing.js';
import { SLOTS, SETS } from '../lib/types.js';
import { PROJECT } from '../project.js';

const WORN = ['helmet', 'chest', 'gloves', 'pants', 'boots', 'weapon', 'shield'];
const pairs = o => Object.entries(o).map(([k, v]) => [k, v.name ?? v[0] ?? v]);
const COOLDOWNS = pairs(VALUES).filter(([k]) => k.startsWith('cd')), LEVELS = pairs(VALUES).filter(([k]) => !k.startsWith('cd'));
const FONT = { k: 'font', label: 'Font', type: 'select', options: pairs(FONTS) };
const EDGE = { k: 'edge', label: 'Backing', type: 'select', options: [['shadow', 'Soft'], ['outline', 'Strong'], ['none', 'None']] };
const ALIGN = { k: 'align', label: 'Align', type: 'select', options: [[0, 'Left'], [0.5, 'Centre'], [1, 'Right']] };
const COLOR = { k: 'color', label: 'Colour', type: 'color' }, OWN_COLOR = { ...COLOR, empty: true };   // empty = by the skin
const TONE = { k: 'tone', label: 'Shade', type: 'select', options: [['', 'Light'], ['dim', 'Muted'], ['accent', 'Bold']], when: el => !el.color };
const TEXT = { k: 'text', label: 'Text', type: 'text' };
const ICON = { k: 'icon', label: 'Image', type: 'icon' };
const KEY = { k: 'key', label: 'Key', type: 'text', max: 5 };
const ACTION = { k: 'action', label: 'On click', type: 'action' };
export const PROPS = { TEXT, ICON, KEY, ACTION, COLOR, FONT, ALIGN };   // ready-made settings for the game's elements
const toneOf = (el, s) => el.color || s[el.tone] || s.ink;
// Smooth hover: 0 idle, 1 selected
const ease = (m, on, dt) => m.lit = Math.max(0, Math.min(1, (m.lit ?? 0) + (on ? dt * 9 : -dt * 6)));

// Picture 1:1 in the middle of its place. Enlarged only in whole multiples
function picture(g, img, x, y, w, h) {
  if (!img) return;
  const k = Math.max(1, Math.floor(Math.min(w / img.width, h / img.height))), iw = img.width * k, ih = img.height * k;
  g.drawImage(img, Math.round(x + (w - iw) / 2), Math.round(y + (h - ih) / 2), iw, ih);
}
const imageOf = (ref, size, c) => {
  if (!ref) return null;
  size = Math.max(12, Math.floor(size));
  const [kind, id] = ref.split(':');
  if (kind === 'icon') return size >= 24 ? glyph2(id) : glyph(id);
  if (kind === 'hero') return c.render(id, size, false, WORN.map(k => c.data[k]).filter(Boolean), true);
  if (kind === 'live') { const now = c.portrait?.(size, c.dt); if (now) return now; }
  const model = kind === 'data' ? c.data[id] : id;
  return model ? c.render(model, size, kind === 'face' || kind === 'live', [], true) : null;
};
const paintOver = (key, img, color) => keep(key, () => { const d = canvasOf(img.width, img.height), q = d.getContext('2d'); q.drawImage(img, 0, 0); q.globalCompositeOperation = 'source-atop'; q.fillStyle = color; q.fillRect(0, 0, d.width, d.height); return d; });
// An empty gear slot shows the silhouette of what belongs there
function hollow(g, ref, x, y, size, c) {
  const [kind, key] = (ref ?? '').split(':'), type = kind === 'data' && !c.data[key] && Object.keys(WEAR).find(t => WEAR[t] === key), model = type && c.models?.find(m => m.type === type);
  const img = model && c.render(model.id, size, false, [], true);
  if (img) picture(g, paintOver('hollow|' + model.id + size + c.skin, img, mix(skinOf(c.skin).dark, skinOf(c.skin).trim[1], 0.22)), x, y, size, size);
}
// The main colour of a picture, it glows behind the item on a card
const glowOf = (id, img) => keep('glow|' + id, () => {
  const d = canvasOf(img.width, img.height).getContext('2d', { willReadFrequently: true });
  d.drawImage(img, 0, 0);
  const p = d.getImageData(0, 0, img.width, img.height).data, sum = [0, 0, 0, 0];
  for (let i = 0; i < p.length; i += 4) { const k = p[i + 3] ? (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2])) ** 2 + 1 : 0; for (let j = 0; j < 3; j++) sum[j] += p[i + j] * k; sum[3] += k; }
  const rgbs = sum.slice(0, 3).map(v => v / (sum[3] || 1)), top = Math.max(...rgbs, 1);
  return '#' + rgbs.map(v => Math.round(v * 200 / top).toString(16).padStart(2, '0')).join('');
});
// What is known about an item: name, kind and set
function about(id, c) {
  const m = c.models?.find(m => m.id === id);
  if (!m) return null;
  const now = c.models.find(o => o.id === c.data[WEAR[m.type]]);
  return { name: m.name, kind: [SLOTS[m.type], m.hands === 2 && 'two-handed'].filter(Boolean).join(', '), set: m.set && SETS[m.set] ? 'Set: ' + SETS[m.set] : '', now: now?.id === id ? 'Currently worn' : now ? 'Replaces: ' + now.name : SLOTS[m.type] ? 'Empty place' : '', on: now?.id === id };
}
// The hero's gear plus the selected goods. A two-handed weapon and a shield exclude each other
function tryOn({ data, models }) {
  const of = id => models?.find(m => m.id === id), m = of(data.goods);
  if (!m) return data;
  const d = { ...data, [WEAR[m.type]]: m.id };
  if (of(d.weapon)?.hands === 2) d[m.type === 'shield' ? 'weapon' : 'shield'] = null;
  return d;
}
// Recharge countdown: darkness drains down with a bright edge
function sweep(g, x, y, w, h, left, color) {
  const n = Math.ceil((h - 4) * left);
  if (n <= 0) return;
  g.fillStyle = INK + 'b0'; g.fillRect(x + 2, y + h - 2 - n, w - 4, n);
  g.fillStyle = color; g.fillRect(x + 2, y + h - 2 - n, w - 4, 1);
}
function slot(g, b, el, c, ref, m = {}) {
  const lit = ease(m, !!c.state, c.dt) > 0.3, pad = b.w >= 40 ? 4 : 3, w = b.w - pad * 2, h = b.h - pad * 2, dy = c.state === 'down' ? 1 : 0;
  drawPanel(g, c.skin, b.x, b.y, b.w, b.h, lit ? 'picked' : 'well');
  const img = imageOf(ref, Math.min(w, h), c);
  if (img) picture(g, img, b.x + pad, b.y + pad + dy, w, h); else hollow(g, ref, b.x + pad, b.y + pad, Math.round(Math.min(w, h)), c);
}
// A key made of bone. Returns its width
const keyWide = key => Math.max(13, Math.ceil(measure(key, 'small')) + 7);
export function keycap(g, key, x, y, s, lit = false) {
  const w = keyWide(key), face = lit ? s.accent : s.trim[2];
  x = Math.round(x); y = Math.round(y) + (lit ? 1 : 0);
  g.drawImage(keep(['key', w, face, lit].join('|'), () => plot(w, 15, (i, j) => {
    const a = Math.min(i, w - 1 - i), d = Math.min(j, 14 - j);
    return a + d < 1 ? '' : !a || !d ? INK : j > (lit ? 12 : 11) ? mix(face, INK, 0.55) : j === 1 ? mix(face, '#ffffff', 0.5) : face;
  })), x, y);
  drawText(g, key, x, y + 1, w + 1, 11, { font: 'small', align: 0.5, edge: 'none', color: '#2a171c' });
  return w;
}
// Frame and filling of a gauge. now and ghost 0 to 1, flip = fills from the right
function gauge(g, x, y, w, h, now, ghost, color, s, { flip, flash = 0, ticks = 0 } = {}) {
  x = Math.round(x); y = Math.round(y);
  g.drawImage(keep(['gauge', s.name, w, h].join('|'), () => plot(w, h, (i, j) => {
    const a = Math.min(i, w - 1 - i), d = Math.min(j, h - 1 - j), n = Math.min(a, d);
    return a + d < 1 ? '' : !n ? INK : n === 1 && h > 7 ? j < h / 2 ? s.trim[2] : s.trim[1] : n === 2 && h > 7 ? INK : j < h / 2 ? INK : s.dark;
  })), x, y);
  const pad = h > 7 ? 3 : 1, iw = w - pad * 2, ih = h - pad * 2, full = Math.round(iw * now), old = Math.round(iw * ghost), at = n => flip ? x + pad + iw - n : x + pad;
  if (old > full) { g.fillStyle = '#fff0c8'; g.fillRect(at(old), y + pad, old, ih); }
  if (!full) return;
  const base = flash > 0.4 ? '#fff6dc' : color;
  g.fillStyle = base; g.fillRect(at(full), y + pad, full, ih);
  if (ih > 2) { g.fillStyle = mix(base, '#fff0d0', 0.45); g.fillRect(at(full), y + pad, full, ih > 6 ? 2 : 1); g.fillStyle = mix(base, '#3a0c2c', 0.4); g.fillRect(at(full), y + pad + ih - (ih > 6 ? 3 : 1), full, ih > 6 ? 3 : 1); }
  if (ticks) { g.fillStyle = mix(base, '#3a0c2c', 0.55); for (let i = 1; i < ticks; i++) { const t = Math.round(iw * i / ticks); if (t < full - 1) g.fillRect(flip ? x + pad + iw - t : x + pad + t, y + pad, 1, ih); } }
  if (now < 0.995) { g.fillStyle = mix(base, '#ffffff', 0.75); g.fillRect(flip ? at(full) : at(full) + full - 1, y + pad, 1, ih); }
}

export const ELEMENTS = {
  panel: {
    name: 'Panel', size: [120, 80], make: {},
    props: [{ k: 'color', label: 'Fill colour', type: 'color', empty: true }],
    draw(g, b, el, c) { drawPanel(g, c.skin, b.x, b.y, b.w, b.h, 'panel', el.color); }
  },
  text: {
    name: 'Text', size: [90, 16], make: { text: 'Text', font: 'text', color: '', tone: '', align: 0, edge: 'shadow' },
    props: [TEXT, FONT, ALIGN, OWN_COLOR, TONE, EDGE],
    draw(g, b, el, c) { drawText(g, fill(el.text, c.data, c.nameOf), b.x, b.y, b.w, b.h, { ...el, color: toneOf(el, skinOf(c.skin)) }); }
  },
  bar: {
    name: 'Gauge', size: [130, 14], make: { value: 'hp', shape: 'bar', color: '#d9343c', label: '', parts: 10 },
    props: [
      { k: 'value', label: 'Shows', type: 'select', options: LEVELS },
      { k: 'shape', label: 'Shape', type: 'select', options: [['bar', 'Bar'], ['parts', 'Segments'], ['orb', 'Orb'], ['icons', 'Icons']] },
      { k: 'parts', label: 'Count', type: 'num', min: 2, max: 40, when: el => el.shape === 'parts' || el.shape === 'icons' },
      { k: 'icon', label: 'Icon', type: 'icon', when: el => el.shape === 'icons' },
      { ...COLOR, when: el => el.shape !== 'icons' },
      { k: 'label', label: 'Label', type: 'text', when: el => el.shape !== 'icons' },
      { k: 'flip', label: 'Drains from the left', type: 'bool', when: el => el.shape === 'bar' },
      { k: 'wide', label: 'Across the full width', type: 'bool', when: el => el.shape === 'bar' }
    ],
    draw(g, b, el, c) {
      const now = ratio(c.data, el.value), m = c.memory, s = skinOf(c.skin);
      m.shown = m.shown === undefined ? now : m.shown + (now - m.shown) * Math.min(1, c.dt * 16);
      if (m.last !== undefined && now < m.last - 0.001) { m.wait = 0.35; if (now < m.last - 0.03) m.hit = 1; }
      m.last = now;
      m.wait = Math.max(0, (m.wait ?? 0) - c.dt);
      m.hit = Math.max(0, (m.hit ?? 0) - c.dt * 4);
      m.ghost = m.wait > 0 ? m.ghost ?? now : Math.max(m.shown, (m.ghost ?? now) - c.dt * 0.6);
      const v = m.shown, label = { font: 'digits', align: 0.5, edge: 'outline', color: s.ink };
      if (el.shape === 'icons') {
        const n = el.parts, gap = n > 1 ? Math.min((b.w - 12) / (n - 1), 14) : 0, img = imageOf(el.icon || 'icon:heart', 12, c);
        if (!img) return;
        const dark = paintOver('dark|' + (el.icon || 'icon:heart'), img, INK + 'c0');
        for (let i = 0; i < n; i++) {
          const x = Math.round(b.x + i * gap), y = Math.round(b.y + (b.h - 12) / 2), part = Math.round(Math.max(0, Math.min(1, v * n - i)) * img.width);
          g.drawImage(dark, x, y);
          if (part) g.drawImage(img, 0, 0, part, img.height, x, y, part, img.height);
        }
        return;
      }
      if (el.shape === 'orb') return orb(g, b, el, c, v, m.ghost, label);
      const { x, y, w, h } = { ...b, x: Math.round(b.x + Math.sin(m.hit * 18) * m.hit * 2) };
      if (el.wide) {
        g.fillStyle = INK; g.fillRect(x, y, w, h);
        const full = Math.round(w * v);
        g.fillStyle = el.color; g.fillRect(x, y + 1, full, h - 1); g.fillStyle = mix(el.color, '#ffffff', 0.5); g.fillRect(x, y + 1, full, 1);
        g.fillStyle = INK; for (let i = 1; i < 20; i++) g.fillRect(Math.round(w * i / 20), y, 1, h);
        return;
      }
      if (el.shape === 'parts') {
        const n = el.parts, one = Math.max(3, Math.floor((w + 1) / n)), lit = Math.ceil(v * n - 0.02);
        for (let i = 0; i < n; i++) { const u = x + i * (one - 1); g.fillStyle = INK; g.fillRect(u, y, one, h); g.fillStyle = i < lit ? el.color : s.dark; g.fillRect(u + 1, y + 1, one - 2, h - 2); if (i < lit) { g.fillStyle = mix(el.color, '#ffffff', 0.5); g.fillRect(u + 1, y + 1, one - 2, 1); } }
      } else gauge(g, x, y, w, h, v, m.ghost, el.color, s, { flip: el.flip, flash: m.hit, ticks: h > 7 ? 10 : 0 });
      if (el.label) drawText(g, fill(el.label, c.data, c.nameOf), b.x, b.y, b.w + 1, b.h, label);
    }
  },
  slot: {
    name: 'Slot', size: [30, 30], make: { icon: 'icon:fire', key: '', cd: '', count: '' },
    props: [ICON, { k: 'cd', label: 'Recharge', type: 'select', options: [['', 'None'], ...COOLDOWNS] }, KEY, { k: 'count', label: 'Count', type: 'text' }, ACTION],
    draw(g, b, el, c) {
      const m = c.memory, s = skinOf(c.skin), left = el.cd ? 1 - (c.data[el.cd] ?? 1) : 0;
      slot(g, b, el, c, el.icon, m);
      sweep(g, b.x, b.y, b.w, b.h, left, s.trim[1]);
      if (el.cd && m.left > 0 && left === 0) m.flash = 1;
      m.left = left;
      if (m.flash > 0) { brackets(g, b.x, b.y, b.w, b.h, Math.round((1 - m.flash) * 5), s.accent, 7); m.flash -= c.dt * 3; }
      if (el.count) drawText(g, fill(el.count, c.data, c.nameOf), b.x, b.y - 1, b.w - 1, 13, { font: 'digits', align: 1, edge: 'outline', color: s.ink });
      if (el.key) keycap(g, el.key, b.x + (b.w - keyWide(el.key)) / 2, b.y + b.h - 6, s, c.state === 'down');
    }
  },
  button: {
    name: 'Button', size: [150, 22], make: { text: 'Button', font: 'big', look: 'list', align: 0, icon: '', key: '', action: '' },
    props: [TEXT, { k: 'look', label: 'Look', type: 'select', options: [['list', 'Text in a menu'], ['solid', 'Plank'], ['hint', 'Key hint']] }, { ...FONT, when: el => el.look !== 'hint' }, { ...ALIGN, when: el => el.look !== 'hint' }, KEY, ICON, OWN_COLOR, ACTION],
    draw(g, b, el, c) {
      const m = c.memory, s = skinOf(c.skin), accent = el.color || s.accent, k = ease(m, !!c.state, c.dt), lit = k > 0.35, down = c.state === 'down', text = fill(el.text, c.data, c.nameOf);
      if (el.look === 'hint') {
        const y = b.y + (b.h - 15) / 2, cap = el.key ? keyWide(el.key) + 4 : 0, x = b.x + (b.w - cap - measure(text, 'small')) * (el.align ?? 0);
        if (el.key) keycap(g, el.key, x, y, { ...s, accent }, lit);
        drawText(g, text, x + cap, y, b.w, 14, { font: 'small', edge: 'outline', color: lit ? accent : s.ink });
        return;
      }
      const list = el.look === 'list', align = el.align ?? 0.5, wide = measure(text, el.font), size = el.icon ? Math.min(b.h - 4, 24) : 0, all = wide + (size && size + 4), sink = down && !list ? 2 : 0;
      const push = list && !align ? Math.round(16 * k) : 0, x = b.x + (align ? (b.w - all) * align : list ? 2 : 12) + push;
      if (!list) drawPanel(g, c.skin, b.x, b.y, b.w, b.h, down ? 'down' : lit ? 'hover' : 'button', el.color);
      else if (lit) {
        // A dagger stabs in next to the selected option and sways
        const bob = down ? 3 : Math.floor(c.time * 3.5) % 2, y = Math.round(b.y + (b.h - DAGGER.height) / 2), put = (at, flip) => { g.save(); g.translate(Math.round(at), y); if (flip) g.scale(-1, 1); g.drawImage(DAGGER, 0, 0); g.restore(); };
        put(x - DAGGER.width - 3 + bob);
        if (align === 0.5) put(x + all + DAGGER.width + 3 - bob, true);
      }
      if (el.icon) picture(g, imageOf(el.icon, size, c), x, b.y + (b.h - size) / 2, size, size);
      drawText(g, text, x + (size && size + 4), b.y + (list ? 0 : sink - 1), b.w * 2, b.h, { font: el.font, edge: list ? 'outline' : lit ? 'none' : 'shadow', color: list ? lit ? accent : s.ink : lit ? s.on : s.ink });
    }
  },
  choice: {
    name: 'Item card', size: [126, 180], make: { icon: 'data:offer1', key: '', action: '' }, props: [ICON, KEY, ACTION],
    draw(g, b, el, c) {
      const m = c.memory, s = skinOf(c.skin), k = ease(m, !!c.state, c.dt), lit = k > 0.3, [kind, ref] = (el.icon ?? '').split(':'), id = kind === 'data' ? c.data[ref] : ref, info = about(id, c), img = imageOf(el.icon, 64, c);
      const x = Math.round(b.x), y = Math.round(b.y - 6 * k) + (c.state === 'down' ? 2 : 0), w = b.w, h = b.h, art = 86, glow = img ? glowOf(id ?? ref, img) : s.dim, mid = x + (w >> 1);
      drawPanel(g, c.skin, x, y, w, h, 'panel');
      // A niche with a pedestal, the light has the item's colour
      g.drawImage(keep(['niche', w, art, glow, s.name, lit].join('|'), () => plot(w - 12, art, (i, j) => {
        const cx = (w - 12) / 2, d = Math.hypot(i - cx + 0.5, (j - art * 0.5) * 1.05) / (w * 0.6), e = Math.min(i, w - 13 - i, j);
        if (e < 1 || j === art - 1) return INK;
        const floor = art - 13;
        if (j >= floor) return j === floor ? s.trim[1] : j === floor + 1 ? s.trim[0] : (i + (j > floor + 6 ? 7 : 0)) % 15 === 0 || j === floor + 6 ? s.dark : mix(s.dark, s.trim[0], 0.5);
        const v = step(Math.max(0, 1 - d) * (lit ? 1.1 : 0.72), i, j, 4), lines = (j % 12 === 0 || (i + (j / 12 | 0) % 2 * 10) % 20 === 0) && v < 3;
        return mix(lines ? INK : mix(s.dark, INK, 0.35), glow, [0, 0.16, 0.32, 0.5, 0.72][v]);
      })), x + 6, y + 6);
      const foot = y + art - 9;
      for (const [r, dy, hh, col] of [[27, 0, 8, INK], [26, 1, 2, s.trim[2]], [26, 3, 1, s.trim[1]], [23, 4, 3, s.trim[0]]]) { g.fillStyle = col; g.fillRect(mid - r, foot + dy, r * 2, hh); }
      const hop = lit && c.live ? Math.round(Math.sin(c.time * 5) * 1.5) - 3 : 0;
      disc(g, mid, foot + 1, lit ? 15 : 20, 1, INK);
      picture(g, img, mid - 32, foot - 64 + hop, 64, 64);
      if (info) {
        const tw = w - 16, rows = wrap(info.name, 'big', tw).length;
        let at = y + art + 9;
        const put = (text, font, line, color) => { const n = wrap(text, font, tw).length; drawText(g, text, x + 8, at, tw + 1, n * line, { font, align: 0.5, color }); at += n * line; };
        put(info.name, 'big', 19, lit ? s.accent : s.ink);
        at += 1;
        put(info.kind.includes(',') ? 'Two-handed' : info.kind, 'small', 14, mix(glow, '#ffffff', 0.5));
        put(info.now, 'text', 14, s.dim);
      }
      if (lit) brackets(g, x, y, w, h, 2 + (c.live ? Math.floor(c.time * 3) % 2 : 0), s.accent, 12);
      if (el.key) keycap(g, el.key, mid - keyWide(el.key) / 2, b.y + h + 6, s, lit);
    }
  },
  image: {
    name: 'Image', size: [36, 36], get make() { return { icon: 'face:' + PROJECT.hero }; }, props: [ICON, { k: 'frame', label: 'With a frame', type: 'bool' }, { k: 'try', label: 'Tries goods from the shop', type: 'bool', when: el => el.icon?.startsWith('hero:') }],
    draw(g, b, el, c) {
      const [kind, id] = (el.icon ?? '').split(':');
      if (el.try) c = { ...c, data: tryOn(c) };
      if (kind === 'hero' && c.hero) { if (el.frame) drawPanel(g, c.skin, b.x, b.y, b.w, b.h, 'panel'); if (c.hero.draw(g, b, id, c)) return; }
      if (el.frame || el.pop) { slot(g, b, el, c, el.icon, c.memory); return; }
      picture(g, imageOf(el.icon, Math.max(b.w, b.h), c), b.x, b.y, b.w, b.h);
    }
  },
  grid: {
    name: 'Bag grid', size: [172, 86], make: { cols: 6, rows: 3 },
    props: [{ k: 'cols', label: 'Columns', type: 'num', min: 1, max: 12 }, { k: 'rows', label: 'Rows', type: 'num', min: 1, max: 8 }],
    draw(g, b, el, c) {
      const cells = c.memory.cells ??= [];
      for (let i = 0; i < el.cols * el.rows; i++) {
        const box = cell(el, b, i), item = c.data.bag?.[i];
        const p = c.pointer, over = p && p[0] >= box.x && p[1] >= box.y && p[0] < box.x + box.w && p[1] < box.y + box.h;
        slot(g, box, el, { ...c, state: over && item ? 'hover' : undefined }, item && 'model:' + item, cells[i] ??= {});
      }
    }
  },
  info: {
    name: 'Item description', size: [172, 60], make: { text: 'Hover over an item' }, props: [{ ...TEXT, label: 'When empty' }],
    draw(g, b, el, c) {
      const s = skinOf(c.skin), i = about(c.item, c);
      for (let x = 0; x < b.w; x += 6) { g.fillStyle = s.trim[0]; g.fillRect(Math.round(b.x) + x, b.y, 4, 1); g.fillStyle = INK; g.fillRect(Math.round(b.x) + x, b.y + 1, 4, 1); }
      if (!i) { drawText(g, el.text, b.x, b.y + 8, b.w, 13, { color: s.dim }); return; }
      const n = wrap(i.name, 'big', b.w).length;
      drawText(g, i.name, b.x, b.y + 6, b.w, n * 19, { font: 'big', color: s.accent });
      [i.kind, i.set, i.now].filter(Boolean).forEach((t, j) => drawText(g, t, b.x, b.y + 7 + n * 19 + j * 14, b.w, 14, { color: j ? s.dim : s.ink }));
    }
  },
  slash: {
    name: 'Slash', size: [200, 60], make: { color: '', turn: -12 }, props: [OWN_COLOR, { k: 'turn', label: 'Rotation', type: 'num', min: -180, max: 180 }],
    draw(g, b, el, c) {
      const m = c.memory, k = m.cut = Math.min(1, (m.cut ?? 0) + c.dt * 3.2), f = c.live ? 1 - (1 - k) ** 4 : 1, color = el.color || skinOf(c.skin).accent, R = Math.ceil(Math.hypot(b.w, b.h)) + 2;
      const img = keep(['slash', b.w, b.h, el.turn, color].join('|'), () => raster(R, R, q => { q.translate(R / 2, R / 2); q.rotate((el.turn ?? 0) * Math.PI / 180); slash(q, -b.w / 2, -b.h / 2, b.w, b.h, Math.round(b.w + b.h)); q.fillStyle = color; q.fill(); }));
      const wide = Math.round(R * f);
      if (wide) g.drawImage(img, 0, 0, wide, R, Math.round(b.x + b.w / 2 - R / 2), Math.round(b.y + b.h / 2 - R / 2), wide, R);
    }
  },
  shade: {
    name: 'Darkening', size: [60, 40], full: true, make: { color: '#120b10', power: 0.6, vignette: false, side: '' },
    props: [COLOR, { k: 'power', label: 'Strength', type: 'range', min: 0, max: 1 }, { k: 'side', label: 'From where', type: 'select', options: [['', 'All'], ['l', 'From the left'], ['r', 'From the right'], ['t', 'From above'], ['b', 'From below']], when: el => !el.vignette }, { k: 'vignette', label: 'Edges only', type: 'bool' }],
    draw(g, b, el) {
      const W = Math.round(b.w), H = Math.round(b.h), at = k => el.color + Math.round(el.power * k * 255).toString(16).padStart(2, '0');
      if (!el.vignette && !el.side) { g.fillStyle = at(1); g.fillRect(b.x, b.y, W, H); return; }
      // Four levels with dithering between them
      const tones = [0, 0.3, 0.55, 0.8, 1].map(at);
      g.drawImage(keep(['shade', W, H, el.color, el.power, el.side, el.vignette].join('|'), () => plot(W, H, (x, y) => {
        const v = el.vignette ? (Math.hypot(x / W * 2 - 1, y / H * 2 - 1) - 0.66) / 0.7 : 1 - { l: x / W / 0.55, r: (1 - x / W) / 0.72, t: y / H / 0.6, b: (1 - y / H) / 0.6 }[el.side];
        const i = step(Math.max(0, Math.min(1, el.vignette ? v : v * 1.35)), x >> 1, y >> 1, 4);
        return i ? tones[i] : '';
      })), Math.round(b.x), Math.round(b.y));
    }
  }
};

function orb(g, b, el, c, v, ghost, label) {
  const s = skinOf(c.skin), R = Math.floor(Math.min(b.w, b.h) / 2), cx = Math.round(b.x + b.w / 2), cy = Math.round(b.y + b.h / 2), r = R - 4, level = k => r - Math.round(r * 2 * k);
  disc(g, cx, cy, R, R, INK); disc(g, cx, cy, R - 1, R - 1, s.trim[1]); disc(g, cx, cy, R - 3, R - 3, INK); disc(g, cx, cy, r, r, s.dark);
  for (let y = level(Math.max(v, ghost)); y <= r; y++) {
    const w = Math.round(r * Math.sqrt(Math.max(0, 1 - (y / r) ** 2))), d = y - level(v);
    for (let x = -w; x < w; x += 2) { const wet = d + Math.round(Math.sin(x * 0.35 + c.time * 3) * 1.2) >= 0; if (!wet && ghost <= v + 0.005) continue; g.fillStyle = wet ? d < 2 ? mix(el.color, '#ffffff', 0.55) : y > r * 0.35 ? mix(el.color, '#3a0c2c', 0.35) : el.color : '#fff0c8'; g.fillRect(cx + x, cy + y, 2, 1); }
  }
  g.fillStyle = '#ffffff90'; g.fillRect(cx - Math.round(r * 0.55), cy - Math.round(r * 0.6), 4, 2); g.fillRect(cx - Math.round(r * 0.7), cy - Math.round(r * 0.4), 2, 3);
  if (el.label) drawText(g, fill(el.label, c.data, c.nameOf), b.x, b.y, b.w, b.h, { ...label, font: R > 22 ? 'num' : 'digits' });
}
export const create = (type, more) => ({ type, a: 'cc', x: 0, y: 0, w: ELEMENTS[type].size[0], h: ELEMENTS[type].size[1], ...structuredClone(ELEMENTS[type].make), ...more });
