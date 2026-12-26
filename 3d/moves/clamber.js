// How the dead get onto things, over them and down again. Called by undead.js after the walk, the crawl or the spider has written its pose: that one is still there at both ends, between them the body goes along the thing.
//   one.mount = { k: 0 to 1 how far it is, high: m from where it stands up to the top, edge: m from its middle to the front of the thing, far: m it gets from where it began, over: it goes over a narrow thing and stands behind it again, deep: m that one is deep }. high < 0 = down from a thing, only for those that crawl or go on all fours: edge is where it ends then
// The game brings one.position along: mountAt(one.mount) = { y, z } m up and to the front from where it began. It goes up first and only then to the front, down only when it is past the edge, so whoever is stopped on the way is beside the thing or on it, never inside. Runs in Node
// Ways: a low thing is stepped onto, one leg is hauled after the other. A higher one is seized with both hands, the belly goes over the edge, the feet scrape along the front, a knee comes up. Over a sill it goes on with the head first and falls in. One that crawls pulls itself up by its arms and goes down with the head first, the legs slide after it. The spider runs up the front on all fours. A dog leaps, its pose is in hound.js.
// Who falls by itself (one.position.y goes down) throws its arms up, lands in its knees and catches itself with its hands
import * as THREE from 'three';

const { sin, cos, min, max, abs, acos, atan2, hypot, PI, exp } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
export const LEAP = [0.24, 0.56];   // when one that leaps up (`leap: true`, dogs) leaves the ground and how long it is in the air, shares of k
export const LOW = 0.6;   // m up to which it only steps onto it

export function mountAt({ k, high, far, over = false, leap = false }) {
  if (leap) { const t = max(0, min(1, (k - LEAP[0]) / LEAP[1])); return { y: high * soft(t * 1.8) + 0.24 * sin(PI * t), z: far * t ** (1 + 0.45 * high) }; }
  if (high < 0) return { y: high * soft((k - 0.38) / 0.42), z: far * soft(k / 0.8) };
  return over ? { y: 0, z: far * soft((k - 0.36) / 0.5) } : { y: high * soft((k - 0.28) / 0.34), z: far * soft((k - 0.56) / 0.34) };
}
// Smoothly through [k, value, value, ...]
export function track(keys, k) {
  if (k <= keys[0][0]) return keys[0].slice(1);
  if (k >= keys.at(-1)[0]) return keys.at(-1).slice(1);
  let i = 0;
  while (keys[i + 1][0] < k) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = (k - a[0]) / h, u = t * t, w = u * t;
  // Nothing goes past a key: where the way turns back it stands still for a moment
  const slope = (j, n) => { const p = keys[j - 1], q = keys[j], r = keys[j + 1]; if (!p || !r) return 0; const m = (q[n] - p[n]) / (q[0] - p[0]), o = (r[n] - q[n]) / (r[0] - q[0]); return m * o <= 0 ? 0 : 2 * m * o / (m + o); };
  return a.slice(1).map((_, n) => (2 * w - 3 * u + 1) * a[n + 1] + (w - 2 * u + t) * h * slope(i, n + 1) + (3 * u - 2 * w) * b[n + 1] + (w - u) * h * slope(i + 1, n + 1));
}

// tools = what undead.js moves limbs with: foot, hand, pole, palm are what leg() and arm() read
export function createClamber({ at, P, Q, foot, hand, pole, palm, arm, leg, two, along, upper, lower, ankle }) {
  const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), e = new THREE.Euler(), was = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, knee = new THREE.Vector3(), front = new THREE.Vector3(), SIDES = [['R', 1], ['L', -1]], UPPER = ['head', 'arm_R', 'fore_R', 'hand_R', 'arm_L', 'fore_L', 'hand_L'];
  const base = { hand_R: new THREE.Vector3(), hand_L: new THREE.Vector3(), foot_R: new THREE.Vector3(), foot_L: new THREE.Vector3() }, turned = { R: new THREE.Quaternion(), L: new THREE.Quaternion() };
  let time = 0, before = null, speed = 0, air = 0, dip = 0, dive = 0;
  // The hips and the trunk go there, so much of the way. pitch = rad the trunk is bent to the front, 0 = upright. What hangs on the trunk comes along, the head keeps looking ahead
  function trunk(x, y, z, pitch, roll, yaw, share, lifts = 0.8) {
    for (const [s] of SIDES) { base['foot_' + s].copy(P['foot_' + s]); turned[s].copy(Q['foot_' + s]); }
    was.p.copy(P.chest); was.q.copy(Q.chest);
    P.pelvis.lerp(v.set(x, y, z), share);
    Q.pelvis.slerp(q.setFromEuler(e.set(-pitch * 0.92, yaw * 0.5, roll, 'YXZ')), share);
    P.chest.copy(at.chest).applyQuaternion(Q.pelvis).add(P.pelvis);
    Q.chest.slerp(q.setFromEuler(e.set(-pitch * 1.08, yaw, roll * 0.6, 'YXZ')), share);
    r.copy(was.q).invert().premultiply(Q.chest);
    for (const n of UPPER) { P[n].sub(was.p).applyQuaternion(r).add(P.chest); Q[n].premultiply(r); }
    Q.head.slerp(q.copy(Q.chest).multiply(w4.setFromEuler(e.set(min(1.05, pitch * lifts), -yaw * 0.6, sin(time * 5) * 0.08 - roll * 0.5, 'YXZ'))), share);
    for (const [s] of SIDES) base['hand_' + s].copy(P['hand_' + s]);
  }
  const w4 = new THREE.Quaternion();
  // `hand` is where the wrist should be, fingers along `palm`. The elbow keeps to the outside
  function grip(s, o, share, high = 0.2, flat = 0.9, keep = null, tucked = 0) {
    if (share <= 0.001 && !keep) return;
    w.copy(hand); hand.copy(base['hand_' + s]).lerp(w, share);
    if (keep) clear(hand, ...keep, 0.03);
    v.subVectors(P['fore_' + s], P['arm_' + s]).normalize();
    pole.set(o * 0.9, high, 0.55).normalize();
    if (tucked) pole.lerp(w.set(o * 0.8, -0.5, 0.35).applyQuaternion(Q.chest), tucked);   // head down: the elbows go to the hips
    pole.lerp(v, 1 - share).normalize();
    arm(s, 0.15, flat * share);
  }
  function stand(s, share, out, pitch, yaw, keep = null) {
    w.copy(foot); foot.copy(base['foot_' + s]).lerp(w, share);
    if (keep) clear(foot, ...keep, 0.07);
    leg(s, out, pitch, yaw);
    if (share < 1) Q['foot_' + s].slerp(turned[s], 1 - share);
  }

  // `p` is moved out of the thing the short way, `room` m from it. Y0 and D0 = where the figure is
  function clear(p, h, front, H, B, share, room) {
    const Y = p.y + h, d = front - p.z, up = H + room - Y, out = d + room, behind = B + room - d;
    if (up <= 0 || out <= 0 || behind <= 0) return;
    if (up < out && up < behind) p.y += up * share; else if (out < behind) p.z += out * share; else p.z -= behind * share;
  }
  // --- Onto a thing and over it. Y and D of all keys: m over the ground it came from, m behind the front edge of the thing
  function climb(one, m, side) {
    const { k, over = false } = m, S = one.scale, H = m.high / S, E = m.edge / S, F = m.far / S - E, B = (m.deep ?? 0.3) / S, wild = one.manner.wild ?? 0.3, at0 = mountAt(m), g = at0.z / S, h = at0.y / S, z = d => g - E - d, y = Y => Y - h;
    const low = !over && H <= LOW, share = soft(k / 0.13) * soft((1 - k) / (low ? 0.25 : 0.17)), scrape = sin(time * (9 + 5 * wild)), heave = sin(time * 6.5) * soft((k - 0.12) / 0.1) * soft((0.55 - k) / 0.1), ground = max(0, H - 0.98);   // m it has to jump up to the edge
    const keep = [h, g - E, H, over ? B : 9, soft(k / 0.07)];
    let keys, lead, rear, hands;
    if (low) {
      // [k, hips Y, D, pitch, roll]
      keys = [[0, 0.9, -E, 0.25, 0], [0.24, 0.88, -E + 0.02, 0.3, -0.16], [0.44, 0.88 + H * 0.12, -0.06, 0.62, -0.05], [0.64, H + 0.76, 0.1, 0.72, 0.12], [0.8, H + 0.84, F - 0.04, 0.42, 0.06], [1, H + 0.9, F, 0.25, 0]];
      // [k, foot Y, D, toes down]
      lead = [[0, ankle, -E, 0], [0.18, H * 0.7 + 0.1, -E - 0.05, 0.5], [0.3, H + 0.2, -0.05, 0.1], [0.42, H + ankle, 0.14, 0], [0.78, H + ankle, 0.14, 0], [1, H + ankle, F, 0]];
      rear = [[0, ankle, -E - 0.08, 0], [0.42, ankle, -E - 0.08, 0.1], [0.52, 0.16, -E - 0.06, 0.8], [0.66, H + 0.06, -0.1, 1], [0.78, H + 0.13, 0.04, 0.8], [0.9, H + ankle, F - 0.04, 0.1], [1, H + ankle, F, 0]];
    } else if (over) {
      const f = F;
      keys = [[0, 0.9, -E, 0.25, 0], [0.12, 0.86, -E + 0.02, 0.62, 0], [0.26, H - 0.05, -0.2, 0.95, 0.1], [0.38, H + 0.17, -0.02, 1.4, 0.16], [0.52, H + 0.14, B * 0.7, 1.95, 0.22], [0.66, 0.66, B + 0.2, 2.05, 0.16], [0.78, 0.4, f - 0.3, 1.25, 0.06], [0.88, 0.62, f - 0.08, 0.85, 0], [1, 0.9, f, 0.25, 0]];
      lead = [[0, ankle, -E, 0], [0.16, ankle, -E, 0.3], [0.28, H * 0.5, -0.12, 0.9], [0.42, H + 0.02, -0.3, 1.2], [0.56, H + 0.32, -0.06, 1.3], [0.67, H * 0.72, B + 0.1, 1], [0.76, ankle + 0.05, f - 0.42, 0.7], [0.82, ankle, f - 0.3, 0.2], [1, ankle, f, 0]];
      rear = [[0, ankle, -E - 0.05, 0], [0.2, ankle, -E - 0.02, 0.6], [0.36, H * 0.4, -0.14, 1], [0.52, H * 0.8, -0.32, 1.3], [0.66, H + 0.12, B * 0.4, 1.3], [0.78, H * 0.45, B + 0.14, 1.1], [0.88, ankle + 0.02, f - 0.24, 0.4], [1, ankle, f, 0]];
      hands = [[0, H, 0.02], [0.12, H + 0.035, 0.05], [0.24, H + 0.035, 0.08], [0.33, H + 0.05, B + 0.22], [0.42, H - 0.1, B + 0.5], [0.56, 0.2, B + 0.62], [0.68, 0.045, B + 0.72], [0.84, 0.045, B + 0.76], [0.95, 0.4, f + 0.2], [1, 0.8, f + 0.2]];
    } else {
      const top = H + 0.17;
      keys = [[0, 0.9, -E, 0.25, 0], [0.13, 0.86 + ground, -E + 0.02, 0.6, 0], [0.32, mix(0.86 + ground, top, 0.55), -0.24, 0.85, 0.1], [0.47, top, -0.05, 1.32, 0.2], [0.62, H + 0.42, 0.06, 1.22, 0.16], [0.76, H + 0.56, F - 0.14, 1.02, 0], [0.88, H + 0.76, F - 0.03, 0.55, 0], [1, H + 0.9, F, 0.25, 0]];
      lead = [[0, ankle, -E, 0], [0.13, ankle + ground, -E, 0.6], [0.24, max(ankle, H - 0.72), -0.11, 0.9], [0.38, max(ankle + 0.1, H - 0.5), -0.12, 0.9], [0.49, H + 0.02, -0.12, 0.8], [0.59, H + ankle + 0.04, 0.1, 0.3], [0.8, H + ankle, 0.14, 0], [0.92, H + ankle, F - 0.02, 0], [1, H + ankle, F, 0]];
      rear = [[0, ankle, -E - 0.05, 0], [0.18, ankle + ground, -E - 0.03, 0.7], [0.32, max(ankle, H - 0.66), -0.12, 0.9], [0.5, H - 0.6, -0.14, 1], [0.64, H - 0.16, -0.2, 1.2], [0.75, H + 0.12, -0.08, 1.1], [0.85, H + ankle + 0.04, F - 0.16, 0.5], [1, H + ankle, F, 0]];
      hands = [[0, H, 0], [0.12, H + 0.035, 0.07], [0.38, H + 0.035, 0.1], [0.52, H + 0.035, 0.42], [0.74, H + 0.035, F + 0.2], [0.86, H + 0.3, F + 0.22], [1, H + 0.8, F + 0.2]];
    }
    const [Y, D, pitch, roll] = track(keys, k);
    trunk(-side * roll * 0.25, y(Y + 0.025 * heave), z(D), pitch + 0.05 * heave, -side * roll, side * roll * 0.8, share, over ? 0.55 : 0.8);
    const tugs = soft((k - 0.18) / 0.06) * soft(((over ? 0.38 : 0.5) - k) / 0.08);   // the feet look for a hold on the front
    for (const [s, o] of SIDES) {
      const first = o === side, [Yf, Df, down] = track(first ? lead : rear, k), aside = first ? 0.2 * soft((k - 0.3) / 0.14) * soft(((over ? 0.75 : 0.72) - k) / 0.14) : 0;
      foot.set(o * (0.14 + (low ? 0 : aside)), y(Yf + (low ? 0 : 0.09 * tugs * scrape * (first ? 1 : -1))), z(Df));
      stand(s, share, o * (low ? 0.25 : 0.35 + 2 * soft((k - 0.12) / 0.1) * soft((0.86 - k) / 0.14)), -down, -o * 0.25, keep);
      if (!hands) {   // a low one: the arms only fly out for balance
        hand.copy(base['hand_' + s]); hand.x += o * 0.16; hand.y += first ? 0.02 : 0.16; grip(s, o, 0.8 * share * soft((k - 0.1) / 0.2) * soft((0.9 - k) / 0.2), -0.2, 0); continue;
      }
      // One hand is there before the other, and they go on one after another
      const [Yh, Dh] = track(hands, max(0, k - (first ? 0 : 0.035))), slaps = first ? soft(k / 0.09) : soft((k - 0.045) / 0.09), moves = over ? 0 : hump(k, first ? 0.45 : 0.57, 0.08) * 0.13;
      hand.set(o * mix(0.21, 0.25, k), y(Yh + moves), z(Dh));
      palm.set(-o * 0.12, over && k > 0.34 && k < 0.58 ? -0.8 : -0.12, -1);
      grip(s, o, slaps * soft(((over ? 0.93 : 0.86) - k) / 0.12), mix(0.1, 0.75, soft((k - 0.2) / 0.2)), 0.9, keep, over ? soft((k - 0.27) / 0.1) : 0);
    }
    return share * (0.25 + 0.3 * abs(heave));
  }
  const hump = (k, a, wide) => { const d = abs(k - a) / wide; return d < 1 ? 0.5 + 0.5 * cos(PI * d) : 0; };

  // --- By the arms alone, the legs are only dragged
  function haul(one, m, side) {
    const { k } = m, S = one.scale, H = m.high / S, E = m.edge / S, F = m.far / S - E, at0 = mountAt(m), g = at0.z / S, h = at0.y / S, z = d => g - E - d, y = Y => Y - h, share = soft(k / 0.12) * soft((1 - k) / 0.14), up = max(0, H - 0.95), heave = sin(time * 6) * soft((k - 0.2) / 0.1) * soft((0.75 - k) / 0.1);
    const [Y, D, pitch] = track([[0, 0.13, -E - 0.5, 1.45], [0.2, 0.17 + up * 0.4, -max(0.34, E - 0.1), 0.62], [0.36, max(0.2, H - 0.62), -0.25, 0.3], [0.56, max(0.26, H - 0.2), -0.17, 0.55], [0.72, H + 0.1, -0.08, 1.2], [0.86, H + 0.13, F - 0.52, 1.42], [1, H + 0.13, F - 0.5, 1.45]], k);
    trunk(side * 0.05 * heave, y(Y + 0.03 * heave), z(D), pitch, side * 0.12 * heave, -side * 0.16 * heave, share, 0.7);
    for (const [s, o] of SIDES) {
      const first = o === side, [Yh, Dh] = track([[0, H * 0.5, -0.06], [0.16, H + 0.035, 0.05], [0.44, H + 0.035, 0.08], [0.6, H + 0.035, 0.34], [0.84, H + 0.035, F + 0.12], [1, H + 0.035, F + 0.14]], max(0, k - (first ? 0 : 0.06)));
      hand.set(o * 0.24, y(Yh + hump(k, first ? 0.5 : 0.6, 0.08) * 0.1), z(Dh)); palm.set(-o * 0.12, -0.1, -1);
      grip(s, o, (first ? soft(k / 0.14) : soft((k - 0.06) / 0.14)) * soft((1 - k) / 0.14), mix(0.2, 0.8, soft((k - 0.3) / 0.2)), 0.9, [h, g - E, H, 9, soft(k / 0.07)]);
      // They lie behind it until there is nothing under them, then they hang and are drawn over the edge
      const free = soft((Y - 0.3) / 0.5), lies = soft((k - 0.66) / 0.3);
      foot.set(o * 0.15 + 0.03 * heave, y(mix(mix(0.09, max(0.09, Y - 0.82), free), H + 0.02, lies)), z(mix(mix(D - 0.72, D - 0.14 - 0.05 * heave * o, free), D - 0.8, lies)));
      stand(s, share, o * 0.5, -1.2, -o * 0.3, [h, g - E, H, 9, soft(k / 0.07)]);
    }
    return share * (0.3 + 0.25 * abs(heave));
  }

  // --- On all fours along the ground, up the front, over the top. Everything has its place on that line, `s` m from the foot of the thing
  const spot = { y: 0, d: 0 }, ahead = { y: 0, d: 0 };
  function line(s, H, B, over, out) {
    if (H < 0) { out.y = max(H, min(0, -s)); out.d = s <= 0 ? s : max(0, s + H); } else if (s <= 0) { out.y = 0; out.d = s; } else if (s <= H) { out.y = s; out.d = 0; } else if (!over || s <= H + B) { out.y = H; out.d = s - H; } else if (s <= 2 * H + B) { out.y = 2 * H + B - s; out.d = B; } else { out.y = 0; out.d = s - 2 * H; }
    return out;
  }
  function scuttle(one, m) {
    const { k, over = false } = m, S = one.scale, H = m.high / S, E = m.edge / S, F = m.far / S - E, B = (m.deep ?? 0.3) / S, at0 = mountAt(m), g = at0.z / S, h = at0.y / S, share = soft(k / 0.12) * soft((1 - k) / 0.14), s0 = mix(-E, F + (over ? 2 : 1) * abs(H), soft(k) * 0.35 + k * 0.65);
    const a = line(s0 + 0.32, H, B, over, ahead), ay = a.y, ad = a.d, b = line(s0 - 0.34, H, B, over, spot), dy = ay - b.y, dd = ad - b.d, far = hypot(dy, dd) || 1, ny = dd / far, nd = -dy / far, lean = atan2(dd, dy);   // n = away from the thing
    const hips = [b.y + dy * 0.2 + ny * 0.36, b.d + dd * 0.2 + nd * 0.36], stride = 0.3;
    trunk(0, hips[0] - h, g - E - hips[1], lean, 0.1 * sin(s0 * 9), 0.2 * sin(s0 * 9), share, 0.75);
    for (const [s, o] of SIDES) for (const arms of [true, false]) {
      // A limb keeps its hold while the body passes it, two across from each other go at once
      const shift = (o > 0) === arms ? 0 : 0.5, u = s0 / stride + shift, n = Math.floor(u), t = soft((u - n - 0.45) / 0.55), place = (n + t - shift + 0.5) * stride + (arms ? 0.36 : -0.4), lift = sin(PI * t) * 0.12 + (arms ? 0.045 : ankle), c = line(place, H, B, over, spot), cy = c.y, cd = c.d, c2 = line(place + 0.04, H, B, over, ahead), ty = c2.y - cy, td = c2.d - cd, l = hypot(ty, td) || 1, oy = td / l, od = -ty / l;
      const X = o * (arms ? 0.34 : 0.33), Yp = cy + oy * lift - h, Zp = g - E - (cd + od * lift);
      if (arms) { hand.set(X, Yp, Zp); palm.set(o * 0.25, ty / l, -td / l); w.copy(hand); hand.copy(base['hand_' + s]).lerp(w, share); pole.set(o * 0.9, ny, -nd).normalize(); arm(s, 0, share, -o); } else {
        const thigh = 'thigh_' + s, shin = 'shin_' + s, sole = 'foot_' + s;
        foot.copy(base[sole]).lerp(w.set(X, Yp, Zp), share);
        P[thigh].copy(at[thigh]).applyQuaternion(Q.pelvis).add(P.pelvis);
        two(P[thigh], foot, pole.set(o * 0.8, ny, -nd).normalize(), upper, lower, knee);
        front.copy(knee).sub(P[thigh]).addScaledVector(v.subVectors(foot, P[thigh]).normalize(), -v.dot(w.subVectors(knee, P[thigh]))).normalize();
        along(Q[thigh], P[thigh], knee, front); P[shin].copy(knee); along(Q[shin], knee, foot, front); P[sole].copy(foot);
        Q[sole].setFromEuler(e.set(-0.42 + atan2(ty, td), -o * 0.55, 0, 'YXZ')).slerp(turned[s], 1 - share);
      }
    }
    return share * 0.35;
  }

  // Without legs, with the head first down from an edge
  function slither(one, m, side) {
    const { k } = m, S = one.scale, H = m.high / S, E = m.edge / S, F = m.far / S - E, at0 = mountAt(m), g = at0.z / S, h = at0.y / S, share = soft(k / 0.14) * soft((1 - k) / 0.14), s0 = mix(-E, F - H, mix(k, soft(k), 0.5)) - 0.5, wave = sin(time * 7);
    const a = line(s0 + 0.36, H, 0, false, ahead), ay = a.y, ad = a.d, b = line(s0 - 0.3, H, 0, false, spot), dy = ay - b.y, dd = ad - b.d, far = hypot(dy, dd) || 1, ny = dd / far, nd = -dy / far, bump = 0.13 + 0.12 * (1 - far / 0.66) ** 0.5;
    const hips = b.y + dy * 0.45 + ny * bump, D = b.d + dd * 0.45 + nd * bump;
    trunk(0, hips - h, g - E - D, min(atan2(dd, dy), acos(max(-1, min(1, (H + 0.2 - hips) / 0.62)))), 0.12 * wave * share, 0.1 * wave, share, 0.6);
    for (const [s, o] of SIDES) {
      const c = line(s0 + 1.02 + 0.13 * wave * o, H, 0, false, spot); hand.set(o * 0.25, c.y + 0.05 - h, g - E - c.d - (c.y > H + 0.01 && c.y < 0 ? 0.05 : 0)); palm.set(0, -dy < 0.3 * far ? -0.1 : -0.7, -1);
      grip(s, o, share, 0.4, 0.8);
      // The legs stay straight and turn over the edge
      const f = line(s0 - 0.8, H, 0, false, spot), off = max(0.05, D - f.d), flat = atan2(f.y + 0.09 - hips, off), rises = max(flat, mix(flat, atan2(0.12 - hips, max(D, 0.05)), soft(D / 0.3)));
      foot.set(o * 0.16, hips + 0.86 * sin(rises) - h, g - E - D + 0.86 * cos(rises));
      stand(s, share, o * 0.6, -1.2, -o * 0.4);
    }
    return 0.35 * share;
  }

  // --- Down: nothing under the feet, then the knees take it
  function fall(one, dt, crawls, side) {
    if (air < 0.01 && dip < 0.01 && dive < 0.01) return 0;
    if (crawls) {   // the arms go first
      const share = max(air, min(1, dip * 2));
      trunk(P.pelvis.x, P.pelvis.y + 0.16 * air, P.pelvis.z, 1.45 + 0.5 * air, side * 0.2 * air, 0, share, 0.5);
      for (const [s, o] of SIDES) { hand.set(o * 0.26, 0.05 - 0.25 * air, -0.5); palm.set(0, -0.6 * air, -1); grip(s, o, air, 0.6); foot.copy(base['foot_' + s]); foot.y += 0.32 * air; stand(s, 1, o * 0.6, -1.2, -o * 0.4); }
      return 0.4 * share;
    }
    const d = min(0.46, dip), pitch = -e.setFromQuaternion(Q.pelvis, 'YXZ').x;
    trunk(P.pelvis.x, P.pelvis.y - d, P.pelvis.z + 0.32 * d, pitch + 1.9 * d - 0.12 * air, side * 0.1 * air, 0, 1, 0.75);
    for (const [s, o] of SIDES) {
      const first = o === side;
      foot.copy(base['foot_' + s]); foot.x += o * 0.06 * (air + 2 * d); foot.y += air * (first ? 0.05 : 0.2); foot.z += air * (first ? -0.16 : 0.2);
      leg(s, o * (0.2 + 1.2 * d), -0.5 * air - (first ? 0 : 0.6 * d), -o * 0.25);
      const catches = soft((d - 0.2) / 0.16);
      hand.copy(base['hand_' + s]); hand.x += o * 0.22 * air; hand.y += 0.34 * air; w.set(o * 0.3, 0.06, -0.44); hand.lerp(w, catches); palm.set(0, -0.15, -1);
      grip(s, o, max(air * 0.9, catches), -0.1, catches);
    }
    return 0.5 * max(air, d * 2);
  }

  return {
    reset() { before = null; speed = air = dip = dive = 0; time = Math.random() * 10; },
    // After the pose of its walk. Gives how far the mouth opens
    step(one, dt, side) {
      time += dt;
      const { y } = one.position, { gait } = one.manner, gone = before === null ? 0 : y - before, m = one.mount;
      before = y;
      const down = m || gait === 'spider' || abs(gone) > 0.7 ? 0 : max(0, -gone / dt / one.scale);
      if (speed > 1.7 && down < speed * 0.4) dive = min(4.6, max(1.2, (speed - 1.2) * 1.5));   // m/s the hips go on
      speed = down;
      air += ((down > 1.1 ? 1 : 0) - air) * (1 - exp(-dt * (down > 1.1 ? 11 : 16)));
      dive -= (dip * 95 + dive * 13) * dt; dip = max(0, dip + dive * dt); if (!dip) dive = max(0, dive);
      if (m) return gait === 'spider' ? scuttle(one, m) : gait === 'crawl' ? m.high < 0 ? slither(one, m, side) : haul(one, m, side) : climb(one, m, side);
      return gait === 'spider' ? 0 : fall(one, dt, gait === 'crawl', side);
    }
  };
}
