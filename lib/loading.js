// The loading page: the element #loading of index.html, or the plain one from tools/site.mjs. It covers the page until the first view is open and fades out over it.
// A view that is not ready when it is shown keeps it longer: loading.until(promise) in its show(). lib/loading-bar.js says how far it is
const END = { delay: 200, duration: 350, easing: 'ease-in', fill: 'forwards' };   // the bar gets to its end first
const waits = [];
let asked = false;

export const loading = {
  until(promise) { waits.push(promise); },
  // A view is open. Only the first one is waited for, another one was chosen by hand
  async close() {
    const page = document.getElementById('loading');
    if (!page) return;
    if (asked) return page.remove();
    asked = true;
    await Promise.allSettled(waits);
    page.dataset.over = 'yes';
    page.style.setProperty('--done', 1);
    page.style.pointerEvents = 'none';
    page.animate([{ opacity: 1 }, { opacity: 0 }], END).finished.then(() => page.remove(), () => page.remove());
  }
};
