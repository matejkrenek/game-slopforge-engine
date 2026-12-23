// Things put together from sprites: a part has sockets, another part fits into each of them and may bring sockets of its own, to any depth.
// A sprite is a part when it has `part`, its kind. Parts are drawn nose up, those with a side as the right one. All places are pixels [x, y] of the drawing:
//   joint: where it is attached
//   sockets: [{ id, name, kinds: [kind], at, both: one on each side (ids get -r and -l), under: drawn below its owner }]
//   marks: [{ name, at, effect }] places the game asks for, such as muzzles. effect = id of the effect chosen for it, if any
// as: a root may change the drawing of whatever is fitted on it, as(part) returns a part with the same id, such as a larger one (enlarge.js)
// Fitted: { path: id of a part }, path = ids of sockets from the root, 'wing-l/tip'
import { canvasOf } from '../ui/pixels.js';
import { MEMORY, allSprites, edgeOf, picture, spriteOf } from './sprites.js';

export const KINDS = {}, MARKS = {};   // id: name, added by extend({ parts: { kinds, marks } })
export const partsOf = kind => allSprites().filter(s => s.part === kind);
export const middleOf = s => [(s.w - 1) >> 1, (s.h - 1) >> 1];
export const fits = (part, socket) => socket.kinds.includes(part.part);
// The same socket on the other side, or null
export const twin = path => /-[lr](?=\/|$)/.test(path) ? path.replace(/-([lr])(?=\/|$)/, (_, s) => s === 'l' ? '-r' : '-l') : null;

// root = sprite. Result in pixels of the root's drawing: pieces [{ part, x, y (left top corner), flip, path }] from the lowest, sockets [{ path, name, kinds, x, y, part }], marks [{ name, effect, x, y, flip, path, part (its id) }]
export function assemble(root, fitted) {
  const pieces = [], sockets = [], marks = [], as = root.as ?? (s => s);
  (function add(part, left, top, flip, path, depth) {
    const at = ([x, y]) => [left + (flip ? part.w - 1 - x : x), top + y];
    const own = (part.sockets ?? []).flatMap(s => s.both ? [[s, '-r', s.at, flip], [s, '-l', [part.w - 1 - s.at[0], s.at[1]], !flip]] : [[s, '', s.at, flip]]).map(([s, side, place, turned]) => {
      const [x, y] = at(place), where = (path && path + '/') + s.id + side, it = fitted[where] && spriteOf(fitted[where]) && as(spriteOf(fitted[where])), fit = it && fits(it, s) && depth < 6 ? it : null;
      sockets.push({ path: where, name: s.name ?? s.id, kinds: s.kinds, x, y, part: fit?.id ?? null });
      return { s, x, y, where, fit, turned };
    });
    const fill = under => { for (const o of own) if (o.fit && !!o.s.under === under) { const [jx, jy] = o.fit.joint ?? middleOf(o.fit); add(o.fit, o.x - (o.turned ? o.fit.w - 1 - jx : jx), o.y - jy, o.turned, o.where, depth + 1); } };
    fill(true);
    pieces.push({ part, x: left, y: top, flip, path });
    for (const m of part.marks ?? []) { const [x, y] = at(m.at); marks.push({ name: m.name, effect: m.effect, x, y, flip, path, part: part.id }); }
    fill(false);
  })(root, 0, 0, false, '', 0);
  return { pieces, sockets, marks };
}
// The whole in one picture, nose up, the middle of the root in its middle. x, y = where the root's corner is in it
export function compose(root, fitted) {
  const all = assemble(root, fitted), [mx, my] = middleOf(root);
  let rx = 1, ry = 1;
  for (const { part, x, y } of all.pieces) { rx = Math.max(rx, mx - x + 1, x + part.w - mx); ry = Math.max(ry, my - y + 1, y + part.h - my); }
  const canvas = canvasOf(rx * 2 + 1, ry * 2 + 1), g = canvas.getContext('2d', MEMORY), dx = rx - mx, dy = ry - my;
  for (const { part, x, y, flip } of all.pieces) {
    const img = picture({ ...part, turns: 0 }), e = edgeOf(part) ? 1 : 0;
    g.setTransform(flip ? -1 : 1, 0, 0, 1, x + dx + (flip ? part.w : 0), y + dy);
    g.drawImage(img, -e, -e);
  }
  return { ...all, canvas, x: dx, y: dy };
}
// The whole as a sprite of the game: nose to the right like all sprites. Register it with makeSprite(). marks are measured from its middle
export function wholeSprite(id, name, root, fitted, { turns = 64 } = {}) {
  const { canvas, marks } = compose(root, fitted), [mx, my] = middleOf(root), w = canvas.height, h = canvas.width;
  return { id, name, w, h, turns, hidden: true, draw(g) { g.translate(w, 0); g.rotate(Math.PI / 2); g.drawImage(canvas, 0, 0); }, marks: marks.map(m => ({ ...m, x: my - m.y, y: m.x - mx })) };
}
