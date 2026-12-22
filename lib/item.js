// Preview of a single item: its parts hang on an invisible dummy in the idle pose
const FIGURE = {
  hips: [0, 0.72, 0], spine: [0, 0.72, 0], head: [0, 1.88, 0.3],
  weapon: [0, 1.2, 0], shield: [0, 1.2, 0]
};
for (const [side, s] of [['L', 1], ['R', -1]]) Object.assign(FIGURE, {
  ['upperArm' + side]: [s * 0.8, 1.56, 0], ['foreArm' + side]: [s * 0.8, 1.06, 0], ['hand' + side]: [s * 0.8, 0.57, 0], ['fingers' + side]: [s * 0.8, 0.355, 0],
  ['thigh' + side]: [s * 0.33, 0.62, 0], ['shin' + side]: [s * 0.33, 0.35, 0], ['foot' + side]: [s * 0.33, 0.1, 0]
});

// stand: { x: multiple of the sideways spacing, y: shift up }
export const asItem = item => ({
  anims: {
    'Turns': t => ({ item: [0, t * 0.6, 0], move: [0, Math.sin(t * 1.5) * 0.04, 0] }),
    'Idle': () => ({})
  },
  labels: { item: 'Whole item' },
  view: { cam: [1.6, 2.2, 4.2], target: [0, 1.1, 0] },
  build(kit) {
    const { x = 1, y = 0 } = item.stand ?? {}, center = kit.bone(kit.root, 'item'), groups = {};
    item.parts(kit, name => {
      const p = FIGURE[name];
      return groups[name] ??= kit.group(center, p[0] * x, p[1] + y, p[2]);
    });
    return { rootBone: 'item' };
  },
  ...item
});
