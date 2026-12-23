// Buildings on a grid: bases, outposts, anything built from blocks that stand side by side. (Things that hang on each other, such as ships, are in modular.js.)
// A block is a sprite whose `part` is one of BUILDING.kinds. It may say:
//   cells: [w, h] how many squares it takes, without it counted from the size of the drawing. The drawing is centred on them and may reach over (gun barrels, masts)
//   ports: sides that connect to a neighbour, any of 'nesw', without it all of them
//   marks: as in modular.js
// Plan: { id, name, color?, blocks: [{ part: id of a sprite, x, y: left top square, turn: 0 to 3 quarters clockwise }] }, plain data that can be stored. Squares may be negative.
// Neighbours whose ports meet are joined by the sprite `link`, drawn under the blocks along the axis of the joint
import { canvasOf } from '../ui/pixels.js';
import { mainOf, recolor } from './recolor.js';
import { MEMORY, edgeOf, picture, spriteOf } from './sprites.js';

export const BUILDING = { cell: 16, kinds: {}, link: '', looks: {} };   // set by extend({ building }). looks: { <plan.color>: { <colour>: <its exact replacement> } }, for a faction with its own body colours
export const isBlock = s => !!s && s.part in BUILDING.kinds;
export const isPlan = p => typeof p?.id === 'string' && Array.isArray(p.blocks) && p.blocks.every(b => typeof b?.part === 'string' && [b.x, b.y, b.turn].every(Number.isInteger));
export const cellsOf = (s, turn = 0) => { const [w, h] = s.cells ?? [s.w, s.h].map(n => Math.max(1, Math.round(n / BUILDING.cell))); return turn % 2 ? [h, w] : [w, h]; };
const opens = (b, side) => (b.sprite.ports ?? 'nesw').includes('nesw'[(side - b.turn + 4) % 4]);

// The blocks of a plan with their size and sprite. A block whose sprite is gone is left out, i = its place in the plan
export const blocksOf = plan => plan.blocks.flatMap((b, i) => { const sprite = spriteOf(b.part); if (!isBlock(sprite)) return []; const [w, h] = cellsOf(sprite, b.turn); return [{ ...b, i, w, h, sprite }]; });
function squares(blocks) {
  const map = new Map();
  for (const b of blocks) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) map.set(x + ',' + y, b);
  return map;
}
export const blockAt = (plan, x, y) => blocksOf(plan).findLast(b => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) ?? null;
// Is there room for a block?
export function hasRoom(plan, block) {
  const [w, h] = cellsOf(spriteOf(block.part), block.turn);
  return !blocksOf(plan).some(b => block.x < b.x + b.w && b.x < block.x + w && block.y < b.y + b.h && b.y < block.y + h);
}
// Joints between neighbours: [{ a, b (blocks), x, y (in squares), turn: 0 = one above the other, 1 = side by side }]. A long shared side gets more of them
export function linksOf(blocks) {
  const map = squares(blocks), links = [];
  for (const a of blocks) for (const side of [1, 2]) {
    if (!opens(a, side)) continue;
    const across = side === 1, from = across ? a.y : a.x, to = from + (across ? a.h : a.w), at = across ? a.x + a.w : a.y + a.h, other = n => map.get(across ? at + ',' + n : n + ',' + at);
    for (let n = from; n < to;) {
      const b = other(n), start = n;
      while (n < to && other(n) === b) n++;
      if (!b || b === a || !opens(b, side + 2 & 3)) continue;
      const count = Math.max(1, Math.round((n - start) / 3));
      for (let i = 0; i < count; i++) { const p = start + (n - start) * (i + 0.5) / count; links.push(across ? { a, b, x: at, y: p, turn: 1 } : { a, b, x: p, y: at, turn: 0 }); }
    }
  }
  return links;
}
// Blocks not joined to the main (largest) part of the building
export function looseBlocks(blocks, links = linksOf(blocks)) {
  const next = new Map(blocks.map(b => [b, []])), groups = [], seen = new Set();
  for (const { a, b } of links) { next.get(a).push(b); next.get(b).push(a); }
  for (const b of blocks) if (!seen.has(b)) { const group = [b]; seen.add(b); for (const c of group) for (const d of next.get(c)) if (!seen.has(d)) { seen.add(d); group.push(d); } groups.push(group); }
  const size = g => g.reduce((n, b) => n + b.w * b.h, 0);
  return groups.sort((a, b) => size(b) - size(a)).slice(1).flat();
}
// Copies of a block for a symmetrical building around the middle of the square 0, 0: how = 'sides' (left and right) or 'four' (all four sides). The first one is the block itself
export function mirrorBlock(block, how) {
  const [w, h] = cellsOf(spriteOf(block.part), block.turn), all = [block];
  if (how === 'sides') all.push({ ...block, x: 1 - block.x - w, turn: (4 - block.turn) % 4 });
  if (how === 'four') for (let i = 0, b = block, u = w, v = h; i < 3; i++) { b = { ...b, x: 1 - b.y - v, y: b.x, turn: (b.turn + 1) % 4 }; [u, v] = [v, u]; all.push(b); }
  // Halves of a drawing look alike, so a copy on the same place is the same block
  return all.filter((b, i) => all.findIndex(o => o.x === b.x && o.y === b.y) === i);
}

// Pictures of blocks in the colour of the building and turned, kept until the sprite changes
const looks = new WeakMap();
export function blockPicture(sprite, turn = 0, color = '') {
  let mine = looks.get(sprite);
  if (!mine) looks.set(sprite, mine = new Map());
  const key = turn + color;
  if (!mine.has(key)) mine.set(key, turn ? turned(blockPicture(sprite, 0, color), turn) : picture({ ...dyed(sprite, color), turns: 0 }));
  return mine.get(key);
}
function dyed(s, color) {
  if (!color || !s.colors) return s;
  const keys = Object.keys(s.colors), colors = keys.map(k => s.colors[k]), main = mainOf(colors, colors.map(() => 1), s.main);
  if (!main || main === color) return s;
  const exact = BUILDING.looks[color], next = recolor(colors, main, color).colors.map((c, i) => exact?.[colors[i]] ?? c);
  return { ...s, colors: Array.isArray(s.colors) ? next : Object.fromEntries(keys.map((k, i) => [k, next[i]])) };
}
function turned(img, turn) {
  const { width: w, height: h } = img, c = canvasOf(...(turn % 2 ? [h, w] : [w, h]));
  const g = c.getContext('2d', MEMORY);
  g.setTransform(...[, [0, 1, -1, 0, h, 0], [-1, 0, 0, -1, w, h], [0, -1, 1, 0, 0, w]][turn]);
  g.drawImage(img, 0, 0);
  return c;
}
// How far from a joint the drawing of a block begins, 0 if it never does
const solid = new WeakMap();
function gapTo(b, link, way, color) {
  const { cell } = BUILDING, img = blockPicture(b.sprite, b.turn, color), { width: w, height: h } = img;
  if (!solid.has(img)) solid.set(img, img.getContext('2d', MEMORY).getImageData(0, 0, w, h).data);
  const data = solid.get(img), x = link.x * cell - Math.floor((b.x + b.w / 2) * cell - w / 2), y = link.y * cell - Math.floor((b.y + b.h / 2) * cell - h / 2), far = (link.turn ? b.w : b.h) * cell / 2;
  for (let d = 0; d < far; d++) { const n = way < 0 ? -1 - d : d, u = Math.floor(link.turn ? x + n : x), v = Math.floor(link.turn ? y : y + n); if (u >= 0 && v >= 0 && u < w && v < h && data[(v * w + u) * 4 + 3]) return d; }
  return 0;
}
// Where everything is, in pixels from the corner of the square 0, 0: pieces [{ img, x, y, block }] from the lowest, marks [{ name, effect, x, y, turn, part, block }]
export function layBuilding(plan) {
  const { cell, link } = BUILDING, blocks = blocksOf(plan), links = linksOf(blocks), pieces = [], marks = [], joint = spriteOf(link);
  const put = (img, cx, cy, block) => pieces.push({ img, x: Math.floor(cx - img.width / 2), y: Math.floor(cy - img.height / 2), block });
  if (joint) for (const l of links) {
    const img = blockPicture(joint, l.turn, plan.color), step = joint.h - 4, dx = l.turn ? 1 : 0, dy = 1 - dx;
    // A block with cut corners may begin further from its edge, the joint goes on until it meets it
    for (const [b, way] of [[l.a, -1], [l.b, 1]]) for (let n = Math.ceil((gapTo(b, l, way, plan.color) - joint.h / 2 + 2) / step); n > 0; n--) put(img, l.x * cell + dx * way * n * step, l.y * cell + dy * way * n * step);
    put(img, l.x * cell, l.y * cell);
  }
  const over = b => { const [w, h] = cellsOf(b.sprite); return b.sprite.w > w * cell || b.sprite.h > h * cell; };   // what reaches over its squares lies on top
  for (const b of [...blocks.filter(b => !over(b)), ...blocks.filter(over)]) {
    const s = b.sprite, e = edgeOf(s) ? 1 : 0;
    put(blockPicture(s, b.turn, plan.color), (b.x + b.w / 2) * cell, (b.y + b.h / 2) * cell, b);
    const { x, y } = pieces.at(-1), W = s.w + e * 2, H = s.h + e * 2;
    for (const m of s.marks ?? []) { const u = m.at[0] + e, v = m.at[1] + e, [p, q] = [[u, v], [H - 1 - v, u], [W - 1 - u, H - 1 - v], [v, W - 1 - u]][b.turn]; marks.push({ name: m.name, effect: m.effect, x: x + p, y: y + q, turn: b.turn, part: s.id, block: b }); }
  }
  return { blocks, links, pieces, marks };
}
// The whole in one picture. x, y = where the corner of the square 0, 0 is in it
export function composeBuilding(plan) {
  const all = layBuilding(plan);
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const { img, x, y } of all.pieces) { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + img.width); b = Math.max(b, y + img.height); }
  if (!all.pieces.length) l = t = 0, r = b = 1;
  const canvas = canvasOf(r - l, b - t), g = canvas.getContext('2d', MEMORY);
  for (const { img, x, y } of all.pieces) g.drawImage(img, x - l, y - t);
  return { ...all, canvas, x: -l, y: -t };
}
