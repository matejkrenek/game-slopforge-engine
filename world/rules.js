// World rules: what can be tuned, biomes and default worlds. New world = an entry in `worlds`, new biome = an entry in `BIOMES`. Do not change keys and ids, they are in the database.
import { fill } from './helpers.js';

export const LIQUIDS = { water: ['Water', '#3f86b8', '#b9e4f2'], ice: ['Ice', '#9fcfe6', '#eefaff'], swamp: ['Swamp', '#566b33', '#8fa552'], lava: ['Lava', '#ff5a1c', '#ffd23c'], blood: ['Blood', '#8f1822', '#d8414a'] };
export const EDGES = { water: 'Sea', mountains: 'Mountains', none: 'Clean cut' };
export const TIMES = { day: 'Day', evening: 'Sunset', night: 'Night', mist: 'Overcast', hell: 'Hell' };

// ground = two shades of ground, side = cliff wall, path = path, grow = [a thing from things.js, how many per tile]
export const BIOMES = {
  meadow: { name: 'Meadow', ground: ['#6f9a45', '#7fa94d'], side: '#7a5b3c', path: '#a98b5d', grow: [['grass', 0.9], ['flowers', 0.22], ['bush', 0.05], ['oak', 0.035], ['stone', 0.03]] },
  forest: { name: 'Forest', ground: ['#4d7538', '#587f3e'], side: '#5f4630', path: '#8b704a', grow: [['grass', 0.45], ['spruce', 0.2], ['oak', 0.12], ['bush', 0.1], ['mushroom', 0.07], ['stump', 0.03], ['boulder', 0.015]] },
  swamp: { name: 'Swamp', ground: ['#5a6338', '#656b3b'], side: '#443a2a', path: '#7a6a4a', grow: [['reeds', 0.5], ['dry', 0.09], ['mushroom', 0.12], ['bush', 0.05], ['stone', 0.03]] },
  graveyard: { name: 'Dead land', ground: ['#5f5a56', '#69635c'], side: '#413a3a', path: '#837a6c', grow: [['dry', 0.09], ['gravestone', 0.06], ['bones', 0.05], ['grass', 0.08], ['stone', 0.05], ['pillar', 0.008]] },
  desert: { name: 'Desert', ground: ['#cfa765', '#d9b472'], side: '#a8743f', path: '#e2c894', grow: [['cactus', 0.05], ['stone', 0.05], ['boulder', 0.02], ['bones', 0.03], ['dry', 0.01]] },
  snow: { name: 'Snow', ground: ['#d5e0e8', '#e4ecf1'], side: '#7f8fa3', path: '#a9b4bd', grow: [['spruce-snow', 0.13], ['stone', 0.04], ['glacier', 0.03], ['boulder', 0.015]] },
  cliffs: { name: 'Cliffs', ground: ['#7f7d78', '#8a8780'], side: '#5b5856', path: '#a39c8e', grow: [['boulder', 0.07], ['stone', 0.16], ['crystal', 0.02], ['grass', 0.08]] },
  hell: { name: 'Scorched land', ground: ['#4a3230', '#563835'], side: '#2c1d1f', path: '#7a5148', grow: [['basalt', 0.08], ['firestone', 0.035], ['bones', 0.05], ['dry', 0.04], ['stone', 0.04]] }
};
export const ENEMIES = {};   // { model id: name } from the weakest, filled by the game: extend({ enemies })
export const CHESTS = { common: ['Common', '#c9b27c'], uncommon: ['Uncommon', '#4be04a'], rare: ['Rare', '#3f8dff'], epic: ['Epic', '#c04dff'], legendary: ['Legendary', '#ff7a2a'] };

const share = [0, 100, 1, '%'];
// Layers and their properties: [key, name, min, max, step, unit] or [key, name, options]
export const LAYERS = {
  terrain: { name: 'Terrain', props: [['size', 'Size', 32, 128, 8, ' tiles'], ['relief', 'Heights', 0, 6, 1], ['scale', 'Hill size', 5, 40, 1], ['rough', 'Ruggedness', ...share], ['step', 'Step height', 0.4, 3, 0.1], ['ramps', 'Ramps', ...share], ['edge', 'Edge', EDGES]] },
  water: { name: 'Water', props: [['amount', 'Amount', 0, 60, 1, '%'], ['kind', 'Kind', LIQUIDS]] },
  biomes: { name: 'Biomes', props: [['scale', 'Size', 6, 60, 1, ' tiles'], ['blend', 'Jagged borders', ...share]], shares: { key: 'mix', title: 'Share', of: Object.entries(BIOMES).map(([id, b]) => [id, b.name, b.ground[0]]) } },
  paths: { name: 'Paths', props: [['width', 'Width', 1, 4, 1, ' tiles'], ['bend', 'Windingness', ...share], ['amount', 'How many places it connects', ...share]] },
  objects: { name: 'Nature', props: [['trees', 'Trees', 0, 300, 5, '%'], ['rocks', 'Rocks', 0, 300, 5, '%'], ['plants', 'Plants', 0, 300, 5, '%'], ['relics', 'Graves and bones', 0, 300, 5, '%'], ['clump', 'Clustering', ...share]] },
  buildings: { name: 'Buildings', props: [['count', 'Count', 0, 16, 1], ['ruin', 'Ruined', ...share]] },
  crates: { name: 'Crates', props: [['count', 'Count', 0, 40, 1], ['far', 'Better far from the start', ...share]], shares: { key: 'odds', title: 'Chance', of: Object.entries(CHESTS).map(([id, [name, color]]) => [id, name, color]) } },
  enemies: { name: 'Enemies', props: [['camps', 'Camps', 0, 24, 1], ['pack', 'Enemies per camp', 1, 10, 1], ['safe', 'Calm around the start', 4, 40, 1, ' tiles'], ['far', 'Stronger far from the start', ...share]], shares: { key: 'mix', title: 'Share', get of() { return Object.entries(ENEMIES); } } },
  light: { name: 'Light', props: [['time', 'Mood', TIMES], ['power', 'Strength', 40, 160, 5, '%']] }
};
export const BASE = {
  terrain: { size: 72, relief: 2, scale: 16, rough: 35, step: 1.2, ramps: 35, edge: 'water' },
  water: { amount: 10, kind: 'water' },
  biomes: { scale: 22, blend: 50, mix: { meadow: 60, forest: 40 } },
  paths: { width: 2, bend: 45, amount: 80 },
  objects: { trees: 100, rocks: 100, plants: 100, relics: 100, clump: 55 },
  buildings: { count: 5, ruin: 35 },
  crates: { count: 12, far: 60, odds: { common: 60, uncommon: 25, rare: 10, epic: 4, legendary: 1 } },
  enemies: { camps: 9, pack: 4, safe: 14, far: 60, mix: {} },
  light: { time: 'day', power: 100 }
};
// 'rocks' used to be the default edge with nothing behind it; stored worlds using it now get the sea
export const complete = rules => { const r = fill(BASE, rules); if (!EDGES[r.terrain.edge]) r.terrain.edge = BASE.terrain.edge; return r; };

// Default worlds: { id, name, seed, rules }, only what differs from BASE is needed. Filled by the project: extend({ worlds })
export const worlds = [];
export const addWorlds = list => worlds.push(...list.map(w => ({ ...w, rules: complete(w.rules) })));
