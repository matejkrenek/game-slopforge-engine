// When sound may start. An app, a page opened from another page of the same site, a page the browser trusts and a frame with allow="autoplay" may play at once, elsewhere the browser waits for the first click or key.
// Nothing says beforehand which one it is (navigator.userActivation knows only about clicks), so the AudioContext of the page tries it, silent until then.
//   const off = onSound(() => music.play())   // now if sound is allowed, otherwise at the first moment it is, once; off() = no longer wanted
const TRIES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'focus'];   // focus: the page around this one may have been clicked meanwhile
//   const ctx = sharedAudio()                 // the one AudioContext of the page, everybody connects own nodes to it. Never close or suspend it
// One for all, because a program can have only so many outputs open: the Claude app about 50 over all its pages, and every AudioContext that runs is one. Over that the new ones fail and stay silent.
const waiting = new Set(), AGAIN = 2000;   // ms between two tries to bring back an output that failed
let probe = null, allowed = false;

export const sharedAudio = () => probe ??= tend(new AudioContext());
// An output that failed (too many of them, headphones taken off) is left suspended by the browser. It is tried again until it plays, held() = it is silent on purpose now
export function tend(ctx, held = () => false) {
  let timer = 0;
  const again = () => {
    clearTimeout(timer); timer = 0;
    if (ctx.state !== 'suspended' || held()) return;
    ctx.resume().catch(() => {});
    timer = setTimeout(again, AGAIN);
  };
  ctx.addEventListener('error', () => { timer ||= setTimeout(again, AGAIN); });
  return ctx;
}

export const soundAllowed = () => allowed || !!globalThis.navigator?.userActivation?.hasBeenActive;
export function onSound(fn) {
  if (soundAllowed()) { fn(); return () => {}; }
  waiting.add(fn);
  return () => waiting.delete(fn);
}
// A context made before sound is allowed starts as soon as it is
export function wakeUp(ctx) { tend(ctx); onSound(() => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); }); return ctx; }

function open() {
  if (allowed) return;
  allowed = true;
  for (const type of TRIES) removeEventListener(type, attempt, true);
  const all = [...waiting];
  waiting.clear();
  for (const fn of all) try { fn(); } catch (e) { console.error(e); }
}
function attempt() {
  if (soundAllowed() || probe.state === 'running') open();
  else probe.resume().catch(() => {});   // the answer comes as a change of its state
}
if (globalThis.window && globalThis.AudioContext) try {
  sharedAudio();
  probe.addEventListener('statechange', () => { if (probe.state === 'running') open(); });
  for (const type of TRIES) addEventListener(type, attempt, true);
  attempt();
} catch (e) { console.error(e); }
