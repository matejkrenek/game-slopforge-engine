// Page skeleton: icons, panels and places for views. Inserted by start() from engine.js
export default `
<svg hidden>
  <symbol id="i-biome" viewBox="0 0 16 16"><path d="M2 5.5 5 2l3.5 1.5L8 7 4 8.5zM10 7l3-1.5 1.5 3L12 11l-2.5-1.5zM4 11l2.5-1L9 12l-1 2.5-3.5-.5z"/></symbol>
  <symbol id="i-play" viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></symbol>
  <symbol id="i-pause" viewBox="0 0 16 16"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></symbol>
  <symbol id="i-start" viewBox="0 0 16 16"><path d="M3 3h2v10H3zM13 3v10L6 8z"/></symbol>
  <symbol id="i-prev" viewBox="0 0 16 16"><path d="M7 3.5v9L1.5 8zM11.5 4.5 15 8l-3.500 3.500L8 8z"/></symbol>
  <symbol id="i-next" viewBox="0 0 16 16"><path d="M9 3.500v9L14.500 8zM4.500 4.500 8 8l-3.500 3.500L1 8z"/></symbol>
  <symbol id="i-key" viewBox="0 0 16 16"><path d="M6.500 3.500 11 8l-4.500 4.500L2 8zM12 1h1.500v2H15.500v1.500h-2v2H12v-2h-2V3h2z"/></symbol>
  <symbol id="i-copy" viewBox="0 0 16 16"><path d="M2 2h8v2H4v6H2zM6 6h8v8H6z"/></symbol>
  <symbol id="i-paste" viewBox="0 0 16 16"><path d="M5.500 1h5v2H13v12H3V3h2.500zM7.200 6v3H5l3 3.500L11 9H8.800V6z" fill-rule="evenodd"/></symbol>
  <symbol id="i-trash" viewBox="0 0 16 16"><path d="M6 1h4v1.500h4V4H2V2.500h4zM3 5.500h10L12.200 15H3.800z"/></symbol>
  <symbol id="i-undo" viewBox="0 0 16 16"><path d="M6 2v3h3.500a4.500 4.500 0 0 1 0 9H4v-2h5.500a2.500 2.500 0 0 0 0-5H6v3L1.500 6z"/></symbol>
  <symbol id="i-pen" viewBox="0 0 16 16"><path d="m11 1.500 3.500 3.500-8.500 8.500L1.500 14.500 2.500 10z"/></symbol>
  <symbol id="i-plus" viewBox="0 0 16 16"><path d="M7 2h2v5h5v2H9v5H7V9H2V7h5z"/></symbol>
  <symbol id="i-down" viewBox="0 0 16 16"><path d="M7 1.500h2V7h3.500L8 11.500 3.500 7H7zM2 13h12v1.500H2z"/></symbol>
  <symbol id="i-more" viewBox="0 0 16 16"><path d="M2 6.500h3v3H2zM6.500 6.500h3v3h-3zM11 6.500h3v3h-3z"/></symbol>
  <symbol id="i-open" viewBox="0 0 16 16"><path d="M3 5.500h10L8 11.500z"/></symbol>
  <symbol id="i-shut" viewBox="0 0 16 16"><path d="M5.500 3v10L11.500 8z"/></symbol>
  <symbol id="i-folder" viewBox="0 0 16 16"><path d="M1 3h5l1.500 2H15v8.500H1z"/></symbol>
  <symbol id="i-pixel" viewBox="0 0 16 16"><path d="M2 2h4v4H2zM10 2h4v4h-4zM6 6h4v4H6zM2 10h4v4H2zM10 10h4v4h-4z"/></symbol>
  <symbol id="i-wire" viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" d="M8 1.500l6 3.300v6.400l-6 3.300-6-3.300V4.800zM2 4.800l6 3.200 6-3.200M8 8v6.500M2 11.200L8 8l6 3.200"/></symbol>
  <symbol id="i-hit" viewBox="0 0 16 16"><path d="M8 0l1.500 4.300L13.700 2.300 11.700 6.500 16 8l-4.300 1.500 2 4.200-4.200-2L8 16l-1.500-4.300-4.200 2 2-4.200L0 8l4.300-1.500-2-4.200 4.200 2z"/></symbol>
  <symbol id="i-note" viewBox="0 0 16 16"><path d="M5 2.500 14 1v10a2.500 2.200 0 1 1-1.700-2.100V4.800L6.700 5.700v7.100A2.500 2.200 0 1 1 5 10.700z"/></symbol>
  <symbol id="i-sound" viewBox="0 0 16 16"><path d="M1 5.500h3L8 2v12l-4-3.500H1zM9.500 5.200a3.500 3.500 0 0 1 0 5.600zM10 2.200a6 6 0 0 1 0 11.600v-1.700a4.400 4.400 0 0 0 0-8.200z"/></symbol>
  <symbol id="i-mute" viewBox="0 0 16 16"><path d="M1 5.500h3L8 2v12l-4-3.500H1zM10 5.200 11.100 4 13 6l1.900-2L16 5.200 14.100 7.200 16 9.200l-1.100 1.100L13 8.300l-1.900 2L10 9.200l1.900-2z"/></symbol>
  <symbol id="i-image" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M1 2h14v12H1zm1.500 1.500v7L6 7l3 3 2-2 2.500 2.500v-7zM11 4.500a1.300 1.300 0 1 1 0 2.600 1.300 1.300 0 0 1 0-2.600z"/></symbol>
  <symbol id="i-rig" viewBox="0 0 16 16"><path d="M8 1a2 2 0 0 1 1 3.700V7l3.200 4.200a2 2 0 1 1-1.500 1L8 8.700l-2.700 3.500a2 2 0 1 1-1.500-1L7 7V4.700A2 2 0 0 1 8 1z"/></symbol>
  <symbol id="i-face" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1zM5.500 5a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zm5 0a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM4.300 9.500a4 4 0 0 0 7.400 0z"/></symbol>
  <symbol id="i-cube" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M8 .800 14.500 4.300v7.400L8 15.200 1.500 11.700V4.300zM8 2.500 4 4.700l4 2.200 4-2.200zM3 6v4.800l4.200 2.300V8.300zm10 0L8.800 8.300v4.800L13 10.800z"/></symbol>
  <symbol id="i-panel" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M1 2h14v12H1zm1.500 1.500V6h11V3.500zm0 4v5H6v-5zm5 0v5h6v-5z"/></symbol>
  <symbol id="i-land" viewBox="0 0 16 16"><path d="M6 3l4 6 1.500-2L15.500 13.500H.500zM12.500 2a1.700 1.700 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400z"/></symbol>
  <symbol id="i-film" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M1 6.500h14V14H1zM1 2h2.500l1.500 3H1zm4.500 0h3L10 5H7zm5 0h3L15 5h-3z"/></symbol>
  <symbol id="i-table" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M1 2h14v12H1zM2.500 6v2h3V6zM7 6v2h6.500V6zM2.500 9.500v3h3v-3zM7 9.500v3h6.500v-3z"/></symbol>
  <symbol id="i-talk" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M1 2h14v9.500H7.500L4 14.800v-3.300H1zM4 5v1.300h8V5zm0 2.600v1.300h5.500V7.600z"/></symbol>
  <symbol id="i-pad" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M4.500 3.500h7A4 4 0 0 1 15.500 8l.300 3.200a1.900 1.900 0 0 1-3.300 1.300L10.800 10.500H5.200L3.500 12.500a1.900 1.900 0 0 1-3.300-1.300L.500 8a4 4 0 0 1 4-4.500zM4.300 5v1.300H3v1.400h1.300V9h1.400V7.700H7V6.300H5.700V5zm6.200 2.200a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm1.800-2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></symbol>
</svg>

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
