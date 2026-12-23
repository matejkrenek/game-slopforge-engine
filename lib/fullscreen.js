// The whole screen for a game, with Esc left to the game. fullscreen.toggle() has to come from a click or a key.
// Browsers take Esc for themselves there, so it is asked for: Chrome and Edge by the Keyboard Lock API, Firefox 151 and Safari 26.4 by an option of the request. Holding Esc then leaves the whole screen.
// Elsewhere (older browsers, Chrome in a frame of another page) Esc leaves it and the page may not even hear the key. Then onEscape(fn) is called in its place and back() returns to the whole screen, from the next click.
// In an app (desktop/) it is the window that fills the screen, Esc has nothing to do with it there.
import { desktop } from './desktop.js';

let mine = false, locked = false, lost = false, heard = -Infinity;
const listeners = new Set(), page = document.documentElement;
const full = () => !!document.fullscreenElement;

async function enter() {
  lost = locked = false;
  let known = false;
  const ask = options => page.requestFullscreen(options);
  // Only a browser that knows the option reads it. One that knows other values of it refuses, before the click is used up
  await ask({ get keyboardLock() { known = true; return 'browser'; } }).catch(e => { if (!(e instanceof TypeError) || !known) throw e; known = false; return ask(); });
  mine = true; locked = known;
  if (!locked && navigator.keyboard?.lock) await navigator.keyboard.lock(['Escape']).then(() => { locked = true; }, () => {});   // refused in a frame
}
const tried = e => console.warn('Fullscreen:', e.message);

addEventListener('keydown', e => { if (e.key === 'Escape') heard = performance.now(); }, { capture: true });
document.addEventListener('fullscreenchange', () => {
  if (full() || !mine) return;
  const asked = locked || !document.hasFocus();   // with the lock only a player who wants to leaves it
  mine = locked = false;
  navigator.keyboard?.unlock?.();
  if (asked) return;
  lost = true;
  if (performance.now() - heard > 400) for (const fn of listeners) fn();
});

export const fullscreen = {
  get able() { return !!desktop || !!document.fullscreenEnabled; },
  // Also while Esc has only interrupted it, so that the switch can turn it off for good
  get on() { return desktop ? desktop.fullscreen.on() : full() || lost; },
  toggle() {
    if (!this.able) return false;
    if (desktop) { desktop.fullscreen.set(!desktop.fullscreen.on()); return true; }
    if (lost) lost = false;
    else if (full()) { mine = false; navigator.keyboard?.unlock?.(); document.exitFullscreen().catch(tried); }
    else enter().catch(tried);
    return true;
  },
  // After Esc has interrupted it, call from a click
  back() { if (lost) enter().catch(e => { lost = true; tried(e); }); },
  onEscape(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};
