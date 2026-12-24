// Views of the app. A new engine view = one line here, a game adds its view with extend({ views }). Its root element is created automatically.
// load() returns create(root, setSub), which returns { show(sub), hide() }. root covers the whole window.
// Address: #<id> or #<id>-<sub> (what is open inside the view, reported through setSub). The switcher is the #rail bar on the left (at the bottom on phones), icon = symbol i-<icon>.
export const VIEWS = [
  { id: 'model', name: 'Models', icon: 'cube', load: () => import('./app.js') },   // the 3D editor, loaded the first time it is opened
  { id: 'sprites', name: 'Sprites', icon: 'pixel', root: 'sprites', when: () => SPRITES.length > 0, load: () => import('../2d/view.js').then(m => m.createSpritesView) },   // only in projects with 2D sprites
  { id: 'weapons', name: 'Objects', icon: 'cube', root: 'weapons', when: () => WEAPONS.length > 0, load: () => import('../3d/weapons-view.js').then(m => m.createWeaponsView) },   // only in projects with weapons or other objects to look at
  { id: 'data', name: 'Database', icon: 'table', root: 'data', when: () => TABLES.some(inDatabase), load: () => import('./database.js').then(m => m.createDatabaseView) },   // only in projects with tables of data
  { id: 'story', name: 'Story', icon: 'talk', root: 'story', load: () => import('../story/view.js').then(m => m.createStoryView) },
  { id: 'sound', name: 'Sounds', icon: 'note', root: 'sound', load: () => import('../sound/view.js').then(m => m.createSoundView) },
  { id: 'ui', name: 'UI', icon: 'panel', root: 'ui', load: () => import('../ui/view.js').then(m => m.createUiView) },
  { id: 'world', name: 'World', icon: 'land', root: 'world', load: () => import('../world/view.js').then(m => m.createWorldView) },
  { id: 'cutscenes', name: 'Cutscenes', icon: 'film', root: 'cutscenes', load: () => import('../cutscenes/view.js').then(m => m.createCutsceneView) },
  { id: 'export', name: 'Export', icon: 'down', root: 'export', last: true, load: () => import('./export.js').then(m => m.createExportView) }   // last = at the end of the bar, after views of the game
];

import { icon } from './library.js';
import { PROJECT } from '../project.js';
import { SPRITES } from '../2d/sprites.js';
import { WEAPONS } from '../3d/weapons.js';
import { TABLES, inDatabase } from './tables.js';
import { dev } from './dev.js';

// first = id of the view that opens the first time, play = id of the view that is the game, the only one with the developer mode off
export function startViews(first, play) {
for (let i = VIEWS.length - 1; i >= 0; i--) if (PROJECT.hide.includes(VIEWS[i].id) || VIEWS[i].when && !VIEWS[i].when()) VIEWS.splice(i, 1);
VIEWS.sort((a, b) => !!a.last - !!b.last);
const home = VIEWS.find(v => v.id === first) ?? VIEWS[0], game = VIEWS.find(v => v.root && v.id === play);
const only = () => !!game && !dev.on;
for (const v of VIEWS) if (v.root && !document.getElementById(v.root)) document.getElementById('icon-editor').before(Object.assign(document.createElement('div'), { id: v.root, className: 'view', hidden: true }));
const model3d = ['side', 'stage', 'now', 'cues', 'props', 'edit'].map(id => document.getElementById(id));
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
  document.getElementById('rail').replaceChildren(...VIEWS.map(v => {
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
  document.getElementById('rail').append(b);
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
  document.getElementById('menu').hidden = true;
  drawSwitch();
  if (v.root) { setHash('#' + v.id + (sub ?? subs[v.id] ? '-' + (sub ?? subs[v.id]) : '')); v.api.show(sub ?? subs[v.id]); }
  else if (fromHash()) setHash(modelHash);
  remember();
  document.getElementById('loading')?.remove();   // what a page for players shows until now (tools/site.mjs)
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
