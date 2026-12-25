// Maps of the project for the Maps view, added by extend({ maps: [...] }): places one can walk through, with everything that stops people and bullets in them. One map:
// {
//   id, name, folder: name of the folder it is in, optional
//   picture: address of a small picture for the list, optional
//   look: values of the picture that all maps share, see picture.js. Those of the place come over them
//   load: async () => ({                called once, then it is kept
//     place: made by createPlace(), see places.js
//     surround(gun): tells gun.target(mesh, surface, options) what bullets hit and gun.solid(mesh or box, surface) what cases fall on, the same as for a weapon in the game, see firearm.js
//     view: { from: [x, y, z], to: [x, y, z] } where the eyes are first and where they look
//     // All of the rest is optional, what is not there is not offered
//     start: [x, z] where one walks from, area: { min: [x, z], max: [x, z] }, spawns: [[x, z], ...] places where a round begins
//     ground: name of what is under the feet, floors: [{ ground, min: [x, z], max: [x, z] } or { ground, at: [x, z], r: 1 or [1, 2] }] where it is something else
//     veils: [{ min, max }] boxes that hide but do not stop
//     lines: [[[x, z, 'vault'], ...]] ways of the computer, the third value is what is done from there on
//     land: () => ({ spots: [[x, z], ...], problems: () => [text] }) where the computer goes and what is wrong with the map, called when it is first asked for
//     materials: { name: material } names for the list, those without one are called by their surface
//     person: options of createPerson() for the walk
//     bullets: [{ id, name, speed: m/s, mass: kg, radius: m, drag, pellets: { count, spread } }] what can be shot there
//     update(dt, { person }): goes on with whatever moves there, person = who walks, null = nobody
//     clear(): everything broken is whole again
//   })
// }
export const MAPS = [];
