// The shoulders of somebody seen from the outside. A joint of the arm does not sit on the ribs: it hangs on the collarbone, and the shoulder blade slides over the back with it. So an arm that goes up takes its shoulder up,
// one that reaches ahead or across takes it forward, and what the hands are doing pulls or pushes it. The collarbone keeps its length and only turns around its inner end.
//   const girdle = createGirdle({ R: { root, joint }, L });      both seen from the chest, m
//   girdle.step('R', hand, dt, b)      hand = where the wrist is from the joint at rest, seen from the chest, m. b = what the person does, of moves/body.js. Returns how far the joint is from its rest, seen from the chest, m
//   girdle.clear()
// Only numbers and vectors of the shape { x, y, z }, so it runs in Node
import { glide } from './spring.js';

const { sin, cos, max, min, asin, hypot } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); };
// All in radians the collarbone turns. LOW = height of the arm from which the shoulder starts to go up
const UP = 0.62, LOW = -0.5, AHEAD = 0.21, ACROSS = 0.16, BACK = 0.2;
const RAISED = { up: 0.07, ahead: 0.04 }, STOCK = 1.5;   // over the sights: shoulders come up to the cheeks, the right one more, it takes the stock of a long weapon
const PULSE = 0.02, BREATH = 0.012;                      // for one aim a second: they shrug a little too far when the weapon comes up
const GIVE = 0.5, LONG = 1.2;                            // share of the way a shot pushes the hands that ends in the shoulders, all of it in the right one behind a stock
const TIME = { up: 0.13, ahead: 0.11 };                  // s behind the hands

export function createGirdle(places) {
  const sides = Object.fromEntries(Object.entries(places).map(([s, { root, joint }]) => {
    const x = joint.x - root.x, y = joint.y - root.y, z = joint.z - root.z;
    return [s, { o: s === 'R' ? 1 : -1, x, y, z, long: hypot(x, y, z), up: glide(TIME.up), ahead: glide(TIME.ahead), blow: glide(0.05), off: { x: 0, y: 0, z: 0 } }];
  }));
  return {
    step(side, hand, dt, { aim = 0, raising = 0, jolt = 0, rifle = false, time = 0 }) {
      const one = sides[side], { o, long, off } = one, far = hypot(hand.x, hand.y, hand.z) || 1, high = asin(max(-1, min(1, hand.y / far))), front = -hand.z / far, out = hand.x * o / far, stock = rifle && o > 0;
      let up = UP * soft((high - LOW) / (Math.PI / 2 - LOW)), ahead = front > 0 ? AHEAD * front * soft((far - 0.15) / 0.35) : BACK * front;
      ahead += out < 0 ? -out * ACROSS : 0;
      up += RAISED.up * aim * (stock ? STOCK : 1) + sin(time * 1.5 - 0.4) * BREATH * (1 - 0.6 * aim); ahead += RAISED.ahead * aim;
      up = one.up.step(up + raising * PULSE, dt);
      ahead = one.ahead.step(ahead, dt) - one.blow.step(jolt / long * (rifle ? stock ? LONG : 0 : GIVE), dt);
      // First up in the plane of the chest, then ahead around its long axis
      const x = one.x * o, a = x * cos(up) - one.y * sin(up), y = one.y * cos(up) + x * sin(up), b = a * cos(ahead) + one.z * sin(ahead), z = one.z * cos(ahead) - a * sin(ahead);
      off.x = (b - x) * o; off.y = y - one.y; off.z = z - one.z;
      return off;
    },
    clear() { for (const s of Object.values(sides)) { s.up.x = s.ahead.x = s.blow.x = null; s.off.x = s.off.y = s.off.z = 0; } }
  };
}
