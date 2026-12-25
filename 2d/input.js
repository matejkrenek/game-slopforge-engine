// Controls: keys, mouse, fingers and a gamepad under common names.
// actions: { up: ['KeyW', 'ArrowUp'], fire: ['Mouse0', 'Pad7'], ... } keyboard = event.code, Mouse0 left, Mouse1 middle, Mouse2 right, Pad<n> = button of a standard gamepad
export const MOVES = { left: ['KeyA', 'ArrowLeft', 'Pad14'], right: ['KeyD', 'ArrowRight', 'Pad15'], up: ['KeyW', 'ArrowUp', 'Pad12'], down: ['KeyS', 'ArrowDown', 'Pad13'] };
const STICK = 42, DEAD = 0.18;   // reach of a finger stick in game pixels
export function createInput(target, camera, { actions = {}, sticks = true, capture = () => true } = {}) {
  const map = { ...MOVES, ...actions }, held = new Set(), fresh = new Set(), fingers = new Map(), pad = { move: null, aim: null, on: new Set() };
  const toggles = new Set(), on = new Set();   // on = those of them that go on now
  const press = code => { if (!held.has(code)) { fresh.add(code); for (const action of toggles) if (map[action]?.includes(code) && !on.delete(action)) on.add(action); } held.add(code); }, any = (set, action) => (map[action] ?? [action]).some(c => set.has(c));
  const input = {
    actions: map, x: 0, y: 0,   // pointer in the view, in game pixels. Codes in `actions` may be changed at any time
    toggles,                    // actions that one press begins and another one ends, instead of being held
    off(action) { on.delete(action); },   // ends such an action, one that is held goes on
    way: 'mouse',               // what was used last: mouse, touch or pad
    enabled: true, wheel: 0,    // wheel: turned since the last step
    down: action => toggles.has(action) ? on.has(action) : any(held, action),
    // Pressed since the last step
    hit: action => any(fresh, action),
    // Direction of movement { x, y }, length 0 to 1, from keys, a finger on the left half or the left stick
    get move() {
      const s = stickOf('move') ?? pad.move;
      if (s) return s;
      const x = input.down('right') - input.down('left'), y = input.down('down') - input.down('up'), l = Math.hypot(x, y) || 1;
      return { x: x / l, y: y / l };
    },
    // Direction of a finger on the right half or of the right stick, null = aim with the pointer
    get aim() { return stickOf('aim') ?? pad.aim; },
    get pointer() { return camera.toWorld(input.x, input.y); },   // in the world
    get fingers() { return [...fingers.values()].filter(f => f.stick); },   // for drawing the sticks: { stick, x0, y0, x, y }
    // From here on it is called by the stage
    place(x, y) { input.x = x; input.y = y; },
    press, release(code) { held.delete(code); },
    touch(id, x, y) { if (!sticks) return false; const stick = x < camera.w / 2 ? 'move' : 'aim'; if ([...fingers.values()].some(f => f.stick === stick)) return false; fingers.set(id, { stick, x0: x, y0: y, x, y }); input.way = 'touch'; return true; },
    drag(id, x, y) { const f = fingers.get(id); if (f) { f.x = x; f.y = y; } return !!f; },
    lift: id => fingers.delete(id),
    clear() { held.clear(); on.clear(); fresh.clear(); fingers.clear(); pad.on.clear(); pad.move = pad.aim = null; input.wheel = 0; },
    poll() {
      const p = navigator.getGamepads?.().find(p => p?.connected && p.mapping === 'standard');
      if (!p) return;
      const stick = (x, y) => { const l = Math.hypot(x, y); return l < DEAD ? null : { x: x / Math.max(1, l), y: y / Math.max(1, l) }; };
      pad.move = stick(p.axes[0], p.axes[1]);
      pad.aim = stick(p.axes[2], p.axes[3]);
      p.buttons.forEach((b, i) => { const code = 'Pad' + i; if (b.pressed) { if (!pad.on.has(code)) { pad.on.add(code); press(code); } } else if (pad.on.delete(code)) held.delete(code); });
      if (pad.move || pad.aim || pad.on.size) input.way = 'pad';
    },
    step() { fresh.clear(); input.wheel = 0; }
  };
  function stickOf(name) { for (const f of fingers.values()) if (f.stick === name) { const x = (f.x - f.x0) / STICK, y = (f.y - f.y0) / STICK, l = Math.hypot(x, y); return l < DEAD ? null : { x: x / Math.max(1, l), y: y / Math.max(1, l) }; } return null; }
  return input;
}
