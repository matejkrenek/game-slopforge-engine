// Sounds panel next to the 3D: sounds on the animation's timeline, steps, swings and character voices. It also plays them during playback.
import { PROJECT } from '../project.js';
import { FOLDERS, sounds } from './sounds.js';
import { ROLES, resolve, defaults, voicesOf, idleOf, isBeing, itemSounds, hitSound } from './pairing.js';
import { createMixer } from './mixer.js';
import { openStore } from '../lib/store.js';
import { icon } from '../lib/library.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (props, name, label, click) => {
  const b = el('button', { type: 'button', title: label, ...props }, ...(name ? [icon(name)] : []), ...(props.text ? [props.text] : []));
  b.setAttribute('aria-label', label);
  b.addEventListener('click', click);
  return b;
};
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').toLowerCase();
const KEY = 'sounds';
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch {}
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} };
const isCues = c => c?.kind === 'cues' && Array.isArray(c.cues) && c.cues.every(q => Number.isFinite(q?.t) && typeof q.s === 'string');
const isSound = c => typeof c?.name === 'string' && Array.isArray(c.layers) && c.layers.length > 0;

// seek(t) rewinds the animation
export function createSoundPanel(root, { seek }) {
  const $ = id => root.querySelector('#s-' + id);
  let saved = [], own = new Map(), now = null, plan = null, last = -1, time = 0, picked = 0, nextIdle = 3, held = {}, timer = null;
  const base = new Map(sounds.map(s => [s.id, s])), get = id => own.get(id) ?? base.get(id), nameOf = id => get(id)?.name ?? id;
  const mixer = createMixer(get);
  openStore(list => { own = new Map(list.map(s => [s.id, s])); refresh(true); }, () => {}, 'sounds', isSound);
  const store = openStore(list => { saved = list; if (!timer) refresh(); }, () => {}, 'cues', isCues);

  // --- Pairing: own first, then the hero's (type `enemy` inherits it), then the default ---
  const idOf = model => `cues-${model}-${slug(now.key)}`;
  const mine = () => saved.find(c => c.id === idOf(now.model.id));
  function load() {
    const d = defaults(now.model, now.key, now.custom), doc = mine() ?? (now.model.type === 'enemy' && !now.custom ? saved.find(c => c.id === idOf(PROJECT.hero)) : null);
    plan = { ...d, ...(doc && { cues: structuredClone(doc.cues), step: doc.id === idOf(now.model.id) ? doc.step ?? '' : d.step, swing: doc.swing ?? '', idle: !!doc.idle }) };
    plan.cues.sort((a, b) => a.t - b.t);
  }
  const real = ref => resolve(ref, now.model, now.gear), isVoice = id => voicesOf(now.model).includes(id);
  const hear = (ref, vol = 1) => { const id = real(ref); if (id) mixer.click(id, { vol, voice: isVoice(id) }); };
  const auto = (ref, vol = 1) => { const id = real(ref); if (id && !prefs.mute) mixer.play(id, { vol, voice: isVoice(id) }); };
  const prepare = () => mixer.prepare([...plan.cues.map(c => real(c.s)), real(plan.step), real(plan.swing), ...(plan.idle ? idleOf(now.model) : []), ...(isBeing(now.model) ? [] : itemSounds(now.model))]);
  function change(fn) {
    fn();
    clearTimeout(timer);
    const { model, key } = now, doc = { id: idOf(model.id), kind: 'cues', model: model.id, anim: key, cues: plan.cues, step: plan.step, swing: plan.swing, idle: plan.idle };
    flush = () => { clearTimeout(timer); timer = null; flush = () => {}; store.save(doc); };
    timer = setTimeout(() => flush(), 400);
    prepare();
  }
  let flush = () => {};
  // Our own save comes back from the database unchanged, no redraw then (a slider is being dragged)
  function refresh(force) {
    if (!now) return;
    const before = JSON.stringify([plan, $('reset').hidden]);
    load();
    prepare();
    if (force || before !== JSON.stringify([plan, !mine()])) render();
  }

  // --- Drawing ---
  function choice(value, label, none, set) {
    const pick = el('select');
    pick.setAttribute('aria-label', label);
    const group = (name, ids) => { if (ids.length) pick.append(Object.assign(el('optgroup', {}, ...ids.map(([id, text]) => new Option(text, id))), { label: name })); };
    if (none) pick.append(new Option(none, ''));
    group('By character', Object.entries(ROLES).filter(([r]) => real(r)));
    const my = voicesOf(now.model);
    group(now.model.name, my.filter(id => !Object.keys(ROLES).some(r => real(r) === id)).map(id => [id, nameOf(id)]));
    const custom = [...own.values()].filter(s => !base.has(s.id));
    group('Custom', custom.map(s => [s.id, s.name]));
    for (const [folder, list] of Object.entries(FOLDERS)) if (folder !== now.model.name) group(folder, list.filter(s => !my.includes(s.id)).map(s => [s.id, nameOf(s.id)]));
    if (value && ![...pick.options].some(o => o.value === value)) pick.append(new Option(nameOf(value), value));
    pick.value = value;
    pick.classList.toggle('on', !!value);
    pick.addEventListener('change', () => { set(pick.value); if (pick.value) hear(pick.value); });
    return pick;
  }
  const labelOf = ref => ROLES[ref] ?? nameOf(ref), clock = t => t.toFixed(2);

  function drawLine() {
    $('marks').replaceChildren(...plan.cues.map(c => {
      const b = el('button', { type: 'button', title: `${labelOf(c.s)}, ${clock(c.t)} s` });
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', c === plan.cues[picked]);
      b.style.left = c.t / plan.length * 100 + '%';
      b.addEventListener('pointerdown', e => {
        if (e.button) return;
        e.stopPropagation();
        const x0 = e.clientX, t0 = c.t, wide = $('line').clientWidth;
        let moved = false;
        const move = m => {
          if (!moved && Math.abs(m.clientX - x0) < 3) return;
          moved = true;
          c.t = Math.round(Math.min(plan.length - 0.01, Math.max(0, t0 + (m.clientX - x0) / wide * plan.length)) * 100) / 100;
          b.style.left = c.t / plan.length * 100 + '%';
        };
        const end = () => {
          removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
          if (moved) change(() => plan.cues.sort((a, b) => a.t - b.t)); else hear(c.s, c.v);
          picked = plan.cues.indexOf(c);
          render();
        };
        addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
      });
      b.addEventListener('keydown', e => {
        const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key];
        if (d) { e.preventDefault(); change(() => { c.t = Math.min(plan.length - 0.01, Math.max(0, +(c.t + d).toFixed(2))); }); b.style.left = c.t / plan.length * 100 + '%'; }
        if (e.key === 'Enter') hear(c.s, c.v);
      });
      return b;
    }));
  }
  function row(c, i) {
    const at = el('input', { type: 'text', inputMode: 'decimal', value: clock(c.t) });
    at.setAttribute('aria-label', 'Time in seconds');
    at.addEventListener('focus', () => at.select());
    at.addEventListener('keydown', e => { if (e.key === 'Enter') at.blur(); });
    at.addEventListener('change', () => {
      const v = parseFloat(at.value.replace(',', '.'));
      if (Number.isFinite(v)) change(() => { c.t = Math.min(plan.length - 0.01, Math.max(0, v)); plan.cues.sort((a, b) => a.t - b.t); picked = plan.cues.indexOf(c); });
      render();
    });
    const r = el('div', { className: 'cue' + (i === picked ? ' on' : '') },
      button({}, 'play', 'Play ' + labelOf(c.s), () => { picked = i; hear(c.s, c.v); render(); }),
      choice(c.s, 'Sound', '', v => { change(() => { c.s = v; }); picked = i; render(); }), at,
      button({}, 'trash', 'Remove ' + labelOf(c.s), () => { change(() => { plan.cues.splice(i, 1); }); picked = Math.max(0, i - 1); render(); }));
    if (i === picked) {
      const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: c.v ?? 1 });
      vol.addEventListener('input', () => change(() => { c.v = +vol.value; }));
      vol.addEventListener('change', () => hear(c.s, c.v));
      r.append(el('label', { className: 'vol' }, 'Volume', vol));
    }
    return r;
  }
  const voiceButton = id => button({ text: nameOf(id) }, 'play', 'Play ' + nameOf(id), () => hear(id));
  function render() {
    const being = isBeing(now.model), item = !!now.model.parts;
    $('title').textContent = item ? now.model.name : now.name;
    $('anim').hidden = item;
    if (!item) {
      drawLine();
      $('list').replaceChildren(...plan.cues.map(row));
      $('reset').hidden = !mine();
      $('auto').replaceChildren(...(being ? [['Steps', 'step'], ['Swings', 'swing']] : []).map(([name, key]) =>
        el('label', { className: 'slot' }, name, choice(plan[key], name, 'none', v => { change(() => { plan[key] = v; }); render(); }))));
    }
    $('idle').closest('label').hidden = !being;
    $('idle').checked = plan.idle;
    $('voices').replaceChildren(...(being ? voicesOf(now.model) : itemSounds(now.model)).map(voiceButton));
    $('what').textContent = being ? 'Voices' : 'Sounds';
  }
  $('add').addEventListener('click', () => {
    const c = { t: Math.round(time * 100) / 100, s: real('@hop') ? '@hop' : 'hit-body', v: 1 };
    change(() => { plan.cues.push(c); plan.cues.sort((a, b) => a.t - b.t); });
    picked = plan.cues.indexOf(c);
    render();
    hear(c.s);
  });
  $('reset').addEventListener('click', () => { clearTimeout(timer); timer = null; flush = () => {}; store.remove(idOf(now.model.id)); picked = 0; refresh(true); });
  $('idle').addEventListener('change', e => { change(() => { plan.idle = e.target.checked; }); nextIdle = 0.3; render(); });
  $('line').addEventListener('pointerdown', e => {
    if (e.button) return;
    const go = m => { const b = $('line').getBoundingClientRect(); last = time = Math.min(plan.length - 0.01, Math.max(0, (m.clientX - b.left) / b.width * plan.length)); seek(time); head(); };
    const end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    go(e);
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  const head = () => { $('head').style.left = time / plan.length * 100 + '%'; };

  // --- Muting and hiding the panel ---
  const mute = document.getElementById('mute'), toggle = document.getElementById('sounds');
  prefs.open ??= innerWidth > 1000;
  const look = () => {
    mute.querySelector('use').setAttribute('href', prefs.mute ? '#i-mute' : '#i-sound');
    mute.title = prefs.mute ? 'Unmute sound' : 'Mute sound';
    mute.setAttribute('aria-label', mute.title);
    toggle.setAttribute('aria-pressed', !!prefs.open);
    document.body.classList.toggle('sounds', !!prefs.open);
    remember();
  };
  mute.addEventListener('click', () => { prefs.mute = !prefs.mute; if (prefs.mute) mixer.stop(); look(); });
  toggle.addEventListener('click', () => { prefs.open = !prefs.open; look(); });
  look();

  // --- Events from the scene ---
  let stepped = 0;
  addEventListener('step', e => { const t = performance.now(); if (plan && t - stepped > 70) { stepped = t; auto(plan.step, 0.25 + 0.75 * Math.min(1, e.detail.power)); } });
  addEventListener('swing', () => plan && auto(plan.swing, 0.9));
  addEventListener('impact', e => {
    if (!now) return;
    const { power = 0.5 } = e.detail;
    auto(hitSound(e.detail), 0.5 + power * 0.5);
    if (isBeing(now.model)) auto('@pain', 0.6 + power * 0.4);
  });
  // Another view over the 3D: silence
  new MutationObserver(() => { if (document.body.classList.contains('covered')) mixer.stop(); }).observe(document.body, { attributeFilter: ['class'] });

  return {
    // key = animation key (name or id of a custom one), custom = length of a custom animation
    show(next) {
      const same = now && now.model === next.model && now.key === next.key && now.custom === next.custom, dressed = now?.model === next.model && JSON.stringify(Object.values(next.gear).map(g => g.id)) !== JSON.stringify(Object.values(held).map(g => g.id));
      if (now?.model !== next.model || now?.key !== next.key) { flush(); if (now) mixer.stop(); last = -1; time = 0; picked = 0; nextIdle = 1.5; }
      const got = Object.keys(next.gear).some(k => k !== 'weapon' && next.gear[k] !== held[k]) ? 'wear-armor' : next.gear.weapon && next.gear.weapon !== held.weapon ? 'draw-sword' : '';
      now = next;
      held = { ...next.gear };
      if (dressed) auto(got);
      if (!same) refresh(true); else if (dressed) { prepare(); render(); }
    },
    // Every playback frame: starts the sounds that time has just passed
    tick(t, dt) {
      if (!plan) return;
      time = t % plan.length;
      if (last < 0 || time !== last) {
        const wrapped = time < last;
        for (const c of plan.cues) if (wrapped ? c.t > last || c.t <= time : c.t > last && c.t <= time) auto(c.s, c.v);
      }
      last = time;
      head();
      if (plan.idle && !mixer.talking && (nextIdle -= dt) < 0) {
        const list = idleOf(now.model);
        nextIdle = 2.5 + Math.random() * 4;
        if (list.length) auto(list[Math.floor(Math.random() * list.length)], 0.75);
      }
    },
    hush: () => mixer.stop(),
    mouth: () => mixer.level()
  };
}
