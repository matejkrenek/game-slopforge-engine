// Objects of the project for the Objects view, added by extend({ weapons: [...] }): weapons, their magazines and rounds, anything else worth a close look. One object:
// {
//   id, name,
//   folder: name of the folder it is in, in the order in which folders first come here. The first folder is open at first. Things without one are below the folders
//   row: { table, id } the row of the game with its `shown`, for the eye in the list, see lib/shown.js. Without it the row with the same id in the table 'weapons'
//   model: address of a finished model (see models.js), or build: () => an object of three.js made in code (may be a promise)
//   only: name of one part of the model that is the whole object, without: [names of parts left out]
//   round: address of one cartridge with the parts case, primer, bullet and case_fired, placed where the pose wants rounds
//   parts: [{ id: name of the part in the model, name, group, note, away: [x, y, z] metres it moves when the object is spread apart, in the coordinates of its parent,
//             whole: true = the cut does not open it, layer: 'markings' = writing that can be switched off }], none = the object has no list of parts
//   groups: { id: name } in the order of the list
//   width: half of the width in metres, how far the cut can go
//   mechanics: how it moves (see weapon/), adds the playback at the bottom
//   shooting: how it shoots, the same data as for firearm.js: adds recoil, fire, smoke, flying cases and sound to the playback. Needs mechanics and round
//   fill: { name, max, start, pose(n) } a slider that puts it into a pose, such as the number of rounds in a magazine, only without mechanics
//   hands: { model: arms, grips: [...] see grips.js, skins: [...] other gloves, see skins.js, eyes: [x, y, z] where the eyes are, in metres from the weapon } shows how it is held and lets the grips be changed
//   attachments: [{ id, name, options: [{ id, name,
//     build: () => the thing (may be a promise), its zero is where it is fixed; parent: name of the part it is fixed to, at: [x, y, z] metres from the zero of that part,
//     hide: [names of parts it takes the place of], grips: [grips, see grips.js, that take the place of those with the same id while it is on, for example another hold of the left hand], pose: what it changes in shooting.pose, such as { sight, relief }, see hold() in person.js, eye: as below }] }] things to choose from, for example sights.
//     device: what a suppressor, compensator or brake does to a shot, see muzzle-device.js, needs shooting.body, with muzzle: name of the empty node where it ends, sound: id of the sound of a shot through it, none = that of the weapon, also: id of a sound heard with it.
//     beam: a laser or a light, see beams.js.
//     The same options go to gun.attach() of firearm.js, there `on: false` = it is not on the weapon yet, only shown there
//   finishes: [{ id, name, ... }] paints to choose from, see put() in coat.js, with coat: options of createCoat(). Things from attachments get them too
//   eye: { at: [x, y, z] the middle of the sight, far: metres from it to the eye } adds a button that looks through the sight
//   moves: { list: [{ id, name, group }], play: async (id, { slot: option that is on }) => run from take.js } what hands do with it in the game, needs mechanics, shooting and hands: every one can be played and is recorded anew each time, so it may differ
//   live: async () => ({ root, size: [w, h, d] metres, at: Vector3 where it stands now, moves: [{ id, name, group }], play(id), update(dt),
//     shoot(from, way): a click into the picture, Vector3 of the eye and of the way, may be left out; note: text shown under it, what the object says about itself now,
//     targets: [mesh] parts of it that bullets meet, each with userData.part = its name, adds the switch Hitboxes, partOf: part => ({ name, note }) what it is called there and what is said about it, such as how much a hit takes, both may be left out;
//     choices: [{ name, options: [{ id, name }], get: () => id, pick(id), first: true = above the animations }] }) instead of a model: something that moves by itself, such as a figure. It goes on in one move until another is played,
//     the camera and the ground go with it. With one move only it just stands there and there is no list. Called once, then it is kept. Of the others only id, name and side mean anything with it
//   side: 'Left' | 'Right' | 'Top' | 'Front' | 'Back' where it is seen from first
// }
export const WEAPONS = [];
