// Everything of the page that is not a game: the views of the engine and the panels of the 3D editor. The page for players has editors.players.js in its place (tools/site.mjs), so nothing from here ever gets to them.
// A new view of the engine = one line here
import { SPRITES } from '../2d/sprites.js';
import { MAPS } from '../3d/maps.js';
import { WEAPONS } from '../3d/weapons.js';
import { TABLES, inDatabase } from './tables.js';

export const EDITORS = [
  { id: 'model', name: 'Models', icon: 'cube', load: () => import('./app.js') },   // the 3D editor, loaded the first time it is opened
  { id: 'sprites', name: 'Sprites', icon: 'pixel', root: 'sprites', when: () => SPRITES.length > 0, load: () => import('../2d/view.js').then(m => m.createSpritesView) },   // only in projects with 2D sprites
  { id: 'weapons', name: 'Objects', icon: 'cube', root: 'weapons', when: () => WEAPONS.length > 0, load: () => import('../3d/weapons-view.js').then(m => m.createWeaponsView) },   // only in projects with weapons or other objects to look at
  { id: 'maps', name: 'Maps', icon: 'map', root: 'maps', when: () => MAPS.length > 0, load: () => import('../3d/maps-view.js').then(m => m.createMapsView) },   // only in projects with maps to walk through
  { id: 'data', name: 'Database', icon: 'table', root: 'data', when: () => TABLES.some(inDatabase), load: () => import('./database.js').then(m => m.createDatabaseView) },   // only in projects with tables of data
  { id: 'story', name: 'Story', icon: 'talk', root: 'story', load: () => import('../story/view.js').then(m => m.createStoryView) },
  { id: 'sound', name: 'Sounds', icon: 'note', root: 'sound', load: () => import('../sound/view.js').then(m => m.createSoundView) },
  { id: 'ui', name: 'UI', icon: 'panel', root: 'ui', load: () => import('../ui/view.js').then(m => m.createUiView) },
  { id: 'world', name: 'World', icon: 'land', root: 'world', load: () => import('../world/view.js').then(m => m.createWorldView) },
  { id: 'cutscenes', name: 'Cutscenes', icon: 'film', root: 'cutscenes', load: () => import('../cutscenes/view.js').then(m => m.createCutsceneView) },
  { id: 'export', name: 'Export', icon: 'down', root: 'export', last: true, load: () => import('./export.js').then(m => m.createExportView) }   // last = at the end of the bar, after views of the game
];

// The skeleton: the bar, panels and places for views. Inserted by start()
export const PANELS = `
<nav id="rail" aria-label="Views"></nav>
<nav id="side" aria-label="Library">
  <div id="groups" class="tabs"></div>
  <div id="models"></div>
  <div id="tabs" class="tabs"></div>
  <div id="stories"></div>
  <div id="add"></div>
</nav>
<div id="menu" role="menu" hidden></div>
<div id="sound" hidden></div>
<div id="ui" hidden></div>
<div id="world" hidden></div>
<div id="cutscenes" hidden></div>
<section id="icon-editor" aria-label="Icon editor" hidden></section>

<main id="stage">
  <div id="tools">
    <button id="zoom" type="button" title="Zoom to the face" aria-label="Zoom to the face" hidden><svg><use href="#i-face"/></svg></button>
    <button id="hit" type="button" title="Hits" aria-label="Hits" aria-pressed="false"><svg><use href="#i-hit"/></svg></button>
    <button id="pixel" type="button" title="Pixels" aria-label="Pixels" aria-pressed="true"><svg><use href="#i-pixel"/></svg></button>
    <button id="wire" type="button" title="Wireframe" aria-label="Wireframe" aria-pressed="false"><svg><use href="#i-wire"/></svg></button>
    <button id="sounds" type="button" title="Animation sounds" aria-label="Animation sounds" aria-pressed="true"><svg><use href="#i-note"/></svg></button>
    <button id="icon" type="button" title="Model icon" aria-label="Model icon"><svg><use href="#i-image"/></svg></button>
    <button id="rig" type="button" title="Skeleton" aria-label="Skeleton"><svg><use href="#i-rig"/></svg></button>
  </div>
  <div id="hits" hidden>
    <select id="hit-with" aria-label="What to hit with"></select>
    <label>Strength <input id="hit-power" type="range" min="0.1" max="1" step="0.05" value="0.7"></label>
    <button id="hit-heal" type="button">Heal</button>
    <p>Click the model</p>
  </div>
  <p id="msg">Loading…</p>
</main>

<div id="now">
  <button id="view-play" class="round" type="button" aria-label="Play"><svg><use href="#i-play"/></svg></button>
  <p><b id="now-anim"></b><span id="now-face"></span></p>
  <button id="mute" type="button" title="Mute sound" aria-label="Mute sound"><svg><use href="#i-sound"/></svg></button>
  <button id="now-icon" type="button" class="main" hidden>Back to 3D</button>
  <button id="now-edit" type="button" class="main"></button>
</div>

<aside id="cues" aria-label="Animation sounds">
  <div class="head"><h2 id="s-title"></h2><button id="s-reset" type="button" title="Restore default sounds" hidden>Restore</button></div>
  <div id="s-anim">
    <div id="s-line"><div id="s-marks"></div><i id="s-head"></i></div>
    <div id="s-list"></div>
    <div class="foot"><button id="s-add" type="button" title="Add a sound at the current time"><svg><use href="#i-plus"/></svg>Sound</button></div>
    <div id="s-auto"></div>
  </div>
  <div class="head"><h2 id="s-what"></h2><label class="check"><input id="s-idle" type="checkbox">Makes sounds by itself</label></div>
  <div id="s-voices"></div>
</aside>

<aside id="props" aria-label="Properties">
  <div class="tabs">
    <button id="tab-bones" type="button">Bones</button>
    <button id="tab-face" type="button">Face</button>
  </div>
  <div id="tree" role="listbox" aria-label="Bones"></div>
  <div class="head"><h2 id="props-title"></h2><button id="bone-reset" type="button">Reset</button></div>
  <div id="sliders"></div>
</aside>

<section id="edit" aria-label="Timeline">
  <div class="bar">
    <span id="clock" title="Time">00.00</span>
    <span class="group">
      <button id="to-start" type="button" title="To the start (Home)" aria-label="To the start"><svg><use href="#i-start"/></svg></button>
      <button id="key-prev" type="button" title="Previous keyframe (←)" aria-label="Previous keyframe"><svg><use href="#i-prev"/></svg></button>
      <button id="play" class="round" type="button" title="Play (space)" aria-label="Play"><svg><use href="#i-play"/></svg></button>
      <button id="key-next" type="button" title="Next keyframe (→)" aria-label="Next keyframe"><svg><use href="#i-next"/></svg></button>
    </span>
    <span class="group">
      <button id="key-add" type="button" title="Add keyframe (K)" aria-label="Add keyframe"><svg><use href="#i-key"/></svg></button>
      <button id="key-copy" type="button" title="Copy pose (Ctrl+C)" aria-label="Copy pose"><svg><use href="#i-copy"/></svg></button>
      <button id="key-paste" type="button" title="Paste pose (Ctrl+V)" aria-label="Paste pose"><svg><use href="#i-paste"/></svg></button>
      <button id="key-delete" type="button" title="Delete keyframe (Delete)" aria-label="Delete keyframe"><svg><use href="#i-trash"/></svg></button>
      <button id="undo" type="button" title="Undo (Ctrl+Z)" aria-label="Undo"><svg><use href="#i-undo"/></svg></button>
    </span>
    <span class="group clip">
      <input id="name" type="text" maxlength="40" aria-label="Name">
      <label title="Length"><input id="length" type="number" min="0.5" max="60" step="0.5" aria-label="Length in seconds"> s</label>
      <span id="state" role="status"></span>
      <button id="remove" type="button">Delete</button>
      <button id="done" type="button" class="main">Done</button>
    </span>
  </div>
  <div id="line" role="slider" tabindex="0" aria-label="Time" aria-valuemin="0">
    <canvas id="graph"></canvas>
    <div id="keys"></div>
    <i id="head"></i>
  </div>
</section>
`;
