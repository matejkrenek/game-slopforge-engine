// Music tab in the Sounds view: songs and their situations on the left, tracks in the middle, what is heard in the situation on the right
import { SONGS, SITUATIONS, songOf, createMusic, renderMusic } from './music.js';
import { toMp3 } from './files.js';
import { fileName, project, zip } from '../lib/download.js';
import { RATE } from './synth.js';
import { el, drawWave, drawRuler } from './tracks.js';
import { openStore } from '../lib/store.js';
import { row } from '../lib/library.js';
import { setIcon } from '../lib/editor.js';

const propsOf = song => ({
  'Tracks': song.stems.map(s => [s.id, s.name, 0, 1.5, 0.01, '']),
  'Sound': [['tone', 'Heights', 200, 18000, 1, ' Hz', true], ['pixel', 'Pixelation', 0, 1, 0.01, '']]
});
const docId = s => 'music-' + s.id;

export function createMusicView({ list, main, side }) {
  main.innerHTML = `<div class="line"><span class="gutter"></span><canvas></canvas></div><div class="stems"></div>
    <div class="bar"><span class="group"><button class="round" type="button" title="Play (space)" aria-label="Play"><svg><use href="#i-play"/></svg></button></span>
    <span class="group"><label class="vol">Volume <input type="range" min="0" max="1" step="0.01" value="0.8"></label></span><span class="state" role="status"></span></div>
    <p class="credit"></p><i class="playhead" hidden></i>`;
  const $ = s => main.querySelector(s), music = createMusic();
  let now = SITUATIONS[0], saved = {}, open = false, timer = null, song = null, lanes = [], length = 0, state = '', sliders = [];
  const waves = new Map();   // song: { length, track curves }
  const mixOf = s => ({ ...s.mix, ...saved[s.id] });
  const say = t => { state = t; $('.state').textContent = t; };

  const store = openStore(docs => {
    if (timer || !now) return;
    saved = Object.fromEntries(docs.map(d => [d.situation, d.mix]));
    music.set(mixOf(now));
    if (open) sync();
  }, t => { if (!timer) say(t); }, 'sounds', c => c?.kind === 'music' && typeof c.situation === 'string' && !!c.mix && Object.values(c.mix).every(Number.isFinite));
  function flush() {
    if (!timer || !now) return;
    clearTimeout(timer);
    timer = null;
    store.save({ id: docId(now), kind: 'music', situation: now.id, mix: Object.fromEntries(Object.entries(mixOf(now)).filter(([k]) => k !== 'song')) });
  }
  function change(key, v) {
    saved[now.id] = { ...mixOf(now), [key]: v };
    music.set(mixOf(now), true);
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
    say('Saving…');
    sync();
  }

  // Tracks of the song the selected situation belongs to
  function drawSong() {
    const next = songOf(now.mix);
    if (next === song) return;
    song = next;
    length = 0;
    lanes = song.stems.map(s => {
      const canvas = el('canvas'), line = el('div', { className: 'line big' }, el('span', { className: 'gutter', textContent: s.name }), canvas);
      return { ...s, canvas, line };
    });
    $('.stems').replaceChildren(...lanes.map(l => l.line));
    $('.credit').replaceChildren(song.name + (song.credit ? ', ' + song.credit : song.author ? ', ' : ', original music, FluidR3 GM instruments (Frank Wen, MIT)'), ...(song.author ? [el('a', { href: song.url, target: '_blank', rel: 'noopener', textContent: song.author }), `, ${song.license}. Calm and Shop: original music.`] : []));
  }
  function drawList() {
    list.replaceChildren(...SONGS.flatMap(g => [el('h3', { textContent: g.title }), ...SITUATIONS.filter(s => songOf(s.mix) === g).map(s => row(s.name.replace(/^.+: /, '').replace(/^./, c => c.toUpperCase()), s === now, () => pick(s)))]));
  }
  function sync() {
    const mix = mixOf(now);
    for (const l of lanes) l.canvas.style.opacity = mix[l.id] ? 0.3 + 0.7 * Math.min(1, mix[l.id]) : 0.12;
    sliders.forEach(f => f(mix));
  }
  function drawProps() {
    sliders = [];
    const reset = el('button', { type: 'button', textContent: 'Restore original' });
    reset.addEventListener('click', () => { clearTimeout(timer); timer = null; delete saved[now.id]; store.remove(docId(now)); music.set(mixOf(now)); sync(); });
    sliders.push(() => { reset.hidden = !saved[now.id]; });
    side.replaceChildren(el('div', { className: 'head' }, el('h2', { textContent: now.name }), reset), el('div', { className: 'levels' }, ...Object.entries(propsOf(song)).flatMap(([title, props]) => [
      el('h2', { textContent: title }),
      ...props.map(([key, name, min, max, step, unit, log]) => {
        const id = 'h-' + key, range = el('input', { type: 'range', id, min: 0, max: 1, step: 0.001 }), out = el('output', { htmlFor: id });
        range.addEventListener('input', () => { const x = +range.value, v = log ? min * Math.pow(max / min, x) : min + x * (max - min); change(key, +(Math.round(v / step) * step).toFixed(2)); });
        sliders.push(mix => { const v = mix[key]; range.value = log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min); out.textContent = (step < 1 ? v.toFixed(2) : Math.round(v)) + unit; });
        return el('div', { className: 'slider' }, el('label', { htmlFor: id, textContent: name }), out, range);
      })
    ])));
    sync();
  }
  function pick(s) {
    flush();
    now = s;
    music.set(mixOf(s));
    drawSong();
    drawList();
    drawProps();
    list.querySelector('.row.on button')?.focus();
    if (music.at() === null) play(); else load().catch(fail);
  }
  function paint() {
    if (!open || !length) return;
    drawRuler($('.line canvas'), length);
    lanes.forEach((l, i) => drawWave(l.canvas, waves.get(song.id).stems[i], length / 8, l.color));
  }
  // Quiet recordings are drawn enlarged so the rhythm is visible
  async function load() {
    const s = song;
    if (!waves.has(s.id)) {
      say('Loading…');
      const b = await music.load(s);
      // An eighth of the samples is enough for the picture and saves memory
      waves.set(s.id, { length: b[s.stems[0].id].duration, stems: s.stems.map(x => { const d = b[x.id].getChannelData(0), o = new Float32Array(Math.ceil(d.length / 8)); let top = 0; for (let i = 0; i < d.length; i++) { const v = d[i]; if (Math.abs(v) > Math.abs(o[i >> 3])) o[i >> 3] = v; top = Math.max(top, Math.abs(v)); } return o.map(v => v / (top || 1)); }) });
    }
    if (s !== song) return;
    if (state === 'Loading…') say('');
    length = waves.get(s.id).length;
    paint();
  }
  const fail = e => { console.error(e); say('Music did not load'); };
  const showPlay = () => { const on = music.at() !== null; setIcon($('.round'), on ? 'pause' : 'play'); $('.round').setAttribute('aria-label', on ? 'Stop' : 'Play'); };
  async function play() {
    try { await load(); music.set(mixOf(now)); await music.play(); } catch (e) { fail(e); }
    showPlay();
  }
  const stop = () => { music.stop(); showPlay(); };
  const toggle = () => music.at() === null ? play() : stop();
  $('.round').addEventListener('click', toggle);
  $('.vol input').addEventListener('input', e => music.volume(+e.target.value));
  addEventListener('pagehide', flush);
  new ResizeObserver(paint).observe(main);

  function frame() {
    if (!open) return;
    const t = music.at(), lane = lanes[0].canvas, head = $('.playhead');
    head.hidden = t === null;
    if (t !== null) head.style.left = lane.offsetLeft + t / (length || 1) * lane.clientWidth + 'px';
    requestAnimationFrame(frame);
  }
  const inOrder = () => SONGS.flatMap(g => SITUATIONS.filter(s => songOf(s.mix) === g));
  const mp3 = async s => toMp3(await renderMusic(mixOf(s)));
  return {
    // Menu of the Download button
    downloads: entry => ['This situation', entry(`${now.name}, MP3`, async () => [fileName(project(), now.name) + '.mp3', await mp3(now)]), 'Everything',
      entry('All music, MP3 in a ZIP', async say => { const files = [], all = inOrder(); for (const s of all) { say(`${files.length + 1} of ${all.length}`); files.push([`${String(files.length + 1).padStart(2, '0')} ${[...new Set([songOf(s.mix).name, s.name])].join(' - ')}.mp3`, await mp3(s)]); } return [fileName(project(), 'music') + '.zip', await zip(files)]; })],
    get open() { return open; },
    show() { if (open) return; open = true; drawSong(); drawList(); drawProps(); load().catch(fail); frame(); },
    hide() { open = false; flush(); },
    stop, toggle,
    step(d) { const all = inOrder(), s = all[all.indexOf(now) + d]; if (s) pick(s); }
  };
}
