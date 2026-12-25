# Slopforge Engine

A browser engine for 3D and 2D pixel art games, with its editors: models and animations, sprites and particle effects, sounds and music, UI, worlds and cutscenes. Plain ES modules, 3D on Three.js, 2D on its own WebGL2 renderer, no build step.

The engine stands on its own. It knows nothing about any particular game, games are separate repositories built on top of it (the first one is `game-goblinwave-slop`).

**The rule:** a change that belongs to the engine is made here, even when it comes up while working on a game. A game never copies or patches engine code. When a game needs something the engine cannot do, the engine gets a general feature or a new hook in `extend.js`, never a special case for that game.

## Run
`npm start`, then open http://localhost:8080 (`tools/serve.mjs`, a game starts it by `node engine/tools/serve.mjs`). The engine opens with small demo content (`demo/project.js`). Without the artifact database the editors work, they just do not save.

## Build a game on it
1. Add the engine to the game repository as a submodule in the folder `engine`: `git submodule add ../game-slopforge-engine.git engine`. The submodule commit is the engine version the game runs on.
2. Copy `index.html`, point the import map to `"engine": "./engine/engine.js"`, the stylesheet to `engine/engine.css` and the script to your `project.js`.
3. In `project.js` call `extend({ ... })` once and then `start({ first })`. Smallest example: `demo/project.js`. A game with a view that is the game itself says which one it is, `start({ first, play: 'game' })`, and so gets the developer mode.

A game imports only from `'engine'`. `engine.js` lists everything public, the rest is internal and may change. Everything `extend` accepts is described line by line in `extend.js`: models, views, sounds, music, worlds, cutscenes, UI elements, screens, skins, values, conditions and commands.

Raise `version` in `package.json` on every change of the public interface and say in the commit what games have to adjust.

## Publish
`npm run files` prints the files of the page as `[{ as, path }]`. That is code, sounds (OGG, MP3, WAV), models (GLB, `.gltf.json`) and pictures (PNG, JPG, WebP), never the folder `tools`. The page uses two artifact capabilities, `db` (saved edits) and `downloads` (without it the Download buttons are hidden). Every published project has its own database.

An artifact holds at most 512 files. A game that has more lists them with `node engine/tools/pack.mjs .`, which joins the engine into one script and one stylesheet (it needs npm for esbuild) and puts pictures that only one model uses into that model, the smallest first and only as many as needed for 490 files, because inside they are a third bigger. Publish everything it lists at once, never a part of it: files of two versions do not work together. When a game changes to it, the old files under `engine/` have to be removed from the artifact.

`node tools/site.mjs <project> <new folder>` makes the same page for players, for a server of plain files such as GitHub Pages: only the game, without editors and the developer mode (below), and saved games stay in the browser. `tools/join.mjs` joins its code, the engine and libraries into a few small files in `code/`, named by their content, so a browser never mixes two versions. What the game loads by `import()` stays apart and is downloaded only when it is needed. Sounds, pictures and models lie where they were, so take their addresses from `new URL('./file.ogg', import.meta.url)`. A module that is loaded by an address put together in the code cannot be joined and is left as it is, the command lists such files. Fonts from Google come along, until the first view is open the page shows its loading page (below), and it loads again, twice at most, when its code does not come. The icon, `description` and `url` of `export/export.json` go to its head for browsers and links. All this needs npm. A newer version may come out while somebody has the page open: `node tools/keep.mjs <new folder> <folder that stays>` lays the code of the last three days next to the new one, so their version can still load a map or a mode (the folder that stays has to come back at the next publishing, in the workflow Pages of a game it is a cache). When the code is gone after all, the page loads again and is the new one. There is no database, so edits made in the editors have to come with the project: `extend({ edits: { tables: [documents] } })`, by the collections of Saved edits. Where there is a database, they are not used.

## Export
In the editors it is the view **Export** at the bottom of the bar: choose formats and get files. Started by `npm start` it makes them right there. A published page cannot, so it leads to the workflow Export of the game on GitHub, `extend({ project: { repo: 'owner/name' } })` says where that is.

One command does the same, in `dist/<format>/` of the game (git and publishing pass it over):
- `node engine/export/export.mjs .` lists the formats, their options and what the game still lacks for them
- `node engine/export/export.mjs . web desktop` makes those two, `all` everything that is ready

Works on Windows and Linux with Node 22 or newer and npm, what else is needed installs itself. A format that fails does not stop the others, the command then ends with an error.

**The game** needs `start({ play })` (see Developer mode), otherwise players would get the editors, and three numbers in `version` of `package.json`. Everything else is optional, in `export/export.json`: `name` (from `<title>` if missing; also the folder of saved games of the app, never change it after a release), `program` the name of files (from `name`), `description`, `url` where the game is played, `company` (from `name`), `copyright`, `background` the colour before the first picture, and what belongs to one format under its name, such as `steam: { app, depots: { win32, linux } }`. `export/icon.png` is 256 x 256, without it the icon of the engine is used. The folder is never published on the web.

**A new format** is one file, `export/formats/<id>.mjs`, and a line in `FORMATS` of `lib/export.js` for the view:
```js
export default {
  about: 'One line for the list',
  options: { branch: 'what --branch=… does' },                        // optional
  lacks: ({ root, game, options }) => game.steam ? '' : 'what is missing',   // optional, asked before anything is made
  async make({ root, game, options, out, file, site, apps, packages, zip, run, temp }) { zip(site(), file('web.zip')); }
};
```
- `root` the folder of the game, `game` its settings with `id` (`name` of `package.json`), `version` and `icon` (a path), `options` from the command (`true` without a value)
- `out` an empty folder, whatever is left there, files or folders, is the result. `file('web.zip')` is `out/<program>-<version>-web.zip`
- `site({ home })` a new folder with the page for players, without the internet and the developer mode. With `home: true` saved games are kept under `game.id`, for servers where pages of others share the storage of the browser
- `await apps(['win32', 'linux'])` folders with the unpacked program by platform, made once for all formats: copy them, never change them
- `packages('desktop')` installs npm packages of a folder of the engine, `zip(folder, file)`, `run(program, [arguments])`, `temp()` a path for a new folder that is thrown away at the end

Exporting only makes files. Sending them somewhere is a command of its own.

**itch.io** gets a .zip for the kind of project HTML and `ITCH.md`, which says how to upload it. Limits of itch.io are checked. Saved games are kept under `name` of the project's `package.json`, which must not change after a release.

**On GitHub** the workflow `.github/workflows/export.yml` of the engine does the same and offers the results for download. A game calls it from a workflow started by hand:
```yaml
jobs:
  export:
    uses: matejkrenek/game-slopforge-engine/.github/workflows/export.yml@main
    with: { formats: web desktop }
    secrets: inherit
```

**Steam** (`steam`, made by `desktop/steam.mjs`) is a folder that can be copied anywhere: the files of every depot, the script of the build, `upload.sh` and `upload.bat` for steamcmd, and `STEAM.md`, what to set in Steamworks for this very game (depots, launch options, saved games). `--branch=beta` sends the build to that branch, with `--preview` uploading only tries it out. Without ids in `steam` of `export/export.json` it has the files and `STEAM.md`. Send the Linux app from Linux or WSL, Windows does not know which files are programs. From GitHub it is sent by `.github/workflows/steam.yml`, which first tries the Linux app. It needs the secrets `STEAM_USER`, an account that may only upload builds, and `STEAM_CONFIG`, the file `config/config.vdf` of a steamcmd where that account has signed in, in base64. Only a person can make a build public, in Steamworks. A game calls it from a workflow started by hand:
```yaml
jobs:
  steam:
    uses: matejkrenek/game-slopforge-engine/.github/workflows/steam.yml@main
    with: { branch: beta }
    secrets: inherit
```

## Developer mode
Only in projects with `start({ play })`, the others always show their editors. On, the page has the bar with all views. Off, it is only the view `play`: no bar, no editors, nothing of them is loaded, and addresses of other views do nothing. It is on by default. The button Only game in the bar turns it off, Ctrl + Alt + D switches it anywhere, also in the middle of a game, `?dev` and `?dev=0` in the address too, and the browser remembers it. A game asks `dev.on` and `dev.watch(fn)` for its own tools (`lib/dev.js`).

**Players never get an editor.** This is a rule for every game and every format of the export: no button, shortcut or address leads to an editor or a debug menu, and their code is not on the page at all. The developer mode is only for the artifact and `npm start`. `tools/site.mjs`, from which GitHub Pages, itch.io, the apps and Steam are made, sees to it:
- A file `x.players.js` takes the place of `x.js` beside it. `lib/dev.players.js` has no developer mode and `lib/editors.players.js` no views, bar and panels. A game does the same with its own tools, such as a debug menu: the same exports that do nothing.
- Of the views in `project.js` only the one from `start({ play })` stays, so write each on a line of its own. Files that only the others import are left out.
- When the game itself imports an editor, the command fails.

## Loading page
What the player sees before the first screen belongs to the game, in its look. It is one element of `index.html`, with its style in the head, and the script of the engine right after it:
```html
<div id="loading" role="status" aria-label="Loading" data-more="60">…</div>
<script src="engine/lib/loading-bar.js"></script>
```
- The script writes how far it is, 0 to 1, into the style `--done` of the element. A bar is then `transform:scaleX(var(--done))` with a transition
- `data-more` = MB of models, pictures and sounds that come before the first screen, unpacked, without it only code is counted
- Fonts and pictures of its own should be inside the page, others would come too late
- The engine fades it out over the first view. A view that is not ready when it is shown keeps it longer by `loading.until(promise)` in its `show()`
- When the code does not come, the `catch` of `index.html` writes it there. A game without the element gets a plain page with its name, only in the page for players

## Apps for Windows and Linux
`desktop/` makes a program from a game with `start({ play })`: the page for players in a window of Electron. `npm ci --prefix engine/desktop` once, then
- `node engine/desktop/build.mjs . --run` starts the game, `node engine/desktop/build.mjs . win32 linux` makes the apps in `node_modules/.desktop/`, both from any system

What the game says about itself is in `export/export.json` and `export/icon.png`, see Export.

The format `desktop` makes from those apps what players download (`installer.mjs`, electron-builder), for both systems from either:
- `<program>-<version>-windows-setup.exe` installs for one person without asking for an administrator, in English or Czech by the system. The folder can be changed, there are shortcuts on the desktop and in Start, a newer version goes over the old one, uninstalling keeps saved games. Windows knows the program by `name` of `package.json` (`idOf` in `build.mjs`), never change it after a release
- `<program>-<version>-linux.AppImage` is one file: allow it to run and start it, nothing is installed
- `--portable` adds the unpacked programs in a `.zip`

Neither is signed, so Windows warns about an unknown publisher until enough people have it or the game has a certificate. `uninstaller.mjs` is there so that Linux does not need wine. On GitHub the workflow of the exports installs, plays and uninstalls every one of them (jobs `windows` and `linux`).

`main.mjs` is the program, `preload.cjs` gives the page `window.desktop`, which the engine offers as `desktop` (null in a browser): `desktop.quit()`, the whole screen (used by `fullscreen`) and files for `openStore`, so saved games are plain JSON files with a backup. `tools/offline.mjs` lays libraries from the CDN and fonts from Google next to the page, so the app never needs the internet. `--smoke=<picture>` starts the app, waits until the game is loaded (at most two minutes), takes a picture 10 seconds later and ends with 0 when there was no error.

## Folders
- `lib/`: `kit` building blocks, `shapes` shared shapes, `forge` armor tools, `bake` joins gear parts into one mesh, `types` model types and slots, `item` item preview, `gear` who wears what, `ik` second hand on two-handed weapons, `viewer` 3D canvas, `fx` particles, trails and dust, `pixel` the pixel art look, `impact` hits, `editor` animation editor, `timeline`, `library` list with folders, `download` files made in the page, `sheet` large pictures of sprites, `clip` custom animations, `store` saving, `views` the bar of views, `dev` the developer mode, `app` the Models view
- `models/`, `sound/`, `world/`, `cutscenes/`, `story/`, `ui/`: one view each, plus what games use from it
- `2d/`: everything for 2D games, see below
- `weapon/`: weapons as machines, see below
- `3d/`: realistic 3D in first person, see below
- `speech/`: voices that say any text, see Story: `speech` playing and the download, `voice-model` the model in a worker, `voices` what a voice is, `words` numbers and sentences, `characters` who has which
- `studio/`: the logo of the studio before a game, see below: `logo` its place on the page, `scene` the timeline, camera, sparks and light, `letters` shapes of the letters, `metal` painted metals and the room mirrored in them, `hall` what stands around, `sounds`
- `net/`: multiplayer straight between browsers, see below: `room` the connection, `clock` the shared time, `trail` smooth movement of the others
- `export/`: exports of games: `export` the command, `settings` what a game says about itself, `tools` what formats share, `formats/` one file each
- `demo/`: demo content of the standalone engine, `bugs.js` is a small 2D game, `room.js` a small first person scene, `duel.js` a game for two over the internet

Look of the models: `lib/pixel.js` converts the materials of every model by itself (banded shading, texels, outlines, low resolution). Details below about 0.03 units disappear.
Look of the editors: a dark workspace like Premiere or Cinema 4D. Blue is time, darker blue is selection, red, green and blue are the X, Y and Z axes.

`story/codemirror.js` is a built library (CodeMirror 6), how to build it again is in `tools/codemirror.js`.

## Views
A view of the engine is a row in `EDITORS` (`lib/editors.js`), games add theirs through `extend({ views })`: `{ id, name, icon, root, load }`. `load()` resolves to `create(root, setSub)`, which returns `{ show(sub), hide() }`. The address is `#id` or `#id-sub`. A game's view with the id of an engine's one takes its place, such as `cutscenes` in a 2D game, whose films are not made of 3D models.

## Models
One file per model, listed in `models/index.js`. The simplest example is `models/knot.js`, a character with a face is `models/sheep.js`.
- `type` from `lib/types.js` (`enemy`, `animal`, `other`…) decides the tab and the gear slots
- `id`, `name`, `view: { cam, target }`; optional `closeup`, `yaw`, `labels` (names of bones)
- `build(kit)` builds into `kit.root` with `kit.bone / add / mat / ball / cone / capsule` and returns `{ rootBone, update?(morphs, t) }`
- `anims`: `{ 'Name': t => ({ bone: [x, y, z] in radians, move: [x, y, z] shift of the root bone }) }`
- optional face: `neutral`, `morphs` (`{ key: [name, min, max] }`), `faces` (`{ 'Name': t => ({ ... }) }`), `animFace`
- optional `folders`: `{ anim: { 'Emotes': ['Dance'] } }`

The animation editor works for every such model. Do not rename bones, morph keys, animations or ids once people have saved edits.

### Characters that wear gear
- `mounts`: `{ mount: { bone, pos, rot, scale, close, arm } }`, a missing one is the bone of the same name
- `hold(pose, gear, anim, t)` adjusts a built-in animation when something is held
- optional `slots`: only some of the slots

### Items (armor, weapon, shield)
Instead of `build` and `anims`:
- `type`: `helmet`, `chest`, `gloves`, `pants`, `boots`, `shield` or `weapon`
- `parts(kit, mount)`: `mount('name')` returns the group to add a part to. For armor it is a bone, for a weapon `weapon`, for a shield `shield` (facing +Z)
- weapon: the origin is the right hand grip, the handle runs along Y (radius about 0.045), the head points to +Y and the blade to +X. Two-handed: `hands: 2` and `grip2` (y of the second grip). Optional `kind` (section in the list) and `tip` (where shots start)
- optional `set` (gear set) and `stand: { x, y }` (spacing and height in the preview)

### Particles
`lib/fx.js`. Dust under feet is automatic for bones named `foot…` or `…Hoof…`. A model may have `fx`: `{ 'Animation': { length, swing, run } }`. `swing` is what leaves a trail (`'weapon'` or `[bone, from, to]`), `run(fx)` emits particles at `fx.t` with `hit(time)`, `during(from, to)`, `chance(per second)`, `bone`, `local`, `tip`, `emit`, `ring`, `slam`, `line`, `ball`.

### Hits
`lib/impact.js` presses the shape of a weapon or spell into any model and leaves a mark. Materials are recognized (`MATERIALS`, `HOWS`). An item can say how it hits: `hit: { move: 'swing' | 'thrust' | 'shot', spell: 'fire' | 'lightning' | 'rock' }`. From code: `viewer.impact.strike({ item | spell, point, normal, mesh, power })`. The impact fires the window event `impact`. The work is split over frames while the weapon flies, add nothing heavy to the moment of impact.

## 2D games
Smallest example: `demo/bugs.js`. Sound, music, UI, saved edits and the editors are the same as in 3D. A 2D game hides the views it does not use: `extend({ project: { hide: ['model', 'world', 'cutscenes'] } })`. With `empty: true` it also starts without the engine's own sounds and particle effects.

```js
const ships = createPool(), grid = createGrid(64);
const stage = createStage2d(element, {
  actions: { fire: ['Mouse0', 'Space', 'Pad7'] }, bloom: 0.5,
  update(dt, s) { /* fixed step of 1/60 s */ },
  draw(g, alpha, s) { g.layer('ships'); for (const e of ships) g.object(e, alpha); g.layer('light'); s.particles.draw(g); }
});
stage.track(ships);
stage.camera.follow(player, { smooth: 6, lead: 0.3 });
stage.start('hud');
```
- **Units**: game pixels, the view is 360 high like the UI and as wide as the window. y goes down, angle 0 points right, angles are in radians and grow clockwise. Options of the stage are described in `2d/stage.js`
- **Stage** has `gfx, camera, input, loop, ui, particles, sfx, uiSounds, music, data`. `show(screen)` opens a UI screen, the game runs only on the screens in `live` (`['hud']`), the others pause it. On the screens in `behind` it runs too, silently and without controls, for a scene behind a menu. On those in `over` it runs and is heard, but the controls belong to the UI, for a shop or a menu in the middle of the game. On those in `muffled` the music loses its treble until another screen opens. `tune(situation)` plays music, a screen with `music` does it by itself, `start` and `stop` belong in `show` and `hide` of the view. `loop.speed` is slow motion, `loop.freeze(0.05)` holds a strong hit
- **Drawing** (`2d/graphics.js`): `g.layer(id, { parallax, screen, z })` says where the following things go, layers lie in the order of their first use. Then `g.sprite(id, x, y, { rot, scale, frame, t, alpha, tint, flash, add, flip })`, `rect`, `line`, `disc`, `ring`, `glow`, `text`. `add: 1` is light. `g.object(e, alpha)` draws an object with `sprite` between its last two steps. Things outside the view are skipped by `g.object` and particles, elsewhere ask `camera.sees(x, y, r)`. Everything in one layer is one draw call, so thousands of things are fine. What is too large or too alive for a sprite, such as a sun, is painted by GLSL of the game: `makeShader({ id, code })`, then `g.shade(id, x, y, w, h, values)`
- **Objects** (`2d/pool.js`): `pool.add({ x, y, r, sprite, ... })`, `pool.remove(e)` is safe inside a loop. `place(e, x, y)` moves without a trail. A lone object like the player sets `px, py, prot` itself at the start of a step
- **Turning in space**: `makeSprite(tumbled('ship-roll', sprite, { axis: 'roll' }))` makes a flat sprite turn over its length (`roll`) or its nose (`pitch`), drawn with `frame: tumbleFrame(angle)`. `createRibbon({ life, colors })` is a thin trail behind a point, such as the tip of a wing
- **Collisions** (`2d/grid.js`): every step `grid.clear()` and `grid.add(e)`, then `near` (circle), `nearest`, `pairs`, `ray` (laser, fast shots). `collide(a, b, bounce)` pushes two circles apart. The grid remembers positions from `add`, so add again after large moves
- **Maps**: `createChunks` makes a world of any size in squares from a seed, `createTilemap` is a map of tiles with walls (`map.move(body, dt)`), `createBackdrop2d(layers, seed)` scattered things and clouds with parallax, draw it first
- **Globe**: `camera.globe = { r, rim, sky }` shows the world as a ball around the middle of the picture: `r` its radius in pixels of the view, `rim` the colour of its air or null, `sky` the colour behind it. null = flat. The middle keeps its size, `camera.wide` says how many times more of the world is seen
- **Biomes** (`2d/biomes.js`): `createBiomes({ seed, rows })` lays patches of another kind of space over an endless world, each biome a row of a table with how often it is met, how large it is and how far from the start it begins. With `choose(random, x, y)` the game decides itself what lies in a place, so it can put a biome together from parts, and with `places` where patches lie, such as on orbits. `biomes.at(x, y)` says what is there and how deep. `createScatter` fills a crowded place with things that never lie over each other. A table with `view: 'biomes'` is edited in a view of the game with that id instead of the Database, made with `createRowEditor`
- **Ground** (`2d/ground.js`): `createGround()` is a map painted pixel by pixel under a flight, in squares as the camera comes to them and only a few milliseconds in a step. The map goes round, `ringNoise(size, cells, seed)` is noise without a seam at its edges and `inked('#rrggbb')` a colour for it. `ground.ready(camera)` says whether everything in the picture is painted. `ground.draw(g, { scale, alpha, over })` draws it larger or over another ground, for coming down from one map to a more detailed one, `viewOf(camera, scale)` is the camera for its `update` and `ready` then
- **Controls** (`2d/input.js`): `input.move` (keys, left stick, finger on the left half), `input.aim` (right stick, finger on the right, null = aim at `input.pointer`), `input.down(action)`, `input.hit(action)`, `input.wheel`
- **Sound** (`sound/effects.js`): `sfx.play(id, { x, y, vol, rate })` by position, `sfx.loop(id, ...)` with `set` and `stop` for engines and lasers, `lp` is a low pass filter that `set` can move and `anywhere: true` begins at a random place. Loops are silent while the game is paused and end with `stage.stop()`

### Things put together from sprites
A sprite with `part` (its kind) is a part with a `joint`, and may have `sockets` for other parts and `marks` (muzzles and so on), format in `2d/modular.js`. Kinds and marks come from `extend({ parts: { kinds: { wing: 'Wing' }, marks: { muzzle: 'Muzzle' } } })`. In the Sprites view a part gets its kind, sockets and marks by clicking, so parts drawn by hand work like the default ones: `partsOf('wing')` lists them all. `compose(root, fitted)` draws the whole into one picture, `makeSprite(wholeSprite(id, name, root, fitted))` makes it a sprite for `g.sprite`. `enlarge(sprite, 1.5, { detail })` (`2d/enlarge.js`) is a larger version of a drawing whose pixels stay as small as they were, with its joint, sockets and marks in place; a root may enlarge what is fitted on it too, by `as(part)`.

### Buildings
Bases and outposts are built from blocks on a grid, format and functions in `2d/building.js`: `extend({ building: { cell: 16, kinds: { room: 'Room' }, link: 'link' } })`. A block is a sprite whose `part` is one of those kinds, with its size in squares (`cells`) and the sides that connect (`ports`), both can be set in the Sprites view. A plan is plain data, `composeBuilding(plan)` draws it, neighbours are joined by the sprite `link`. `plan.color` changes the main colour of all blocks, so the same blocks serve every faction (`building.looks` gives exact colours for one). `layBuilding(plan)` gives the pieces one by one for a building that can be damaged.

### Sprites
`extend({ sprites: [...] })`. One of:
- `{ id, name, colors: { a: '#rrggbb' }, rows: ['.aa.', ...] }` or `frames: [rows, rows]` with `fps`; characters without a colour are empty
- `{ id, name, w, h, frames: 4, draw(ctx, w, h, frame) {} }` drawn by code on a 2D canvas
- `{ id, name, src, w, h, first, frames }` a sheet of equally large pictures

Common: `folder` in the editor's list, `turns: 32` prepares turned pictures, so that pixels and the outline stay whole at any angle (without it the picture is turned by the graphics card), `outline: true` or a colour, `once: true` stops on the last frame, `points: { muzzle: [x, y] }` places measured from the middle (`pointOf(id, 'muzzle', x, y, rot)`), `soft: true` keeps half transparent pixels. Sprites work as images in the UI too: `icon: 'model:<sprite id>'`. `main` = its main colour, the one the Sprites view offers to change; the rest of the drawing follows it (`2d/recolor.js`). Without it, it is the strong colour used most.

**Whole screen.** The command `do:fullscreen` of a button switches it, `fullscreen` (`lib/fullscreen.js`) says whether it is `on` and `able`. Esc stays with the game: a short press does what it does in a window, holding it leaves the whole screen. Browsers that do not allow that leave it at once, the game gets its Esc anyway and the next click on a button returns to the whole screen.

**No hitches.** What takes longer than a few milliseconds must not happen in the middle of a flight. `stage.chores` (`lib/chores.js`) does work in small pieces in the time that is left after a picture: `stage.chores.add(function* () { part(); yield; another(); }, { key, soon })`, each piece ends at a `yield`; `finish(key)` does the rest at once when it cannot wait any longer. `stage.warm(ids)` draws sprites ahead this way, `gfx.has(id)` says whether they are ready, `gfx.prepare(ids)` draws them at once. A sprite whose `draw` takes long can have `*ahead(frame)`, which computes the frame in pieces. All sprites lie in one texture, which grows on the graphics card, and when it is full, those not seen for the longest time make room. Sounds are computed in a worker (`sound/workshop.js`); one that is not ready yet is played a little late, so name them ahead by `sfx.prepare(ids)`. Rows of tables are kept until a table changes, do not write into them.

### Tables of data
`extend({ tables: [...] })` adds the Database view: materials, enemies, anything with a name and values. Format in `lib/tables.js`. The view only defines, it shows no pictures. A game reads `rowsOf('materials')`, `rowOf('materials', 'iron')`, listens with `onTable(fn)` and loads the edits with `openTables()`. 

A table with `folder` holds generated sprites (asteroids, planets): it is a folder in the Sprites view, where every row shows its fields and several shapes. `look(row, seed)` returns a sprite definition. A row is also a sprite with the id `<table>-<row>`.

### Particle effects
`extend({ effects: [{ id, name, parts: [...] }] })`, values of a part are described at `PART` in `2d/particles.js`, where the default effects are too (`explosion`, `sparks`, `smoke`, `trail`, `shockwave`, `debris`). `particles.play(id, x, y, { angle, vx, vy, scale, tint })` once, `particles.stream(id, x, y, dt, ...)` every step while it lasts, `particles.say(text, x, y, { color })` flying numbers, drawn by `particles.drawText(g)`.

**With sound**: an effect may have `sound` (id) and `vol`, an animated sprite too, both are chosen in the Sprites view. In a stage use `stage.fx` instead of `particles`: `fx.play(id, x, y, ...)` plays both once, `fx.stream(id, x, y, dt, { level })` every step while it lasts and the sound loops along, `fx.animate(spriteId, x, y)` and `fx.start(spriteId, x, y)` play the sound of an animation (`2d/fx.js`). `fx.hold(key, soundId, { x, y, vol, rate, lp })` every step keeps one more sound going, several of them are tracks mixed by the game; `quiet: true` in `fx.stream` leaves its own sound out. A mark of a part may name its `effect`, `compose` and `wholeSprite` pass it on.

The Sprites view edits both (it shows up as soon as the project has a sprite). An edited sprite becomes a drawing by hand and wins over the default.

## Realistic 3D in first person
Smallest example: `demo/room.js`. Nothing here touches the pixel art look of the other views, both can live in one project. Loop, controls, screens and sounds are the same as in `createStage2d`.

```js
const stage = createStage3d(element, {
  live: ['hud'], away: 'pause', light: [0, 1.5, 0], person: { z: 1 },
  async build(s) { s.scene.add(...); s.person.solid(wall); s.hold(model.root, { sight: [0, 0.06, 0.03] }); },
  update(dt, s) { /* fixed step of 1/60 s */ }, frame(dt, s) { /* once per picture, parts that follow the hand */ }
});
stage.start();   // opens the screen `away`, a click on it locks the mouse and goes on to the live one
```
- **Units**: metres, seconds, radians. Forward is -Z, up is +Y, also for models and things in the hand
- **Stage** (`3d/stage.js`) has `scene, person, camera, picture, input, loop, ui, sfx, music, data`. Outside the `live` screens the game stands and the mouse is free. `stage.enter()` from a click locks the mouse, Esc opens `away`. Where a page may not lock it, looking is dragging. `stage.play(id, { at: [x, y, z] })` is a sound at a place, `loop.speed` slow motion
- **Player** (`3d/person.js`): walks, bumps into what was given to `person.solid`, breathes, sways, aims by the action `aim`, hurries by `run` (Shift), leans by `leanLeft` and `leanRight` (Q and E: one press leans, the same key again or hurrying straightens). `person.leaning` = the wanted side, `person.lean` = how far it is now, -1 to 1; the head, the view and the thing in the hand go together, a wall stops it. `person.onStep` = a foot on the ground, `person.sightLine()` = where the thing in the hand points
  - Steps swing the thing in the hand and hurrying lowers it in front of the body: `walk` and `run` of `person.hold(object, pose)`. `person.carry` = how low it is, `person.ready = true` brings it up even in a hurry; shoot only when `carry` is near 0. `person.working = true` raises it in front of the eyes (`work`) while hands load it
  - **A long weapon**: `butt` = the middle of the end of its stock and `blade` = how far the body stands sideways behind it (rad) in the pose of `hold`. A person seen from the outside then has the stock in the shoulder, at the hip and aimed, whatever `hip` and `relief` say, and the figure turns its left shoulder ahead (`person.blade`, `3d/moves/body.js`), so the left hand reaches the front with a bent arm. For the player nothing changes. A hand never lets go: when it is further than the arm is long, the shoulder is pulled after it, so move such a grip closer
  - **A scope**: `scope: { zooms: [3.5, 7] }` in the pose of `hold`, with `sight` in the middle of its rear lens and `relief` = how far behind it the eye is. While aiming the picture gets dark as the scope comes to the eye (`person.scoped` up to 0.5), then it opens and the whole screen is what the scope shows: the world is drawn once by a narrow camera that turns with the weapon, what is in the hand is not drawn at all, and the last pass adds the tube, the cross and the dark edge (`picture.scope`). So it costs less than the usual view. `person.magnify(1)` or `(-1)` changes `zooms`, `person.power` is the one that is on, the mouse slows down by it. `scopes: false` of `createPerson` leaves it out, somebody seen from the outside never has it
  - Work on a table: `person.focus = { eye, yaw, pitch, fov, look }` bends the player over it and gives the mouse to the game, `person.lay = { at, turn, k }` puts the held thing down at a place in the world. `stage.reach(object)` adds a thing that hands touch there, `gun.instead = { part: node }` lets hands hold another copy of a part by the same grips, `gun.extra = { name: number }` adds numbers that fingers follow
  - `person.crouching` (C, one press down, the next one up) and `person.jump()` (Space, from a crouch it only stands up). `person.crouch` = how far down it is, `person.height` = the eyes over the feet now, `person.airborne`, `person.onJump`, `person.onLand(speed of the fall)`. Hurrying stands up. `person.duck()` is what the key does: in a hurry, where the eyes look, it is a slide (`person.sliding`, `person.slide` 0 to 1 for animations, `person.onSlide(speed)`, `person.onSlideEnd`; numbers in `slip` of `createPerson`, `slide` of the pose of `hold` turns the thing in the hand). It keeps its direction, ends by itself, by the key or by a jump that takes its speed along; then whoever still hurries runs on. What was given to `person.solid` can be jumped on, walked under in a crouch and does not let the player stand up below it
  - **Over things in the way**: `person.jump()` towards something of `person.solid` that is 0.42 to 1.4 m high goes over it, also from a crouch, out of a slide and when somebody in the air only just touches it. `findVault` in `3d/vault.js` plans the whole way at once from the boxes: `swing` (narrow, on the run, legs aside), `step` (a foot goes on it) or `climb` (up to 1.25 m, it is too deep to get over), and finds out whether there is room for a body above and behind it. Whoever walks backwards goes over it backwards (up to 1.15 m high and 0.95 m deep): `sit`, the hips go onto it and the legs are drawn over after them, or a `step` when it is low, or a `climb` that begins with a seat. The eyes and the weapon stay on what is in front, so one can go on aiming and shooting, `plan.back` says so. Speed is kept, C during it is a slide or a crouch right behind. `person.vault` = `{ plan, t, u, left }` or null, `person.vaulting` 0 to 1 for the thing in the hand (`vault` of the pose of `hold`), `person.onVault(plan)`, `person.onVaultEnd(plan)`, `person.overThere(dx, dz, after, back)` = the plan for whoever wants to know before, `handOn(person.vault)` = where the left hand leans. `vaults: false` turns it off. Somebody led from elsewhere (`person.led`) only says `vaulting`
  - **What is under the feet**: `person.solid(o, 'wood')` keeps the name of the material as `surface` of the box. `person.on` = the box somebody stands on, null on the ground, and `plan.thing` of `onVault` the one they go over, so the game can choose the sound of a step or of a palm
  - **Strikes from near** (`3d/strikes.js`, runs in Node): `person.strike(KICKS.front)`, also `low`, `high`, `spin`, `side`, `knee`, `axe`, `sweep` and `drop`, gives false when it cannot be done now (in a slide, over a thing, thrown, before the last one is `free`). `SHOVES.palm`, `elbow` and `bar` push away with the arms, `whip` and `jab` strike with the pistol in the right hand: the body is in `3d/moves/shove.js`, the hands belong to the game. `{ ...SHOVES.palm, vary: [turn, lean, step] }`, each from -1 to 1, makes the body do it a little differently every time. `person.striking` = `{ kind, t, n, landed }` or null, `person.onStrike(kind)`, `person.onStrikeLand(kind)` in the moment it hits: ask `whomStrikes(person, reach, others, sees)` who is there. `person.shove(vx, vz, stun)` throws somebody and for `stun` seconds they cannot help it, `person.thrown`, `person.onSlam(speed)` into a wall. It needs no strike. A game adds kinds of its own, `hands: true` for those by the hands. How much they harm is up to the game
  - The player casts no shadow on the world. Hands and what they hold shade only each other, and the world while `person.focus` is on
- **In the hand**: `stage.hold(object, pose)`, the pose says where it is at the hip and where its rear sight is. It has a camera with an angle of its own, never cuts into a wall and pulls back in front of one; while aiming both angles meet, so what is seen over the sights is what will be hit. After adding a part to it call `hold` again. `stage.release(object)` gives it back to the world
- **Picture** (`3d/picture.js`): physical materials, soft shadows, shaded corners, glow, film tones, values in `look`. A light with `castShadow` gets a shadow map by the quality, `light.userData.detail` = its share of the largest one (1 for the main light, 0.5 without it). A shadow map covers the whole cone of a lamp, so keep its angle under 1.25
  - **Speed.** What stands still costs nothing in shadow maps: `3d/shadows.js` draws it once and then repeats only the part of a map where something moves. It finds out by itself what moves. `castShadow = false` on what throws no visible shadow, `object.userData.inner = true` on what is inside of something else that casts
  - `3d/depth.js` draws the largest still things first only into depth, so light is computed for visible pixels only. `3d/lights.js` leaves out lamps that do not reach a pixel. `picture.plain = true` turns the drawing into depth off, to compare both pictures while testing
  - Join still things of one material into one mesh, change textures and uniforms instead of making materials: a new material means a new shader and a stop of the picture. Nothing in `frame` should make objects, use vectors kept from before
  - `quicken(mesh)` (`3d/triangles.js`) for a large still mesh that is asked by a raycaster, `packBoxes` and `crosses` (`3d/boxes.js`) for many boxes asked in every frame. It gets ready in the background
  - **No hitch when something is seen for the first time.** `3d/ready.js` makes programs in the background and sends large pictures to the graphics card a few rows at a time, 3 to 8 ms for one picture of the page, one budget for all stages. `start()`, `visit()` and `createFirearm()` use it by themselves. What comes into a scene that is being drawn goes in by `await stage.bring(object)`, or `await stage.settle()` before it is visible. Never `renderer.initTexture()` in a loop: a 2048 picture takes 5 ms. A new material for shadows or for the finished picture belongs to `pairs()` or `compile()` of its file, otherwise the first picture waits for it
  - `later(function* () { ... yield; ... }())` for work nobody waits for, such as a picture drawn in code: pieces of 2 ms, one job after another
- **Light of the surroundings** (`3d/surroundings.js`) is taken from the scene itself at `light`, so metal reflects the real room. After a large change `stage.relight()`. Lamps need a bright shape too (`emissiveIntensity` about 18), otherwise there is nothing to reflect
- **More places** (`3d/places.js`): `const yard = await createPlace({ light, look, build(s) { s.scene.add(...); s.person.solid(...); } })` makes a place aside, `await stage.visit(yard)` puts it in instead of the one that is there. The player, weapons and figures stay, so it is quick, and a place that was left is kept. Bullets and cases are told by `gun.forget(old meshes)`, then `target` and `solid` again. `stage.arriving` = it is being prepared and the picture stands still, `stage.still = true` stops drawing the world when something covers it
- **Quality** (`3d/quality.js`): `high`, `medium`, `low` or `auto`, which starts high and goes down until it is smooth. `stage.setQuality(id)` is remembered in the browser
  - `graphics` is what the player chose, one for all stages of the page: `graphics.choose(id)`, `graphics.set('shadows', 'low', stage.picture.quality)` sets one of `DETAILS` apart from the others and makes the quality `custom`, `graphics.details(stage.picture.quality)` = the level of each, `graphics.limit(60)` the most frames per second, 0 = no limit. A page never draws faster than the screen shows, a limit can only slow it down
  - A new value in `QUALITY` belongs to one of `DETAILS`, otherwise a mixture always has it from the middle level
- **Shooting** (`3d/firearm.js`): `const gun = await createFirearm(stage, { model, round, mechanics, shooting })` puts a weapon into the hand that really shoots. In `frame`: `gun.trigger(stage.input.down('fire')); gun.update(dt)`. The state of the weapon says when, so a click without a reset of the trigger does nothing. `gun.target(mesh, 'paper', { through, onHit })` is what bullets hit, `gun.solid(mesh, 'wood')` what cases fall on, `gun.marksOn(mesh)` the holes in it to count. Recoil, flash and flight of cases are data in `shooting`, described at the top of the file. It is made of parts that work alone too:
  - More weapons: make the others with `createFirearm(stage, {...}, { held: false })`, `gun.take()` puts one into the hand instead of what is there. Call `update` of all of them, so that bullets, cases and smoke of a waiting one go on. `gun.held` says which it is
  - `shooting.spread` = how far bullets go aside whatever one does, `shooting.loose` = how much more at the hip, both in radians. While aiming nothing of the second one is left
  - `senses.js` what the player feels: `stage.senses.feel({ shake, punch, daze, strain })` shakes the finished picture, blurs and darkens its edges and makes the ears ring. Aim is not touched. A weapon does it by itself from `shooting.felt`, explosions and hits may call it too. With `ring: 0` beside `strain` a low heavy blast only dulls the hearing. Give `sfx.ears(stage.senses.ears, stage.senses.ringing)` to the sampler every frame, every rise of it feeds the voices of `sound/ringing.js`, so shots join into one uneven ringing. `stage.senses.setLevel('off' | 'mild' | 'full')` is for a setting of the game
  - `recoil.js` springs of the wrist, arms and head kicked by events, given to `person.kick`. Hands follow the weapon and can read `turn` and `push`
  - `ballistics.js` bullets with speed, drop and drag, `aimed()` sets the sights right for a distance
  - `bodies.js` small cylinders that bounce, roll and stay lying, solids are boxes along the axes
  - `gunfire.js` flash with its light, gas, sparks, smoke of a warm barrel, dust and crumbs of what was hit. `particles.js` draws them all at once, `marks.js` holes and pits. Surfaces they know: concrete, clay, sand, wood, metal, rubber, plastic, foam, cloth, paper
  - `blood.js` blood of figures: `const blood = createBlood(stage.scene); blood.surround({ things, walls }); blood.follow(figure)`, then `blood.update(dt)` every frame after the figures. Everything comes from `figure.onHit`: a mist and drops where the bullet went in, more where it left, spatter that runs down a wall up to 3 m behind, drops under a wounded one, a pool under one who lies. `power` says how much, under 0.6 the bullet stays inside. `things` are meshes it lands on, so give it what is really seen, `walls` the boxes around them. `stains.js` draws it on the clothes inside of the materials of the body, `figure.rise()` cleans them, `blood.clear()` the rest
  - Things in the hand are seen by a camera with another angle: `person.seen(point)` says where in the world a point of theirs appears to be. Start there whatever leaves the weapon
- **Hands** (`3d/arms.js`, `3d/grips.js`): `createFirearm(stage, { ..., hands: { model, grips, right, left } })` puts two arms on the weapon. The model is one right arm with a skeleton, the left one is its mirror, both reach by the shoulder and elbow
  - A **grip** is data: the part it holds, the place of the wrist and the angles of all finger joints in the coordinates of that part, so the hand goes wherever the part goes. A finger may follow a number of the weapon, such as the index with the trigger. Format at the top of `grips.js`
  - `gun.hands.hold('left', 'magazine', { time: 0.3 })` moves a hand over smoothly, also from the middle of another way. `free: true` when the part it leaves flies away. `gun.hands.finger = true` puts the index on the trigger. Every joint glides (`glide` in `3d/spring.js`), so a change of a grip, of a state or a move that is broken off never shows as a jump: just call `hold` or change a number. `gun.ease('name', to, time)` moves a number of the game that fingers follow. Fingers set out one after another and are never quite still (`hands.life`, 0 = still), the elbow follows a moment later (`arms.left.elbowTime`) and the wrist bends up to `arms.left.wrist` degrees. `gun.carried` = a magazine in the hand before it is in the weapon
  - **Standing still** (`3d/idle.js`): `const idle = createIdle(moves, { person, hands: gun.hands, onGrip })`, in `frame`: `idle.update(dt, quiet, busy)`. At random times the hands do one of the moves, such as a weapon that slips and is taken firmer, and `busy` breaks it off at once. A move is data, format at the top of the file. It stands on `person.shift()` and `hands.shift(side)`, small smooth moves on top of any pose and grip, so it works with every grip and `hold` does not mind it
  - **Gloves** (`3d/skins.js`): `hands.skins = [{ id, name }, { id, name, model }]` lets the player change them, `gun.skin.pick(id)` or `gun.skin.next()`, also in the Objects view. The choice stays in the browser. The model of a skin has the same skeleton and only the meshes that differ, named as those they come instead of, so grips and moves stay the same
  - **What gloves are made of** (`3d/fabric.js`): a mesh `glove` has in the alpha of its colours how soft every place is: 0.5 smooth rubber, 0.62 polished leather, 0.75 plain, 1 cloth with fuzz that catches light from aside. A picture without alpha is all cloth. A mesh `skin` is the bare hand under it, light goes a little into it. Its picture is a light grey, `arms.paint('skin', '#9b6e59')` gives it a tone
  - `3d/touch.js` lays fingers on a surface: `closeFingers` bends one until it touches, `fitHand` moves the whole hand a little so that nothing goes in (`cover: 0.4` = the palm and fingers lie on it with 40 % of their pads, not by one point), `depthOf` measures how deep it is. They take a second or more, they are for the editor, not for every frame
  - Without a weapon: `createArms`, `createHands(arms, grips, name => part)` and `stage.wear(arms.root)`, its space are the eyes. `arms.paint('sleeve', '#443322')` colours the meshes of one name on both arms, also after `arms.wear`, camouflage with a third argument, the picture of its spots (`3d/dye.js`). `arms.dress('sleeve', url, color, spots)` puts on another piece beside the gloves, only the mesh of that name from a model on the same bones, and it stays when gloves change. `{ model, map }` instead of the url = with another picture of colours, `null` = the first one
  - `hands` of an object in `extend({ weapons })` shows the grips in the Objects view and lets them be changed and saved to the database as `grips`. A game reads them with `openGrips(id, grips, list => list.forEach(hands.add))`
- **Sights** (`3d/optics.js`): `fitOptic(model.root, { glass, panes, mark })` turns meshes of a holographic or red dot sight into glass and puts a shining mark into one of them. The mark is drawn from dots, rings and lines in milliradians and hangs far in front, so it stays on what the sight points to wherever the eye is, and it is cut off by the edge of the pane
  - `gun.attach('sight', option, await option.build())` puts it on a weapon and changes how the weapon is aimed, `gun.attach('sight', null)` takes it off. The same options in `attachments` of an object in `extend({ weapons })` can be chosen in the Objects view, `eye` adds a button that looks through the sight. Format in `3d/weapons.js`
- **Things on the muzzle** (`3d/muzzle-device.js`): suppressors, compensators and muzzle brakes are one system. An option of `attach` with `device` (what it weighs and what it does with gas), `muzzle` (node where the bullet comes out) and, if the shot sounds different, `sound` (id for the event `fire`, a weapon can have its own for it in `sounds`) or `also` (one more sound with it) changes the shot from physics: `gun.attach('muzzle', option, await option.build())`, `on: false` hangs it there without any effect until it is screwed on
  - `createMuzzleDevice` works out the numbers from masses and speeds. `quiet` makes a suppressor: hardly any flash, a louder first shot after a pause. `up` makes a compensator: gas and fire go up and hold the muzzle down. `keeps` makes a brake: less push back, with `quiet` under 0 for more noise. `spread` and `steady` make bullets and hands more exact. `felt` (`rise`, `shove`, `pace`) and `jet` make the recoil and the fire of one stronger than the physics says, because true differences are too small to notice in a game. All of them make the weapon slower to turn and get hot. It needs `shooting.body` of the weapon
  - `stage.air` = degrees outside. A bullet quicker than sound in that air cracks and stays loud behind a suppressor. The event `fire` then says `sound`, `first`, `crack`, `quiet` and `heard`, metres at which others notice it
- **Figures** (`3d/puppet.js`): `createPuppets(scene, await loadModel(url), { solids: person.walls, onStep, onLand, onThud })` draws a crowd of figures made of 15 stiff parts at once. `add({ x, z, yaw, scale, color })` gives one: `move(vx, vz, dt)` and the legs follow the speed, `strike()` swings an arm and `onLand` says when it lands, `hit(part, way, power, at)` makes it give way exactly where it was struck, `fall({ part, way, power, at, off })` lets it drop limp, `off` with the head flying away. `gun.target(mesh, 'plastic', { marks: 12, onHit })` for all of `one.targets`, `userData.part` says what was hit and holes stay on it. Names of the nodes and how the model stands are at the top of the file. What the figures want and where they go is up to the game
  - `flinch.js` are blows into one who stands, over whatever animation goes on: the same points and sticks as in the fall, pulled back by muscles. A leg gives way at the knee, a hard blow takes a step after the body, more blows add up. Nothing is computed while nobody is hit. `one.steady = true` = no steps aside
  - `ragdoll.js` is the fall itself, points and sticks without pictures. Many short steps keep bones stiff, every joint has a tension of its own (`stiff`, table `TENSION` in `puppet.js`: how it brakes, what it withstands, when its muscles let go), the points weigh as in a dead body (`DEAD`), and joints stay within what a human can do (`CONES`, `HINGES` and `LIMITS` in `puppet.js`), and parts are drawn with bones that never stretch. Muscles let go within half a second joint by joint, after a shot into the head at once and in a limb that was hit too, so every fall is different. Limits of joints never lift the body. `flow.js` is the way around walls for all who go to one place: `flow.aim(x, z)`, then `flow.way(x, z)` for each. All of them run in Node
- **Models**: `loadModel(url)` reads `.gltf.json` (glTF with geometry in base64 and PNG beside it, works in a published page for everyone) and `.glb` (there only for the owner). Returns `{ root, part(name), parts, clips }`. In the page for players `tools/site.mjs` makes their geometry two to three times smaller to download (`3d/slim.js`), files in the repository stay as they are. `tools/pack.mjs` also deflates it, because the limit of an artifact counts files as they lie there. A worker reads the numbers (`3d/read.js`), so the page does not stand still, and pictures are shared by everybody whose model has them (`3d/pictures.js`)
- **A menu before everything else**: let `build` make only what the first screen shows, add the rest while the stage already runs and call `await stage.settle()` after it, so that nothing hitches when it is first seen. `spareLamps(scene, n)` in `build` keeps lights ready for people with weapons who come later: a new light would mean new programs for all materials. All weapons of one person share one light (`flashOf` in `3d/gunfire.js`)
- **Somebody else with the hands of the player** (`3d/figure.js`): `const actor = createDouble(stage)` is a stage of his own in the same scene, `createFirearm(actor, weapon)` gives him the same weapon, arms and moves as the player has, `const figure = await createFigure(actor, { model, parts, tint, spots })` the body around them. In `frame`: `actor.person.update(dt, move, aim, run); figure.pose(dt, gun.hands.arms); gun.update(dt); figure.draw(dt)`. So a reload, a slide or a skin made for first person is seen on him at once. The body hangs under the eyes of his person: it walks, crouches, leans, jumps, slides on the knees, `figure.hit(part, way, power, { at, normal })` strikes it and the weapon in its hands goes with it, `figure.fall({ part, way, power, at, normal })` lets it drop, `figure.rise()` stands it up, and `figure.onHit` hears of every blow (blood, sounds). `blunt: true` beside `at` = no bullet, so no blood. `actor.input.press('fire', true)` are his keys, `figure.paint(name, color)` colours a mesh, `figure.targets` are for bullets. When a friend from multiplayer moves him, `person.led` takes his place, speed and posture every frame and `gun.skin.only(id)` his gloves
  - The model is a skinned body on a skeleton with the usual names of HumanIK and Mixamo (`Hips`, `Spine`, `RightArm`, `LeftUpLeg` and so on, the whole tree is at the top of the file), its front to -Z, in any pose. Each piece of clothes may be a mesh of its own. Hands with their gloves are those of first person, their mesh `sleeve` is hidden and the sleeves of the body take its place. The spine bends over all of its bones, shoulders go after the hands, the forearm turns with the hand and toes stay on the ground when the heel goes up
  - **Moves of the body** (`3d/moves/`): every move has a file of its own, `stand`, `walk`, `run`, `rush` (the weight of the body when it starts, stops and turns), `crouch`, `lean`, `jump`, `slide`, `stagger` (thrown by a kick), `kick`, `vault`, and a line in `index.js`, whose order is the order of the layers. `body.js` does what they share. It calls them one after another, each changes the posture (`pose.js`) left by those before it and is mixed in by its weight, so everything passes over smoothly and a lean works in any of them. Only then it finds the bones: the pelvis hangs under the eyes, a foot rolls over the heel and the ball, knees are worked out from the hip and the ankle and never go under the ground (`up` of a foot in the pose = its knee goes up instead of forward). `vault` is the last one: it takes the whole body and passes over from any move and into any other, because it begins with the difference from the posture before and lets it fade
    - `export const hop = () => ({ weight: b => b.air, pose(p, b) { p.pelvis.pitch -= 0.2; p.R.y += 0.1; p.R.down = 0; }, clear() {} })`. It is made once for every figure, so springs and times can be variables inside. A layer that only adds has the weight 1. What `b` knows is at the top of `body.js`, what `p` holds at the top of `pose.js`, steps and curves of joints (`cycle`, `loop`, `stepLength`) in `gait.js`
    - `jump.js` starts at once with the key, as the person does, so somebody seen from the outside dips and pushes in the first 0.2 s of the flight and is lower than the person meanwhile. Out of a run one leg pushes and the other lands first. Landings are deeper after longer falls
    - `kick.js` puts every kick together from parts: a way of the leg out of `LEG`, of the trunk out of `TRUNK`, of the foot out of `FOOT` and their times. A new kick = another choice of them, see `parts()`. `vary` of the strike, three numbers from -1 to 1, changes how far, how fast and which leg, never the moment of the hit, so no two are the same. `b.strike` says which one and how far it is. The next kick may begin before the last one ends, what is left of that one fades. The eyes of the player do not go around in a spin, so the own trunk is not drawn meanwhile (`around` of the kind), only the legs
    - `floor.js` is a fall and getting up again of somebody who stays alive, `falls.js` says where the eyes are meanwhile. `person.knock(vx, vz, vary)` takes somebody off the feet, on the back or on the chest by the way they are thrown, `person.tumble` and `person.fallen` say so, `person.onFall(name)`, `person.stand()` puts them on the feet at once. A strike with `falls`, as `KICKS.drop` has, throws down also the one who does it, best out of a jump: the fall waits for the ground, `until` = it may hit up to then, and `person.onStrikeLand` has to return true when it did. A puppet without a person has `one.knock(vx, vz, vary)` and `one.down`. A new fall = a row in `FALLS` and one in `MOVES`
    - Turns of the pelvis, chest and head are each given in space, not against each other: the back between them bends by itself and the head looks where the person looks
    - A foot with `down` 1 stays where it stands in the world. When its place goes further than `slack`, such as after a turn or a stop, it steps there by itself, one foot at a time
    - `p.eyes` and `p.hands` move the head, and the arms with the weapon, only on somebody seen from the outside. The player's own body (seen by looking down, shadow, targets) stays under the camera and first person never changes
  - **Colours** (`3d/dye.js`): clothes and skin are baked light and grey (0.6 linear), `figure.paint('shirt', '#334')` gives one mesh exactly that colour, `figure.paint('trousers', ['#a98', '#564', '#432', '#111'])` camouflage. For it `createFigure` needs `spots: { trousers: url }`, a picture whose red, green and blue say where the second, third and fourth colour are. `dye(material, color, spots)` does the same for any material
  - **Other pieces** (`figure.wear('mask', url, color, spots)`): one mesh of the body is changed for the one of the same name in another file, whose bones have the names and places of those in the body, only fewer. Colours, blood and shadows go on. `color` `null` = a piece with its own colours. `{ model, map }` instead of the url = the same piece with another picture of colours, so that skins share a model (`loadPicture` for a picture alone). `spots` = the picture of the places of four colours on this piece, when it has them elsewhere than the first one
  - **Pieces at once** (`3d/pieces.js`): `figure.wear` and `arms.dress` take shapes and pictures that everybody shares, from models kept as `.gltf.json`, and pictures that nobody has worn for a while leave the memory. So that a change is seen in the next picture, a game calls `loadDrafts(url, { size, cells })`, one sheet with a small copy of every picture: a new piece is worn from it and gets its sharp pictures a moment later. `warmPiece(piece)` downloads a piece ahead without unpacking its pictures, so all of them may be warm, `preparePiece(piece)` unpacks them for the one that is about to be chosen, `loadSpots(url)` is the same for a camouflage. `createFigure(actor, { picture })` puts the pictures on the graphics card one by one. The material of the figure never changes, only its pictures, so no program is compiled again
  - **A whole model that is changed often**, such as a weapon in a menu: `const look = await openLook(url); await look.show(stage.picture.ready)` has it seen at once from its small copies and makes it sharp one picture after another, `look.close()` gives the pictures back. `warmModel(url)` and `prepareModel(url)` are the two steps ahead, also for gloves and other things that come by `loadModel`
  - **Paint on a weapon** (`3d/coat.js`): `coat: { bare: /spring|barrel/, scale: 1 }` in the data of a weapon gives `gun.coat`, and `await gun.coat.put({ map: url, tile: 0.2 }, stage.picture.ready)` lays one repeating picture over the weapon and everything attached to it, sights and suppressors too, `null` = as it was made. It is laid on from the side, from above and from the front, so one picture does for all models, and scratches, engraving and worn edges stay seen through it. Another paint changes a picture and a few numbers, never a material, so it may come during a fight. The alpha of the picture marks special places: metal such as gold, or `glow`. All settings are at the top of the file. Outside of a hand it is `createCoat(root)`, `coat.add(object, { on, at })` for what is fixed to it and `warmFinish(finish)` and `prepareFinish(finish)` ahead. `finishes: [{ id, name, map, ... }]` of an object in Objects lists them under Skin
  - **Eyes** (`3d/eyes.js`) live by themselves when the head has bones for eyeballs, lids and brows (names at the top of the file): they blink, look around, raise the brows, nearly shut the left eye over the sights, look at the hands that reload and at a weapon that is turned over, shut at a hit and stay half open after death. `figure.eyes.look(point, sure)` is what he pays attention to, `flinch(power)` for a shot, `do('brows')` one move by itself
  - The player can have the same body, `createFigure(stage, { own: true, model, parts })`. Who looks down sees the chest, the legs and the shoes, in the clothes given by `figure.wear`, with every move. The head and the arms are left out of what is seen (`withoutArms`), the arms are those of first person, but the shadow has all of it, with the real hands and weapon. Arms of first person come from behind the eyes, so in the shadow the body has its own, from its shoulders to those hands (`reach`), and the first person sleeves cast only on the hands. Also bullets of others hit it. Nothing is drawn when none of it is in the view. Nobody sees into it: `closeRims` in `3d/lid.js` closes the neck, the shoulders and the waist with the cloth of the piece, also of every new one, and the end of the first person sleeves in `arms.js`, only hems and cuffs stay open. The edge of the shoulders is held by the chest, not by the arms. In `moves/body.js` its neck stays behind the eyes also when the body goes around in a spin (`BEHIND`, `UNDER`), and it bows less than somebody seen from the outside and stands a little ahead, otherwise the chest would cover the shoes
  - `createSampler({ from: () => ({ vol, pan }) })` plays all his sounds from where he is
- **Objects view** (`3d/weapons-view.js`): `extend({ weapons: [...] })` adds it. Every weapon, magazine, round or other thing is there on its own: turn it around, spread it apart, cut it open, pick a part, and with `mechanics` play how it works. What moves by itself (`live`) may have `shoot(from, way)`, then a click into the picture shoots it. `folder` sorts them into folders, such as Weapons and Magazines. Format in `3d/weapons.js`
- **Surfaces and shapes in code**: `makeSurface({ metres, paint(p, x, y) })` computes colour, bumps, roughness and metal of a repeating surface, `rough` and `tiled` are its noises. `box(w, h, d, edge)` has rounded edges and `turned(profile)` is a part from a lathe, both with uv in metres. Sharp edges look artificial, round them a little
  - **From photographs**: `photoSurface({ metres, sheet, mean, tone, close })` takes the address of one picture that has colours, a normal map of OpenGL and at half the size the roughness one under another. `tone` is the average colour it should have, so one photograph does for more surfaces. The picture is shared and `gradually()` waits for it
  - **Seen from near** (`3d/close.js`): `makeSurface({ close: 1 })` has fine grain that fades out a few metres away, and faint large stains. `0.4` is less of it, without `close` there is none, `along: [0.12, 1]` stretches it into fibres of wood along u. What is polished has none by itself. A clone of a material loses it, `closeUp(clone, metres, power, along)` gives it back
  - **Air** (`3d/air.js`): `look: { air: { beams: 0.6, lamps: 0.5, thick: 0.004, low: 0.1, reach: 34, tint: '#ffe9cf' } }` shows beams of the directional light with a shadow and a haze around lamps. `thick` 0.002 to 0.006 is enough, more hides people. `light.userData.air = 0` leaves a light out
  - **Dust** (`3d/motes.js`): `const motes = createMotes(scene, { sun, lamps, count, box, drift })` and `motes.update(dt)`. A few hundred bits that go with the eyes and shine where the light reaches
  - `look.sharpen` (0 to 1, 0 unless said, 0.5 is enough) gives back the detail that smoothing takes, without rims
  - Surfaces take seconds. `await gradually(() => createMaterials())` computes those made inside a few rows at a time, so the page goes on. `const rest = pace(); ... await rest()` does the same for any long work in steps

## Logo of the studio
"RATOS PRESENTS" forged in 3D (`studio/`), 6.9 s long, for any game that wants it before its menu. It covers the game while that is loading, then waits for a key where the browser allows no sound without one, plays, and another key or click skips it. Any moment of the picture is drawn from its time alone and all of it is thrown away at the end.

```js
extend({ soundFolders: { 'Studio': studioSounds } });
const logo = createStudioLogo(element, { sfx: stage.uiSounds, loading: 'Loading…', press: 'Press any key', font: "600 18px 'Barlow Condensed'" });
await logo.play(loaded);   // loaded = a promise of the game behind. Do not let the game draw meanwhile
logo.leave();              // fades away over whatever is there now. Before the end it only breaks the logo off
```

## Downloads
Sprites and Sounds have a Download button under the list, single things and folders also have it in their menus. Always the current state with saved edits.
- Sprites: PNG enlarged 16 times (frames side by side), a folder or everything as one large picture or a ZIP
- Sounds: MP3, a folder or everything in a ZIP or as a video with names (where the browser has WebCodecs); music as one round of the loop
- A game sets the look by `project.sheet` and adds its own pictures, such as whole ships, by `project.showcase`, see `project.js`
- A view of a game: `const d = createDownload(box, () => ['Heading', d.entry('Name', async say => ['file.png', blob])])`. The artifact saves only some types: PNG, ZIP, MP3 and MP4 yes, WAV no

## Sounds
Two kinds: sounds computed in code, below, and adaptive sounds made of recordings, which only games bring. `synth.js` is the synthesizer (layers, effects, WAV; also runs in Node), `sounds.js` default sounds by folder, `player.js` and `mixer.js` playback, `parts.js` building parts.
- Values of a layer and of the whole sound are described at `LAYER` and `MASTER` in `synth.js`
- `extend({ soundFolders })` adds folders. A folder that exists (`Interface`) is extended, a sound with the id of a default one replaces it
- `pairing.js` pairs sounds with animations: `'Animation': [loop length, [[time, sound, volume]], { idle }]`. A sound is an id or a role: `'@attack'` is the sound `<model>-attack`, `'@swing'` depends on the held weapon
- `lib/fx.js` fires `step` and `swing`, the mouth moves with the loudness of the voice

### Adaptive sounds
A recording always sounds the same, a hand never does. An adaptive sound has layers, every layer picks one of several recordings (never the same one twice in a row), differs a little in pitch and loudness and follows values such as the force of a hit. `adaptive.js` is the data and arithmetic and runs in Node, `sampler.js` plays, `adaptive-view.js` is the Adaptive tab of the Sounds view. The tab shows only when a game has such sounds.
```js
extend({
  takes: { knock: { name: 'Knock', source: 'Author, CC0', files: [url1, url2, url3] } },   // recordings of the same thing. 'knock.wav#t=0.52,1.04' is a piece of a file in seconds: a published page may have 512 files at most, so keep a set in one
  rooms: { hall: { name: 'Hall', time: 2.1, wet: 0.8, tone: 4200, first: [11, 19, 34], open: 0 } },   // computed echo of a place
  adaptive: { 'Slide': [{ id: 'slide-front', name: 'Slide closes', test: { force: 0.5 }, layers: [
    { take: 'knock', vol: 0.8, by: [{ value: 'force', to: 'vol', curve: [[0, 0.1], [1, 1]] }] },
    { sound: 'ring', vol: 0.3, when: { fed: false } }                                      // a computed sound as a layer
  ] }] }
});
const sfx = createSampler({ room: 'hall' });
sfx.play('slide-front', { force: 0.8 });            // third argument { delay, pan, vol }
const rub = sfx.loop('slide-move'); rub.set({ speed: 0.3 }); rub.stop();   // set() in every frame, without it the sound goes silent (a paused game). { stays: true } = one set() is enough
sfx.fade('step', 0.12);                                       // what is left of a sound goes silent
```
- **Layer**: values and their defaults are at `CUE_LAYER`, what a curve can move is at `TARGETS`. `when` says for which values the layer sounds, `n` fixes one recording
- **Sound**: `loop` for lasting ones, `gap` the shortest time in s between two starts, `duck: { to, hold, back }` holds all others down after it, a shot does that, `test` the values the Adaptive tab starts with
- **Room**: with `size: [width, height, length]` in m and `at` (the ears) the first reflections are computed from the walls, otherwise they are at `first` in ms. The echo of loud sounds is squeezed, as ears do it. A shot should have a `bus` of its own, so its `duck` also covers the mechanics after it. Loudness of the echo is `wet`, how much of a layer goes there is `room`. Its other numbers are values for layers too, so `open` can bring in a recorded echo outdoors
- **Weapon**: `createWeaponSound(weapon, sfx)` plays the adaptive sound with the name of every event and passes the event as values, `pan` of the event (-1 to 1) is the side it is heard from. `slide-move`, `magazine-move`, `trigger-move` and `spring-move` follow `weapon.feel()`. Call `update(dt)` after `weapon.update(dt)`. There are no times in it, so a slow movement sounds slow

### When sound may start
In the exported app sound plays at once, and so it does on a page opened from another page of the same site or trusted by the browser. Anywhere else a browser allows it only after the first click or key, no page can get around that. The engine finds out by itself (`sound/allowed.js`) and everything that plays starts at the first moment it can. `soundAllowed()` says whether that is now, `onSound(fn)` calls once at that moment, for a game that wants to wait with something. Never decide by `navigator.userActivation`, it knows only about clicks.

The whole page plays through one `AudioContext`, `sharedAudio()`: connect own nodes to it, never close or suspend it, and do not make another one. A program can have only so many outputs open at once (the Claude app about 50 over all its pages) and every running `AudioContext` takes one, the next ones fail and stay silent. Only music (its own sample rate) and speech (it is held in a pause) have a second one. An output that failed is tried again every 2 s until it plays (`tend(ctx)`).

### Music
A song (`SONGS`) is a loop of aligned stems that always play together, a situation (`SITUATIONS`) picks a song and mixes the stems. All stems of a song must have exactly the same length. `const music = createMusic(); await music.play(); music.set(situation)`, `music.prepare([ids])` loads ahead, `music.muffle(true)` takes the treble away smoothly and `false` gives it back, `music.linger(9)` before a `set` lets the song that plays now ring out for about 9 s under the next one. Started before sound is allowed, it is heard as soon as it is.

**Music that follows how much is going on** (`sound/score.js`): give the situations of a song a `level`, 0 = nothing happens, 1 = the worst. Between two of them it is mixed from both, so it grows and calms down without steps.
```js
const score = createScore();          // one for the whole game, it goes on from one stage to another
score.play('hall');                   // a song by its id, another one comes in slowly over the old one
score.level(0.6); score.update(dt);   // every frame. The level is followed quickly up and slowly down
score.muffle(true); score.volume(0.5); score.prepare('street');
```
It waits by itself until sound is allowed, is silent in a hidden tab, and mixes changed in the Sounds view apply. `mixAt(song, level)` is the mix alone.

## Story
The Story view has two halves, and a third one in projects with voices. **Script** is writing for the author, such as the background of the world and of characters: files in folders, in Markdown that looks formatted while writing (`story/writer.js`). A game does not read it. **Dialogues** is a tree of what characters say: characters, situations under them as deep as needed, lines, and questions the player can ask with answers and further questions. The panel Try it plays the talk.
- `extend({ dialogues: [{ id, name, kids: [...] }], talkActions: { shop: 'Open the shop' } })`, the format is in `story/dialogues.js`. Ids are unique in the whole tree and must not change
- In a game: `openDialogues()` once loads the edits, `lineOf(id, words)` says a line (all are heard before any is repeated), `linesOf(id)` are all of them, and `const c = createConversation(id, words)` is a talk: `c.text`, `c.choices`, `c.choose(id)` returns the action to do or `''`. `words` fill `{names}` in lines. A node may be deleted or have no lines, then `lineOf` returns `''`: say nothing
- An edit saves only the fields that differ from the code, so later changes and additions in the code still arrive

### Voices
Any text can be said aloud by a synthetic voice computed in the browser (`speech/`), also one that was put together while the game runs. The model is Supertonic 3, it speaks 31 languages, Czech among them, and needs no server.
- `python3 tools/speech-pack.py <game>/sound/voice/speech` makes the pack with the model once, about 120 MB in parts. Its licence allows games and asks to keep the use restrictions and to say that the voices are synthetic (`LICENSE.txt` in the pack, name it in the credits)
- `extend({ characters: [...], speech: { pack: './sound/voice/speech', made: './sound/voice/spoken.js', lang: 'cs', volume: () => 1 } })`. A character is a row: man or woman, one of endless voices (mixed from ten in the model), pitch, speed, effect, and which dialogues are theirs, see `speech/characters.js`. They are edited in the half **Voices** of the Story view, and each line in Dialogues has a button to hear it. Edits are in the collection `tables`. A name without a row, or in a group, has a voice made up from the name, always the same
- In a game: `const speech = openSpeech()`, `speech.load()` begins the download (the browser keeps it), `const talk = speech.say(text, voiceOf(id, name), { fit, wait })`, then `talk.shown` (0 to 1) types the text as fast as it is heard and `talk.state` is `'waiting'`, `'on'`, `'over'` or `'late'`. `'late'` = there is no voice this time, show the text without it. `fit` = seconds the line has in a film
- Computing takes about as long as the speech itself on a slow computer, so give lines that are coming to `speech.prepare()` with the same text, voice and `fit`
- Lines that cannot wait are made ahead: `node tools/speak.mjs <game>` reads `sound/voice/lines.mjs`. They are used only while text and voice stay the same

## Worlds
Rules + seed = world, the same seed always gives the same world. `rules.js` biomes, layers with their sliders and defaults, `things.js` trees, rocks and buildings, `generator.js` the computation (pure data, also runs in Node), `builder.js` 3D, `image.js` pixel image with outlines, `helpers.js` the random salts.
- A new biome, thing, building or world is one record. Any change of the computation or of the salts changes existing seeds
- Edge (`terrain.edge`): `water`, `mountains` or `none`. The land beyond it is only for looks
- In a game: `const data = generate(rules, seed); const w = buildWorld(data, models, { hero: null }); scene.add(w.root, w.lights)`, every frame `w.update(t)` and `w.light.aim(target, shadow reach)`, at the end `w.dispose()`. `heightAt(x, z)`, `walkable(x, z)`, `data.start`, `data.objects` (`layer: 'crates' | 'enemies'`, enemies have `camp`). A tile is 2 units. Draw through `createImage(renderer, scene, camera)`

## UI
Measured in game pixels: 360 high, 640 wide at 16:9 (`HEIGHT` in `runtime.js`). The UI is drawn 1:1 and only then enlarged. True pixel art: nothing smoothed, rotated or scaled, gradients only by dithering (`step()`), a dark `INK` outline around everything. Draw with `plot`, `sprite`, `raster` and cache with `keep`.
- `project: { ui: 'smooth' }` draws the UI at the full resolution of the screen instead, for vector looks. Elements still measure in game pixels. Fonts are replaced through `extend({ fonts })`
- `pixels.js` fonts, icons, skins; `elements.js` kinds of elements; `screens.js` default screens; `data.js` values, conditions, commands; `runtime.js` drawing and input; `render3d.js` pictures of 3D models; `dressing.js` drag and drop of gear; `view.js` the editor
- An element is anchored by `a` (`lt`, `cc`, `rb`…), `x` and `y` are the distance from it. Actions are `go:<screen>` and `do:<command>`
- An element with its own controls has `at`, `press` and `step` in its record, `drag` if it follows the pointer (sliders)
- `VERSION` in `screens.js` goes up only after a complete redesign, older saved edits of default screens are then ignored
- In a game: `createUI({ screens, theme, data, render, nameOf, onUse, models, hero })`, `ui.show('hud')`, every frame `ui.draw(g, width, 360, dt)`, input through `ui.move / down / up / key`

## Cutscenes
Cuts on a timeline, everything is a function of time (`timing.js`). `places.js` places, `particles.js` effects, `shots.js` ready-made shots, `demo.js` the default list.
- In a game: `await playCutscene(element, models, cutscene, { world, hero: { model, gear } })`
- `place: 'world:<id>'` plays in a generated world around its start. An actor with `hero: true` is replaced by the chosen hero

## Multiplayer
Players connect straight to each other in the browser (WebRTC), for free and without a server of our own. Smallest example: `demo/duel.js`, one player makes a room and sends the link, the other opens it.
```js
const about = { game: 'my-game', version: 3, name: 'Eva' };        // only the same game and version meet
const room = await createRoom({ ...about, max: 2, data: { map: 'hall' } });   // this browser is the host
copy(room.link);                                                    // the same page with ?join=<code>
const room = await joinRoom(invitation(), about);                   // on the other side, invitation() = the code from the address or ''

room.on('join', player => {}); room.on('leave', player => {}); room.on('close', why => {});
room.send('me', { t: room.time(), x, y, yaw }, { fast: true });     // in every picture, at most about 120 times a second, may get lost
room.send('shot', { x, y, yaw });                                   // always arrives and in order
room.send('shot', { x, y, yaw }, { urgent: true });                 // the same, but at once: it does not wait for what was lost before it, so it may overtake others
room.on('shot', (data, player) => {});
```
- **Host**: everybody is connected to the host only. A guest's message goes to the host, the host's to all or to one (`{ to: player.id }`), so what guests should know about each other the host passes on. `room.hosting`, `room.me`, `room.players` (id -> `{ id, name, ping }`), `room.data` from the host, `room.leave()`. When the host leaves, the room ends
- **Who decides**: everybody moves their own player at once, the host alone decides what counts (hits, score, rounds) and says it to the others. A friend may still cheat, and anything can come from another browser: check numbers before using them
- **Smooth movement**: `createTrail({ angles: ['yaw'] })` keeps the states of another player, `trail.add(data.t, data, room.time())` when one comes, `trail.at(room.time())` in every picture. It shows them as little late as the connection allows (`trail.delay`, about 25 ms on a good one when they are sent 120 times a second) and follows its changes. Shots and other things of that player should wait for `room.time() - trail.delay` too, so that they fit the movement. `room.time()` is the clock of the host, the same for everybody
- **Little delay**: send where a player is in every picture, not less often, round the numbers, and send hits and shots as `urgent`. An urgent message can come before an older one, so put the number of the round or the health that is left into it
- **Messages** are plain data, reliable ones also typed arrays. Keep fast ones under about 1000 bytes. Only the newest fast message of a name is heard, and what does not fit into the network at once is thrown away, so put different things under different names
- **Errors**: `createRoom` and `joinRoom` throw `RoomError` with `code`: `missing`, `full`, `version`, `blocked`, `server`, `page`. `close` comes with `closed` (the host has left), `lost` or `''` (this player has left)
- **The page of the host has to stay in sight while playing**: a hidden tab does not run its loop. Waiting for a friend in another tab is fine
- **Servers**: PeerJS (`net/peerjs.js`) with its free public cloud introduces the browsers. It is a shared service without any guarantee. The browsers then need a direct way to each other: that works between usual home networks, but not through some mobile, school and company ones (`blocked`). Only a TURN server, which passes the data on, helps there. The free ones of PeerJS are gone, so one has to be given in `config`. `server: { host, port, path, secure, config: { iceServers } }` in the options takes another, such as `npx peer --port 9000` on your own computer: `{ host: 'localhost', port: 9000, path: '/', secure: false }`
- **Where it runs**: any static hosting with https, and localhost. **Not in a published artifact**, its page may not connect anywhere: there both functions throw `page`

## Weapons
`weapon/` is a weapon as a machine, without graphics: one state (slide, barrel, trigger, striker, rounds, what is taken off) moved by steps of 1/8000 s. Parts, hands, particles and sound only read it, so any movement can be stopped, slowed down or spoiled and nothing falls apart. Runs in Node too, there import `weapon/index.js`, not the whole engine.
```js
const weapon = createPistol(spec, { bus }).set({ rounds: 15, chamber: false });
const journal = createJournal(weapon.bus);
weapon.on(e => { if (e.name === 'slide-front') sound('slide-front', e.force); });
weapon.pull(9); weapon.free();                       // finger: how far the trigger is pulled, in mm
weapon.grab(); weapon.drag(42); weapon.let();        // hand on the slide, mm back
weapon.update(dt); applyPose(nodes, poseOf(spec, weapon.state));
```
- **Another pistol is only another `spec`**: lengths, springs and speeds, the places on the way of the slide where something happens, `moves` (which part follows which number, how far), `units` and `strip` (what comes off and in which order), `demos`. The example is `weapons/glock-19/mechanics.js` in `game-makeitquick-slop`. Lengths in mm, time in s, force in N, mass in kg. A weapon with another principle needs its own machine beside `pistol.js`, as the revolver has
- **A self-loading rifle** is the same machine, its bolt carrier is the slide. `slide.stop` beyond `travel` = nothing holds it open, `striker.cam` = a hammer in the frame that the carrier pushes down, `feed.face` = how far back the bolt is by the carrier, `magazine.curved` = rounds follow their places in the model instead of going straight, `set({ auto: true })` = automatic fire, parts can follow `auto`. The example is `weapons/ak-47/mechanics.js` in the same game
- **A bolt action rifle** is the same machine too: `slide.manual`, and the first millimetres of its slide are the turn of the handle (`unlock` = how many), so `drag(120, speed)` lifts it and draws the bolt back and `drag(0, speed)` brings a round and locks. Parts turn and move by one curve of `slide` each. The example is `weapons/ssg10` of MakeItQuick
- **A pump-action shotgun** is the same machine, its forend is the slide: `slide.manual` = only a hand moves it (`grab`, `drag(95, speed)`, `drag(0, speed)`, `let`), `kick` and `front` then only say which speed is a full force. `magazine: { tube: true, at: [height, back] of the first shell in mm, way, port, pitch, rise }` stays in the weapon: at `slide.release` a shell comes out of it onto the lifter, at `pickup` the bolt takes it. `shell()` puts one into a hand, `feed(0, speed)` pushes it in, it is `round_load` in the pose and parts can follow `load` (mm left), `lift` and `raise`. `load_hand` is an empty part for the grip of that hand, because it stays outside when the shell goes in. `shooting.pellets: { count, radius, spread, mark }` = many bullets from one shot, spread evenly out to `spread` radians (`3d/scatter.js`), each glows for a moment on its way. The example is `weapons/pump-shotgun` in `game-makeitquick-slop`
- **A revolver** has a machine of its own, `createRevolver(spec, { bus })` in `weapon/revolver.js`, with a cylinder that swings out. `createWeapon(spec)` makes the right one of the two: a `spec` with `cylinder` is a revolver, and everything that works with a pistol works with it too, its `magazine` is the cylinder. `pull` turns the cylinder by one chamber, draws the hammer back and lets it go at `trigger.break`; a pull let go halfway goes on from there next time. `cock(speed) / lower(speed)` = a thumb on the hammer, after it `trigger.light` is enough. `catch(true)` and then `swing(1 | 0, speed)` open and close the cylinder, `spin(degrees per second) / still(on)` turn and hold it while it is out, `rod(mm, speed)` throws everything out when it is pushed at least `rod.quick` over the whole way, `let` lets go. A speedloader: `loader(rounds)` takes a full one, `feed(mm that are left, speed)`, `release()` drops the rounds into the chambers, `toss()` drops the loader. `set({ rounds, empty, open, cocked })`: chambers without a live round have a fired case, with `empty` nothing. Parts can follow `crane`, `cylinder`, `rod`, `hammer`, `catch` (the latch) and `load`. Events of its own: `cylinder-latch`, `-out`, `-open`, `-shut`, `-start`, `-lock`, `-tick`, `hammer-cock`, `hammer-down`, `rod-end`, `rod-back`, `rounds-out` (`out` = what flew out and of which chamber), `loader-start`, `loader-seat`, `rounds-in`. The example is `weapons/r8-revolver` in `game-makeitquick-slop`
- **Taking apart**: usually `takedown` frees the slide (`from`, `best`, `relock`, `rail`) and it is dragged off forward. With `takedown: { frees: 'barrel', turn: s, rail }` a lever frees that unit first and stays where `unlock(true | false)` turned it, `turn(0 to 1 | null)` shows a hand turning it. `strip` then says for example `['barrel', 'slide', 'recoil']`, units after the slide lie in it and go away with it. `blocked()` says `lock` while the lever is closed. The example is `weapons/desert-eagle/mechanics.js`
- **Order on the way back**: `battery < disconnect < unlock < cock < eject < pickup < stop < travel`
- **Hands**: `pull / free` the trigger, `grab / drag / let` the slide, `thumb(1 | -1 | 0)` the slide stop, `insert(magazine) / push(depth) / letMagazine / catch(on)` the magazine, `unlock(on)` the slide lock, `take(part) / put(part)` units taken off, `blocked(part)` says what is in the way. The slide comes off by dragging it to `-takedown.rail`. What does not go now sends `refused` with `why`
- **Magazine** (`magazine.js`): `weapon.magazine(rounds)` makes one on the same bus, filled by hand by `offer`, `press(0 to 1)`, `tuck(0 to 1)`, `let`, emptied by `take`
- **Events** are listed in `events.js`, every one has `t`, `speed` in mm/s and `force` 0 to 1. `weapon.feel()` has what changes all the time: resistance of the trigger and slide, speed of the slide and magazine
- **Journal**: time, precision and mistakes of every step of the player, for scores
- **Pose**: `{ part: { pos, rot, scale, visible, off, kind } }`, a difference from the rest position in metres and radians. A part with `off` is placed by whoever holds it, one with `with` still lies in that other part. Rounds: `round_chamber`, `round_feed` and those in the magazine, `kind` is `live` or `case`. What was ejected comes in the event, the game takes it from there
- **Panel**: `createWeaponPanel(element, { spec, show(pose) })` plays `demos` slowly, by moments and by events. With `sound: sfx` it is heard too. A demo with `quick: 'Shoot'` has a button of its own
- **Shooting in the Objects view** (`3d/shots.js`): a weapon with `mechanics` and `shooting` there is kicked, flashes, smokes and throws cases while a demo plays, at any speed and when time goes back
- **Hands at work in the Objects view** (`3d/take.js`): `moves: { list: [{ id, name, group }], play: async id => run }` of an object in `extend({ weapons })` adds the list Animations there: reloading, looking the weapon over, running. The game does the move with its own code, usually with `createDouble(stage, { outside: false })` in an empty scene, `createTake(gun)` keeps every moment of it, and the view plays it on the model that is looked at: from any side or out of the eyes, slowly, back, cut open. The example is `range/performance.js` in `game-makeitquick-slop`
- **Somebody alive in the Objects view**: `{ id, name, live: async () => ({ root, size, at, moves, play, update, choices }) }` in `extend({ weapons })` shows what moves by itself, such as a whole figure: the camera and the ground go with it, its moves and choices (colours, clothes) are on the right. With one move only it is a thing that just stands there, but has choices. Format in `3d/weapons.js`, examples are `duel/exhibit.js` and `duel/clothes.js` in `game-makeitquick-slop`
- **Sound**: `createWeaponSound(weapon, sfx)`, see Adaptive sounds. `spec.sounds` gives events other sounds than those of the same name

## Saved edits
Collections of the artifact database: `anims` (custom animations and folders), `icons`, `sounds` (also `kind: 'music'`), `adaptive` (adaptive sounds), `cues` (pairing, `ui` = UI sounds), `ui` (one record per screen, `theme`), `worlds`, `cutscenes`, `sprites` and `effects` (2D), `tables` (rows of the Database view), `scripts` (one record per file, one for the folders) and `dialogues` (one record per root of the tree). An edited default has the same id as the default and wins over it, so ids must not change.
