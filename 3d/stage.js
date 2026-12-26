// Everything a realistic game in first person needs, put together: picture, loop, player, controls, sounds, music and the game UI above it.
// const stage = createStage3d(element, { async build(stage) { stage.scene.add(...) }, update(dt, stage) {} }); stage.start('hud')
// The counterpart of 2d/stage.js: the same loop, controls, screens and sounds, only the world is seen by a person
import * as THREE from 'three';
import { SITUATIONS, createMusic } from '../sound/music.js';
import { onSound } from '../sound/allowed.js';
import { createEffects } from '../sound/effects.js';
import { desktop } from '../lib/desktop.js';
import { fullscreen } from '../lib/fullscreen.js';
import { openStore } from '../lib/store.js';
import { createUiSounds } from '../ui/sounds.js';
import { createUI, HEIGHT } from '../ui/runtime.js';
import { COMMANDS, sampleData } from '../ui/data.js';
import { ELEMENTS } from '../ui/elements.js';
import { SCREENS, VERSION } from '../ui/screens.js';
import { SKIN, SKINS, loadFonts } from '../ui/pixels.js';
import { PROJECT } from '../project.js';
import { createLoop } from '../2d/loop.js';
import { createInput } from '../2d/input.js';
import { HELD, createPicture } from './picture.js';
import { createPerson } from './person.js';
import { createSenses } from './senses.js';
import { createWatch, graphics, QUALITY } from './quality.js';
import { darkness, lightFromScene, lightGradually, readyForLight } from './surroundings.js';

const isScreen = d => d?.id === 'theme' ? !!SKINS[d.skin] : typeof d?.name === 'string' && Array.isArray(d.els) && d.els.every(e => ELEMENTS[e?.type] && /^[lcr][tcb]$/.test(e.a) && [e.x, e.y, e.w, e.h].every(Number.isFinite));
const LOCK_REST = 1300;   // a browser refuses to take the mouse again right after Esc

// options:
//   guard: true    keeps the player in the game: the whole screen when it begins, a question before the page closes in the middle of it
//   build(stage)   async, once before the first start: fills stage.scene, may load models
//   light          [x, y, z] the place from which the light of the surroundings is taken (the eyes at the start)
//   look           values of the picture, see picture.js
//   person         values of the player, see person.js
//   quality        'auto' (from the highest down until it is smooth), 'high', 'medium' or 'low'. What the player chose in `graphics` of quality.js wins
//   actions        controls, see 2d/input.js. `aim` is the right button of the mouse, `run` Shift, `leanLeft` and `leanRight` Q and E, `crouch` C (a slide out of a run), `jump` Space, `lie` Z, `dodge` Caps Lock and the buttons at the side of the mouse, those are Mouse3 and Mouse4
//   live           ids of screens during which the game runs and the mouse belongs to it (['hud'])
//   away           id of the screen shown when the player lets the mouse go by Esc. A click on it outside its buttons goes back
//   data, models, render, hearing, rate   as in createStage2d. Places of sounds are metres
//   update(dt, stage)  fixed step, frame(dt, stage)  once per picture before it is drawn, paint(ctx, w, h, stage, seconds since the last one)
//   onUse(el, kind, id, stage), onScreen(id, stage)   as in createStage2d
export function createStage3d(host, options = {}) {
  const { live = ['hud'], away = '', models = [], data = sampleData(models) } = options;
  const canvas = document.createElement('canvas'), paper = document.createElement('canvas'), ctx = paper.getContext('2d');
  for (const c of [canvas, paper]) Object.assign(c.style, { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', touchAction: 'none', outline: 'none' });
  if (PROJECT.ui !== 'smooth') paper.style.imageRendering = 'pixelated';
  paper.tabIndex = 0;
  paper.setAttribute('aria-label', 'Game');
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.style.overflow = 'hidden';
  host.prepend(canvas, paper);

  const quality = () => graphics.quality ?? options.quality ?? 'auto', level = () => quality() === 'auto' ? 'high' : quality();
  const scene = new THREE.Scene(), person = createPerson(options.person), picture = createPicture(canvas, { ...options.look, quality: level(), details: graphics.details() });
  scene.add(person.hand);
  const first = { ...picture.look }, places = new Set(), gone = new Set();   // gone = places that are not on the graphics card now, see forget()
  let W = 640, H = HEIGHT, saved = [], moods = {}, screens = [], mood = null, song = false, quiet = () => {}, used = null, clicked = false, drag = null, watch = null, last = live[0], locked = false, free = false, released = -1e9, asking = 0, built = null, turn = 0, done = false, here = null, busy = 0, lookedAt = null;   // lookedAt = the place whose values the picture has
  const input = createInput(paper, { get w() { return W; }, get h() { return H; }, toWorld: (x, y) => ({ x, y }) }, { ...options, actions: { aim: ['Mouse2', 'Pad6'], run: ['ShiftLeft', 'ShiftRight', 'Pad10'], leanLeft: ['KeyQ'], leanRight: ['KeyE'], crouch: ['KeyC'], jump: ['Space'], lie: ['KeyZ'], dodge: ['CapsLock', 'Mouse3', 'Mouse4', 'Pad5'], ...options.actions } });
  const senses = createSenses();
  const sfx = createEffects({ reach: 60, side: 5, ...options.hearing }), uiSounds = createUiSounds(), music = createMusic();
  const uiHost = {
    get screens() { return screens; }, theme: { skin: SKIN }, data, models,
    render: (...a) => options.render?.(...a) ?? null, nameOf: id => models.find(m => m.id === id)?.name,
    onSound: uiSounds.on, onUse: use, sound: { play: uiSounds.play, stop: uiSounds.stop, prepare: uiSounds.prepareIds, volume: uiSounds.volume }
  };
  const ui = createUI(uiHost);
  function layout() {
    uiHost.theme = saved.find(d => d.id === 'theme') ?? { skin: SKIN };
    screens = SCREENS.map(s => saved.find(d => d.id === s.id && d.els && (d.v ?? 1) >= VERSION) ?? s);
  }
  openStore(list => { saved = list; layout(); }, () => {}, 'ui', isScreen);
  openStore(list => { moods = Object.fromEntries(list.filter(s => s.kind === 'music' && s.mix).map(s => [s.situation, s.mix])); }, () => {}, 'sounds', s => !!s);

  function use(el) {
    const [kind, id] = (el.action ?? '').split(':'), click = clicked;
    act(el, kind, id);
    if (click && !taking && !id?.startsWith('fullscreen')) fullscreen.back();   // browsers let only a click do it, not Esc
  }
  function act(el, kind, id) {
    if (options.onUse?.(el, kind, id, stage) === false) return;
    if (kind === 'go') { uiSounds.use(el); return live.includes(id) ? enter(id) : stage.show(id); }
    const c = COMMANDS[id], ok = c?.run?.(data, () => sampleData(models), models) !== false;
    if (ok && c?.sound) uiSounds.play(c.sound); else uiSounds.use(el, ok);
    if (ok && c?.go) live.includes(c.go) ? enter(c.go) : stage.show(c.go);
  }
  const isLive = () => live.includes(ui.screen), off = new AbortController();
  const on = (target, type, fn, o) => target.addEventListener(type, fn, { signal: off.signal, ...o });

  // --- The mouse belongs to the game while it is locked. Where a page may not lock it, looking around is dragging
  // The whole screen uses up the click, a mouse asked for after it would be refused. So the mouse goes first
  let taking = false;
  function whole() { taking = false; fullscreen.back(); if (options.guard && input.way !== 'touch' && input.way !== 'pad') fullscreen.play(); }
  function enter(id = last) {
    if (free) whole();
    if (input.way === 'touch' || input.way === 'pad' || free || locked || !paper.requestPointerLock) return stage.show(id);
    clearTimeout(asking);
    taking = true;
    const wait = released + LOCK_REST - performance.now();
    if (wait > 0) { asking = setTimeout(() => enter(id), wait); return; }
    last = id;
    const failed = () => { free = true; whole(); stage.show(id); };
    // unadjustedMovement = without the acceleration of the system, not every system has it
    const ask = o => { try { return Promise.resolve(paper.requestPointerLock(o)); } catch (e) { return Promise.reject(e); } };
    ask({ unadjustedMovement: true }).catch(() => { if (!locked) return ask().catch(failed); });
  }
  on(document, 'pointerlockchange', () => {
    const now = document.pointerLockElement === paper;
    if (now === locked) return;
    locked = now;
    if (now) { whole(); if (loop.running) stage.show(last); else document.exitPointerLock(); return; }
    released = performance.now();
    input.clear();
    if (loop.running && isLive() && away) stage.show(away);
  });
  on(document, 'mousemove', e => {
    if (!locked || !isLive() || Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;   // some browsers send a jump now and then
    input.way = 'mouse';
    person.look(e.movementX, e.movementY);
  });

  // Aiming and hurrying that are switched by a press (`toggles` in 2d/input.js): the later one ends the other, and a hurry ends when the player stops for a moment
  const REST = 0.25, was = { aim: false, run: false };
  let rested = REST;
  function switched(dt) {
    const { x, y } = input.move, aim = input.down('aim'), run = input.down('run');
    if (aim && run) { if (!was.aim) input.off('run'); else if (!was.run) input.off('aim'); }
    if (x || y) rested = 0; else if (rested < REST && (rested += dt) >= REST) input.off('run');
    was.aim = input.down('aim'); was.run = input.down('run');
  }

  // One press leans, the same key again straightens, the other one goes to the other side. Crouching is the same, out of a run it is a slide. Read every frame, fixed steps are rare in slow motion
  const keys = {}, pressed = action => { const now = input.down(action), was = keys[action]; keys[action] = now; return now && !was; };
  function posture() {
    for (const [action, side] of [['leanLeft', -1], ['leanRight', 1]]) {
      if (pressed(action)) person.leaning = person.leaning === side ? 0 : side;
    }
    if (pressed('crouch')) person.duck();
    if (pressed('lie')) { person.lie(); input.off('run'); }   // it would only get up again
    if (pressed('jump')) person.wallJump(input.move) || person.flip(input.move) || person.jump();
    if (pressed('dodge')) person.roll(input.move) || person.dodge(input.move);
  }

  function lookOf(place) { if (place === lookedAt) return; lookedAt = place; Object.assign(picture.look, first, place?.look); }

  const loop = createLoop({
    rate: options.rate,
    before() { input.poll(); if (input.way === 'pad' && !isLive() && ui.screen === away && input.hit('Pad0')) enter(); },
    update(dt) { stage.time += dt; options.update?.(dt, stage); const { wheel } = input; input.step(); input.wheel = wheel; },   // a turn of the wheel waits for the next picture
    draw(alpha, real) {
      if (!loop.paused) {
        const a = input.aim;
        if (a) person.look(a.x * Math.abs(a.x) * real * 1500, a.y * Math.abs(a.y) * real * 1000);
        posture(); switched(real);
        person.update(real * loop.speed * stage.pace, input.move, input.down('aim'), input.down('run'));
        senses.update(real * loop.speed);
        options.frame?.(real * loop.speed, stage);
        if (quality() === 'auto' && !document.hidden) watch(real);
      } else input.step();
      const { eyes, elsewhere } = stage;
      lookOf(elsewhere?.place ?? here);
      picture.shock = eyes || elsewhere ? null : senses.shock; picture.scope = elsewhere ? null : eyes ? eyes.glass ?? null : person.glass;
      if (elsewhere) { if (!stage.still) picture.render(elsewhere.place.scene, elsewhere.camera, elsewhere.held ?? null, !!elsewhere.held); }
      else if (!busy && !stage.still) picture.render(scene, eyes ?? person.camera, eyes ? eyes.held ?? null : person.hand.children.length && person.scoped < 0.5 ? person.heldCamera : null, !eyes && person.bent > 0.5);
      ctx.clearRect(0, 0, W, H);
      options.paint?.(ctx, W, H, stage, real);
      uiSounds.watch(data);
      if (!stage.bare || !isLive()) ui.draw(ctx, W, H, real);
      input.wheel = 0;
    }
  });

  // --- Controls
  const point = e => { const r = paper.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  // Somebody waits for a key, see hear(). Nothing else gets it
  let asks = null;
  function heard(code, e) { e?.preventDefault(); e?.stopImmediatePropagation(); const f = asks; asks = null; if (f(code) === false && code) asks ??= f; }
  on(window, 'keydown', e => { if (asks && loop.running) { if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); } else heard(e.key === 'Escape' ? null : e.code, e); } }, { capture: true });
  on(paper, 'pointerdown', e => { if (asks && loop.running && e.pointerType === 'mouse') heard('Mouse' + e.button, e); });
  on(paper, 'pointerdown', e => {
    if (!loop.running) return;
    e.preventDefault();
    paper.focus({ preventScroll: true });
    const p = point(e), touch = e.pointerType === 'touch';
    if (locked) { input.press('Mouse' + e.button); return; }
    try { paper.setPointerCapture(e.pointerId); } catch {}
    input.way = touch ? 'touch' : 'mouse';
    if (e.button !== 2 && used === null && ui.down(p)) { used = e.pointerId; return; }
    if (!isLive()) { if (ui.screen === away) enter(); return; }
    if (touch && p[0] < W / 2) { input.touch(e.pointerId, ...p); return; }
    if (!drag) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (!touch) { input.press('Mouse' + e.button); if (!free) enter(ui.screen); }
  });
  on(paper, 'pointermove', e => {
    // While one button of the mouse is held, others come as moves
    if (e.pointerType === 'mouse' && e.button >= 0 && used !== e.pointerId) { if (!(e.buttons & [1, 4, 2, 8, 16][e.button])) input.release('Mouse' + e.button); else if (isLive()) input.press('Mouse' + e.button); }
    if (locked) return;
    const p = point(e);
    if (input.drag(e.pointerId, ...p)) return;
    if (drag?.id === e.pointerId && isLive()) { const k = e.pointerType === 'touch' ? 2.4 : 1; person.look((e.clientX - drag.x) * k, (e.clientY - drag.y) * k); drag.x = e.clientX; drag.y = e.clientY; return; }
    ui.move(p);
  });
  for (const type of ['pointerup', 'pointercancel']) on(paper, type, e => {
    if (drag?.id === e.pointerId) drag = null;
    if (used === e.pointerId) { used = null; clicked = type === 'pointerup'; try { ui.up(clicked ? point(e) : null); } finally { clicked = false; } return; }
    if (!input.lift(e.pointerId)) input.release('Mouse' + Math.max(0, e.button));
  });
  on(paper, 'pointerleave', () => ui.move(null));
  on(paper, 'contextmenu', e => e.preventDefault());
  for (const type of ['mousedown', 'mouseup', 'auxclick']) on(paper, type, e => { if (e.button > 2) e.preventDefault(); });   // the buttons at the side would leave the page
  on(paper, 'wheel', e => { e.preventDefault(); if (loop.running && !locked && ui.wheel(point(e), e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? HEIGHT : 1))) return; if (isLive()) input.wheel += Math.sign(e.deltaY); }, { passive: false });
  on(window, 'keydown', e => {
    if (!loop.running || e.target.matches?.('input,textarea,select') || e.altKey && e.key === 'F4') return;
    // Shortcuts of the browser must not end a game: while playing and on the whole screen they do nothing, and with Ctrl or Alt held the keys still belong to the game
    const playing = isLive(), shortcut = e.ctrlKey || e.metaKey || e.altKey;
    if ((shortcut || e.key === 'Tab') && !playing && !fullscreen.on) return;
    e.preventDefault();
    if (e.metaKey || shortcut && !playing) return;   // the system does not say when a key pressed with the Command key comes up
    if (!(e.ctrlKey && e.altKey)) e.stopImmediatePropagation();   // the switch of the developer mode
    if (playing && e.key === 'Escape' && away) { stage.show(away); return; }   // only without a locked mouse, otherwise the browser takes Esc
    if (e.repeat && (playing || !e.key.startsWith('Arrow'))) return;
    if (playing) { input.press(e.code); input.way = 'mouse'; if (shortcut || /^Arrow|^Enter$/.test(e.key)) return; }
    ui.key(/^Digit\d$/.test(e.code) ? e.code[5] : e.key);   // on a Czech keyboard digits need Shift
  }, { capture: true });
  on(window, 'keyup', e => { input.release(e.code); if (loop.running && isLive() && e.key === 'Alt') e.preventDefault(); }, { capture: true });   // Alt alone would open the menu of the browser
  // In a window nobody can refuse Ctrl + W, so the browser at least asks. An app would not close at all
  if (options.guard && !desktop) on(window, 'beforeunload', e => { if (loop.running && isLive()) e.preventDefault(); });
  on(window, 'blur', () => input.clear());
  on(document, 'visibilitychange', () => { if (document.hidden && loop.running) { input.clear(); options.onLeave?.(stage); } });

  function resize() {
    const w = host.clientWidth, h = host.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !h) return;
    const smooth = PROJECT.ui === 'smooth', exact = Math.max(1, Math.min(h * dpr / HEIGHT, w * dpr / (w < h ? HEIGHT : HEIGHT * 1.55))), k = smooth ? exact : Math.max(1, Math.round(exact)), sharp = smooth ? k : 1;
    W = Math.ceil(w * dpr / k); H = Math.ceil(h * dpr / k);
    paper.width = Math.round(W * sharp); paper.height = Math.round(H * sharp);
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    ctx.imageSmoothingEnabled = smooth;
    picture.resize(w, h, dpr);
    person.resize(w / h);
    options.onResize?.(stage);
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(host);
  for (const type of ['pointerup', 'keydown']) on(paper, type, () => { if (mood && !song) stage.tune(mood); });

  // --- Things in the hand: drawn only by the second camera
  let worn = null;
  const spot = new THREE.Vector3();

  // Everything is prepared before it is drawn for the first time and the page goes on meanwhile: programs of materials, their pictures, light of the surroundings
  const eyes = () => here?.light ?? options.light ?? [person.position.x, person.position.y + person.eye, person.position.z];
  async function light() {
    await readyForLight(picture);
    scene.environment = darkness(picture.renderer);
    await picture.compile(scene, person.camera);
    await picture.upload(scene);
    await lightGradually(picture.renderer, scene, eyes());
  }

  // What the player chose for the picture. A stage that does not run takes it when it starts
  let applied = '';
  function apply() {
    loop.most = graphics.fps;
    picture.lines = graphics.lines;
    const now = quality(), details = graphics.details(), key = now + JSON.stringify(details);
    if (key === applied) return;
    applied = key;
    picture.setQuality(level(), details);
    watch = createWatch(picture, () => graphics.fps ? Math.min(50, graphics.fps * 0.8) : 50);   // a limit is not a slow picture
  }
  apply();
  const calm = graphics.on(() => { if (loop.running) apply(); });
  const deaf = fullscreen.onEscape(() => { if (!loop.running) return; if (asks) heard(null); else if (!isLive()) { if (performance.now() - released > 400) ui.key('Escape'); } else if (away) stage.show(away); });   // the browser has taken Esc and left the whole screen

  function dress(object) { object?.traverse(o => { if (o.isMesh) { o.layers.set(HELD); o.receiveShadow = true; } }); }

  const stage = {
    scene, person, senses, camera: person.camera, picture, input, loop, ui, sfx, uiSounds, music, data, canvas, paper,
    time: 0,   // seconds of the game, it stands while paused
    pace: 1,   // how much quicker the time of the player runs than that of the world, see focus.js. frame() still gets the time of the world
    get paused() { return loop.paused; },
    get size() { return { w: W, h: H }; },
    get quality() { return quality(); },
    // 'auto', 'high', 'medium' or 'low', remembered in this browser for all stages. More in `graphics` of quality.js
    setQuality: id => graphics.choose(id),
    // Puts an object into the hand, null = nothing. pose is described at hold() in person.js. Call again after parts with a mesh were added to it
    hold(object, pose) {
      person.hold(object, pose);
      dress(object);
      return object;
    },
    // Arms of the player, or anything else that moves with the eyes beside the thing in the hand, null = nothing. Its space: the eyes are at zero and look to -Z
    wear(object) {
      worn?.removeFromParent();
      worn = object;
      if (object) person.hand.add(object);
      dress(object);
      return object;
    },
    // A thing with a place in the world that hands touch, for example on a table while `person.focus` is on: it is drawn with the hands. To be called once
    reach(object) { scene.add(object); dress(object); return object; },
    // Takes a thing out of the hand back to the world, for example to put it on a table
    release(object, parent = scene) {
      stage.hold(null);
      object.traverse(o => o.layers.set(0));
      parent.add(object);
      return object;
    },
    // Light of the surroundings again, after a large change of the scene
    relight(at = eyes()) { lightFromScene(picture.renderer, scene, at); },
    get place() { return here; },
    // After things were added to a running stage: their programs and pictures are made ready before they are seen, the page goes on meanwhile
    async settle() { await picture.compile(scene, person.camera); await picture.upload(scene); },
    // Things that come while the player looks at the scene: added when they can be drawn at once
    async bring(...objects) { scene.add(...objects); await picture.bring(objects, scene, person.camera); },
    still: false,   // true = the world is not drawn, for example when something else covers it
    eyes: null,     // another camera that shows the scene instead of the eyes of the player, such as one behind the back. The player aims, hears and is moved as before; the hands of first person are not drawn, so somebody has to stand there (figure.js), unless it has `held`, a camera for them, and `glass`, what person.glass was (replay.js)
    bare: false,    // true = a live screen is not drawn over the picture, for example in a replay. Menus are
    get arriving() { return !!busy; },   // the picture stands still, a place is being prepared
    // Another place instead of this one, see places.js. Bullets and cases have to be told too, see firearm.js, forget(). Not twice at once
    async visit(place) {
      if (place === here) return;
      if (here) { here.scene.removeFromParent(); here.surroundings = scene.userData.surroundings; }
      here = place; places.add(place);
      scene.add(place.scene);
      for (const key of ['fog', 'background', 'backgroundIntensity', 'environmentIntensity']) scene[key] = place.scene[key];
      person.walls.splice(0, Infinity, ...place.walls);
      lookedAt = null; lookOf(place);
      scene.userData.surroundings = place.surroundings;
      scene.userData.unseen = place.scene.userData.unseen; scene.userData.afar = place.scene.userData.afar;
      if (!done) return;   // start() does the rest
      busy++;
      try { if (place.surroundings) { scene.environment = place.surroundings.texture; await picture.compile(scene, person.camera); } else await light(); } finally { busy--; }
    },
    // A place that is only looked at, the player is not in it: await stage.prepare(place), then stage.elsewhere = { place, camera } draws it instead of the scene of the stage, null = the scene again. held = a camera for things of its layer HELD that are drawn over it as those in the hand are
    // Everything is made ready in small steps while the stage goes on. Such a place cannot be visited as well, and nobody but the game moves things in it
    elsewhere: null,
    async prepare(place) {
      await readyForLight(picture);
      const { scene: its, surroundings } = place;
      gone.delete(place);
      its.environment = surroundings?.texture ?? darkness(picture.renderer);
      if (!surroundings) await picture.compile(its, person.camera, its);
      await picture.upload(its.children, true);
      await picture.shapes(its);
      if (surroundings) return;   // it only came back after forget()
      await lightGradually(picture.renderer, place.scene, place.light);
      place.surroundings = place.scene.userData.surroundings; places.add(place);
    },
    // Such a place takes no room on the graphics card until the next prepare(), which is then much quicker
    forget(place) {
      if (stage.elsewhere?.place === place) stage.elsewhere = null;
      gone.add(place);
      picture.release(place.scene, [scene, ...[...places].filter(p => !gone.has(p) && p !== here).map(p => p.scene)]);
    },
    // A place that never comes back, such as a floor the player rode away from: nothing of it stays anywhere. What it shares with other places, materials above all, stays with them. Not for the place where the player is
    drop(place) {
      if (place === here) return;
      stage.forget(place);
      gone.delete(place); places.delete(place);
      place.surroundings?.dispose(); place.surroundings = null;
      place.scene.userData.lamps?.dispose();
    },
    // A sound at a place in the world: play('id', { at: [x, y, z] or a Vector3, vol, rate }), without `at` it is everywhere. It is louder when near and comes from its side
    play(id, { at, ...o } = {}) {
      if (!at) { sfx.play(id, o); return; }
      const p = at.isVector3 ? spot.copy(at) : spot.set(...at);
      p.applyMatrix4(person.camera.matrixWorldInverse);
      sfx.play(id, { ...o, x: p.x, y: Math.hypot(p.y, p.z) });
    },
    // The next key or button of the mouse goes to f(code) instead of the game and its screens, for settings of controls. null = Esc, or another screen was opened. It returns false for one it does not take, then it gets the next one too
    hear(f) { asks = f; },
    // Opens a UI screen. Outside `live` the game stands and the mouse is free. Into a live one the player gets by enter(), so that the mouse is locked too
    show(id, { fade = 0 } = {}) {
      if (asks) heard(null);
      ui.show(id, { fade });
      if (isLive()) last = id;
      input.clear();
      drag = null;
      loop.paused = !isLive();
      sfx.mute(loop.paused);
      if (loop.paused && locked) document.exitPointerLock();
      paper.style.cursor = 'default';
      const own = screens.find(s => s.id === id)?.music ?? SCREENS.find(s => s.id === id)?.music;
      if (own) stage.tune(own);
      options.onScreen?.(id, stage);
    },
    enter,   // from a click or a key: locks the mouse and opens a live screen
    tune(id) {
      if (id === mood && song) return;
      mood = id;
      const s = SITUATIONS.find(s => s.id === id);
      if (!s) return;
      music.set({ mix: { ...s.mix, ...moods[id] } });
      if (!song) { quiet(); quiet = onSound(() => { song = true; music.play().catch(e => { console.error(e); song = false; }); }); }
    },
    async start(screen = away || live[0]) {
      const mine = ++turn;
      built ??= (async () => {
        await loadFonts();
        await options.build?.(stage);
        resize();
        person.place();
        await light();
        done = true;
      })();
      await built;
      if (mine !== turn) return stage;   // stopped while loading
      layout();
      apply();
      picture.wake();
      resize();
      uiSounds.prepare(screens);
      loop.start();
      stage.show(screen);
      paper.focus({ preventScroll: true });
      return stage;
    },
    // Leaves the picture as it is, start() goes on
    stop() { turn++; clearTimeout(asking); loop.stop(); picture.rest(); senses.reset(); if (locked) document.exitPointerLock(); input.clear(); sfx.stop(); uiSounds.stop(); quiet(); music.stop(); song = false; },
    resize,
    dispose() {
      stage.stop(); off.abort(); calm(); deaf(); watcher.disconnect();
      for (const p of places) if (p !== here) { scene.add(p.scene); p.surroundings?.dispose(); }
      scene.traverse(o => { if (!o.isMesh) return; o.geometry.dispose(); for (const m of [o.material].flat()) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } });
      scene.userData.surroundings?.dispose();
      picture.dispose(); canvas.remove(); paper.remove();
    }
  };
  return stage;
}
