// Reward crates in 5 tiers: common, uncommon, rare, epic, legendary. Same build, different decoration
import * as THREE from 'three';
import { block, horn } from '../lib/shapes.js';

const { sin, cos, abs, max, min, PI } = Math;
const W = 1.8, D = 1.2, H = 0.72, R = D / 2;   // width, depth, height of the base, radius of the lid
export const OPEN = -1.95;                      // rotation of the open lid

const LOOKS = {
  common: { wood: ['#8d6b47', '#7c5c3b'], dark: '#33261a', metal: '#5d5a58', gem: '#1a1614', glow: '#c9b27c' },
  uncommon: { wood: ['#4f6b34', '#5d7b3e'], dark: '#1f2c16', metal: '#b9783f', gem: '#4be04a', glow: '#a5f58a' },
  rare: { wood: ['#27477c', '#315791'], dark: '#101f3a', metal: '#b4c3d8', gem: '#3f8dff', glow: '#7cc0ff' },
  epic: { wood: ['#43275f', '#53317a'], dark: '#1f1030', metal: '#c3bcd8', gem: '#c04dff', glow: '#d58bff' },
  legendary: { wood: ['#7c1420', '#96202b'], dark: '#3a070d', metal: '#f0ab2a', gem: '#ff5a2a', glow: '#ffe07a' }
};

function build(kit, tier) {
  const c = LOOKS[tier], plain = tier === 'common', green = tier === 'uncommon', rare = tier === 'rare', epic = tier === 'epic', gold = tier === 'legendary';
  const woods = c.wood.map(x => kit.mat(x, 0.8)), dark = kit.mat(c.dark, 0.9), glow = new THREE.MeshBasicMaterial({ color: c.glow }), gem = new THREE.MeshBasicMaterial({ color: c.gem });
  const metal = new THREE.MeshStandardMaterial({ color: c.metal, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide }), coin = new THREE.MeshStandardMaterial({ color: '#f2b632', metalness: 0.9, roughness: 0.3 });
  const root = kit.bone(kit.root, 'crate'), lid = kit.bone(root, 'lid', 0, H + 0.12, -R), cube = new THREE.BoxGeometry(1, 1, 1);
  const box = (parent, m, at, size, rot) => kit.add(parent, cube, m, at, size, rot);
  // An arc of equal pieces around the lid
  const arc = (r, n, len, thick, x, m) => {
    for (let i = 0; i < n; i++) {
      const a = PI * (i + 0.5) / n;
      box(lid, Array.isArray(m) ? m[i % m.length] : m, [x, sin(a) * r * 0.85, R + cos(a) * r], [len, thick, PI * r / n * 1.04], [PI / 2 - a, 0, 0]);
    }
  };

  // Base
  box(root, dark, [0, 0.12, 0], [W, 0.12, D]);
  for (let i = 0; i < 3; i++) for (const z of [1, -1]) box(root, woods[i % 2], [0, 0.22 + i * 0.225, z * (R - 0.05)], [W, 0.215, 0.1]);
  for (const x of [1, -1]) for (let i = 0; i < 3; i++) box(root, woods[(i + 1) % 2], [x * (W / 2 - 0.05), 0.22 + i * 0.225, 0], [0.1, 0.215, D - 0.1]);
  for (const y of [0.13, H + 0.06]) {
    for (const z of [1, -1]) box(root, metal, [0, y, z * R], [W + 0.12, 0.11, 0.1]);
    for (const x of [1, -1]) box(root, metal, [x * W / 2, y, 0], [0.1, 0.11, D + 0.1]);
  }
  for (const x of [1, -1]) for (const z of [1, -1]) box(root, metal, [x * W / 2, 0.43, z * R], [0.15, 0.72, 0.15]);
  if (!plain) for (const x of [0.5, -0.5]) box(root, metal, [x, 0.42, R + 0.02], [0.14, 0.66, 0.08]);
  // Light and treasure inside
  box(root, glow, [0, H - 0.12, 0], [W - 0.2, 0.05, D - 0.2]);
  const disc = new THREE.CylinderGeometry(0.1, 0.1, 0.035, 10);
  const pile = plain ? 9 : green ? 16 : 26;
  for (let i = 0; i < pile; i++) { const a = i * 2.4, r = Math.sqrt(i / pile); kit.add(root, disc, coin, [cos(a) * r * 0.68, H - 0.07 + (1 - r) * 0.14, sin(a) * r * 0.38], [1, 1, 1], [sin(i * 7) * 0.7, 0, cos(i * 5) * 0.7]); }

  // Lid
  arc(R - 0.05, 7, W, 0.1, 0, woods);
  for (const x of [1, -1]) {
    arc(R, 8, 0.15, 0.12, x * (W / 2 - 0.02), metal);
    if (!plain) arc(R, 8, 0.14, 0.1, x * 0.5, metal);
    kit.add(lid, new THREE.CylinderGeometry(R - 0.06, R - 0.06, 0.06, 16, 1, false, 0, PI), woods[0], [x * (W / 2 - 0.05), 0, R], [0.85, 1, 1], [0, 0, PI / 2]);
  }
  for (const z of [0, D]) box(lid, metal, [0, 0.03, z], [W + 0.1, 0.08, 0.1]);

  // A lock with a gem, hanging on the lid
  const lock = kit.bone(lid, 'lock', 0, 0.06, D + 0.07), big = gold ? 1.35 : epic ? 1.15 : plain ? 0.8 : green ? 0.9 : 1;
  kit.add(lock, block(4), metal, [0, -0.08, 0], [0.21 * big, 0.24 * big, 0.08]);
  if (plain) box(lock, gem, [0, -0.1, 0.08], [0.07, 0.15, 0.03]);   // just a keyhole
  else kit.add(lock, new THREE.OctahedronGeometry(1), gem, [0, -0.07, 0.07], [0.12 * big, 0.15 * big, 0.08]);

  if (plain) {
    // Patches of planks and a rope
    const rope = kit.mat('#c2a56e', 0.95);
    box(root, woods[1], [-0.42, 0.45, R + 0.03], [0.62, 0.17, 0.06], [0, 0, 0.32]);
    box(root, woods[0], [0.5, 0.36, R + 0.03], [0.5, 0.15, 0.06], [0, 0, -0.2]);
    for (const [x, y] of [[-0.66, 0.37], [-0.18, 0.53], [0.3, 0.4], [0.7, 0.32]]) box(root, metal, [x, y, R + 0.07], [0.06, 0.06, 0.04]);
    for (const x of [0.48, 0.58]) arc(R + 0.02, 8, 0.07, 0.08, x, rope);
  }
  if (green) {
    // Leaves around the lock and rivets
    const leaf = kit.mat('#6fce4a', 0.7);
    for (const s of [1, -1]) {
      for (const [x, y, a] of [[0.27, 0, 0.5], [0.25, -0.17, -0.3]]) kit.add(lock, kit.ball, leaf, [s * x, y, 0], [0.17, 0.075, 0.04], [0, 0, s * a]);
      for (const y of [0.25, 0.42, 0.59]) kit.add(root, kit.ball, metal, [s * 0.5, y, R + 0.07], [0.055, 0.055, 0.045]);
    }
  }
  if (rare) {
    // Crystals on the lid and on the bands
    const stone = new THREE.OctahedronGeometry(1);
    for (const s of [1, -1]) {
      kit.add(root, stone, gem, [s * 0.5, 0.42, R + 0.07], [0.08, 0.13, 0.05]);
      for (const [x, y, h, a] of [[0.5, 0.62, 0.26, -0.15], [0.66, 0.58, 0.17, -0.5], [0.36, 0.59, 0.15, 0.35]]) kit.add(lid, stone, gem, [s * x, y, R], [0.085, h, 0.085], [0, 0, s * a]);
    }
  }

  if (epic) {
    // Horns, thorns and claws
    for (const s of [1, -1]) {
      kit.add(lid, horn([[0, 0, 0], [s * 0.24, 0.12, 0], [s * 0.36, 0.42, 0.04], [s * 0.24, 0.68, 0.08]], 0.11), metal, [s * 0.86, 0.32, R]);
      for (const z of [1, -1]) kit.add(root, kit.cone, metal, [s * 0.95, 0.1, z * 0.64], [0.13, 0.34, 0.13], [z * 1.9, 0, -s * 0.5]);
      kit.add(root, new THREE.OctahedronGeometry(1), gem, [s * 0.5, 0.42, R + 0.07], [0.07, 0.1, 0.05]);
    }
    for (const x of [-0.25, 0, 0.25]) kit.add(lid, kit.cone, metal, [x, 0.62, R], [0.08, x ? 0.24 : 0.36, 0.08]);
  }
  if (gold) {
    // Wings, a crown and rays around the lock
    for (const [name, s] of [['wingL', 1], ['wingR', -1]]) {
      const wing = kit.bone(root, name, s * 0.95, 0.62, -0.1);
      [[0.95, 0.75], [0.8, 0.35], [0.6, -0.05]].forEach(([len, a], i) => kit.add(wing, block(2.4), metal, [s * cos(a) * len / 2, sin(a) * len / 2, -i * 0.05], [len / 2, 0.115, 0.05], [0, 0, s * a]));
      kit.add(wing, kit.ball, gem, [s * 0.04, 0.02, 0.06], [0.1, 0.1, 0.07]);
      for (const z of [1, -1]) kit.add(root, kit.ball, metal, [s * 0.86, 0.06, z * 0.56], [0.17, 0.14, 0.17]);
    }
    kit.add(lid, new THREE.CylinderGeometry(0.27, 0.23, 0.16, 12, 1, true), metal, [0, 0.62, R]);
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; kit.add(lid, kit.cone, metal, [sin(a) * 0.26, 0.78, R + cos(a) * 0.26], [0.075, 0.24, 0.075]); kit.add(lid, kit.ball, gem, [sin(a) * 0.27, 0.92, R + cos(a) * 0.27], [0.045, 0.045, 0.045]); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; kit.add(lock, kit.cone, metal, [sin(a) * 0.33, -0.08 + cos(a) * 0.35, -0.02], [0.06, 0.2, 0.04], [0, 0, -a]); }
  }
  return { rootBone: 'crate' };
}

const ease = (t, a, b) => { const x = min(1, max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
const pop = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
const flap = k => ({ wingL: [0, 0, k], wingR: [0, 0, -k] });
// Shaking before it opens, k = strength 0 to 1. Used by the UI too
export const shiver = (t, k) => ({ crate: [sin(t * 41) * 0.05 * k, sin(t * 23) * 0.06 * k, sin(t * 37) * 0.09 * k], lid: [-abs(sin(t * 29)) * 0.22 * k, 0, 0], move: [0, abs(sin(t * 18)) * 0.12 * k, 0], ...flap(sin(t * 30) * 0.3 * k) });

const anims = {
  'Idle': t => flap(sin(t * 2) * 0.08),
  'Lands': t => {
    t %= 2.4;
    const y = t < 0.45 ? 5 * (1 - (t / 0.45) ** 2) : t < 0.75 ? 0.35 * sin((t - 0.45) / 0.3 * PI) : 0;
    return { crate: [0, t < 0.45 ? (t - 0.45) * 5 : 0, y && t > 0.45 ? 0.1 * sin((t - 0.45) * 20) : 0], lid: [t > 0.45 && t < 0.75 ? -0.3 * sin((t - 0.45) / 0.3 * PI) : 0, 0, 0], move: [0, y, 0] };
  },
  'Rattles': t => shiver(t, 0.25 + 0.75 * (t % 1.8) / 1.8),
  'Opens': t => {
    t %= 4;
    if (t < 0.9) return shiver(t, t / 0.9);
    const k = pop((t - 0.9) / 0.35) * (1 - ease(t, 3.5, 3.8));
    return { crate: [-0.12 * k * (1 - ease(t, 1, 1.5)), 0, 0], lid: [OPEN * k, 0, 0], move: [0, 0.35 * max(0, sin(min(1, (t - 0.9) / 0.4) * PI)), 0], ...flap(0.5 * k) };
  }
};
const chest = (tier, name) => ({ id: 'crate-' + tier, name, type: 'crate', kind: 'Crates', build: kit => build(kit, tier), anims, labels: { crate: 'Crate', lid: 'Lid', lock: 'Lock', wingL: 'Left wing', wingR: 'Right wing' }, view: { cam: [2.2, 2.6, 4.6], target: [0, 0.75, 0] } });

export default [chest('common', 'Common crate'), chest('uncommon', 'Uncommon crate'), chest('rare', 'Rare crate'), chest('epic', 'Epic crate'), chest('legendary', 'Legendary crate')];
