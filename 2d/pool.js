// Game objects of one kind: ships, shots, asteroids.
let last = 0;
export function createPool() {
  let list = [], byId = new Map(), dirty = false;
  return {
    get size() { return byId.size; }, get list() { return list; },
    [Symbol.iterator]: () => list[Symbol.iterator](),
    // o: { x, y, r, rot, ... } anything the game needs. id is filled in. px, py, prot = where it was one step ago, drawing blends between them
    add(o) {
      o.id ??= ++last;
      o.x ??= 0; o.y ??= 0; o.rot ??= 0;
      o.px = o.x; o.py = o.y; o.prot = o.rot; o.dead = false;
      list.push(o);
      byId.set(o.id, o);
      return o;
    },
    get: id => byId.get(id),
    // Only marks the object, so it is safe during a loop over the pool. sweep() drops it at the end of the step
    remove(o) { if (o.dead) return; o.dead = dirty = true; byId.delete(o.id); },
    clear() { for (const o of list) o.dead = true; list = []; byId.clear(); dirty = false; },
    keep() { for (const o of list) { o.px = o.x; o.py = o.y; o.prot = o.rot; } },
    sweep() { if (dirty) { list = list.filter(o => !o.dead); dirty = false; } }
  };
}
// Jumps without a trail: a teleport or a respawn
export const place = (o, x, y, rot = o.rot) => { o.x = o.px = x; o.y = o.py = y; o.rot = o.prot = rot; return o; };
