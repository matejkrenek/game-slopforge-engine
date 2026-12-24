// The logo of the studio over a game that is still loading. How to use it is in README.md, Logo of the studio
import { onSound, soundAllowed } from '../sound/allowed.js';
import { DIVE, LEAD, LONG, createScene } from './scene.js';
import { IDS } from './sounds.js';

const PATIENCE = 3000;   // ms the logo waits for its sounds, then it goes on without them
const FADE = 0.3, LEAVE = 350;   // s of the logo at its end, ms of the black over the game
const BACK = '#040405', PALE = '#8f989e';
const clamp = v => Math.max(0, Math.min(1, v));

// sfx = what plays the sounds (stage.uiSounds), they have to be added to the game (sounds.js)
export function createStudioLogo(host, { sfx, loading = 'Loading…', press = 'Press any key', font = '600 18px system-ui, sans-serif' } = {}) {
  const cover = document.createElement('div'), dark = document.createElement('div'), text = document.createElement('p');
  cover.style.cssText = `position:absolute;inset:0;z-index:5;overflow:hidden;background:${BACK};touch-action:none;user-select:none`;
  dark.style.cssText = 'position:absolute;inset:0;background:radial-gradient(circle farthest-corner,#0000 45%,#000000b0)';
  text.style.cssText = `position:absolute;inset:0;margin:0;display:grid;place-items:center;color:${PALE};font:${font}`;
  text.setAttribute('role', 'status');
  text.textContent = loading;
  cover.append(dark, text);
  host.append(cover);

  // ready: the game behind and the scene are loaded, wants: a key was pressed before that, t = seconds of the logo, null = it has not begun
  let scene = null, picture = null, ready = false, wants = false, over = false, t = null, last = 0, frame = 0, done = () => {}, deaf = () => {};
  const off = new AbortController();

  function begin() {
    if (over || t !== null) return;
    if (!ready) { wants = true; return; }
    if (!scene) { end(); return; }
    text.remove();
    t = 0; last = performance.now();
    sfx?.use({ snd: { press: IDS.hall } });
    draw();
  }
  function draw() {
    frame = requestAnimationFrame(draw);
    const now = performance.now(), was = t, dpr = devicePixelRatio || 1, w = cover.clientWidth * dpr, h = cover.clientHeight * dpr;
    t += Math.min(0.1, (now - last) / 1000); last = now;
    if (was < LEAD && t >= LEAD) sfx?.use({ snd: { press: IDS.slams } });
    if (was < DIVE && t >= DIVE) sfx?.use({ snd: { press: IDS.dive } });
    if (t >= LONG) { end(); return; }
    if (!w || !h) return;
    const drawn = scene.render(t, w, h);
    if (picture !== drawn) { picture = drawn; picture.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; cover.prepend(picture); }
    picture.style.opacity = clamp(Math.min(t / 0.25, (LONG - t) / FADE));
  }
  // Only the black stays, until leave()
  function end() {
    if (over) return;
    over = true;
    cancelAnimationFrame(frame); deaf();
    text.remove(); picture?.remove(); scene?.close();
    picture = scene = null;
    done();
  }
  function pressed() { if (over) return; if (t === null) begin(); else if (t > 0.3) { sfx?.stop(); end(); } }

  return {
    // game = a promise, the logo does not begin before it. Resolves when the logo is over, skipped, or cannot be drawn; a failure of the game is left to whoever made the promise
    play(game) {
      return new Promise(resolve => {
        done = resolve;
        addEventListener('pointerup', e => { if (cover.contains(e.target)) pressed(); }, { signal: off.signal });
        addEventListener('keydown', e => {
          if (e.ctrlKey || e.metaKey || e.altKey || /^(Tab|Shift|Control|Alt|AltGraph|Meta|F\d+)$/.test(e.key) || e.target.matches?.('input,textarea,select')) return;
          e.preventDefault(); e.stopImmediatePropagation();   // the game behind must not hear it
          if (!e.repeat) pressed();
        }, { capture: true, signal: off.signal });
        try { scene = createScene(); } catch (e) { console.error('Logo', e); }
        const sounds = Promise.race([sfx?.ready(Object.values(IDS)), new Promise(r => setTimeout(r, PATIENCE))]);
        Promise.all([game, scene?.ready, sounds]).then(() => {
          if (over) return;
          ready = true;
          text.textContent = press;
          if (wants || !scene || soundAllowed()) begin();
          else deaf = onSound(() => { if (!navigator.userActivation?.hasBeenActive) begin(); });   // sound came without a click, after one pressed() begins it
        }, end);
      });
    },
    leave() {
      if (!over) { sfx?.stop(); end(); }
      off.abort();   // until now one press too many did not reach the menu
      cover.style.pointerEvents = 'none';
      cover.animate({ opacity: [1, 0] }, { duration: LEAVE, fill: 'forwards' }).finished.then(() => cover.remove(), () => cover.remove());
    }
  };
}
