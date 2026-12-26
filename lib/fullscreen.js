// The whole screen for a game, with Esc left to the game. fullscreen.toggle() has to come from a click or a key.
// Browsers take Esc for themselves there, so it is asked for: Chrome and Edge by the Keyboard Lock API, Firefox 151 and Safari 26.4 by an option of the request. Holding Esc then leaves the whole screen.
// Elsewhere (older browsers, Chrome in a frame of another page) Esc leaves it and the page may not even hear the key. Then onEscape(fn) is called in its place and back() returns to the whole screen, from the next click.
// In an app (desktop/) it is the window that fills the screen, Esc has nothing to do with it there.
// Together with Esc the page gets the keys of the browser's shortcuts, so that Ctrl + W, Ctrl + T or Ctrl + N can be refused by preventDefault(). In a window no page may refuse those three.
// play() is for the moment a game begins: it asks for the whole screen, unless the player has switched it off before or said so by stay().
import { desktop } from './desktop.js';
import { dev } from './dev.js';

const OFF = 'slopforge-window';   // in localStorage when the player wants to play in a window
// Tab, Alt, the key of the system and F4 stay with the system: Alt + Tab and Alt + F4 have to work
const KEYS = ['Escape', 'Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'Space', 'Enter', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'F1', 'F2', 'F3', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F12', ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => 'Key' + c), ...[...'0123456789'].map(c => 'Digit' + c)];
let mine = false, locked = false, lost = false, asked = false, heard = -Infinity;
const listeners = new Set(), page = document.documentElement;
const full = () => !!document.fullscreenElement;

async function enter() {
  lost = locked = false;
  let known = false;
  const ask = options => page.requestFullscreen(options);
  // Only a browser that knows the option reads it. One that knows other values of it refuses, before the click is used up
  await ask({ get keyboardLock() { known = true; return 'browser'; } }).catch(e => { if (!(e instanceof TypeError) || !known) throw e; known = false; return ask(); });
  mine = true; locked = known;
  if (!locked && navigator.keyboard?.lock) await navigator.keyboard.lock(KEYS).then(() => { locked = true; }, () => {});   // refused in a frame
}
const remember = off => { try { if (off) localStorage.setItem(OFF, '1'); else localStorage.removeItem(OFF); } catch {} };
const inWindow = () => { try { return !!localStorage.getItem(OFF); } catch { return false; } };
const tried = e => console.warn('Fullscreen:', e.message);

addEventListener('keydown', e => { if (e.key === 'Escape') heard = performance.now(); }, { capture: true });
document.addEventListener('fullscreenchange', () => {
  if (full() || !mine) return;
  const wanted = locked || !document.hasFocus();   // with the lock only a player who wants to leaves it
  mine = locked = false;
  navigator.keyboard?.unlock?.();
  if (wanted) return;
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
    if (lost) { lost = false; remember(true); }
    else if (full()) { remember(true); mine = false; navigator.keyboard?.unlock?.(); document.exitFullscreen().catch(tried); }
    else { remember(false); enter().catch(tried); }
    return true;
  },
  // After Esc has interrupted it, call from a click
  back() { if (lost) enter().catch(e => { lost = true; tried(e); }); },
  // A game begins, call from a click or a key. Not among the editors, there the switch does it
  play() {
    if (desktop || !this.able || full() || asked || dev.on || inWindow()) return;
    asked = true;
    enter().catch(tried).finally(() => { asked = false; });
  },
  // The player wants to play in a window, so play() leaves it so. toggle() changes it back
  stay() { remember(true); },
  onEscape(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};
