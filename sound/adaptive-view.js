// Adaptive tab in the Sounds view: sounds made of layers on the left, their recordings and values to try them with in the middle, what a layer follows on the right
import { CUES, CUE_LAYER, ROOMS, TAKES, TARGETS, heard, settle } from './adaptive.js';
import { createSampler, isCue, renderAdaptive } from './sampler.js';
import { sounds } from './sounds.js';
import { RATE, render } from './synth.js';
import { drawWave, el } from './tracks.js';
import { toMp3 } from './files.js';
import { fileName, project } from '../lib/download.js';
import { row, showMenu } from '../lib/library.js';
import { openStore } from '../lib/store.js';
import { setIcon } from '../lib/editor.js';

// [key, name, min, max, step, unit, logarithmic]
const PROPS = {
  'Sound': [['vol', 'Volume', 0, 2, 0.01, ''], ['pitch', 'Pitch', -24, 24, 0.5, ''], ['lp', 'Treble', 100, 20000, 1, ' Hz', true], ['hp', 'Cut bass', 20, 8000, 1, ' Hz', true], ['room', 'Echo', 0, 2, 0.01, ''], ['at', 'Delay', 0, 0.5, 0.001, ' s']],
  'Every time different': [['vary', 'Pitch', 0, 4, 0.1, ''], ['loud', 'Loudness', 0, 6, 0.1, ' dB']]
};
const words = id => (id[0].toUpperCase() + id.slice(1)).replaceAll('-', ' ');

export function createAdaptiveView({ list, main, side }) {
  main.innerHTML = `<div class="a-try"></div><div class="a-layers"></div><p class="credit"></p>
    <div class="bar"><span class="group"><button class="round" type="button" title="Play (space)" aria-label="Play"><svg><use href="#i-play"/></svg></button></span>
    <span class="group"><label class="vol">Place <select></select></label></span><span class="state" role="status"></span></div>`;
  const $ = s => main.querySelector(s), sfx = createSampler();
  let now = CUES[0], cue = null, layer = 0, saved = new Map(), open = false, timer = null, rub = null, values = {}, made = 0;
  const sync = { try: [], layers: [], side: [] };   // what is refreshed after every change, by the part of the view it belongs to
  const update = () => Object.values(sync).flat().forEach(f => f());
  const mine = c => saved.get(c.id) ?? c;
  const say = t => { $('.state').textContent = t; };
  const store = openStore(docs => {
    if (timer) return;
    saved = new Map(docs.map(d => [d.id, d]));
    if (open && JSON.stringify(cue.layers) !== JSON.stringify(mine(now).layers)) draw();
  }, t => { if (!timer) say(t); }, 'adaptive', isCue);
  const flush = () => { if (!timer) return; clearTimeout(timer); timer = null; store.save({ ...cue, kind: 'cue' }); };
  function change(fn) {
    fn();
    saved.set(cue.id, cue);
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
    say('Saving…');
    refresh();
  }

  const showPlay = () => { setIcon($('.round'), rub ? 'pause' : 'play'); $('.round').setAttribute('aria-label', rub ? 'Stop' : 'Play'); };
  function stop() { rub?.stop(); rub = null; showPlay(); }
  function play() {
    if (cue.loop) { if (rub) return stop(); rub = sfx.loop(cue.id, { stays: true }); rub.set(values); }
    else sfx.play(cue.id, values, { cue });
    showPlay();
  }
  // After a change: a lasting sound goes on with it, a short one plays again when the hand is off the slider
  function refresh(done = false) {
    if (rub) rub.set(values); else if (done && !cue.loop) play();
    update();
  }

  function slider(part, name, [min, max, step, unit, log], get, set, done = () => refresh(true)) {
    const id = 'a-' + made++, range = el('input', { type: 'range', id, min: 0, max: 1, step: 0.001 }), out = el('output', { htmlFor: id }), digits = (String(step).split('.')[1] ?? '').length;
    range.addEventListener('input', () => { const x = +range.value, v = log ? min * (max / min) ** x : min + x * (max - min); set(+(Math.round(v / step) * step).toFixed(3)); });
    range.addEventListener('change', done);
    sync[part].push(() => { const v = get(); range.value = log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min); out.textContent = v.toFixed(digits) + unit; });
    return el('div', { className: 'slider' }, el('label', { htmlFor: id, textContent: name }), out, range);
  }
  const button = (text, click, props = {}) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', click); return b; };

  // A curve to drag: how much `to` changes with `value`. The line shows where it is now
  function curve(b) {
    const [name, low, high] = TARGETS[b.to], log = b.to === 'lp', canvas = el('canvas', { className: 'a-curve' }), xs = b.curve.map(p => p[0]), x0 = Math.min(0, ...xs), x1 = Math.max(1, ...xs);
    const y = v => log ? Math.log(v / low) / Math.log(high / low) : (v - low) / (high - low), back = k => log ? low * (high / low) ** k : low + k * (high - low);
    const at = ([x, v]) => [8 + (x - x0) / (x1 - x0) * (canvas.clientWidth - 16), canvas.clientHeight - 8 - Math.min(1, Math.max(0, y(v))) * (canvas.clientHeight - 16)];
    sync.side.push(() => {
      const w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(devicePixelRatio, 2), g = canvas.getContext('2d');
      if (!w) return;
      canvas.width = w * k; canvas.height = h * k;
      g.scale(k, k);
      const [now] = at([Math.min(x1, Math.max(x0, Number(values[b.value] ?? 0))), low]);
      g.fillStyle = '#4ea1ff'; g.fillRect(now - 1, 0, 2, h);
      g.strokeStyle = g.fillStyle = '#ddd'; g.lineWidth = 1.5;
      g.beginPath();
      const points = b.curve.map(at);
      g.moveTo(0, points[0][1]);
      for (const p of points) g.lineTo(...p);
      g.lineTo(w, points.at(-1)[1]);
      g.stroke();
      for (const [px, py] of points) { g.beginPath(); g.arc(px, py, 4.5, 0, 7); g.fill(); }
    });
    canvas.addEventListener('pointerdown', e => {
      const box = canvas.getBoundingClientRect(), points = b.curve.map(at), px = e.clientX - box.left;
      const i = points.reduce((best, p, n) => Math.abs(p[0] - px) < Math.abs(points[best][0] - px) ? n : best, 0);
      const move = m => change(() => { b.curve[i][1] = +back(Math.min(1, Math.max(0, 1 - (m.clientY - box.top - 8) / (box.height - 16)))).toFixed(log ? 0 : b.to === 'at' ? 3 : 2); });
      canvas.setPointerCapture(e.pointerId);
      canvas.onpointermove = move;
      canvas.onpointerup = canvas.onpointercancel = () => { canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null; refresh(true); };
      move(e);
    });
    const drop = button('Delete', () => { change(() => { const l = cue.layers[layer]; l.by = l.by.filter(x => x !== b); }); drawSide(); });
    return el('div', { className: 'a-by' }, el('div', { className: 'a-row' }, el('span', { textContent: `${name} by ${b.value}` }), drop), canvas);
  }

  const waveOf = (l, n) => l.take ? sfx.buffer(l.take, n) : null;
  function drawLayers() {
    const waves = [];
    sync.layers = [];
    $('.a-layers').replaceChildren(...cue.layers.map((l, i) => {
      const count = l.take ? TAKES[l.take]?.files.length ?? 0 : 1, name = l.name ?? TAKES[l.take]?.name ?? sounds.find(s => s.id === l.sound)?.name ?? l.take ?? l.sound;
      const quiet = button('M', () => { change(() => { l.mute = !l.mute; }); drawLayers(); refresh(true); }, { className: 'mute', title: l.mute ? 'Turn the layer on' : 'Mute the layer' });
      quiet.setAttribute('aria-pressed', !!l.mute);
      const pick = button(name, () => { layer = i; drawLayers(); drawSide(); }, { className: 'name' });
      const lane = el('div', { className: 'lane a-takes' }, ...Array.from({ length: count }, (_, n) => {
        const canvas = el('canvas'), b = button('', () => { layer = i; drawLayers(); drawSide(); alone(l, n); }, { title: `${name} ${n + 1}` });
        b.setAttribute('aria-label', b.title);
        b.append(canvas);
        waves.push(() => { const buffer = waveOf(l, n), data = buffer ? buffer.getChannelData(0) : l.sound ? render(sounds.find(s => s.id === l.sound)) : null; if (data) drawWave(canvas, data, data.length / RATE, i === layer ? '#fff' : '#b9c9dc'); });
        return b;
      }));
      const line = el('div', { className: 'track' + (i === layer ? ' on' : '') }, el('div', { className: 'gutter' }, pick, quiet), lane);
      sync.layers.push(() => line.classList.toggle('off', !heard(l, { ...ROOMS[sfx.room()], ...values }) || settle(l, { ...ROOMS[sfx.room()], ...values }).vol < 0.002));
      return line;
    }));
    waves.forEach(f => f());
    sync.layers.forEach(f => f());
    const { source } = TAKES[cue.layers[layer]?.take] ?? {};
    $('.credit').textContent = source ? 'Recordings: ' + source : 'Computed sound, it is edited in the Sounds tab';
  }
  // One recording as it was made
  const alone = (l, n) => l.take && sfx.play('=alone', {}, { cue: { id: '=alone', layers: [{ take: l.take, vary: 0, loud: 0, vol: 0.7, room: 0, n }] } });

  function drawTry() {
    sync.try = [];
    $('.a-try').replaceChildren(...Object.entries(cue.test ?? {}).map(([key, v]) => {
      if (typeof v === 'number') return slider('try', words(key), [0, 1, 0.01, ''], () => values[key], x => { values[key] = x; refresh(); });
      const options = Array.isArray(v) ? v : [false, true];
      return el('div', { className: 'a-row' }, el('span', { textContent: words(key) }), el('span', { className: 'presets' }, ...options.map(o => {
        const b = button(o === true ? 'Yes' : o === false ? 'No' : words(String(o)), () => { values[key] = o; refresh(true); });
        sync.try.push(() => b.setAttribute('aria-pressed', values[key] === o));
        return b;
      })));
    }));
  }
  function drawSide() {
    const l = cue.layers[layer], full = () => ({ ...CUE_LAYER, ...l });
    sync.side = [];
    const reset = button('Restore original', () => { clearTimeout(timer); timer = null; saved.delete(cue.id); store.remove(cue.id); draw(); refresh(true); });
    sync.side.push(() => { reset.hidden = !saved.has(cue.id); });
    const add = button('Follow another value', () => showMenu(add, Object.keys(cue.test ?? {}).filter(k => typeof cue.test[k] === 'number').flatMap(k => Object.entries(TARGETS).filter(([to]) => !l.by?.some(b => b.value === k && b.to === to)).map(([to, [name]]) => [`${name} by ${k}`, () => {
      const flat = { pitch: 0, lp: full().lp, at: full().at }[to] ?? 1;
      change(() => { l.by = [...(l.by ?? []), { value: k, to, curve: [[0, flat], [1, flat]] }]; });
      drawSide();
    }]))));
    const only = Object.entries(l.when ?? {}).map(([k, v]) => `${words(k)}: ${[v].flat().join(' or ')}`).join(', ');
    side.replaceChildren(el('div', { className: 'head' }, el('h2', { textContent: cue.name }), reset), el('div', { className: 'levels' },
      ...(only ? [el('p', { className: 'a-only', textContent: 'Only when ' + only })] : []),
      ...Object.entries(PROPS).flatMap(([title, props]) => [el('h2', { textContent: title }), ...props.map(([key, name, ...rest]) => slider('side', name, rest, () => full()[key], v => change(() => { l[key] = v; })))]),
      el('h2', { textContent: 'Follows' }), ...(l.by ?? []).map(curve), add));
    sync.side.forEach(f => f());
  }
  function drawList() {
    const folders = [...new Set(CUES.map(c => c.folder))];
    list.replaceChildren(...folders.flatMap(f => [el('h3', { textContent: f }), ...CUES.filter(c => c.folder === f).map(c => row(c.name, c === now, () => choose(c)))]));
  }
  function draw() {
    cue = structuredClone(mine(now));
    layer = Math.min(layer, cue.layers.length - 1);
    values = Object.fromEntries(Object.entries(cue.test ?? {}).map(([k, v]) => [k, values[k] !== undefined && typeof values[k] === typeof v ? values[k] : Array.isArray(v) ? v[0] : v]));
    drawTry();
    drawLayers();
    drawSide();
    update();
  }
  function choose(c) {
    flush();
    stop();
    now = c;
    layer = 0;
    values = {};
    drawList();
    draw();
    list.querySelector('.row.on button')?.focus();
    play();
  }
  const place = $('select');
  place.append(...Object.entries(ROOMS).map(([id, r]) => new Option(r.name, id, false, id === sfx.room())));
  place.addEventListener('change', () => { sfx.room(place.value); refresh(true); });
  $('.round').addEventListener('click', play);
  addEventListener('pagehide', flush);
  new ResizeObserver(() => { if (open) { drawLayers(); refresh(); } }).observe(main);
  return {
    downloads: entry => ['This sound', entry(`${now.name}, MP3`, async () => [fileName(project(), now.name) + '.mp3', await toMp3(await renderAdaptive([[0.02, cue.id, values, { cue }]], { room: sfx.room(), seconds: 0.6 + ROOMS[sfx.room()].time }))])],
    get open() { return open; },
    show() { if (open) return; open = true; drawList(); draw(); sfx.prepare().then(missing => { say(missing ? `${missing} recordings did not load` : ''); if (open) { drawLayers(); refresh(); } }); },
    hide() { open = false; flush(); stop(); },
    toggle: play,
    step(d) { const all = [...new Set(CUES.map(c => c.folder))].flatMap(f => CUES.filter(c => c.folder === f)), c = all[all.indexOf(now) + d]; if (c) choose(c); }
  };
}
