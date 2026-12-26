// Long work in pieces, so that nothing on the page stands still: breath, pace and later
// Lets the page draw a picture and take clicks before the work goes on. A hidden page draws nothing, so it does not wait for that long
export const breath = () => new Promise(done => { const late = setTimeout(done, 100); requestAnimationFrame(() => { clearTimeout(late); setTimeout(done); }); });
// The same for long work in many steps: const rest = pace(); for (...) { ...; await rest(); }   it waits only when `spend` ms are over
export function pace(spend = 7) { let from = performance.now(); return async () => { if (performance.now() - from < spend) return; await breath(); from = performance.now(); }; }

// Work in many steps that nobody waits for: a function* that yields where a picture of the page may come. Without a page it is done at once
let line = Promise.resolve();
export function later(work) {
  if (typeof requestAnimationFrame === 'undefined') { for (const _ of work); return; }
  // One after another, so that they do not add up
  line = line.then(async () => { await breath(); const rest = pace(2); while (!work.next().done) await rest(); }).catch(console.error);
}
