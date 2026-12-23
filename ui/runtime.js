// Running the UI in a game and in the editor. Game: const ui = createUI({ screens, theme, data, render, nameOf }); ui.show('hud'); every frame ui.draw(g, width, height, dt)
import { ELEMENTS } from './elements.js';
import { CONDITIONS } from './data.js';
import { createDress } from './dressing.js';
import { canvasOf, HAND } from './pixels.js';
import { PROJECT } from '../project.js';

export const HEIGHT = 360;   // screen height in game pixels. A larger number = a smaller UI
const AX = { l: 0, c: 0.5, r: 1 }, AY = { t: 0, c: 0.5, b: 1 };
// The anchor keeps an element at an edge or in the middle of the screen at any aspect ratio. x, y = distance from the anchor
export function place(el, W, H) {
  if (ELEMENTS[el.type].full) return { x: 0, y: 0, w: W, h: H };
  const ax = AX[el.a[0]], ay = AY[el.a[1]];
  if (el.wide) return { x: 0, y: Math.round((H - el.h) * ay + el.y), w: W, h: el.h };
  return { x: Math.round((W - el.w) * ax + el.x), y: Math.round((H - el.h) * ay + el.y), w: el.w, h: el.h };
}
export const unplace = (a, b, W, H) => ({ x: Math.round(b.x - (W - b.w) * AX[a[0]]), y: Math.round(b.y - (H - b.h) * AY[a[1]]) });
export const inside = (b, [x, y]) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h;
const back = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
export const ENTER = { '': 'None', pop: 'Pops up', fade: 'Fades in', up: 'Slides in from below', down: 'Slides in from above', left: 'Slides in from the left', right: 'Slides in from the right' };
export const IDLE = { '': 'None', pulse: 'Blinks', float: 'Floats' };
// An element with its own controls has at (what is under the pointer), press and step (arrows, false = leave the element) in ELEMENTS.
// With drag(el, box, host, point) it also follows the pointer until it is released, for example a slider, and release(el, box, host, point) comes then, point = null when it was cut off.
// With wheel(el, box, host, pixels) it scrolls by the wheel of the mouse over it
const own = el => ELEMENTS[el.type];
const clicks = el => !own(el).at && !!(el.action || el.cd || el.type === 'button');
const picks = el => !!own(el).step || el.type === 'choice' || el.type === 'button' && el.look !== 'hint';   // this can be reached with arrows

export function createUI(host) {
  let paper = null, screen = null, time = 0, since = 0, pointer = null, pressed = null, focus = null, held = null, inKey, last = null, W = 640, H = HEIGHT, memory = new Map();
  const mem = id => memory.get(id) ?? memory.set(id, {}).get(id);
  const visible = el => !el.hide && (CONDITIONS[el.show ?? '']?.[1](host.data) ?? true);
  const layers = () => {
    const s = host.screens.find(s => s.id === screen), under = s?.under && host.screens.find(x => x.id === s.under);
    return [...(under ? [[under, false]] : []), ...(s ? [[s, true]] : [])];
  };
  const hit = p => layers().filter(([, top]) => top).flatMap(([s]) => s.els).filter(el => clicks(el) && visible(el) && inside(place(el, W, H), p)).at(-1) ?? null;
  // Gear can be dragged on the top screen
  const dress = createDress(host), spots = () => layers().filter(([, top]) => top).flatMap(([s]) => s.els).filter(visible).map(el => [el, place(el, W, H)]).reverse();
  function inner(p) {
    if (!p || hit(p)) return null;
    const [el, b] = spots().find(([el, b]) => own(el).at && inside(b, p)) ?? [], to = el && own(el).at(el, b, host, p);
    return to ? { el, b, to } : null;
  }
  // Arrows: the nearest option in the given direction
  function step(dx, dy) {
    const list = layers().filter(([, top]) => top).flatMap(([s]) => s.els).filter(el => picks(el) && visible(el)), mid = el => { const b = place(el, W, H); return [b.x + b.w / 2, b.y + b.h / 2]; };
    if (!list.length) return false;
    const now = list.find(el => el.id === focus);
    if (now && own(now).step?.(now, host, dx, dy)) { host.onSound?.('hover', now); return true; }
    if (!now) focus = list[0].id;
    else {
      const [x, y] = mid(now), far = list.map(el => { const [u, v] = mid(el), ahead = (u - x) * dx + (v - y) * dy; return [ahead, ahead + Math.abs((u - x) * dy + (v - y) * dx) * 2, el]; }).filter(([ahead]) => ahead > 2).sort((a, b) => a[1] - b[1])[0];
      if (!far) return true;
      focus = far[2].id;
    }
    host.onSound?.('hover', list.find(el => el.id === focus));
    return true;
  }
  const ui = {
    get screen() { return screen; }, get time() { return since; }, live: true,
    // fade = seconds in which elements of the screen before go away, those over the whole picture are left out
    show(id, { fade = 0 } = {}) { last = fade > 0 && screen && screen !== id ? { els: host.screens.find(s => s.id === screen)?.els.filter(el => !own(el).full && visible(el)) ?? [], t: fade, long: fade } : null; screen = id; since = 0; pressed = held = null; focus = (host.screens.find(s => s.id === id)?.els ?? []).find(el => (el.type === 'button' || own(el).step) && picks(el) && visible(el))?.id ?? null; dress.cancel(); for (const el of host.screens.find(s => s.id === id)?.els ?? []) memory.delete(el.id); if (ui.live) host.onSound?.('open', id); },
    replay() { since = 0; },
    move(p) { if (held && p) { pointer = p; own(held.el).drag(held.el, held.b, host, p); return true; } const was = pointer && hit(pointer), now = p && hit(p); pointer = p; const deep = inner(p), key = deep?.to.key; if (key && key !== inKey && !dress.dragging) host.onSound?.('hover', deep.el); inKey = key; if (deep) focus = deep.el.id; if (now && picks(now)) focus = now.id; if (now && now !== was && !dress.dragging) host.onSound?.('hover', now); if (dress.dragging) { dress.move(spots(), p); return true; } return !!(p && (hit(p) || deep || dress.hover(spots(), p))); },
    down(p) { pointer = p; pressed = hit(p); const deep = inner(p); if (deep) { own(deep.el).press(deep.el, deep.b, host, deep.to); focus = deep.el.id; host.onSound?.('press', deep.el); if (own(deep.el).drag) held = deep; return true; } return !!pressed || dress.down(spots(), p); },
    up(p) { pointer = p; if (held) { const { el, b } = held; held = null; own(el).release?.(el, b, host, p); return; } dress.up(spots(), p); const el = pressed; pressed = null; if (el && p && hit(p) === el) host.onUse?.(el); },
    // The wheel over a point: true = an element has taken it
    wheel(p, by) { const [el, b] = spots().find(([el, b]) => own(el).wheel && inside(b, p)) ?? []; if (!el) return false; pointer = p; own(el).wheel(el, b, host, by); return true; },
    key(k) {
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
      if (way) return step(...way);
      if (k === 'Enter') { const el = host.screens.find(s => s.id === screen)?.els.find(el => el.id === focus && visible(el)); if (el) host.onUse?.(el); return !!el; }
      if (k === 'Escape') k = 'Esc';
      const el = layers().filter(([, top]) => top).flatMap(([s]) => s.els).find(el => el.key && el.key.toLowerCase() === k.toLowerCase() && visible(el));
      if (el) { mem(el.id).tap = 0.12; host.onUse?.(el); }
      return !!el;
    },
    // skip(el) = do not draw the element; in the editor (live = false) everything is drawn and nothing moves
    // The whole UI is made on a 1:1 canvas in game pixels and enlarged into g at once, so all pixels are equally large.
    // In the smooth look the canvas has as many pixels as `out` and is only scaled, elements still measure in game pixels
    draw(out, w, h, dt, skip) {
      W = w; H = h; time += dt; since += dt;
      const smooth = PROJECT.ui === 'smooth', k = smooth ? out.getTransform().a : 1, pw = Math.round(W * k), ph = Math.round(H * k);
      if (paper?.width !== pw || paper.height !== ph) paper = canvasOf(pw, ph);
      const g = paper.getContext('2d');
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, W, H);
      g.imageSmoothingEnabled = smooth;
      const over = ui.live && pointer && hit(pointer), item = ui.live && !dress.dragging ? dress.peek(spots(), pointer) : null;
      if (last && ui.live) {
        if ((last.t -= dt) <= 0) last = null;
        else for (const el of last.els) { g.save(); g.globalAlpha = last.t / last.long; ELEMENTS[el.type].draw(g, place(el, W, H), el, { data: host.data, skin: el.skin || host.theme.skin, dt, time, memory: mem(el.id), pointer: null, render: host.render, nameOf: host.nameOf, hero: host.hero, portrait: host.portrait, models: host.models, live: true, sound: host.sound, item: null, drop: null }); g.restore(); }
      }
      for (const [s, top] of layers()) {
        s.els.forEach((el, i) => {
          if (el.hide || skip?.(el) || (ui.live || !top) && !visible(el)) return;
          const b = place(el, W, H), m = mem(el.id);
          if (m.tap > 0) m.tap -= dt;
          g.save();
          if (ui.live && top) {
            if (el.snd?.enter && since > i * 0.025 && since - dt <= i * 0.025) host.onSound?.('enter', el);
            const t = Math.max(0, Math.min(1, (since - i * 0.025) / 0.32)), k = 1 - back(t);
            if (el.enter === 'fade') g.globalAlpha = Math.ceil(t * 4) / 4;   // in steps like a palette
            if (el.enter === 'pop') { if (!t) return g.restore(); b.y -= Math.round(k * 14); }
            const off = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] }[el.enter];
            if (off) { if (!t) return g.restore(); b.x += Math.round(off[0] * k * 60); b.y += Math.round(off[1] * k * 60); }
          }
          if (ui.live && el.idle === 'pulse') g.globalAlpha *= [0.4, 0.7, 1, 0.7][Math.floor(time * 6) % 4];
          if (ui.live && el.idle === 'float') b.y += Math.round(Math.sin(time * 2.5) * 2);
          const state = m.tap > 0 || pressed === el ? 'down' : over === el || ui.live && top && focus === el.id ? 'hover' : undefined;
          ELEMENTS[el.type].draw(g, b, el, { data: host.data, skin: el.skin || host.theme.skin, dt, time, memory: m, state, pointer: ui.live && top ? pointer : null, render: host.render, nameOf: host.nameOf, hero: host.hero, portrait: host.portrait, models: host.models, live: ui.live && top, sound: host.sound, item, drop: top && dress.drop });
          g.restore();
        });
      }
      dress.draw(g, spots());
      if (ui.live && pointer && host.cursor && !smooth) g.drawImage(HAND, Math.round(pointer[0]) - 1, Math.round(pointer[1]) - 1);
      out.imageSmoothingEnabled = false;
      out.drawImage(paper, 0, 0, W, H);
    }
  };
  return ui;
}
