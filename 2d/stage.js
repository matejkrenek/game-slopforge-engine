// Everything a 2D game needs, put together: canvas, loop, camera, controls, particles, sounds, music and the game UI above it.
// const stage = createStage2d(element, { update(dt, stage) {}, draw(g, alpha, stage) {} }); stage.start()
import { SITUATIONS, createMusic } from '../sound/music.js';
import { onSound } from '../sound/allowed.js';
import { createEffects } from '../sound/effects.js';
import { openStore } from '../lib/store.js';
import { createUiSounds } from '../ui/sounds.js';
import { createUI, HEIGHT } from '../ui/runtime.js';
import { COMMANDS, sampleData } from '../ui/data.js';
import { ELEMENTS } from '../ui/elements.js';
import { SCREENS, VERSION } from '../ui/screens.js';
import { SKIN, SKINS, loadFonts } from '../ui/pixels.js';
import { PROJECT } from '../project.js';
import { createChores } from '../lib/chores.js';
import { fullscreen } from '../lib/fullscreen.js';
import { createLoop } from './loop.js';
import { createCamera } from './camera.js';
import { createGraphics } from './graphics.js';
import { createParticles } from './particles.js';
import { createFx } from './fx.js';
import { createInput } from './input.js';
import { loadSprites, spriteIcon, spriteOf } from './sprites.js';
import { openArt } from './art.js';

const SPARE = 2, FRAME = 7;   // ms of a picture that chores may take, and only when the picture and they are done within so many ms
const isScreen = d => d?.id === 'theme' ? !!SKINS[d.skin] : typeof d?.name === 'string' && Array.isArray(d.els) && d.els.every(e => ELEMENTS[e?.type] && /^[lcr][tcb]$/.test(e.a) && [e.x, e.y, e.w, e.h].every(Number.isFinite));

// options:
//   look         'pixel' (default: whole pixels, nothing smoothed) or 'smooth' (full resolution)
//   height       height of the view in game pixels, 360 like the UI. The width follows the window
//   rate         steps per second (60), background '#rrggbb', bloom 0 to 1 (light spilling around bright places)
//   actions      controls, see input.js
//   data         object with the numbers of the game shown by the UI (default: the sample values)
//   live         ids of screens during which the game runs, on the others it pauses (['hud'])
//   behind       ids of screens with a scene that moves behind them, such as a menu: update() runs, but the controls belong to the UI and effects are silent ([])
//   over         ids of screens that lie over the running game, such as a shop: it runs and is heard, but the controls belong to the UI ([])
//   muffled      ids of screens that interrupt the game, such as a talk or a shop: music loses its treble on them and gets it back after them ([])
//   models, render   only if the UI should show 3D models too
//   update(dt, stage), draw(g, alpha, stage), paint(ctx, w, h, stage)  paint = 2D canvas under the UI, for a radar or a custom HUD
//   onUse(el, kind, id, stage)   a pressed UI element; kind 'go' or 'do'. Return false = the default is not done
//   onScreen(id, stage)
export function createStage2d(host, options) {
  const { look = 'pixel', height = HEIGHT, live = ['hud'], behind = [], over = [], muffled = [], models = [], data = sampleData(models) } = options;
  const canvas = document.createElement('canvas'), paper = document.createElement('canvas'), ctx = paper.getContext('2d');
  for (const c of [canvas, paper]) Object.assign(c.style, { position: 'absolute', left: 0, top: 0, imageRendering: 'pixelated', touchAction: 'none', outline: 'none' });
  if (look !== 'pixel') canvas.style.imageRendering = 'auto';
  paper.tabIndex = 0;
  paper.setAttribute('aria-label', 'Game');
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.style.overflow = 'hidden';
  host.prepend(canvas, paper);

  const camera = createCamera(), gfx = createGraphics(canvas, camera, options), particles = createParticles({ seed: options.seed }), pools = new Set();
  const input = createInput(paper, camera, options), sfx = createEffects(options.hearing), uiSounds = createUiSounds(), music = createMusic();
  const fx = createFx(particles, sfx);
  let saved = [], moods = {}, screens = [], W = 640, H = HEIGHT, cursor = options.cursor ?? 'crosshair', mood = null, song = false, quiet = () => {}, used = null, clicked = false;
  const uiHost = {
    get screens() { return screens; }, theme: { skin: SKIN }, data, models,
    render: (id, size, ...rest) => spriteOf(id) ? spriteIcon(id, size) : options.render?.(id, size, ...rest) ?? null,
    nameOf: id => (models.find(m => m.id === id) ?? spriteOf(id))?.name,
    onSound: uiSounds.on, onUse: use, sound: { play: uiSounds.play, stop: uiSounds.stop, prepare: uiSounds.prepareIds, volume: uiSounds.volume }
  };
  const ui = createUI(uiHost);
  // Screens from the UI view including the user's edits
  function layout() {
    uiHost.theme = saved.find(d => d.id === 'theme') ?? { skin: SKIN };
    screens = SCREENS.map(s => saved.find(d => d.id === s.id && d.els && (d.v ?? 1) >= VERSION) ?? s);
  }
  openStore(list => { saved = list; layout(); }, () => {}, 'ui', isScreen);
  openStore(list => { moods = Object.fromEntries(list.filter(s => s.kind === 'music' && s.mix).map(s => [s.situation, s.mix])); }, () => {}, 'sounds', s => !!s);
  openArt();

  function use(el) {
    const [kind, id] = (el.action ?? '').split(':');
    if (clicked && id !== 'fullscreen') fullscreen.back();   // browsers let only a click do it, not Esc
    if (options.onUse?.(el, kind, id, stage) === false) return;
    if (kind === 'go') { uiSounds.use(el); return stage.show(id); }
    const c = COMMANDS[id], ok = c?.run?.(data, () => sampleData(models), models) !== false;
    if (ok && c?.sound) uiSounds.play(c.sound); else uiSounds.use(el, ok);
    if (ok && c?.go) stage.show(c.go);
  }
  const isLive = () => !ui.screen || live.includes(ui.screen), moves = () => isLive() || [...behind, ...over].includes(ui.screen);

  const chores = createChores(), loop = createLoop({
    rate: options.rate,
    before() { began = performance.now(); input.poll(); },
    update(dt) {
      stage.time += dt;
      for (const p of pools) p.keep();
      options.update?.(dt, stage);
      fx.step(dt);
      particles.update(dt);
      for (const p of pools) p.sweep();
      input.step();
    },
    draw(alpha, real) {
      camera.update(loop.paused ? 0 : real, alpha);
      sfx.ears(camera.x, camera.y);
      gfx.begin();
      options.draw?.(gfx, alpha, stage);
      gfx.end();
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      options.paint?.(ctx, W, H, stage);
      if (isLive()) for (const f of input.fingers) stick(f);
      uiSounds.watch(data);
      ui.draw(ctx, W, H, real);
      if (loop.running) chores.run(Math.min(SPARE, FRAME - (performance.now() - began)));
    }
  });
  let began = 0;   // when this picture began
  function stick({ x0, y0, x, y }) {
    const k = W / camera.w, l = Math.max(1, Math.hypot(x - x0, y - y0) / 26);
    ctx.fillStyle = '#ffffff22'; ctx.beginPath(); ctx.arc(x0 * k, y0 * k, 30, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffffff88'; ctx.beginPath(); ctx.arc((x0 + (x - x0) / l) * k, (y0 + (y - y0) / l) * k, 11, 0, 7); ctx.fill();
  }

  // --- Controls
  const point = e => { const r = paper.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }, world = p => [p[0] * camera.w / W, p[1] * camera.h / H];
  const on = (target, type, fn, o) => target.addEventListener(type, fn, { signal: off.signal, ...o }), off = new AbortController();
  on(paper, 'pointerdown', e => {
    if (!loop.running) return;
    e.preventDefault();
    paper.focus({ preventScroll: true });
    try { paper.setPointerCapture(e.pointerId); } catch {}
    const p = point(e), q = world(p), touch = e.pointerType === 'touch';
    if (e.button !== 2 && used === null && ui.down(p)) { used = e.pointerId; return; }
    if (!isLive()) return;
    if (touch) { if (input.touch(e.pointerId, ...q)) return; } else input.way = 'mouse';
    input.place(...q);
    input.press('Mouse' + e.button);
  });
  on(paper, 'pointermove', e => {
    const p = point(e), q = world(p);
    if (input.drag(e.pointerId, ...q)) return;
    // While one button of the mouse is held, others come as moves
    if (e.pointerType === 'mouse' && e.button >= 0 && used !== e.pointerId) { if (!(e.buttons & [1, 4, 2][e.button])) input.release('Mouse' + e.button); else if (isLive()) input.press('Mouse' + e.button); }
    if (e.pointerType !== 'touch') { input.way = 'mouse'; input.place(...q); }
    ui.move(p);
  });
  for (const type of ['pointerup', 'pointercancel']) on(paper, type, e => {
    if (used === e.pointerId) { used = null; clicked = type === 'pointerup'; try { ui.up(clicked ? point(e) : null); } finally { clicked = false; } return; }
    if (!input.lift(e.pointerId)) input.release('Mouse' + Math.max(0, e.button));
  });
  on(paper, 'pointerleave', () => ui.move(null));
  on(paper, 'contextmenu', e => e.preventDefault());
  on(paper, 'wheel', e => { e.preventDefault(); if (loop.running && ui.wheel(point(e), e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? HEIGHT : 1))) return; if (isLive()) input.wheel += Math.sign(e.deltaY); }, { passive: false });
  on(window, 'keydown', e => {
    if (!loop.running || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || e.target.matches?.('input,textarea,select')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const playing = isLive();
    if (e.repeat && (playing || !e.key.startsWith('Arrow'))) return;
    if (playing) { input.press(e.code); input.way = 'mouse'; if (/^Arrow|^Enter$/.test(e.key)) return; }
    ui.key(/^Digit\d$/.test(e.code) ? e.code[5] : e.key);   // on a Czech keyboard digits need Shift
  }, { capture: true });
  on(window, 'keyup', e => { input.release(e.code); }, { capture: true });
  on(window, 'blur', () => input.clear());
  const deaf = fullscreen.onEscape(() => { if (loop.running) ui.key('Escape'); });   // the browser has taken Esc and left the whole screen
  // Background tabs get no frames, sounds that last would go on
  on(document, 'visibilitychange', () => { if (document.hidden && loop.running) { input.clear(); options.onLeave?.(stage); } });

  // --- Size: whole multiples of the screen's points, so that all pixels are equal
  function resize() {
    const w = host.clientWidth, h = host.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !h) return;
    const fit = tall => Math.max(1, Math.min(Math.round(h * dpr / tall), Math.floor(w * dpr / (w < h ? tall : tall * 1.55)) || 1)), z = fit(height), smooth = PROJECT.ui === 'smooth';
    const k = smooth ? Math.max(1, Math.min(h * dpr / HEIGHT, w * dpr / (w < h ? HEIGHT : HEIGHT * 1.55))) : fit(HEIGHT);   // the smooth UI does not need whole multiples
    W = Math.ceil(w * dpr / k); H = Math.ceil(h * dpr / k);
    const sharp = smooth ? k : 1;
    paper.width = Math.round(W * sharp); paper.height = Math.round(H * sharp);
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    Object.assign(paper.style, { width: W * k / dpr + 'px', height: H * k / dpr + 'px' });
    const vw = Math.ceil(w * dpr / z), vh = Math.ceil(h * dpr / z);
    gfx.resize(vw, vh, look === 'pixel' ? 1 : z);
    Object.assign(canvas.style, { width: vw * z / dpr + 'px', height: vh * z / dpr + 'px' });
    options.onResize?.(stage);
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(host);
  for (const type of ['pointerup', 'keydown']) paper.addEventListener(type, () => { if (mood && !song) stage.tune(mood); }, { signal: off.signal });

  const stage = {
    gfx, camera, input, loop, ui, particles, fx, sfx, uiSounds, music, data, canvas, paper,
    chores,   // work that can wait (lib/chores.js), done in pieces after pictures that took little time
    // Draws sprites ahead in such pieces
    warm(ids, n) { chores.add(() => gfx.warm(ids, n), { key: 'warm ' + ids.join() }); },
    time: 0,   // seconds of the game, it stands while paused
    // Pools given here remember their last step (smooth drawing) and are swept after every step
    track(...list) { for (const p of list) pools.add(p); return stage; },
    get paused() { return loop.paused; },
    get size() { return { w: W, h: H }; },
    // Opens a UI screen. Screens outside `live`, `behind` and `over` pause the game. fade = seconds in which the one before goes away over it (0 = at once)
    show(id, { fade = 0 } = {}) {
      ui.show(id, { fade });
      input.clear();
      loop.paused = !moves();
      sfx.mute(!isLive() && !over.includes(id));
      music.muffle(muffled.includes(id));
      paper.style.cursor = isLive() ? cursor : 'default';
      const own = screens.find(s => s.id === id)?.music ?? SCREENS.find(s => s.id === id)?.music;   // older stored screens have no music
      if (own) stage.tune(own);
      options.onScreen?.(id, stage);
    },
    cursor(style) { cursor = style; if (isLive()) paper.style.cursor = style; },
    // Situation of the music by id, a screen with its own `music` tunes it when it opens. Where the browser waits for the first click or key, it plays right after that
    tune(id) {
      if (id === mood && song) return;
      mood = id;
      const s = SITUATIONS.find(s => s.id === id);
      if (!s) return;
      music.set({ mix: { ...s.mix, ...moods[id] } });
      if (!song) { quiet(); quiet = onSound(() => { song = true; music.play().catch(e => { console.error(e); song = false; }); }); }
    },
    ready: Promise.all([loadFonts(), loadSprites()]),
    async start(screen) {
      await stage.ready;
      layout();
      resize();
      uiSounds.prepare(screens);
      loop.start();
      if (screen) stage.show(screen);
      paper.focus({ preventScroll: true });
      return stage;
    },
    // Leaves the picture as it is, start() goes on
    stop() { loop.stop(); input.clear(); fx.clear(); sfx.stop(); uiSounds.stop(); quiet(); music.stop(); song = false; },
    resize,
    dispose() { stage.stop(); deaf(); off.abort(); watcher.disconnect(); gfx.dispose(); canvas.remove(); paper.remove(); }
  };
  return stage;
}
