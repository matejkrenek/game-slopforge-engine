// Objects of the project for the Objects view, added by extend({ weapons: [...] }): weapons, their magazines and rounds, anything else worth a close look. One object:
// {
//   id, name,
//   model: address of a finished model (see models.js), or build: () => an object of three.js made in code (may be a promise)
//   only: name of one part of the model that is the whole object, without: [names of parts left out]
//   round: address of one cartridge with the parts case, primer, bullet and case_fired, placed where the pose wants rounds
//   parts: [{ id: name of the part in the model, name, group, note, away: [x, y, z] metres it moves when the object is spread apart, in the coordinates of its parent,
//             whole: true = the cut does not open it, layer: 'markings' = writing that can be switched off }], none = the object has no list of parts
//   groups: { id: name } in the order of the list
//   width: half of the width in metres, how far the cut can go
//   mechanics: how it moves (see weapon/), adds the playback at the bottom
//   fill: { name, max, start, pose(n) } a slider that puts it into a pose, such as the number of rounds in a magazine
//   hands: { model: arms, grips: [...] see grips.js, skins: [...] other gloves, see skins.js, eyes: [x, y, z] where the eyes are, in metres from the weapon } shows how it is held and lets the grips be changed
//   side: 'Left' | 'Right' | 'Top' | 'Front' | 'Back' where it is seen from first
// }
export const WEAPONS = [];
