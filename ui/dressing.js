// Dragging gear: bag <-> slots <-> 3D character. A short click puts the item on or takes it off
// model slot -> key in the game data
export const WEAR = { helmet: 'helmet', chest: 'chest', gloves: 'gloves', pants: 'pants', boots: 'boots', weapon: 'weapon', shield: 'shield' };
const KEYS = new Set(Object.values(WEAR));

// A cell of the bag grid
export function cell(el, b, i) {
  const size = Math.floor(Math.min((b.w + 2) / el.cols, (b.h + 2) / el.rows)) - 2;
  return { x: b.x + (i % el.cols) * (size + 2), y: b.y + Math.floor(i / el.cols) * (size + 2), w: size, h: size };
}
const has = (b, p) => p[0] >= b.x && p[1] >= b.y && p[0] < b.x + b.w && p[1] < b.y + b.h;

// host: { data, models, render, hero, onWear }
export function createDress(host) {
  let drag = null;
  const itemOf = id => host.models?.find(m => m.id === id), keyOf = id => WEAR[itemOf(id)?.type];
  // What is under the pointer. list = [[element, place]] from the top
  function at(list, p) {
    if (!p) return null;
    for (const [el, b] of list) {
      if (!has(b, p)) continue;
      if (el.type === 'grid') { for (let i = 0; i < el.cols * el.rows; i++) { const box = cell(el, b, i); if (has(box, p)) return { kind: 'bag', i, box, item: host.data.bag?.[i] }; } return null; }
      const [kind, id] = (el.icon ?? '').split(':');
      if (el.type === 'slot' && !el.cd && !el.action && kind === 'data' && KEYS.has(id)) return { kind: 'worn', key: id, box: b, item: host.data[id] };
      if (el.type === 'image' && kind === 'hero') return { kind: 'hero', id, box: b };
      if (el.type === 'button') return null;
    }
    return null;
  }
  const bagSize = list => Math.max(0, ...list.filter(([el]) => el.type === 'grid').map(([el]) => el.cols * el.rows));
  function free(list) { const n = bagSize(list), bag = host.data.bag ??= []; for (let i = 0; i < n; i++) if (!bag[i]) return i; return -1; }
  const told = (item, on) => { host.onWear?.(item, on); globalThis.dispatchEvent?.(new CustomEvent('ui-wear', { detail: { item, on } })); };
  function wear(list, i) {
    const d = host.data, id = d.bag[i], item = itemOf(id), key = keyOf(id);
    if (!key) return;
    // A two-handed weapon and a shield exclude each other
    const other = item.hands === 2 ? 'shield' : key === 'shield' && itemOf(d.weapon)?.hands === 2 ? 'weapon' : null, old = d[key];
    if (other && d[other]) {
      const spot = old ? free(list) : i;
      if (spot < 0) return;
      d.bag[i] = old ?? null;
      d.bag[spot] = d[other];
      d[other] = null;
    } else d.bag[i] = old ?? null;
    d[key] = id;
    told(item, true);
  }
  function strip(list, key, i) {
    const d = host.data, there = i === undefined ? null : d.bag?.[i];
    if (there && keyOf(there) === key) return wear(list, i);
    const spot = i !== undefined && !there ? i : free(list), item = itemOf(d[key]);
    if (spot < 0) return;
    d.bag[spot] = d[key];
    d[key] = null;
    told(item, false);
  }
  const fits = to => to && (drag.kind === 'bag' ? to.kind === 'hero' || to.kind === 'bag' || to.key === keyOf(drag.item) : to.kind === 'bag');
  return {
    get dragging() { return !!drag; },
    // Highlight of the character when an item can be dropped on it
    get drop() { return drag?.moved && drag.kind === 'bag' && keyOf(drag.item) ? drag.over?.kind === 'hero' ? 'over' : 'ready' : ''; },
    peek: (list, p) => at(list, p)?.item ?? null,
    hover: (list, p) => { const t = at(list, p); return !!t && (t.kind === 'hero' || !!t.item); },
    down(list, p) {
      const t = at(list, p);
      if (!t || t.kind !== 'hero' && !t.item) return false;
      drag = { ...t, from: p, p, time: performance.now(), moved: false };
      if (t.kind === 'hero') host.hero?.hold(t.id, true);
      return true;
    },
    move(list, p) {
      if (!drag || !p) return;
      const now = performance.now();
      if (drag.kind === 'hero') host.hero?.turn(drag.id, p[0] - drag.p[0], (now - drag.time) / 1000);
      if (Math.hypot(p[0] - drag.from[0], p[1] - drag.from[1]) > 3) drag.moved = true;
      drag.p = p; drag.time = now;
      drag.over = at(list, p);
    },
    // p = null: interrupted, nothing happens
    up(list, p) {
      const d = drag;
      if (!d) return;
      if (d.kind === 'hero') host.hero?.hold(d.id, false);
      else if (p) {
        const to = d.moved ? at(list, p) : { kind: d.kind === 'bag' ? 'hero' : 'bag' };
        if (fits(to)) {
          if (d.kind === 'worn') strip(list, d.key, to.i);
          else if (to.kind !== 'bag') wear(list, d.i);
          else if (to.i !== d.i) { const bag = host.data.bag; [bag[d.i], bag[to.i]] = [bag[to.i] ?? null, bag[d.i]]; }
        }
      }
      drag = null;
    },
    cancel() { if (drag?.kind === 'hero') host.hero?.hold(drag.id, false); drag = null; },
    draw(g, list) {
      if (!drag?.moved || drag.kind === 'hero') return;
      const { box, p, item, over } = drag, key = keyOf(item);
      g.save();
      g.fillStyle = 'rgba(10,11,13,.65)';
      g.fillRect(box.x + 2, box.y + 2, box.w - 4, box.h - 4);
      g.lineWidth = 2;
      if (drag.kind === 'bag') for (const [el, b] of list) if (el.type === 'slot' && el.icon === 'data:' + key && !el.cd) { g.strokeStyle = over?.key === key ? '#ffffff' : 'rgba(130,200,255,.85)'; g.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); }
      if (over?.kind === 'bag') { g.strokeStyle = 'rgba(255,255,255,.8)'; g.strokeRect(over.box.x + 1, over.box.y + 1, over.box.w - 2, over.box.h - 2); }
      const img = host.render(item, 32, false, [], true) ?? host.render(item, box.w - 6, false, [], true);
      g.imageSmoothingEnabled = false;
      if (img) g.drawImage(img, Math.round(p[0] - 16), Math.round(p[1] - 18), 32, 32);
      g.restore();
    }
  };
}
