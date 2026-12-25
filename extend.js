// The only place where a game adds its content to the engine. Call once, before start()
import models from './models/index.js';
import { complete } from './lib/types.js';
import { VIEWS } from './lib/views.js';
import { ELEMENTS } from './ui/elements.js';
import { SCREENS } from './ui/screens.js';
import { VALUES, NUMBERS, ITEMS, TEXTS, CONDITIONS, COMMANDS, SAMPLES } from './ui/data.js';
import { COMMON, OPEN, HOVER } from './ui/sounds.js';
import { TRIALS } from './ui/trials.js';
import cutscenes from './cutscenes/demo.js';
import { SETS } from './lib/types.js';
import { SETS as SET_MATERIALS } from './lib/impact.js';
import { FONTS, SKINS, setSkin } from './ui/pixels.js';
import { addSounds, clearSounds, sounds } from './sound/sounds.js';
import { addAdaptive } from './sound/adaptive.js';
import { ENEMY, STEPS } from './sound/pairing.js';
import { SONGS, SITUATIONS } from './sound/music.js';
import { BASE, ENEMIES, addWorlds } from './world/rules.js';
import { SPRITES } from './2d/sprites.js';
import { KINDS as PART_KINDS, MARKS } from './2d/modular.js';
import { BUILDING } from './2d/building.js';
import { EFFECTS } from './2d/particles.js';
import { MAPS } from './3d/maps.js';
import { WEAPONS } from './3d/weapons.js';
import { TABLES } from './lib/tables.js';
import { EDITS } from './lib/store.js';
import { ACTIONS as TALK_ACTIONS, addDialogues } from './story/dialogues.js';
import { CHARACTERS, SPEECH } from './speech/characters.js';
import { PROJECT } from './project.js';

export function extend(game) {
  Object.assign(PROJECT, game.project);                     // main character, see project.js
  if (game.project?.empty) {
    EFFECTS.length = 0;
    clearSounds();
    for (const list of Object.values(COMMON)) for (const row of Object.values(list)) if (!sounds.some(s => s.id === row[1])) row[1] = '';
  }
  Object.assign(EDITS, game.edits);                         // edits made in the editors, for pages without the database: { collection: [documents] }, see lib/store.js
  models.unshift(...(game.firstModels ?? []).map(complete));   // models listed before those of the engine
  models.push(...(game.models ?? []).map(complete));        // models and items, format in README.md
  SPRITES.push(...(game.sprites ?? []));                    // 2D games: sprites and particle effects, format in README.md. An effect with the id of a default one replaces it
  for (const e of game.effects ?? []) { const i = EFFECTS.findIndex(x => x.id === e.id); if (i < 0) EFFECTS.push(e); else EFFECTS[i] = e; }
  Object.assign(PART_KINDS, game.parts?.kinds);             // 2D games: kinds of parts and names of places on them, see 2d/modular.js
  Object.assign(MARKS, game.parts?.marks);
  Object.assign(BUILDING, game.building);                   // buildings on a grid: { cell, kinds: { id: name }, link: id of a sprite }, see 2d/building.js
  Object.assign(PART_KINDS, game.building?.kinds);
  WEAPONS.push(...(game.weapons ?? []));                    // realistic weapons and other things for the Objects view, format in 3d/weapons.js
  MAPS.push(...(game.maps ?? []));                          // places to walk through for the Maps view, with their hitboxes, format in 3d/maps.js
  TABLES.push(...(game.tables ?? []));                      // data of the game for the Database view, format in lib/tables.js. Out of numbers the code already has: tuned() of lib/tuning.js
  addDialogues(game.dialogues ?? []);                       // what characters say, a tree edited in the Story view, format in story/dialogues.js
  if (game.characters) { if (!TABLES.includes(CHARACTERS)) TABLES.push(CHARACTERS); CHARACTERS.rows.push(...game.characters); }   // who speaks with what voice, edited in the Story view, format in speech/characters.js
  Object.assign(SPEECH, game.speech);                       // spoken voices: { pack, made, lang, volume }, see speech/speech.js
  Object.assign(TALK_ACTIONS, game.talkActions);            // what may happen after an answer: { id: name }, the game does it itself
  for (const v of game.views ?? []) { const i = VIEWS.findIndex(x => x.id === v.id); if (i < 0) VIEWS.push(v); else VIEWS[i] = v; }   // the game's own views in the bar: { id, name, icon, root, load }. One with the id of an engine's view takes its place
  cutscenes.unshift(...(game.cutscenes ?? []));             // default cutscenes
  Object.assign(SETS, game.sets);                           // gear sets and their material when hit
  Object.assign(SET_MATERIALS, game.setMaterials);
  addSounds(game.soundFolders ?? {});                       // sounds by folder, a character's voice has the id <model>-<role>
  addAdaptive(game);                                        // recordings: { takes, adaptive: { folder: [sound of layers] }, rooms }, format in README.md, Adaptive sounds
  Object.assign(ENEMY, game.cues);                          // sounds for animations and characters' steps
  Object.assign(STEPS, game.steps);
  SONGS.push(...(game.songs ?? []));                        // music
  SITUATIONS.push(...(game.situations ?? []));
  Object.assign(ENEMIES, game.enemies);                     // who can stand in the camps of a world
  if (game.enemyMix) BASE.enemies.mix = game.enemyMix;
  addWorlds(game.worlds ?? []);                             // default worlds
  Object.assign(FONTS, game.fonts);                         // UI fonts, format in ui/pixels.js
  Object.assign(SKINS, game.skins);                         // UI skins
  if (game.skin) setSkin(game.skin);
  Object.assign(ELEMENTS, game.elements);                   // kinds of UI elements
  SCREENS.push(...(game.screens?.() ?? []));                // default screens, a function: it may use elements added above
  Object.assign(VALUES, game.values);                       // gauges, numbers, items and texts from the game data
  Object.assign(NUMBERS, game.numbers);
  Object.assign(ITEMS, game.items);
  Object.assign(TEXTS, game.texts);
  Object.assign(CONDITIONS, game.conditions);               // when an element is visible
  Object.assign(COMMANDS, game.commands);                   // button commands
  if (game.sample) SAMPLES.push(game.sample);               // (data, models) => sample values
  TRIALS.push(...(game.trials ?? []));                      // trials of elements in the UI editor
  const { common, open, hover } = game.sounds ?? {};        // UI sounds: groups, screen opening, elements that sound on hover
  for (const [group, list] of Object.entries(common ?? {})) COMMON[group] = { ...COMMON[group], ...list };
  Object.assign(OPEN, open);
  for (const type of hover ?? []) HOVER.add(type);
}
