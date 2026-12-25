// One posture of a figure as plain numbers, and how two of them are mixed. Everything is seen from the figure: metres, radians, x to its right, y up, front to -Z, zero = on the ground under the eyes.
// Angles: pitch grows when the front goes up (a bow is negative), yaw to the left, roll to the left (the right side goes up)
//   eyes       where the head is besides the eyes of the person. Only somebody seen from the outside: the arms and the weapon go with it, the view of a player never does
//   pelvis, chest   how they are turned in space, not against each other: the back between them bends by itself. Where the pelvis is follows from the eyes and from these turns
//   head       turned besides where the person looks. It looks there whatever the chest does. free = 1: the angles are those in space, whatever the neck says. x = m to the right of the middle of the face is what looks where the person looks: 0.032 = the right eye
//   hands      how both hands with the weapon are moved and turned around the middle of the chest, on top of first person. Only from the outside too
//   whole      the body as it stands in this pose is turned around its middle, all of it with the legs, the head and the weapon, any angle: pitch, yaw, roll, axis = yaw of the front they are meant from. own = 0 to 1 how much its middle is at x, y, z
//              (m from the ground under the person) instead of hanging under the eyes, feet must be in the air then, rest = 1 the lowest part of it lies on the ground
//   R, L       a foot: x, z = the ankle of a flat foot, y = how high the lowest point of the sole is, pitch = the toes up (rolls over the heel) or the heel up (rolls over the ball), yaw, roll,
//              down = 1 it carries weight and stays where it is in the world, 0 it swings, slack = metres it may be from its place before it takes a step there,
//              out = where the knee goes to the side (0 = over the toes, positive = outwards), up = how much it looks up, for a foot that comes as high as the hip, kneel = 1 the knee is put on the ground, also when the ankle has to move a little for it, pivot = 0: x, y, z are the ankle itself and the foot only turns around it,
//              turns = 1: on the ground it turns on its ball with the pose instead of standing as it stood, limb = 1: the foot goes on in the line of the shin instead of the angles above, with the toes up by flex, for legs that are thrown high, bent = 1: the knee looks to bx, by, bz and not where the hip and the toes look
const turned = () => ({ pitch: 0, yaw: 0, roll: 0 }), placed = () => ({ x: 0, y: 0, z: 0, ...turned() }), foot = () => ({ ...placed(), down: 1, slack: 0.12, out: 0, up: 0, kneel: 0, pivot: 1, turns: 0, limb: 0, flex: 0, bent: 0, bx: 0, by: 0, bz: 0 });
export const createPose = () => ({ eyes: { x: 0, y: 0, z: 0 }, pelvis: turned(), chest: turned(), head: { ...turned(), x: 0, free: 0 }, hands: placed(), whole: { ...placed(), axis: 0, own: 0, rest: 0 }, R: foot(), L: foot() });
const EMPTY = createPose(), PLACES = Object.keys(EMPTY).map(k => [k, Object.keys(EMPTY[k])]);
export function copyPose(to, from) { for (const [k, keys] of PLACES) { const a = to[k], b = from[k]; for (const n of keys) a[n] = b[n]; } return to; }
export const clearPose = to => copyPose(to, EMPTY);
// Goes from `to` towards `from` by k
export function mixPose(to, from, k) {
  if (k <= 0) return to;
  if (k >= 1) return copyPose(to, from);
  for (const [name, keys] of PLACES) { const a = to[name], b = from[name]; for (const n of keys) a[n] += (b[n] - a[n]) * k; }
  return to;
}
// How far two of them are from each other: metres and radians of the parts that are seen to move, added up
const SEEN = PLACES.map(([name, keys]) => [name, keys.filter(n => ['x', 'y', 'z', 'pitch', 'yaw', 'roll'].includes(n))]);
export function farPose(a, b) { let sum = 0; for (const [name, keys] of SEEN) for (const n of keys) sum += Math.abs(a[name][n] - b[name][n]); return sum; }
