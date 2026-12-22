// Things in the world described with simple shapes. New thing = an entry in KINDS, then add it to a biome (`grow`) or to a building.
// name = name in the Models view. part: [shape, colour, [x, y, z], [width, height, depth], [rotation], glows]; group = which slider multiplies it, solid = cannot be walked through, sway = moves in the wind
const { PI, sin, cos } = Math;
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / n * PI * 2, i));
const fir = (a, b) => [['cylinder', '#5b4029', [0, 0.5, 0], [0.34, 1, 0.34]], ['cone', a, [0, 1.55, 0], [2, 1.5, 2]], ['cone', b, [0, 2.4, 0], [1.55, 1.3, 1.55], [0, 0.6, 0]], ['cone', a, [0, 3.2, 0], [1.05, 1.2, 1.05]]];
const stone = '#8f8a80', dark = '#6d6962', bone = '#e3d8bb';

export const KINDS = {
  oak: { name: 'Oak', group: 'trees', solid: true, sway: true, parts: [['cylinder', '#6a4a2e', [0, 0.8, 0], [0.42, 1.7, 0.42]], ['stone', '#4f7f34', [0, 2.3, 0], [2.1, 1.6, 2.1]], ['stone', '#5f9340', [0.45, 2.95, 0.2], [1.4, 1.1, 1.4]], ['stone', '#447030', [-0.55, 2.6, -0.3], [1.3, 1.1, 1.3]]] },
  spruce: { name: 'Spruce', group: 'trees', solid: true, sway: true, parts: fir('#2f5a3a', '#386a42') },
  'spruce-snow': { name: 'Snowy spruce', group: 'trees', solid: true, sway: true, parts: fir('#e8f0f4', '#9fbcc4') },
  dry: { name: 'Dry tree', group: 'trees', solid: true, parts: [['cylinder', '#4d4038', [0, 1, 0], [0.34, 2, 0.34], [0, 0, 0.08]], ['cylinder', '#4d4038', [0.42, 2.05, 0], [0.17, 1.2, 0.17], [0, 0, -0.8]], ['cylinder', '#5a4a40', [-0.45, 1.7, 0.1], [0.15, 1.1, 0.15], [0.3, 0, 0.95]], ['cylinder', '#4d4038', [-0.1, 2.3, -0.2], [0.13, 0.9, 0.13], [-0.4, 0, 0.1]]] },
  cactus: { name: 'Cactus', group: 'trees', solid: true, parts: [['cylinder', '#4f8a4a', [0, 1.1, 0], [0.55, 2.2, 0.55]], ['cylinder', '#5a9a53', [0.5, 1.15, 0], [0.3, 0.6, 0.3], [0, 0, PI / 2]], ['cylinder', '#5a9a53', [0.72, 1.5, 0], [0.32, 0.9, 0.32]], ['cylinder', '#447a41', [-0.6, 1.2, 0], [0.3, 0.8, 0.3]], ['cylinder', '#447a41', [-0.4, 0.9, 0], [0.28, 0.5, 0.28], [0, 0, PI / 2]]] },
  stone: { name: 'Stone', group: 'rocks', parts: [['stone', '#87837b', [0, 0.16, 0], [0.7, 0.45, 0.55]], ['stone', '#76726b', [0.36, 0.1, 0.2], [0.35, 0.26, 0.35]]] },
  boulder: { name: 'Boulder', group: 'rocks', solid: true, parts: [['stone', '#7f7b74', [0, 0.7, 0], [1.9, 1.7, 1.6]], ['stone', '#918d84', [0.6, 0.4, 0.4], [1.1, 0.9, 1]], ['stone', '#6f6b65', [-0.6, 0.35, 0.3], [0.9, 0.8, 0.9]]] },
  basalt: { name: 'Basalt spikes', group: 'rocks', solid: true, parts: [['cone', '#33262a', [0, 1.1, 0], [0.95, 2.3, 0.95], [0.1, 0, 0.12], 0, 5], ['cone', '#43313a', [0.5, 0.6, 0.2], [0.6, 1.3, 0.6], [0, 0, -0.3]], ['cone', '#2a1f23', [-0.45, 0.45, -0.1], [0.55, 1, 0.55], [0, 0, 0.35]]] },
  crystal: { name: 'Crystals', group: 'rocks', solid: true, parts: [['crystal', '#7ad0ff', [0, 0.85, 0], [0.6, 2, 0.6], [0.1, 0, 0.1], 1], ['crystal', '#4f9fe8', [0.42, 0.5, 0.1], [0.42, 1.2, 0.42], [0, 0, -0.45], 1], ['crystal', '#a6e4ff', [-0.38, 0.45, 0.15], [0.35, 1, 0.35], [0.2, 0, 0.5], 1]] },
  glacier: { name: 'Glacier', group: 'rocks', solid: true, parts: [['crystal', '#a9d8ee', [0, 0.8, 0], [0.9, 2.1, 0.9], [0.1, 0, 0]], ['crystal', '#d6f0fa', [0.5, 0.45, 0.2], [0.55, 1.2, 0.55], [0, 0, -0.4]]] },
  firestone: { name: 'Fire stone', group: 'rocks', solid: true, parts: [['stone', '#2c2023', [0, 0.45, 0], [1.5, 1.1, 1.4]], ['stone', '#ff6a1f', [0, 0.95, 0], [0.8, 0.35, 0.75], [0, 0, 0], 1], ['crystal', '#ffc23a', [0.1, 1.15, 0], [0.3, 0.6, 0.3], [0, 0, 0], 1]] },
  bush: { name: 'Bush', group: 'plants', sway: true, parts: [['stone', '#4b7a35', [0, 0.35, 0], [1, 0.8, 0.9]], ['stone', '#5d9142', [0.35, 0.3, 0.2], [0.65, 0.6, 0.65]]] },
  grass: { name: 'Grass', group: 'plants', sway: true, tint: true, parts: ring(5, (a, i) => ['cone', i % 2 ? '#e8f0d0' : '#c8d8a8', [cos(a) * 0.24, 0.2, sin(a) * 0.24], [0.13, 0.45 + i % 3 * 0.12, 0.13], [sin(a) * 0.35, 0, -cos(a) * 0.35]]) },
  flowers: { name: 'Flowers', group: 'plants', sway: true, parts: ring(4, (a, i) => [['cube', '#5c8a3c', [cos(a) * 0.3, 0.17, sin(a) * 0.3], [0.05, 0.34, 0.05]], ['cube', ['#f3e7ff', '#ff8fa8', '#ffe27a', '#8fb4ff'][i], [cos(a) * 0.3, 0.38, sin(a) * 0.3], [0.17, 0.13, 0.17]]]).flat() },
  mushroom: { name: 'Mushrooms', group: 'plants', parts: [['cylinder', '#e8dcc4', [0, 0.18, 0], [0.16, 0.36, 0.16]], ['cone', '#b8433a', [0, 0.44, 0], [0.55, 0.3, 0.55]], ['cylinder', '#e8dcc4', [0.32, 0.1, 0.1], [0.1, 0.2, 0.1]], ['cone', '#c9584a', [0.32, 0.26, 0.1], [0.32, 0.2, 0.32]]] },
  reeds: { name: 'Reeds', group: 'plants', sway: true, parts: ring(5, (a, i) => [['cylinder', '#7d8a45', [cos(a) * 0.3, 0.5, sin(a) * 0.3], [0.06, 1 + i % 3 * 0.25, 0.06], [sin(a) * 0.15, 0, -cos(a) * 0.15]], ...(i % 2 ? [] : [['cylinder', '#6a4326', [cos(a) * 0.37, 1, sin(a) * 0.37], [0.13, 0.32, 0.13]]])]).flat() },
  stump: { name: 'Stump', group: 'plants', solid: true, parts: [['cylinder', '#6a4a2e', [0, 0.25, 0], [0.75, 0.5, 0.75]], ['cylinder', '#c49a62', [0, 0.52, 0], [0.6, 0.06, 0.6]]] },
  gravestone: { name: 'Gravestone', group: 'relics', solid: true, parts: [['cube', '#7c7a78', [0, 0.5, 0], [0.75, 1, 0.22], [-0.08, 0, 0.06]], ['cylinder', '#7c7a78', [0, 1, -0.04], [0.75, 0.22, 0.75], [PI / 2 - 0.08, 0, 0]], ['cube', '#565452', [0.02, 0.72, 0.1], [0.12, 0.44, 0.05]], ['cube', '#565452', [0.02, 0.8, 0.1], [0.34, 0.11, 0.05]], ['cube', '#4c4238', [0, 0.06, 0.75], [0.85, 0.16, 1.2]]] },
  bones: { name: 'Bones', group: 'relics', parts: [['stone', bone, [0, 0.2, 0], [0.42, 0.4, 0.44]], ['cube', '#211b1b', [0.1, 0.22, 0.2], [0.1, 0.1, 0.06]], ['cube', '#211b1b', [-0.1, 0.22, 0.2], [0.1, 0.1, 0.06]], ['cylinder', bone, [0.45, 0.06, 0.2], [0.09, 0.7, 0.09], [PI / 2, 0, 0.6]], ['cylinder', bone, [0.5, 0.08, 0], [0.09, 0.6, 0.09], [PI / 2, 0, -0.7]]] },
  pillar: { name: 'Pillar', group: 'relics', solid: true, parts: [['cube', dark, [0, 0.15, 0], [1, 0.3, 1]], ['cylinder', stone, [0, 1.5, 0], [0.7, 2.5, 0.7]], ['cube', dark, [0, 2.85, 0], [0.95, 0.25, 0.95]]] },
  wall: { name: 'Wall', group: 'relics', solid: true, parts: [['cube', stone, [0, 0.8, 0], [2, 1.6, 0.55]], ['cube', dark, [-0.62, 1.8, 0], [0.55, 0.45, 0.55]], ['cube', dark, [0.62, 1.8, 0], [0.55, 0.45, 0.55]], ['cube', '#7b776e', [0.3, 0.5, 0.03], [0.7, 0.35, 0.56]]] },
  altar: { name: 'Altar', group: 'relics', solid: true, parts: [['cube', dark, [0, 0.2, 0], [1.8, 0.4, 1.4]], ['cube', stone, [0, 0.65, 0], [1.1, 0.6, 0.8]], ['cube', dark, [0, 1.02, 0], [1.5, 0.2, 1.05]], ['crystal', '#ff5a5a', [0, 1.6, 0], [0.4, 0.75, 0.4], [0, 0, 0], 1]] },
  'rubble': { name: 'Rubble', group: 'relics', parts: [['cube', stone, [0, 0.15, 0], [0.6, 0.35, 0.5], [0.2, 0.4, 0.1]], ['cube', dark, [0.5, 0.1, 0.3], [0.4, 0.25, 0.35], [0, 1, 0.2]], ['cube', '#7b776e', [-0.4, 0.1, 0.35], [0.35, 0.25, 0.4], [0.1, 2, 0]]] },
  gate: { name: 'Gate', group: 'relics', solid: true, parts: [['cube', stone, [-1.25, 1.5, 0], [0.7, 3, 0.7]], ['cube', stone, [1.25, 1.5, 0], [0.7, 3, 0.7]], ['cube', dark, [0, 3.2, 0], [3.7, 0.55, 0.85]], ['cube', stone, [0, 3.6, 0], [1.6, 0.3, 0.7]]] },
  tower: { name: 'Tower', group: 'relics', solid: true, parts: [['cylinder', stone, [0, 2, 0], [2.3, 4, 2.3]], ['cylinder', dark, [0, 4.1, 0], [2.8, 0.4, 2.8]], ...ring(6, a => ['cube', stone, [cos(a) * 1.15, 4.6, sin(a) * 1.15], [0.6, 0.65, 0.5], [0, -a, 0]]), ['cube', '#2b2320', [0, 0.8, 1.1], [0.8, 1.6, 0.25]], ['cube', '#ffb84a', [0, 2.9, 1.1], [0.3, 0.55, 0.2], [0, 0, 0], 1]] },
  fire: { name: 'Campfire', group: 'relics', solid: true, parts: [...ring(6, a => ['stone', '#6c675f', [cos(a) * 0.55, 0.12, sin(a) * 0.55], [0.34, 0.3, 0.34]]), ['cylinder', '#5a3c25', [0, 0.18, 0], [0.16, 0.95, 0.16], [PI / 2, 0, 0.5]], ['cylinder', '#5a3c25', [0, 0.22, 0], [0.16, 0.95, 0.16], [PI / 2, 0, -0.6]], ['cone', '#ff7a1f', [0, 0.55, 0], [0.5, 0.8, 0.5], [0, 0, 0], 1], ['cone', '#ffd84a', [0.05, 0.5, 0.05], [0.26, 0.55, 0.26], [0, 0, 0], 1]] }
};

// Buildings: [thing, x, z, rotation] in units, the middle is 0, 0
const S = PI / 2;
export const BUILDINGS = {
  circle: [...ring(8, a => ['pillar', cos(a) * 5, sin(a) * 5]), ['altar', 0, 0]],
  temple: [...[-4, 0, 4].flatMap(z => [['pillar', -4, z], ['pillar', 4, z]]), ['wall', -2, -6], ['wall', 0, -6], ['wall', 2, -6], ['altar', 0, -3], ['gate', 0, 6]],
  fortress: [['tower', -5, -5], ['tower', 5, -5], ...[-2, 0, 2].map(x => ['wall', x, -5]), ...[-2, 0, 2].flatMap(z => [['wall', -5, z, S], ['wall', 5, z, S]]), ['gate', 0, 5], ['pillar', -4.4, 5], ['pillar', 4.4, 5]],
  graves: [...[-4, 0, 4].flatMap(z => [-4, -2, 2, 4].map(x => ['gravestone', x, z])), ['altar', 0, -6], ['gate', 0, 7]],
  house: [['wall', -2, -3], ['wall', 0, -3], ['wall', 2, -3], ['wall', -3, -2, S], ['wall', -3, 0, S], ['wall', 3, -2, S], ['wall', 3, 0, S], ['wall', -2, 1.4]]
};
export const BUILDING_NAMES = { circle: 'Stone circle', temple: 'Temple', fortress: 'Fortress', graves: 'Graveyard', house: 'Ruined house' };
