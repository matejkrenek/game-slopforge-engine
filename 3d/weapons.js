// Weapons of the project for the Weapons view, added by extend({ weapons: [...] }). One weapon:
// {
//   id, name,
//   model, round: addresses of finished models (see models.js), round is one cartridge with the parts case, primer, bullet and case_fired
//   parts: [{ id: name of the part in the model, name, group, note, away: [x, y, z] metres it moves when the weapon is spread apart, in the coordinates of its parent,
//             whole: true = the cut does not open it, layer: 'markings' = writing that can be switched off }]
//   groups: { id: name } in the order of the list
//   mechanics: optional, how it moves (see weapon/), adds the playback at the bottom
// }
export const WEAPONS = [];
