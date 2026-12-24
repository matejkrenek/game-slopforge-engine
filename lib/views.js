// Views of the app. Those of the engine are in editors.js, a game adds its view with extend({ views }). Its root element is created automatically.
// load() returns create(root, setSub), which returns { show(sub), hide() }. root covers the whole window.
// Address: #<id> or #<id>-<sub> (what is open inside the view, reported through setSub). The switcher is the #rail bar on the left (at the bottom on phones), icon = symbol i-<icon>.
export const VIEWS = [...EDITORS];

import { icon } from './library.js';
import { PROJECT } from '../project.js';
import { dev } from './dev.js';
import { EDITORS } from './editors.js';
import { loading } from './loading.js';

// first = id of the view that opens the first time, play = id of the view that is the game, the only one with the developer mode off
export function startViews(first, play) {
for (let i = VIEWS.length - 1; i >= 0; i--) if (PROJECT.hide.includes(VIEWS[i].id) || VIEWS[i].when && !VIEWS[i].when()) VIEWS.splice(i, 1);
VIEWS.sort((a, b) => !!a.last - !!b.last);
const home = VIEWS.find(v => v.id === first) ?? VIEWS[0], game = VIEWS.find(v => v.root && v.id === play);
const only = () => !!game && !dev.on;
// The page for players has no panels of the editors, so also no bar
const rail = document.getElementById('rail'), end = document.getElementById('icon-editor');
for (const v of VIEWS) if (v.root && !document.getElementById(v.root)) {
  const root = Object.assign(document.createElement('div'), { id: v.root, className: 'view', hidden: true });
  if (end) end.before(root); else document.body.prepend(root);
}
const model3d = ['side', 'stage', 'now', 'cues', 'props', 'edit'].map(id => document.getElementById(id)).filter(Boolean);
const KEY = 'view';
let now = null, subs = {}, modelHash = '', turn = 0;
try { subs = JSON.parse(sessionStorage.getItem(KEY))?.subs ?? {}; } catch {}
const remember = () => { if (!only()) try { sessionStorage.setItem(KEY, JSON.stringify({ view: now?.id, subs })); } catch {} };
const fromHash = () => {
  const [, id, sub] = location.hash.match(/^#([^-]+)(?:-(.+))?$/) ?? [], view = VIEWS.find(v => v.root && v.id === id);
  return view && { view, sub };
};
const setHash = h => only() || history.replaceState(null, '', h || location.pathname + location.search);

function drawSwitch() {
  if (!rail) return;
  rail.replaceChildren(...VIEWS.map(v => {
    const b = document.createElement('button');
    b.type = 'button';
    b.append(icon(v.icon), v.name);
    b.setAttribute('aria-pressed', v === now);
    if (v.last) b.className = 'last';
    b.addEventListener('click', () => { if (v !== now) show(v); });
    return b;
  }));
  if (!game) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'only';
  b.title = 'Only the game, without editors (Ctrl + Alt + D brings them back)';
  b.append(icon('play'), 'Only game');
  b.addEventListener('click', () => dev.set(false));
  rail.append(b);
}
async function show(v, sub) {
  if (only()) { v = game; sub = undefined; }
  const mine = ++turn;
  if (v.root && !v.api) {
    v.api = (await v.load())(document.getElementById(v.root), s => { subs[v.id] = s; if (now === v) setHash(`#${v.id}-${s}`); remember(); });
    if (mine !== turn) return;
  }
  if (v !== now) {
    now?.api?.hide();
    if (now && !now.root) modelHash = fromHash() ? '' : location.hash;
  }
  now = v;
  if (!v.root) v.ready ??= v.load().then(() => document.getElementById('msg')?.remove(), e => { console.error(e); document.getElementById('msg').textContent = 'Models did not load: ' + e.message; });
  for (const o of VIEWS) if (o.root) document.getElementById(o.root).hidden = o !== v;
  for (const e of model3d) e.inert = !!v.root;
  document.body.classList.toggle('covered', !!v.root);   // covered 3D is not drawn
  if (rail) document.getElementById('menu').hidden = true;
  drawSwitch();
  if (v.root) { setHash('#' + v.id + (sub ?? subs[v.id] ? '-' + (sub ?? subs[v.id]) : '')); v.api.show(sub ?? subs[v.id]); }
  else if (fromHash()) setHash(modelHash);
  remember();
  loading.close();
}
addEventListener('hashchange', () => { if (only()) return; const h = fromHash(); if (h) show(h.view, h.sub); else if (now?.root && location.hash) show(VIEWS.find(v => !v.root) ?? home); });

const dress = () => document.body.classList.toggle('only-game', only());
// The game goes on through the switch when it is what is open
if (game) dev.watch(on => {
  dress();
  if (!on) history.replaceState(null, '', location.pathname + location.search);
  if (now !== game) show(game); else if (on) setHash('#' + game.id);
});
dress();
drawSwitch();
let last;
try { last = VIEWS.find(v => v.id === JSON.parse(sessionStorage.getItem(KEY))?.view); } catch {}
const open = fromHash() ?? (!location.hash && { view: last ?? home });
if (open) show(open.view, open.sub); else show(VIEWS.find(v => !v.root) ?? home);
}
