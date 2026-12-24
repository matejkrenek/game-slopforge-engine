// Many boxes asked at once. Six sides of a box and two empty places are 64 bytes, one line of the processor's memory, and all boxes lie in a row:
// going through them takes a fraction of the time that objects spread over the memory do, and leaves nothing behind for the garbage collector.
//   const boxes = packBoxes([{ min, max }, ...]);  crosses(boxes, ax, ay, az, bx, by, bz)   does the way from a to b touch any of them
// They are copied: pack them again when one of them moves
export function packBoxes(list) {
  const out = new Float64Array(list.length * 8);
  list.forEach(({ min, max }, i) => { out[i * 8] = min.x; out[i * 8 + 1] = min.y; out[i * 8 + 2] = min.z; out[i * 8 + 4] = max.x; out[i * 8 + 5] = max.y; out[i * 8 + 6] = max.z; });
  return out;
}

export function crosses(boxes, ax, ay, az, bx, by, bz) {
  // Most of them are nowhere near, that is found out first
  const x0 = ax < bx ? ax : bx, x1 = ax < bx ? bx : ax, y0 = ay < by ? ay : by, y1 = ay < by ? by : ay, z0 = az < bz ? az : bz, z1 = az < bz ? bz : az;
  for (let i = 0; i < boxes.length; i += 8) {
    if (x1 < boxes[i] || x0 > boxes[i + 4] || z1 < boxes[i + 2] || z0 > boxes[i + 6] || y1 < boxes[i + 1] || y0 > boxes[i + 5]) continue;
    let from = 0, to = 1;
    if (x1 - x0 > 1e-9) { const k = 1 / (bx - ax), s = (boxes[i] - ax) * k, e = (boxes[i + 4] - ax) * k; from = Math.max(from, Math.min(s, e)); to = Math.min(to, Math.max(s, e)); }
    if (y1 - y0 > 1e-9) { const k = 1 / (by - ay), s = (boxes[i + 1] - ay) * k, e = (boxes[i + 5] - ay) * k; from = Math.max(from, Math.min(s, e)); to = Math.min(to, Math.max(s, e)); }
    if (z1 - z0 > 1e-9) { const k = 1 / (bz - az), s = (boxes[i + 2] - az) * k, e = (boxes[i + 6] - az) * k; from = Math.max(from, Math.min(s, e)); to = Math.min(to, Math.max(s, e)); }
    if (from <= to) return true;
  }
  return false;
}
