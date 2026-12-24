// Loop with a fixed step: update(dt) always gets the same dt, draw(alpha, real) runs once per screen frame. alpha = how far we are between two steps, 0 to 1.
// loop.most = the most frames per second, 0 = as many as the screen shows. It can only leave frames of the screen out, never add any
export function createLoop({ rate = 60, update, draw, before = () => {} }) {
  const step = 1 / rate;
  let id = 0, last = 0, due = 0, debt = 0, frozen = 0, failed = '';
  const loop = {
    step, speed: 1, paused: false, fps: 0, most: 0,
    get running() { return !!id; },
    start() { if (!id) { last = due = 0; id = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(id); id = 0; },
    // Holds the game still for a moment, for strong hits
    freeze(time) { frozen = Math.max(frozen, time); },
    // Moves by hand, without the screen (tests, filming). seen = false: nothing is drawn, for getting to a later moment quickly
    advance(time, seen = true) { for (let n = Math.round(time * rate); n > 0; n--) update(step); if (seen) draw(1, time); }
  };
  function frame(now) {
    id = requestAnimationFrame(frame);
    if (loop.most) {
      if (now < due - 1) return;   // a screen as fast as the limit comes a little early now and then, it must not lose a frame for that
      due = Math.max(now, Math.min(now, due) + 1000 / loop.most);
    }
    const real = last ? Math.min((now - last) / 1000, 0.1) : step;
    if (last) loop.fps += (1000 / Math.max(1, now - last) - loop.fps) * 0.05;
    last = now;
    // An error in one frame must not stop the game forever
    try {
      before(real);
      if (!loop.paused) {
        if (frozen > 0) frozen -= real; else debt = Math.min(debt + real * loop.speed, step * 6);
        while (debt >= step && !loop.paused) { update(step); debt -= step; }
      }
      draw(Math.min(1, debt / step), real);
    } catch (e) { if (failed !== e.message) { failed = e.message; console.error(e); } }
  }
  return loop;
}
