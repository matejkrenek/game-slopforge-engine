// The developer mode. On: the bar with all views and their editors. Off: only the view that is the game itself (start({ play })), nothing of the editors is loaded or seen.
// It is on by default, a page made for players says <html data-dev="off"> (tools/site.mjs). ?dev and ?dev=0 in the address or Ctrl + Alt + D switch it, this browser remembers it. <html data-dev="locked"> (an app for players, desktop/build.mjs) is off for good.
const KEY = 'dev:' + location.pathname;
const listeners = new Set();
const read = () => {
  const asked = new URLSearchParams(location.search).get('dev');
  if (asked !== null) return asked !== '0';
  try { const kept = localStorage.getItem(KEY); if (kept) return kept === 'on'; } catch {}
  return document.documentElement.dataset.dev !== 'off';
};
let on = true;
const keep = () => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch {} };

export const dev = {
  get on() { return on; },
  set(yes) {
    if (yes === on) return;
    on = yes;
    keep();
    for (const fn of listeners) fn(on);
  },
  // fn(on) after every switch
  watch(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};

// Only for projects that say which view is the game, the others always have their editors
export function startDev() {
  if (document.documentElement.dataset.dev === 'locked') { on = false; return; }
  on = read();
  if (new URLSearchParams(location.search).has('dev')) keep();
  addEventListener('keydown', e => {
    if (e.code !== 'KeyD' || !e.ctrlKey || !e.altKey || e.repeat) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dev.set(!on);
  }, { capture: true });
}
