// Editing timeline: tracks with clips, ruler, playhead, dragging, trimming, snapping and overwriting neighbours
import { drawWave } from '../sound/tracks.js';
import { icon, showMenu } from '../lib/library.js';
import { clamp } from './timing.js';

export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const button = (props, name, label, click) => {
  const b = el('button', { type: 'button', title: label, ...props }, ...(name ? [icon(name)] : []), ...(props.text ? [props.text] : []));
  b.setAttribute('aria-label', label);
  b.addEventListener('click', click);
  return b;
};
const round = v => Math.round(v * 20) / 20, SOLO = new Set(['camera', 'anim', 'face', 'music']);   // only one clip at a time on these tracks
export const listOf = (cut, { kind, actor }) => {
  const a = cut.actors.find(x => x.id === actor);
  return { camera: cut.camera, text: cut.texts, effect: cut.effects, sound: cut.sounds, music: cut.music, actor: cut.actors, anim: a?.anims, face: a?.faces, path: a?.path }[kind] ?? [];
};
// A new or moved clip overwrites what is under it (like in Premiere)
export function overwrite(cut, sel, c) {
  const list = listOf(cut, sel);
  if (sel.kind === 'path') return list.sort((a, b) => a.t - b.t);
  if (!SOLO.has(sel.kind)) return;
  const end = c.t + c.len;
  for (const o of [...list]) {
    const stop = o.t + o.len;
    if (o === c || o.t >= end - 0.001 || stop <= c.t + 0.001) continue;
    if (o.t < c.t) o.len = c.t - o.t;
    else { const d = end - o.t; o.t = end; o.len -= d; if (sel.kind === 'anim') o.off = (o.off ?? 0) + d * (o.speed ?? 1); }
    if (o.len < 0.08) list.splice(list.indexOf(o), 1);
  }
  list.sort((a, b) => a.t - b.t);
}

export function createTimeline(root, on) {
  let pps = 60, fitted = false, t = 0;
  const ruler = el('canvas', { className: 'cs-ruler' }), rows = el('div', { className: 'cs-rows' }), head = el('i', { className: 'cs-head' }), corner = el('div', { className: 'cs-gutter cs-corner' });
  const inner = el('div', { className: 'cs-inner' }, el('div', { className: 'cs-row cs-top' }, corner, ruler), rows, head);
  root.append(inner);
  const gutter = () => corner.offsetWidth, span = () => Math.max(on.length() + 4, (root.clientWidth - gutter()) / pps);
  const timeAt = x => Math.max(0, (x - ruler.getBoundingClientRect().left) / pps);

  function snap(v, skip, loose) {
    if (loose) return round(v);
    const cut = on.cut(), marks = [0, t];
    for (const list of [cut.camera, cut.texts, cut.effects, cut.sounds, cut.music, ...cut.actors.flatMap(a => [a.anims, a.faces, a.path])]) for (const c of list) if (c !== skip) marks.push(c.t, ...(c.len ? [c.t + c.len] : []));
    const best = marks.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a);
    return Math.abs(best - v) * pps < 7 ? best : round(v);
  }
  function drag(move, end) {
    const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); end?.(); };
    addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  }
  const seek = e => on.seek(snap(timeAt(e.clientX), null, e.altKey));
  ruler.addEventListener('pointerdown', e => { if (e.button) return; seek(e); drag(seek); });

  function grab(e, c, sel, len) {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    document.activeElement?.blur();
    const mode = e.target.dataset.edge ?? 'move', x0 = e.clientX, from = { ...c }, end = c.t + len;
    let moved = false;
    on.pick(sel);
    drag(m => {
      if (!moved && Math.abs(m.clientX - x0) < 4) return;
      const d = (m.clientX - x0) / pps, first = !moved;
      moved = true;
      on.change(() => {
        if (mode === 'move') {
          const a = snap(from.t + d, c, m.altKey), b = snap(end + d, c, m.altKey) - len;
          c.t = Math.max(0, c.len && Math.abs(b - from.t - d) < Math.abs(a - from.t - d) ? b : a);
        } else if (mode === 'left') {
          c.t = clamp(snap(from.t + d, c, m.altKey), 0, end - 0.1);
          c.len = end - c.t;
          if (sel.kind === 'anim') c.off = Math.max(0, (from.off ?? 0) + (c.t - from.t) * (c.speed ?? 1));
        } else c.len = Math.max(0.1, snap(end + d, c, m.altKey) - c.t);
      }, first);
    }, () => { if (moved) on.change(() => overwrite(on.cut(), sel, c), false); });
  }

  function clip(c, sel, lane = 0) {
    const len = sel.kind === 'sound' ? on.soundLength(c.sound) : c.len, p = on.picked(), picked = p?.kind === sel.kind && p.id === c.id;
    const b = el('div', { className: `cs-clip k-${sel.kind}${picked ? ' on' : ''}`, title: on.name(c, sel) });
    b.style.left = c.t * pps + 'px';
    b.style.width = Math.max(6, len * pps - 1) + 'px';
    if (lane) b.style.top = 3 + lane * 27 + 'px';
    if (sel.kind === 'sound') { const w = on.wave(c.sound); if (w) { const cv = el('canvas'); b.append(cv); b.paint = () => drawWave(cv, w.data, w.length, picked ? '#ffffff88' : '#ffffff44'); } }
    b.append(el('span', { textContent: on.name(c, sel) }));
    if (sel.kind !== 'sound') b.append(...['left', 'right'].map(edge => { const i = el('i', { className: edge }); i.dataset.edge = edge; return i; }));
    b.addEventListener('pointerdown', e => grab(e, c, sel, len));
    b.addEventListener('dblclick', () => on.seek(c.t));
    return b;
  }
  // Overlapping clips stack below each other
  function packed(list, kind) {
    const ends = [];
    return { clips: [...list].sort((a, b) => a.t - b.t).map(c => {
      const end = c.t + (kind === 'sound' ? on.soundLength(c.sound) : c.len);
      let lane = ends.findIndex(e => e <= c.t + 0.01);
      if (lane < 0) lane = ends.length;
      ends[lane] = end;
      return clip(c, { kind, id: c.id }, lane);
    }), lanes: Math.max(1, ends.length) };
  }
  function row(name, kinds, strips, height, { actor, on: lit, click } = {}) {
    const title = click ? button({ className: 'cs-name', text: name }, null, name, click) : el('span', { className: 'cs-name', textContent: name });
    const add = button({ className: 'cs-add' }, 'plus', 'Add: ' + name, () => on.add(kinds, add, actor));
    const lane = el('div', { className: 'cs-lane' }, ...strips), r = el('div', { className: 'cs-row' + (lit ? ' on' : '') }, el('div', { className: 'cs-gutter' }, title, add), lane);
    lane.style.height = height + 'px';
    lane.style.width = span() * pps + 'px';
    lane.addEventListener('pointerdown', e => { if (!e.button) { on.pick(actor ? { kind: 'actor', id: actor } : null); seek(e); drag(seek); } });
    r.addEventListener('dragover', e => { if (on.canDrop()) { e.preventDefault(); r.classList.add('drop'); } });
    r.addEventListener('dragleave', e => { if (!r.contains(e.relatedTarget)) r.classList.remove('drop'); });
    r.addEventListener('drop', e => { e.preventDefault(); r.classList.remove('drop'); on.drop(snap(timeAt(e.clientX)), actor); });
    return r;
  }
  function actorRow(a) {
    const sel = kind => c => ({ kind, id: c.id, actor: a.id }), p = on.picked();
    const strip = (cls, ...kids) => el('div', { className: 'cs-strip ' + cls }, ...kids);
    const path = strip('s-path', ...a.path.slice(1).map((k, i) => { const o = a.path[i]; if (Math.hypot(k.x - o.x, k.z - o.z) < 0.05) return ''; const l = el('u'); l.style.left = o.t * pps + 'px'; l.style.width = (k.t - o.t) * pps + 'px'; return l; }), ...a.path.map(k => {
      const b = el('b', { className: p?.kind === 'path' && p.id === k.id ? 'on' : '', title: 'Path point ' + k.t.toFixed(2) + ' s' });
      b.style.left = k.t * pps + 'px';
      b.addEventListener('pointerdown', e => { on.seek(k.t); grab(e, k, sel('path')(k), 0); });
      return b;
    }));
    path.title = 'Double-click adds a path point';
    path.addEventListener('dblclick', e => { if (e.target === path) on.addKey(a.id, round(timeAt(e.clientX))); });
    return row(a.name, ['anim', 'face', 'path', 'cast'], [
      strip('s-anim', ...a.anims.map(c => clip(c, sel('anim')(c)))), strip('s-face', ...a.faces.map(c => clip(c, sel('face')(c)))), path
    ], 72, { actor: a.id, on: p?.actor === a.id || p?.kind === 'actor' && p.id === a.id, click: () => on.pick({ kind: 'actor', id: a.id }) });
  }

  function drawRuler() {
    const w = root.clientWidth, h = 24, dpr = Math.min(devicePixelRatio, 2), g = ruler.getContext('2d'), wide = Math.min(8000, span() * pps);
    if (!w) return;
    ruler.width = wide * dpr; ruler.height = h * dpr;
    ruler.style.width = wide + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = '12px Inter, system-ui, sans-serif';
    const step = [0.25, 0.5, 1, 2, 5, 10, 20].find(s => s * pps >= 56) ?? 30;
    for (let i = 0; i * step / 5 * pps < wide; i++) {
      const x = Math.round(i * step / 5 * pps) + 0.5, big = i % 5 === 0;
      g.fillStyle = big ? '#6a6a6a' : '#444';
      g.fillRect(x, big ? 14 : 19, 1, 10);
      g.fillStyle = '#a3a3a3';
      if (big) g.fillText(+(i * step / 5).toFixed(2) + ' s', x + 4, 13);
    }
    const end = on.length() * pps;
    g.fillStyle = '#4ea1ff';
    g.fillRect(0, 22, end, 2);
  }
  const api = {
    draw() {
      const cut = on.cut();
      if (!root.clientWidth) return;
      if (!fitted) { fitted = true; pps = clamp((root.clientWidth - gutter() - 24) / on.length(), 12, 240); }
      const texts = packed(cut.texts, 'text'), effects = packed(cut.effects, 'effect'), songs = packed(cut.sounds, 'sound'), h = n => 6 + n * 27;
      rows.replaceChildren(
        row('Camera', ['shot'], cut.camera.map(c => clip(c, { kind: 'camera', id: c.id })), 33),
        ...cut.actors.map(actorRow),
        row('Texts', ['text'], texts.clips, h(texts.lanes)), row('Effects', ['effect'], effects.clips, h(effects.lanes)),
        row('Sounds', ['sound'], songs.clips, h(songs.lanes)), row('Music', ['music'], cut.music.map(c => clip(c, { kind: 'music', id: c.id })), 33));
      for (const b of rows.querySelectorAll('.k-sound')) b.paint?.();
      drawRuler();
      api.move(t);
    },
    move(now, follow) {
      t = now;
      const x = t * pps;
      head.style.transform = `translateX(${gutter() + x}px)`;
      if (follow) { const view = root.clientWidth - gutter(); if (x < root.scrollLeft || x > root.scrollLeft + view - 20) root.scrollLeft = x - 40; }
    },
    zoom(k, at) {
      const x = at === undefined ? t * pps - root.scrollLeft : at - root.getBoundingClientRect().left - gutter(), time = (root.scrollLeft + x) / pps;
      pps = clamp(pps * k, 12, 400);
      api.draw();
      root.scrollLeft = time * pps - x;
    },
    fit() { fitted = false; root.scrollLeft = 0; api.draw(); }
  };
  root.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); api.zoom(Math.exp(-e.deltaY * 0.003), e.clientX); } }, { passive: false });
  let width = 0;
  new ResizeObserver(() => { if (root.clientWidth !== width) { width = root.clientWidth; api.draw(); } }).observe(root);
  return api;
}
export { showMenu };
