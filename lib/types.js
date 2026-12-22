// Model types. slots = what the type can wear, slot = where the item goes (group is a tab in the left panel)
import { asItem } from './item.js';

export const GROUPS = { beings: 'Actors', armor: 'Armor', weapons: 'Weapons', things: 'World' };
export const SLOTS = { helmet: 'Helmet', chest: 'Chest piece', gloves: 'Gloves', pants: 'Pants', boots: 'Boots', weapon: 'Weapon', shield: 'Shield' };
// Sets: items with the same `set` can be put on together
export const SETS = {};   // filled by the game: extend({ sets: { id: name } })
export const TYPES = {
  enemy: { group: 'beings', slots: Object.keys(SLOTS) },
  animal: { group: 'beings' },
  other: { group: 'beings' },
  crate: { group: 'things' },
  prop: { group: 'things' },   // trees, rocks and buildings from the world
  helmet: { group: 'armor', slot: 'helmet' },
  chest: { group: 'armor', slot: 'chest' },
  gloves: { group: 'armor', slot: 'gloves' },
  pants: { group: 'armor', slot: 'pants' },
  boots: { group: 'armor', slot: 'boots' },
  shield: { group: 'armor', slot: 'shield' },
  weapon: { group: 'weapons', slot: 'weapon' }
};
export const typeOf = m => TYPES[m.type] ?? TYPES.other;
// An item describes only its parts, the rest of the preview model is filled in
export const complete = m => m.parts ? asItem(m) : m;
