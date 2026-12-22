# Slopforge Engine

A browser engine for 3D pixel art games, with its editors: models and animations, sounds and music, UI, worlds and cutscenes. Plain ES modules on Three.js, no build step.

The engine stands on its own. It knows nothing about any particular game, games are separate repositories built on top of it (the first one is `game-goblinwave-slop`).

**The rule:** a change that belongs to the engine is made here, even when it comes up while working on a game. A game never copies or patches engine code. When a game needs something the engine cannot do, the engine gets a general feature or a new hook in `extend.js`, never a special case for that game.

## Run
`npm start`, then open http://localhost:8080. The engine opens with small demo content (`demo/project.js`). Without the artifact database the editors work, they just do not save.

## Build a game on it
1. Add the engine to the game repository as a submodule in the folder `engine`: `git submodule add ../game-slopforge-engine.git engine`. The submodule commit is the engine version the game runs on.
2. Copy `index.html`, point the import map to `"engine": "./engine/engine.js"`, the stylesheet to `engine/engine.css` and the script to your `project.js`.
3. In `project.js` call `extend({ ... })` once and then `start({ first })`. Smallest example: `demo/project.js`.

A game imports only from `'engine'`. `engine.js` lists everything public, the rest is internal and may change. Everything `extend` accepts is described line by line in `extend.js`: models, views, sounds, music, worlds, cutscenes, UI elements, screens, skins, values, conditions and commands.

Raise `version` in `package.json` on every change of the public interface and say in the commit what games have to adjust.

## Publish
`npm run files` prints the files of the page as `[{ as, path }]`. The page uses two artifact capabilities, `db` (saved edits) and `downloads`. Every published project has its own database.

## Folders
- `lib/`: `kit` building blocks, `shapes` shared shapes, `forge` armor tools, `bake` joins gear parts into one mesh, `types` model types and slots, `item` item preview, `gear` who wears what, `ik` second hand on two-handed weapons, `viewer` 3D canvas, `fx` particles, trails and dust, `pixel` the pixel art look, `impact` hits, `editor` animation editor, `timeline`, `library` list with folders, `clip` custom animations, `store` saving, `views` the bar of views, `app` the Models view
- `models/`, `sound/`, `world/`, `cutscenes/`, `ui/`: one view each, plus what games use from it
- `demo/`: demo content of the standalone engine

Look of the models: `lib/pixel.js` converts the materials of every model by itself (banded shading, texels, outlines, low resolution). Details below about 0.03 units disappear.
Look of the editors: a dark workspace like Premiere or Cinema 4D. Blue is time, darker blue is selection, red, green and blue are the X, Y and Z axes.

## Views
A view is a row in `VIEWS` (`lib/views.js`), games add theirs through `extend({ views })`: `{ id, name, icon, root, load }`. `load()` resolves to `create(root, setSub)`, which returns `{ show(sub), hide() }`. The address is `#id` or `#id-sub`.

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

## Sounds
Everything is computed in code. `synth.js` is the synthesizer (layers, effects, WAV; also runs in Node), `sounds.js` default sounds by folder, `player.js` and `mixer.js` playback, `parts.js` building parts.
- Values of a layer and of the whole sound are described at `LAYER` and `MASTER` in `synth.js`
- `pairing.js` pairs sounds with animations: `'Animation': [loop length, [[time, sound, volume]], { idle }]`. A sound is an id or a role: `'@attack'` is the sound `<model>-attack`, `'@swing'` depends on the held weapon
- `lib/fx.js` fires `step` and `swing`, the mouth moves with the loudness of the voice

### Music
A song (`SONGS`) is a loop of aligned stems that always play together, a situation (`SITUATIONS`) picks a song and mixes the stems. All stems of a song must have exactly the same length. `const music = createMusic(); await music.play(); music.set(situation)`, `music.prepare([ids])` loads ahead. It can only start after a click.

## Worlds
Rules + seed = world, the same seed always gives the same world. `rules.js` biomes, layers with their sliders and defaults, `things.js` trees, rocks and buildings, `generator.js` the computation (pure data, also runs in Node), `builder.js` 3D, `image.js` pixel image with outlines, `helpers.js` the random salts.
- A new biome, thing, building or world is one record. Any change of the computation or of the salts changes existing seeds
- Edge (`terrain.edge`): `water`, `mountains` or `none`. The land beyond it is only for looks
- In a game: `const data = generate(rules, seed); const w = buildWorld(data, models, { hero: null }); scene.add(w.root, w.lights)`, every frame `w.update(t)` and `w.light.aim(target, shadow reach)`, at the end `w.dispose()`. `heightAt(x, z)`, `walkable(x, z)`, `data.start`, `data.objects` (`layer: 'crates' | 'enemies'`, enemies have `camp`). A tile is 2 units. Draw through `createImage(renderer, scene, camera)`

## UI
Measured in game pixels: 360 high, 640 wide at 16:9 (`HEIGHT` in `runtime.js`). The UI is drawn 1:1 and only then enlarged. True pixel art: nothing smoothed, rotated or scaled, gradients only by dithering (`step()`), a dark `INK` outline around everything. Draw with `plot`, `sprite`, `raster` and cache with `keep`.
- `pixels.js` fonts, icons, skins; `elements.js` kinds of elements; `screens.js` default screens; `data.js` values, conditions, commands; `runtime.js` drawing and input; `render3d.js` pictures of 3D models; `dressing.js` drag and drop of gear; `view.js` the editor
- An element is anchored by `a` (`lt`, `cc`, `rb`…), `x` and `y` are the distance from it. Actions are `go:<screen>` and `do:<command>`
- An element with its own controls has `at`, `press` and `step` in its record
- `VERSION` in `screens.js` goes up only after a complete redesign, older saved edits of default screens are then ignored
- In a game: `createUI({ screens, theme, data, render, nameOf, onUse, models, hero })`, `ui.show('hud')`, every frame `ui.draw(g, width, 360, dt)`, input through `ui.move / down / up / key`

## Cutscenes
Cuts on a timeline, everything is a function of time (`timing.js`). `places.js` places, `particles.js` effects, `shots.js` ready-made shots, `demo.js` the default list.
- In a game: `await playCutscene(element, models, cutscene, { world, hero: { model, gear } })`
- `place: 'world:<id>'` plays in a generated world around its start. An actor with `hero: true` is replaced by the chosen hero

## Saved edits
Collections of the artifact database: `anims` (custom animations and folders), `icons`, `sounds` (also `kind: 'music'`), `cues` (pairing, `ui` = UI sounds), `ui` (one record per screen, `theme`), `worlds`, `cutscenes`. An edited default has the same id as the default and wins over it, so ids must not change.
