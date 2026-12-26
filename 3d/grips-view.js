// Hands in the Objects view: shows every grip of a weapon and lets it be changed, joint by joint or by laying the fingers on the surface, and saved
import * as THREE from 'three';
import { createWeapon } from '../weapon/make.js';
import { poseOf, valuesOf } from '../weapon/pose.js';
import { FINGERS, createArms } from './arms.js';
import { createHands, fingerOf, openGrips } from './grips.js';
import { openSkin } from './skins.js';
import { closeFingers, createSolid, depthOf, fitHand } from './touch.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const title = s => s[0].toUpperCase() + s.slice(1), round = (x, n) => +x.toFixed(n);
const WRIST = [['Right', 0], ['Up', 1], ['Back', 2]], TURN = [['Tilt', 0], ['Turn', 1], ['Roll', 2]];
const JOINTS = [['Knuckle', -40, 90], ['Middle joint', -15, 100], ['Last joint', -45, 75], ['Aside', -35, 35], ['Around', -40, 40]];

// weapon = one from weapons.js, nodes = its parts, root = what they are in. changed() = something moved, panel() = the panel has to be drawn again
export function createGripsView({ weapon, nodes, root, scene, changed, panel }) {
  const { hands: about, mechanics } = weapon, machine = mechanics && createWeapon(mechanics).set({ rounds: mechanics.magazine.rounds, chamber: true });
  let on = false, hands = null, loading = null, id = about.grips[0].id, grip = null, finger = 'index', stop = -1, live = null, solid = null, note = '', gone = false, played = null, arms = null, known = about.grips, edited = false;
  let over = [];   // grips that something on the weapon brings, they are changed in its file and not saved here
  const other = side => side === 'left' ? 'right' : 'left', brought = name => over.find(g => g.id === name), saved = name => brought(name) ?? known.find(g => g.id === name);
  const store = openGrips(weapon.id, about.grips, list => { known = list; for (const g of list) if (g.id !== id) hands?.add(g); if (!edited) choose(id, false); if (hands) { apply(); panel(); } }, text => { note = text; panel(); });

  const skin = about.skins ? openSkin(about.skins, () => { if (hands) dress().then(() => { if (!gone) { changed(); panel(); } }); }) : null;
  const dress = () => hands.arms.wear(skin.now.model && skin.now).catch(e => { console.error(e); note = e.message; });
  function choose(next, draw = true) {
    id = next;
    grip = structuredClone(saved(id));
    stop = -1; solid = null; note = ''; edited = false;
    if (!draw) return;
    apply();
    panel();
  }
  // The weapon as this grip needs it: null = as it is, otherwise a pose, {} = everything at rest
  function pose() {
    if (!on || !grip || played) return null;
    if (grip.show) return {};
    if (stop < 0 || !machine) return null;
    if (grip.fingers[finger].by !== 'trigger') return null;
    machine.state.trigger.x = grip.fingers[finger].poses[stop][0];
    machine.state.trigger.touch = 1;
    return poseOf(mechanics, machine.state);
  }
  function apply() {
    if (!hands || !on) return;
    if (brought(id)) hands.replace(over.map(g => g.id === id ? grip : g)); else hands.add(grip);
    hands.hold(grip.hand, id, { time: 0 });
    hands.hold(other(grip.hand), grip.touch?.[0] ?? null, { time: 0 });
    hands.finger = stop >= 0 || (live?.trigger.touch ?? 0) > 0;
    changed();
  }
  // After the parts have moved
  function place() {
    if (!hands) return;
    if (played) { arms.root.visible = true; played.run.wear(arms, played.time); return; }
    hands.arms.root.visible = on;
    if (!on) return;
    const x = grip.fingers[finger], own = Array.isArray(x) || x.by === 'trigger' ? null : { [x.by]: x.poses[Math.max(0, stop)][0] }, state = stop >= 0 && !own ? machine.state : live;
    hands.update(hands.fingerTime * 3, { ...state && !grip.show ? valuesOf(mechanics, state) : {}, ...own });
  }
  async function turnOn(want) {
    on = want;
    if (on && !hands) {
      note = 'Loading…'; panel();
      await load();
      if (gone) return;
      note = '';
    }
    apply(); changed(); panel();
  }
  function load() {
    return loading ??= createArms(about.model, about).then(async loaded => {
      if (gone) return;
      arms = loaded;
      arms.root.position.set(...(about.eyes ?? [0, 0, 0]));
      arms.root.visible = false;
      scene.add(arms.root);
      hands = createHands(arms, known, name => nodes[name] ?? root);
      hands.replace(over);
      hands.life = 0;   // still, to look at
      if (skin?.now.model) await dress();
    });
  }
  // The arms do what was recorded, see take.js. null = back to the grip that is looked at
  function follow(run, time) {
    if (!run && !played) return;
    const was = played?.run;
    played = run && { run, time };
    if (run === was || !arms) return;
    arms.root.position.set(...(run?.eyes ?? about.eyes ?? [0, 0, 0]));
    if (!run) for (const side of ['right', 'left']) hands.hold(side, null);
    if (!run) apply();
  }

  // --- Touching the surface, all in the space of the arms
  const side = () => hands.sides[grip.hand];
  const now = () => { const p = side().pose; return { at: p.at, turn: p.turn, fingers: Object.fromEntries(FINGERS.map(f => [f, [...p.fingers[f]]])) }; };
  function surface() {
    if (solid) return solid;
    const things = grip.show ? grip.show.map(n => nodes[n]).filter(Boolean) : [root];
    if (grip.touch?.length) things.push(hands.arms[other(grip.hand)].root);
    return solid = createSolid(things, { space: hands.arms.root, cell: 0.00075, margin: 0.03 });
  }
  function measure() {
    const depths = Object.entries(depthOf(side().arm, surface(), now())).sort((a, b) => b[1] - a[1]), [where, deep] = depths[0];
    note = deep > 0.0001 ? `Deepest ${round(deep * 1000, 1)} mm: ${where.replace(/(\d)$/, ' $1')}` : 'Nothing goes in';
  }
  // Pose in the space of the arms back into the numbers of the grip
  function take(p, names = FINGERS) {
    const node = grip.part && (nodes[grip.part] ?? root), m = new THREE.Matrix4().compose(p.at, p.turn, new THREE.Vector3(1, 1, 1)).premultiply(hands.arms.root.matrixWorld);
    if (node) { node.updateWorldMatrix(true, false); m.premultiply(node.matrixWorld.clone().invert()); } else m.premultiply(hands.arms.root.matrixWorld.clone().invert());
    const at = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
    m.decompose(at, q, new THREE.Vector3());
    e.setFromQuaternion(q, 'YXZ');
    grip.at = at.toArray().map(v => round(v, 4));
    grip.turn = [e.x, e.y, e.z].map(v => round(THREE.MathUtils.radToDeg(v), 1));
    for (const f of names) set(f, p.fingers[f].map(v => round(v, 1)));
  }
  // A finger that follows the weapon has more shapes, the one that is shown is changed
  function set(f, angles) {
    const x = grip.fingers[f];
    if (Array.isArray(x)) grip.fingers[f] = angles; else if (stop >= 0 && f === finger) x.poses[stop][1] = angles; else if (x.off && !hands.finger) x.off = angles;
  }
  function work(fn) {
    note = 'Working…'; edited = true; panel();
    setTimeout(() => { if (gone) return; try { fn(); apply(); measure(); } catch (e) { console.error(e); note = e.message; } panel(); }, 30);
  }

  // --- Panel
  function slider(label, min, max, step, value, unit, fn) {
    const out = el('output', { textContent: round(value, 1) + unit }), i = el('input', { type: 'range', min, max, step });
    i.value = value;
    i.setAttribute('aria-label', label);
    i.addEventListener('input', () => { out.textContent = round(+i.value, 1) + unit; edited = true; fn(+i.value); if (solid) measure(); else note = ''; line.textContent = note; apply(); });
    return el('label', { className: 'w-joint' }, el('span', { textContent: label }), out, i);
  }
  const button = (label, fn, pressed) => { const b = el('button', { type: 'button', textContent: label }); if (pressed !== undefined) b.setAttribute('aria-pressed', pressed); b.addEventListener('click', fn); return b; };
  const pick = (label, list, value, fn) => { const s = el('select'); for (const [v, name] of list) s.append(new Option(name, v, false, v === value)); s.addEventListener('change', () => fn(s.value)); return el('label', { className: 'w-pick' }, label, s); };
  const line = el('p', { className: 'w-note' });
  line.setAttribute('role', 'status');
  function draw() {
    if (played) return el('div', { className: 'w-hands' }, ...skin ? [pick('Gloves', skin.skins.map(s => [s.id, s.name]), skin.now.id, skin.pick)] : []);
    const show = el('input', { type: 'checkbox', checked: on });
    show.addEventListener('change', () => turnOn(show.checked));
    const box = el('div', { className: 'w-hands' }, el('label', { className: 'w-check' }, show, 'Hands'));
    line.textContent = note;
    if (!on || !hands || !grip) { if (on) box.append(line); return box; }
    const x = grip.fingers[finger], follow = !Array.isArray(x), angles = [...fingerOf(follow ? stop < 0 ? x.off ?? x.poses[0][1] : x.poses[stop][1] : x)];
    const parts = [['', 'Nothing'], ...(weapon.parts ?? []).filter(p => !p.layer).map(p => [p.id, p.name])];
    if (!parts.some(p => p[0] === grip.part)) parts.push([grip.part, title(grip.part.replaceAll('_', ' '))]);
    box.append(
      ...skin ? [pick('Gloves', skin.skins.map(s => [s.id, s.name]), skin.now.id, skin.pick)] : [],
      pick('Grip', known.map(g => [g.id, g.name + (store.changed(g) ? ' (changed)' : '')]), id, choose),
      pick('Moves with', parts, grip.part, part => { const p = now(); edited = true; grip.part = part; take(p, []); apply(); panel(); }),
      el('h3', { textContent: 'Wrist' }),
      ...WRIST.map(([label, i]) => slider(label, round(grip.at[i] * 1000 - 40, 1), round(grip.at[i] * 1000 + 40, 1), 0.2, grip.at[i] * 1000, ' mm', v => { grip.at[i] = round(v / 1000, 5); })),
      ...TURN.map(([label, i]) => slider(label, -180, 180, 0.5, grip.turn[i], '°', v => { grip.turn[i] = v; })),
      el('h3', { textContent: 'Fingers' }),
      el('div', { className: 'w-buttons' }, ...FINGERS.map(f => button(title(f), () => { finger = f; stop = -1; apply(); panel(); }, f === finger))),
      ...follow ? [el('div', { className: 'w-buttons' }, ...x.off ? [button('Off the trigger', () => { stop = -1; solid = null; apply(); panel(); }, stop < 0)] : [], ...x.poses.map(([v], i) => button(x.by === 'trigger' ? v + ' mm' : x.by + ' ' + v, () => { stop = i; solid = null; apply(); panel(); }, stop === i)))] : [],
      ...JOINTS.map(([label, min, max], i) => slider(label, min, max, 0.5, angles[i] ?? 0, '°', v => { angles[i] = v; set(finger, [...angles]); })),
      el('div', { className: 'w-buttons' },
        button('Close this finger', () => work(() => { const p = now(); take({ ...p, fingers: { ...p.fingers, ...closeFingers(side().arm, surface(), p, { only: [finger] }) } }, [finger]); })),
        button('Settle the hand', () => work(() => { const p = now(); take(fitHand(side().arm, surface(), p, { touch: Object.fromEntries(FINGERS.map(f => [f + 3, p.fingers[f][0] > 5 ? 1 : 0])), loose: { at: 0.006, turn: 5, curl: 18, spread: 5 }, fixed: FINGERS.filter(f => !Array.isArray(grip.fingers[f])), tries: 2500 })); })),
        button('How deep', () => work(() => {}))),
      line,
      el('div', { className: 'w-buttons' },
        ...brought(id) ? [] : [button('Save', () => { edited = false; store.save(structuredClone(grip)); })],
        button('Back to original', () => { edited = false; if (!brought(id)) store.reset(grip); choose(id); }),
        button('Copy', () => navigator.clipboard.writeText(JSON.stringify(grip)).then(() => { note = 'Copied'; }, () => { note = 'The browser did not allow copying'; }).then(panel)))
    );
    return box;
  }
  return {
    get on() { return on; }, get grip() { return grip; }, get hands() { return hands; }, get store() { return store; },
    turnOn, choose, load, follow, place, pose, draw, measure() { measure(); return note; },
    // Grips of what is on the weapon take the place of its own ones, see replace() in grips.js
    replace(list) { if (!list.length && !over.length) return; over = list; hands?.replace(over); choose(id); },
    // Trigger finger: which of its shapes is shown, -1 = off the trigger
    trigger(i) { finger = FINGERS.find(f => grip.fingers[f]?.by === 'trigger') ?? finger; stop = i; solid = null; apply(); panel(); },
    get show() { return on && !played && grip?.show || null; },
    // State of the machine that is being played below
    live(state) { live = state; if (hands && on) hands.finger = stop >= 0 || state.trigger.touch > 0; },
    // Places the camera should see
    points() { if (!on && !played || !hands) return []; const b = (grip ? side() : hands.sides.right).arm.bones; return ['hand', ...FINGERS.map(f => f + 3)].map(n => b[n].getWorldPosition(new THREE.Vector3())); },
    dispose() { gone = true; skin?.close(); hands?.arms.root.removeFromParent(); }
  };
}
