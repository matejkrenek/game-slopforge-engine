// Playback of one weapon's demos: play, slow down, step by moments or by events, drag along the timeline.
// Knows nothing about 3D: show(pose, moment) gets the pose to put on the model. root = an empty element at the bottom of a view.
// sound = createSampler() to hear what is played, at any speed. speed = how fast it plays at first, tail = s for which it goes on after the end, for smoke that is still in the air: moment.time is then after the end
// A demo with `quick: 'Shoot'` has a button of that name
// moves = { list: [{ id, name, group }], play: async id => run } more to play, each with sounds of its own in run.sounds: [{ t, name, values, options }]. onOpen(id of the move or null) = something else was chosen
import { icon } from '../lib/library.js';
import { EVENTS } from './events.js';
import { feelIn } from './make.js';
import { record } from './record.js';
import { LASTING, lastingValues, soundName, soundValues } from './sound.js';

const SPEEDS = [[1, 'Real speed'], [0.2, '5× slower'], [0.05, '20× slower'], [0.01, '100× slower']];
// Lines on the timeline: name, colour, value 0 to 1 from the state
const PISTOL = [
  ['Slide', '#4ea1ff', (s, spec) => Math.max(0, s.slide.x) / spec.slide.travel],
  ['Trigger', '#ffb84e', (s, spec) => s.trigger.x / spec.trigger.travel],
  ['Striker', '#7ed957', (s, spec) => s.striker.x / spec.striker.stroke]
];
const REVOLVER = [
  ['Hammer', '#4ea1ff', s => s.hammer.x],
  ['Trigger', '#ffb84e', (s, spec) => s.trigger.x / spec.trigger.travel],
  ['Cylinder', '#7ed957', s => s.crane.x]
];
const TITLES = { 'trigger-touch': 'Finger on the trigger' };
const MOVE = 'move:';   // before the id of a move in the list
const title = e => TITLES[e.name] ?? (e.name[0].toUpperCase() + e.name.slice(1)).replaceAll('-', ' ');

export function createWeaponPanel(root, { spec, show, sound = null, speed = 0.05, tail = 0, moves = null, onOpen = () => {} }) {
  if (!document.getElementById('weapon-panel-css')) document.head.append(Object.assign(document.createElement('link'), { id: 'weapon-panel-css', rel: 'stylesheet', href: new URL('./panel.css', import.meta.url).href }));
  const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  const runs = new Map();
  let demo = null, run = null, time = 0, over = 0, loud = true, playing = false, frame = 0, last = 0, rest = 0, loops = {}, turn = 0, move = null;

  root.classList.add('weapon-panel');
  const bar = el('div', 'wp-bar'), line = el('div', 'wp-line'), canvas = el('canvas', ''), head = el('i', 'wp-head'), info = el('div', 'wp-info');
  const pick = el('select', ''), rate = el('select', ''), clock = el('b', 'wp-clock');
  pick.setAttribute('aria-label', 'What to play');
  rate.setAttribute('aria-label', 'Speed');
  const group = (label, list) => { const g = el('optgroup', ''); g.label = label; g.append(...list); pick.append(g); };
  if (!moves) for (const d of spec.demos) pick.append(new Option(d.name, d.id));
  else {
    group('The weapon alone', spec.demos.map(d => new Option(d.name, d.id)));
    for (const name of new Set(moves.list.map(m => m.group))) group(name, moves.list.filter(m => m.group === name).map(m => new Option(m.name, MOVE + m.id)));
  }
  for (const [v, name] of SPEEDS) rate.append(new Option(name, v, false, v === speed));
  const button = (name, label, fn) => { const b = el('button', ''); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); if (name.startsWith('i:')) b.append(icon(name.slice(2))); else b.textContent = name; b.addEventListener('click', fn); return b; };
  const playButton = button('i:play', 'Play', () => play(!playing));
  playButton.classList.add('round');
  const quick = spec.demos.filter(d => d.quick).map(d => { const b = button(d.quick, d.name, () => { play(false); open(d.id); play(true); }); b.classList.add('wp-quick'); return b; });
  const mute = button('i:sound', 'Sound', () => { loud = !loud; mute.setAttribute('aria-pressed', loud); if (!loud) { silence(); sound.stop(); } });
  mute.setAttribute('aria-pressed', true);
  bar.append(...quick, pick, button('⏮', 'Previous event', () => jump(-1)), button('◂', 'One moment back', () => step(-1)), playButton, button('▸', 'One moment forward', () => step(1)), button('⏭', 'Next event', () => jump(1)), rate, ...sound ? [mute] : [], clock, info);
  line.append(canvas, head);
  line.tabIndex = 0;
  line.setAttribute('role', 'slider');
  line.setAttribute('aria-label', 'Time');
  root.append(bar, line);

  pick.addEventListener('change', () => { if (pick.value.startsWith(MOVE)) perform(pick.value.slice(MOVE.length)); else { open(pick.value); play(true); } });
  rate.addEventListener('change', () => { speed = +rate.value; });
  const drag = e => { const r = line.getBoundingClientRect(); play(false); go((e.clientX - r.left) / r.width * run.length); };
  line.addEventListener('pointerdown', e => { line.setPointerCapture(e.pointerId); drag(e); });
  line.addEventListener('pointermove', e => { if (line.hasPointerCapture(e.pointerId)) drag(e); });
  line.addEventListener('keydown', e => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (way) { e.preventDefault(); if (e.shiftKey) jump(way); else step(way); }
    if (e.key === ' ') { e.preventDefault(); play(!playing); }
  });
  const sized = new ResizeObserver(draw);
  sized.observe(line);

  // A move is recorded first, that takes a moment
  async function perform(id) {
    const mine = ++turn;
    play(false);
    pick.value = MOVE + id;
    info.replaceChildren(el('span', '', 'Getting ready…'));
    let next;
    try { next = await moves.play(id); } catch (e) { console.error(e); if (mine === turn) info.replaceChildren(el('span', '', e.message)); return; }
    if (mine !== turn) return;
    run = next; move = id;
    onOpen(id);
    draw();
    go(0);
    play(true);
  }
  function open(id) {
    turn++;
    const was = move;
    move = null;
    demo = spec.demos.find(d => d.id === id) ?? spec.demos[0];
    if (!runs.has(demo.id)) runs.set(demo.id, record(spec, demo));
    run = runs.get(demo.id);
    pick.value = demo.id;
    draw();
    go(0);
    if (was) onOpen(null);
  }
  function go(t) {
    time = Math.min(run.length, Math.max(0, t));
    over = 0;
    head.style.left = time / run.length * 100 + '%';
    clock.textContent = (time * 1000).toFixed(1) + ' ms';
    const now = run.events.findLast(e => e.t <= time + 1e-6);
    info.replaceChildren(...now ? [el('b', '', title(now)), el('span', '', EVENTS[now.name].split('. ')[0])] : []);
    line.setAttribute('aria-valuemax', Math.round(run.length * 1000));
    line.setAttribute('aria-valuenow', Math.round(time * 1000));
    line.setAttribute('aria-valuetext', clock.textContent + (now ? ', ' + title(now) : ''));
    show(run.pose(time), { time, state: run.state(time), event: now, run, speed, playing });
  }
  function step(way) { play(false); go((Math.round(time / run.step) + way) * run.step); }
  function jump(way) {
    play(false);
    const times = run.events.map(e => e.t), gap = run.step / 2;
    go(way > 0 ? times.find(t => t > time + gap) ?? run.length : times.findLast(t => t < time - gap) ?? 0);
  }
  function play(on) {
    if (on === playing) return;
    playing = on;
    playButton.replaceChildren(icon(on ? 'pause' : 'play'));
    playButton.title = on ? 'Pause' : 'Play';
    playButton.setAttribute('aria-label', playButton.title);
    cancelAnimationFrame(frame);
    if (!on) return silence();
    if (time >= run.length) time = 0;
    over = rest = 0;
    last = 0;
    frame = requestAnimationFrame(tick);
  }
  // Events between two moments, each at its own time inside the frame
  function voice(from, to, dt) {
    for (const e of run.events) if (e.t > from && e.t <= to || from === 0 && e.t === 0) sound.play(soundName(spec, e.name, e), soundValues(e, spec), { delay: (e.t - from) / (to - from || 1) * dt });
    for (const s of run.sounds ?? []) if (s.t > from && s.t <= to || from === 0 && s.t === 0) sound.play(s.name, s.values, { ...s.options, delay: (s.t - from) / (to - from || 1) * dt });
    const values = lastingValues(feelIn(spec, run.state(to)));
    for (const id of LASTING) (loops[id] ??= sound.loop(soundName(spec, id))).set(values[id]);
  }
  function silence() { for (const l of Object.values(loops)) l.stop(); loops = {}; }
  function tick(now) {
    const from = time, dt = last ? (now - last) / 1000 : 0;
    if (from >= run.length) {   // only what is around the weapon still moves
      over += dt; rest += dt * speed;
      show(run.pose(time), { time: run.length + rest, state: run.state(time), event: null, run, speed, playing });
    } else if (dt) {
      go(time + dt * speed);
      if (sound && loud) voice(from, time, dt);
      if (time >= run.length) { rest = 0; silence(); }
    }
    last = now;
    if (time >= run.length && over >= tail) play(false); else frame = requestAnimationFrame(tick);
  }
  function draw() {
    const w = line.clientWidth, h = line.clientHeight, k = devicePixelRatio || 1;
    if (!run || !w) return;
    canvas.width = w * k; canvas.height = h * k;
    const c = canvas.getContext('2d');
    c.scale(k, k);
    c.fillStyle = '#ffffff24';
    for (const e of run.events) c.fillRect(Math.round(e.t / run.length * w), 0, 1, h);
    c.lineWidth = 1.5;
    c.font = '12px Inter, system-ui, sans-serif';
    (spec.cylinder ? REVOLVER : PISTOL).forEach(([name, color, value], i) => {
      c.strokeStyle = c.fillStyle = color;
      c.beginPath();
      run.frames.forEach((s, n) => c.lineTo(n / (run.frames.length - 1) * w, h - 6 - Math.min(1, value(s, spec)) * (h - 28)));
      c.stroke();
      c.fillText(name, 8 + i * 64, 13);
    });
  }
  open(spec.demos[0].id);
  return { open, perform, play, go, get move() { return move; }, step, jump, get time() { return time; }, get run() { return run; }, get loud() { return loud; }, stop() { play(false); }, dispose() { turn++; play(false); sized.disconnect(); root.replaceChildren(); } };
}
