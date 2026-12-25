// What bullets do to materials. Names are those of marks.js, what is not here stops every bullet.
//   passes(MATTER.wood, 0.03, 332, { mass: 0.008, radius: 0.0045 })   speed behind it in m/s, 0 = it stays inside
// strength = pressure in Pa that a bullet works against all the way through, most = m, whatever is thicker stops it (cover has to stay cover), thin = m, thickness of a sheet that has only one side
export const MATTER = {
  paper: { strength: 2.5e7, most: 0.05, thin: 0.0003 },
  cloth: { strength: 2.5e7, most: 0.05, thin: 0.001 },
  wood: { strength: 2.7e7, most: 0.25, thin: 0.01 },
  plastic: { strength: 6e7, most: 0.08, thin: 0.003 },
  metal: { strength: 3e9, most: 0.012, thin: 0.0015 }
};
// way = m of the material on the way of the bullet
export function passes(matter, way, speed, { mass, radius }) {
  if (!matter || way > matter.most) return 0;
  const left = speed * speed - 2 * matter.strength * Math.PI * radius * radius * way / mass;
  return left > 30 * 30 ? Math.sqrt(left) : 0;   // slower than that it only gets stuck
}
