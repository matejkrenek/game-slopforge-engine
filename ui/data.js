// Data a game sends to the UI. The editor only simulates it, a real game sends the same object.
// Only what every game has is here. A game adds its own values, conditions and commands through extend()
import { fullscreen } from '../lib/fullscreen.js';

export const VALUES = {
  hp: { name: 'Health', max: 100, value: 72 }, mana: { name: 'Mana', max: 60, value: 41 }, energy: { name: 'Energy', max: 100, value: 80 },
  xp: { name: 'Experience', max: 100, value: 35 }, boss: { name: 'Boss health', max: 500, value: 340 },
  cd1: { name: 'Charge: attack', max: 1, value: 1 }, cd2: { name: 'Charge: roll', max: 1, value: 1 }, cd3: { name: 'Charge: spell', max: 1, value: 0.45 }, cd4: { name: 'Charge: potion', max: 1, value: 1 }
};
export const NUMBERS = {
  level: ['Level', 4, 50], wave: ['Wave', 3, 20], enemies: ['Enemies left', 7, 30], gold: ['Gold from the run', 128, 999], score: ['Score', 4250, 9999],
  kills: ['Kills', 23, 200], potions: ['Potions', 2, 9], time: ['Time (seconds)', 154, 900]
};
export const ITEMS = {
  weapon: ['Weapon'], shield: ['Shield'], helmet: ['Helmet'], chest: ['Chest piece'], gloves: ['Gloves'], pants: ['Pants'], boots: ['Boots']
};
export const TEXTS = { boss_name: ['Boss name', 'Kobold King'] };
const max = k => 'max_' + k;

export const SAMPLES = [];   // game: (data, models) => adds its own sample values
export function sampleData(models) {
  const d = {};
  for (const [k, v] of Object.entries(VALUES)) { d[k] = v.value; d[max(k)] = v.max; }
  for (const [k, v] of Object.entries(NUMBERS)) d[k] = v[1];
  for (const [k, v] of Object.entries(TEXTS)) d[k] = v[1];
  const by = t => models.filter(m => m.type === t), of = (t, i) => by(t)[i % Math.max(1, by(t).length)]?.id;
  Object.assign(d, { weapon: of('weapon', 0), shield: of('shield', 0), helmet: of('helmet', 0), chest: of('chest', 0), gloves: of('gloves', 0), pants: of('pants', 0), boots: of('boots', 0) });
  d.bag = [of('weapon', 2), of('weapon', 6), of('helmet', 2), of('chest', 1), of('shield', 1), of('boots', 2), of('weapon', 4), of('gloves', 1)].filter(Boolean);
  for (const add of SAMPLES) add(d, models);
  return d;
}
export const ratio = (d, k) => Math.max(0, Math.min(1, (d[k] ?? 0) / (d[max(k)] || 1)));
export const CONDITIONS = {
  '': ['Always', () => true],
  low: ['Low health', d => ratio(d, 'hp') < 0.3],
  boss: ['Fighting a boss', d => d.boss > 0],
  potion: ['Has potions', d => d.potions > 0],
  clear: ['Wave is cleared', d => d.enemies <= 0]
};
// A number as it is written in English. toLocaleString() would stop the page for a moment when it is first asked
export const grouped = n => String(Math.round(n) || 0).replace(/\B(?=(\d{3})+$)/g, ',');
// {hp}, {max_hp}, {time}... in text
export const fill = (text, d, nameOf) => String(text ?? '').replace(/\{(\w+)\}/g, (all, k) => {
  if (k in ITEMS) return nameOf(d[k]) ?? '–';
  if (k === 'time') return Math.floor(d.time / 60) + ':' + String(Math.floor(d.time % 60)).padStart(2, '0');
  return typeof d[k] === 'number' ? grouped(d[k]) : d[k] ?? all;
});
// Button commands. go = where they lead in the editor, run returns false when it is not possible, sound = sound key from COMMON instead of the press
export const COMMANDS = {
  play: { name: 'New game', go: 'hud', run: (d, reset) => { Object.assign(d, reset()); } },
  potion: { name: 'Drink potion', run: d => { if (d.potions > 0) { d.potions--; d.hp = Math.min(d.max_hp, d.hp + 40); } } },
  end: { name: 'Quit game', go: 'menu' },
  fullscreen: { name: 'Fullscreen on or off', run: () => fullscreen.toggle() }
};

// A pretended fight, so one can see the UI move
export function createFight() {
  let hit = 1;
  return (d, dt) => {
    d.time += dt;
    for (const k of ['cd1', 'cd2', 'cd3', 'cd4']) d[k] = Math.min(1, d[k] + dt / { cd1: 0.6, cd2: 1.5, cd3: 5, cd4: 8 }[k]);
    d.mana = Math.min(d.max_mana, d.mana + dt * 2);
    d.energy = Math.min(d.max_energy, d.energy + dt * 14);
    if ((hit -= dt) > 0) return;
    hit = 0.7 + Math.random() * 1.2;
    if (Math.random() < 0.45) d.hp = d.hp < 14 ? d.max_hp : d.hp - 5 - Math.random() * 14;
    else {
      d.boss = d.boss < 30 ? d.max_boss : d.boss - 12 - Math.random() * 30;
      d.score += 50; d.xp += 7;
      if (Math.random() < 0.4) { d.kills++; d.gold += 3; d.enemies = d.enemies > 1 ? d.enemies - 1 : 9; }
      if (d.xp >= d.max_xp) { d.xp = 0; d.level++; }
    }
  };
}
// Pressing a slot: the spell is used up and starts recharging
export function useSlot(d, el) {
  if (!el.cd || d[el.cd] < 1) return false;
  if (el.cd === 'cd3') { if (d.mana < 10) return false; d.mana -= 10; }
  if (el.cd === 'cd2') d.energy = Math.max(0, d.energy - 30);
  if (el.cd === 'cd4') { if (d.potions < 1) return false; COMMANDS.potion.run(d); }
  d[el.cd] = 0;
  return true;
}
