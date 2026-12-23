// Writes down every step of the player: how long it took, how long after the previous one, how precise it was and what went wrong before it.
// Nothing is shown, a game builds its scores on it. Plain data in `steps`
const STARTS = { 'round-offer': 'round-in', 'magazine-start': 'magazine-seat', 'magazine-release': 'magazine-out', 'slide-grab': 'slide-front', 'trigger-touch': 'sear-break', 'slide-start': 'slide-on' };
const ERRORS = new Set(['refused', 'round-slip', 'magazine-loose', 'magazine-slip', 'slide-stuck']);

export function createJournal(bus) {
  let started = {}, last = null, errors = [];
  const journal = {
    steps: [],   // { step, at, took, gap, precision, errors, part?, count? }. took = from its beginning, 0 for steps done at once; gap = from the end of the previous step
    clear() { journal.steps = []; started = {}; last = null; errors = []; },
    stop: bus.on(e => {
      if (STARTS[e.name]) started[STARTS[e.name]] = e.t;
      if (ERRORS.has(e.name)) errors.push(e.why ? `${e.what}:${e.why}` : e.name);
      if (e.precision === undefined || e.name === 'slide-front' && !e.byHand) return;   // a slide closed by a shot is not a step
      const row = { step: e.name, at: e.t, took: e.t - (started[e.name] ?? e.t), gap: last === null ? 0 : e.t - last, precision: e.precision, errors };
      if (e.part) row.part = e.part;
      if (e.count !== undefined) row.count = e.count;
      journal.steps.push(row);
      delete started[e.name];
      last = e.t; errors = [];
    })
  };
  return journal;
}
