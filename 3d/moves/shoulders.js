// The hands of first person hang on the eyes. When a move throws the trunk around under them, the shoulders go away from the hands and the arms are stretched or folded like a hinge. So both hands go with the shoulders.
//   const arms = shoulders();  arms.from(p) before a move turns the chest, arms.follow(p, b.size, share) after it
const { sin, cos } = Math;
// Where the upper end of a trunk turned like this is over its lower one, as a share of its length
function top(to, { pitch, yaw, roll }) { const x = -sin(roll), z = cos(roll) * sin(pitch); to.x = x * cos(yaw) + z * sin(yaw); to.y = cos(roll) * cos(pitch); to.z = z * cos(yaw) - x * sin(yaw); }

export const shoulders = () => {
  const was = { x: 0, y: 0, z: 0 }, is = { x: 0, y: 0, z: 0 };
  return {
    from(p) { top(was, p.chest); },
    follow(p, { at }, share = 1) {
      const long = (at.head.y - at.arm_R.y) * share;
      top(is, p.chest);
      for (const n in is) p.hands[n] -= (is[n] - was[n]) * long;
    }
  };
};
