// When sound may start. An app, a page opened from another page of the same site, a page the browser trusts and a frame with allow="autoplay" may play at once, elsewhere the browser waits for the first click or key.
// Nothing says beforehand which one it is (navigator.userActivation knows only about clicks), so one silent AudioContext tries it for the whole page.
//   const off = onSound(() => music.play())   // now if sound is allowed, otherwise at the first moment it is, once; off() = no longer wanted
const TRIES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'focus'];   // focus: the page around this one may have been clicked meanwhile
const waiting = new Set();
let probe = null, allowed = false;

export const soundAllowed = () => allowed || !!globalThis.navigator?.userActivation?.hasBeenActive;
export function onSound(fn) {
  if (soundAllowed()) { fn(); return () => {}; }
  waiting.add(fn);
  return () => waiting.delete(fn);
}
// A context made before sound is allowed starts as soon as it is
export function wakeUp(ctx) { onSound(() => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); }); return ctx; }

function open() {
  if (allowed) return;
  allowed = true;
  for (const type of TRIES) removeEventListener(type, attempt, true);
  probe.close().catch(() => {});
  const all = [...waiting];
  waiting.clear();
  for (const fn of all) try { fn(); } catch (e) { console.error(e); }
}
function attempt() {
  if (soundAllowed() || probe.state === 'running') open();
  else probe.resume().catch(() => {});   // the answer comes as a change of its state
}
if (globalThis.window && globalThis.AudioContext) try {
  probe = new AudioContext();
  probe.addEventListener('statechange', () => { if (probe.state === 'running') open(); });
  for (const type of TRIES) addEventListener(type, attempt, true);
  attempt();
} catch (e) { console.error(e); }
