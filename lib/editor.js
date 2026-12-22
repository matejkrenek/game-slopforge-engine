// Custom animation editor: keyframes, bone tree, properties, face
import { sample, toKey } from './clip.js';
import { createTimeline, same, snap } from './timeline.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const setIcon = (b, name) => b.querySelector('use').setAttribute('href', '#i-' + name);
const DEG = 180 / Math.PI;
const AXES = ['--x', '--y', '--z'];
const color = v => getComputedStyle(document.documentElement).getPropertyValue(v);

// A rotation from the 3D gizmo can be written in several ways; take the one closest to the previous, so the animation does not jump
function nearest(prev, [x, y, z]) {
  const near = (v, p) => v + Math.round((p - v) / (2 * Math.PI)) * 2 * Math.PI;
  const options = [[x, y, z], [x + Math.PI, Math.PI - y, z + Math.PI]].map(o => o.map((v, i) => near(v, prev[i])));
  const dist = o => o.reduce((s, v, i) => s + (v - prev[i]) ** 2, 0);
  return dist(options[0]) <= dist(options[1]) ? options[0] : options[1];
}

export function createEditor(viewer, { onSave, onDelete, onClose }) {
  let def, clip = null, t = 0, playing = false, bone, morph, tab = 'bones', undo = [], lastEdit = 0, timer, copied = null, sliders = [];
  const pose = () => sample(clip, t, def.neutral);
  const keyHere = () => clip.keys.find(k => same(k.t, t));
  const label = n => def.labels?.[n] ?? n;

  const timeline = createTimeline({
    onSeek: seek,
    onDrag(k, next, first) {
      if (first) undo.push(JSON.stringify(clip));
      t = k.t = next;
      sync();
    },
    onDrop() { clip.keys.sort((a, b) => a.t - b.t); changed(); },
    curves: () => tab === 'face'
      ? [{ color: color('--time'), at: s => { const [, min, max] = def.morphs[morph]; return (sample(clip, s, def.neutral).face[morph] - min) / (max - min); } }]
      : AXES.map((c, i) => ({ color: color(c), at: s => sample(clip, s, def.neutral).pose[bone]?.[i] ?? 0 }))
  });
  function seek(s) { playing = false; t = s; sync(); }

  function change(fn) {
    if (Date.now() - lastEdit > 500) { undo.push(JSON.stringify(clip)); if (undo.length > 60) undo.shift(); }
    lastEdit = Date.now();
    fn();
    changed();
  }
  function changed() {
    $('state').textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
    timeline.set(clip);
    markTree();
    sync();
  }
  function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    if (clip) onSave(clip);
  }
  // A pose edit belongs to the keyframe at the current time; if there is none, it is created
  function touch() {
    playing = false;
    let k = keyHere();
    if (!k) {
      t = Math.min(snap(t), clip.length);
      k = keyHere();
      if (!k) { k = toKey(t, pose()); clip.keys.push(k); clip.keys.sort((a, b) => a.t - b.t); }
    }
    return k;
  }

  const setBone = n => { bone = n; tab = 'bones'; viewer.select(n); drawPanel(); };
  viewer.onPick = setBone;
  viewer.onRotate = (name, rot) => clip && change(() => { const k = touch(); k.pose[name] = nearest(k.pose[name] ?? [0, 0, 0], rot); });

  // Slider and number. The number can be dragged sideways like in Premiere, or typed over.
  function slider({ name, min, max, step, unit = '', digits = 0, axis, get, set }) {
    const id = 's' + sliders.length;
    const range = el('input', { type: 'range', id, min, max, step }), num = el('input', { type: 'text', inputMode: 'decimal' });
    num.setAttribute('aria-label', name);
    const put = v => change(() => set(touch(), Math.min(max, Math.max(min, v))));
    range.addEventListener('input', () => put(+range.value));
    const typed = () => { const v = parseFloat(num.value.replace(',', '.').replace('−', '-')); if (Number.isFinite(v) && Math.abs(v - get(pose())) > step / 2) put(v); };
    num.addEventListener('keydown', e => {
      const dir = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (e.key === 'Enter') num.blur();
      else if (dir) { e.preventDefault(); put(get(pose()) + dir * step * (e.shiftKey ? 10 : 1)); num.value = get(pose()).toFixed(digits); }
    });
    num.addEventListener('blur', () => { if (clip) { typed(); sync(); } });
    num.addEventListener('focus', () => { num.value = get(pose()).toFixed(digits); num.select(); });
    num.addEventListener('pointerdown', e => {
      if (e.button || document.activeElement === num) return;
      e.preventDefault();
      const x0 = e.clientX, v0 = get(pose());
      let moved = false;
      num.setPointerCapture(e.pointerId);
      num.onpointermove = m => {
        const d = m.clientX - x0;
        if (!moved && Math.abs(d) < 3) return;
        moved = true;
        put(v0 + Math.round(d) * step);
      };
      num.onpointerup = num.onpointercancel = () => { num.onpointermove = num.onpointerup = num.onpointercancel = null; if (!moved) num.focus(); };
    });
    sliders.push(() => { const v = get(pose()); range.value = v; if (document.activeElement !== num) num.value = v.toFixed(digits).replace(/^-(?=[0.]+$)/, '') + unit; });
    const row = el('div', { className: 'slider' }, el('label', { htmlFor: id, textContent: name }), num, range);
    if (axis !== undefined) row.style.setProperty('--c', `var(${AXES[axis]})`);
    return row;
  }

  function drawTree() {
    const depth = n => { let d = 0; for (let p = viewer.parentOf(n); p; p = viewer.parentOf(p)) d++; return d; };
    const kids = p => viewer.bones.filter(n => viewer.parentOf(n) === p).flatMap(n => [n, ...kids(n)]);
    $('tree').replaceChildren(...kids(null).map(n => {
      const b = el('button', { type: 'button', textContent: label(n) });
      b.bone = n;
      b.setAttribute('role', 'option');
      b.style.paddingLeft = 8 + depth(n) * 14 + 'px';
      b.addEventListener('click', () => setBone(n));
      return b;
    }));
    markTree();
  }
  // A mark at bones that move in the animation
  function markTree() {
    const varies = f => new Set(clip.keys.map(k => JSON.stringify(f(k) ?? [0, 0, 0]))).size > 1;
    for (const b of $('tree').children) b.classList.toggle('moves', varies(k => k.pose[b.bone]) || b.bone === viewer.rootBone && varies(k => k.move));
  }

  function drawPanel() {
    sliders = [];
    const bones = tab === 'bones', box = $('sliders');
    $('props').classList.toggle('face', !bones);
    $('tab-bones').setAttribute('aria-pressed', bones);
    $('tab-face').setAttribute('aria-pressed', !bones);
    $('tab-bones').hidden = clip.kind === 'face';
    $('tab-face').hidden = !def.morphs;
    $('tree').hidden = $('bone-reset').hidden = !bones;
    $('props-title').textContent = bones ? label(bone) : 'Facial expression';
    if (bones) {
      for (const b of $('tree').children) {
        const on = b.bone === bone;
        b.setAttribute('aria-selected', on);
        if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      const rows = ['Lean forward', 'Turn', 'Tilt'].map((name, i) => slider({
        name, min: -180, max: 180, step: 1, unit: '°', axis: i,
        get: p => (p.pose[bone]?.[i] ?? 0) * DEG, set: (k, v) => { (k.pose[bone] ??= [0, 0, 0])[i] = v / DEG; }
      }));
      if (bone === viewer.rootBone) rows.push(...['Shift sideways', 'Shift up', 'Shift forward'].map((name, i) => slider({
        name, min: -2, max: 2, step: 0.01, digits: 2, axis: i,
        get: p => p.pose.move[i], set: (k, v) => { (k.move ??= [0, 0, 0])[i] = v; }
      })));
      box.replaceChildren(...rows);
    } else {
      const presets = el('div', { className: 'presets' }, ...Object.keys(def.faces ?? {}).map(n => {
        const b = el('button', { type: 'button', textContent: n });
        b.addEventListener('click', () => change(() => { touch().face = toKey(0, { pose: {}, face: { ...def.neutral, ...def.faces[n](0) } }).face; }));
        return b;
      }));
      box.replaceChildren(presets, ...Object.entries(def.morphs).map(([n, [name, min, max]]) => slider({
        name, min: 0, max: 100, step: 1, unit: '%',
        get: p => (p.face[n] - min) / (max - min) * 100, set: (k, v) => { morph = n; (k.face ??= {})[n] = min + v / 100 * (max - min); }
      })));
    }
    timeline.draw();
    sync();
  }

  function sync() {
    for (const s of sliders) s();
    timeline.move(t);
    $('clock').textContent = t.toFixed(2).padStart(5, '0');
    setIcon($('play'), playing ? 'pause' : 'play');
    $('play').setAttribute('aria-label', playing ? 'Stop' : 'Play');
    $('key-delete').disabled = !keyHere() || clip.keys.length < 2;
    $('key-paste').disabled = !copied;
    $('undo').disabled = !undo.length;
  }

  const jump = dir => {
    const list = clip.keys.map(k => k.t).filter(k => !same(k, t) && Math.sign(k - t) === dir);
    if (list.length) seek(dir > 0 ? list[0] : list.at(-1));
  };
  const act = {
    'to-start': () => seek(0),
    'key-prev': () => jump(-1),
    'key-next': () => jump(1),
    play: () => { playing = !playing; sync(); },
    'key-add': () => change(touch),
    'key-delete': () => change(() => { clip.keys = clip.keys.filter(k => k !== keyHere()); }),
    'key-copy': () => { copied = toKey(0, pose()); sync(); },
    'key-paste': () => change(() => { const k = touch(); Object.assign(k, structuredClone(copied), { t: k.t }); }),
    undo() {
      const s = undo.pop();
      if (!s) return;
      Object.assign(clip, JSON.parse(s));
      lastEdit = 0;
      t = Math.min(t, clip.length);
      $('name').value = clip.name;
      $('length').value = clip.length;
      changed();
    },
    'tab-bones': () => { tab = 'bones'; drawPanel(); },
    'tab-face': () => { tab = 'face'; drawPanel(); },
    'bone-reset': () => change(() => { const k = touch(); delete k.pose[bone]; if (bone === viewer.rootBone) k.move = [0, 0, 0]; }),
    done: close
  };
  for (const id in act) $(id).addEventListener('click', act[id]);

  $('name').addEventListener('input', e => change(() => { clip.name = e.target.value.trim() || 'Untitled'; }));
  $('length').addEventListener('change', e => change(() => { clip.length = Math.min(60, Math.max(0.5, clip.keys.at(-1).t, +e.target.value || 2)); e.target.value = clip.length; t = Math.min(t, clip.length); }));

  const KEYS = { ' ': 'play', ArrowLeft: 'key-prev', ArrowRight: 'key-next', Home: 'to-start', k: 'key-add', Delete: 'key-delete', Backspace: 'key-delete' };
  const CTRL = { z: 'undo', c: 'key-copy', v: 'key-paste' };
  addEventListener('keydown', e => {
    if (!clip || e.altKey || e.target.matches('input')) return;
    const id = (e.ctrlKey || e.metaKey ? CTRL : KEYS)[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!id || $(id).disabled) return;
    if (e.key === ' ') { if (e.target.matches('button:focus-visible')) return; document.activeElement?.blur(); }
    e.preventDefault();
    act[id]();
  });

  let sure = false;
  const unsure = () => { sure = false; $('remove').textContent = 'Delete'; };
  $('remove').addEventListener('click', () => {
    if (!sure) { sure = true; $('remove').textContent = 'Really?'; setTimeout(unsure, 3000); return; }
    clearTimeout(timer);
    timer = null;
    const { id } = clip;
    clip = null;
    onDelete(id);
    leave();
  });

  function leave() {
    clip = null;
    timeline.set(null);
    unsure();
    document.body.classList.remove('editing');
    onClose();
  }
  function close() { flush(); leave(); }

  return {
    get clip() { return clip; },
    get playing() { return playing; },
    get bone() { return bone; },
    open(model, c, at = 0) {
      flush();
      def = model;
      clip = c;
      t = at;
      playing = false;
      undo = [];
      bone = viewer.bones.includes('head') ? 'head' : viewer.rootBone;
      morph = Object.keys(def.morphs ?? {})[0];
      tab = c.kind === 'face' ? 'face' : 'bones';
      $('name').value = c.name;
      $('length').value = c.length;
      $('state').textContent = '';
      document.body.classList.add('editing');
      if (c.kind !== 'face') viewer.select(bone);
      timeline.set(clip);
      drawTree();
      drawPanel();
    },
    close: () => clip && close(),
    state: () => clip && { clip, t },
    tick(dt) {
      if (playing) { t = (t + dt) % clip.length; sync(); }
      return pose();
    }
  };
}
