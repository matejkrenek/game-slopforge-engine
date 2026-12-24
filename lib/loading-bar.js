// How far the loading page of a game is. A plain script that index.html has right after its element #loading, since it has to run before the engine comes,
// see Loading page in README.md, which also has the example.
// It writes 0 to 1 into the style --done of that element, what it looks like is up to the page. lib/loading.js takes the element away.
// data-more = MB of models, pictures and sounds that come before the first screen, unpacked, 0 = only code. data-code = bytes of code, written by tools/site.mjs. Without it (while developing) nobody knows how much code there is, so it only gets closer
(() => {
  const page = document.getElementById('loading'), code = Number(page.dataset.code), more = Number(page.dataset.more ?? 0) * 2 ** 20;
  let scripts = 0, others = 0, done = 0;
  const over = () => !page.isConnected || page.dataset.over;
  // Outside of the web, in the app, a browser does not say what has come. Files are on the disk there, so it goes by time
  if (!/^http/.test(location.protocol)) {
    const from = performance.now(), timer = setInterval(() => over() ? clearInterval(timer) : page.style.setProperty('--done', (0.95 * (1 - Math.exp((from - performance.now()) / (more ? 3000 : 700)))).toFixed(3)), 100);
    return;
  }
  const watch = new PerformanceObserver(list => {
    if (over()) return watch.disconnect();
    for (const e of list.getEntries()) if (/\.js(\?|$)/.test(e.name)) scripts += e.decodedBodySize; else others += e.decodedBodySize;
    const first = code ? Math.min(1, scripts / code) : 1 - Math.exp(-scripts / 2e6), all = more ? first * 0.15 + Math.min(1, others / more) * 0.85 : first;
    if (all * 0.95 > done) page.style.setProperty('--done', (done = all * 0.95).toFixed(3));   // the end is the first picture of the game
  });
  watch.observe({ type: 'resource', buffered: true });
})();
