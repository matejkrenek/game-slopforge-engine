// The clock of the host on the side of a guest. Runs in Node too
const now = () => performance.now() / 1000;
export function createClock(own = now) {
  let answers = [], shift = null;
  return {
    ping: 0,   // seconds there and back
    time() { return own() + (shift ?? 0); },
    // asked = our time of the question, theirs = the time of the host in the answer
    answer(asked, theirs) {
      const t = own(), ping = t - asked;
      if (!(ping >= 0) || !Number.isFinite(theirs)) return;
      answers = [...answers.slice(-9), { ping, shift: theirs + ping / 2 - t }];
      const best = answers.reduce((a, b) => b.ping < a.ping ? b : a);   // the quickest answer lies the least
      this.ping = this.ping ? this.ping + (ping - this.ping) * 0.3 : ping;
      // Small differences are caught up slowly, so that time does not jump
      shift = shift === null || answers.length < 6 || Math.abs(best.shift - shift) > 0.25 ? best.shift : shift + (best.shift - shift) * 0.2;
    }
  };
}
