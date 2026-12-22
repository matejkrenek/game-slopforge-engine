// Sheep: four legs, curly wool, face expressions. The model format is described in README.md
import * as THREE from 'three';

const { sin, cos, abs, max, sqrt, floor, PI } = Math;

const NEUTRAL = { smile: 0.03, open: 0, width: 0.1, browY: 0, brow: -0.1, eye: 1, cheek: 0.4, ear: 0, lookX: 0, lookY: 0 };
// Idle: a different small grimace every 2 seconds
const MOODS = [
  { smile: 0.06, width: 0.13, cheek: 0.9, ear: 0.2 },
  { lookX: 0.025, browY: 0.03, eye: 1.15, ear: 0.35 },
  { open: 0.03, width: 0.07, eye: 0.6, ear: -0.2 },
  { lookX: -0.025, brow: 0.2, eye: 0.8, ear: -0.1 }
];
const faces = {
  'Calm': t => {
    const n = floor(t / 2);
    return n % 2 ? MOODS[(n - 1) / 2 % MOODS.length] : {};
  },
  'Happy': t => ({ smile: 0.08, open: 0.04, width: 0.15, browY: 0.03, brow: -0.2, eye: 0.85, cheek: 1.3, ear: 0.4 + sin(t * 5) * 0.08 }),
  'Bleats': t => {
    const b = t % 2 < 1.3 ? sin(t % 2 / 1.3 * PI) : 0;
    return { smile: 0, open: b * (0.12 + sin(t * 45) * 0.02), width: 0.1, browY: b * 0.04, brow: -0.3, eye: 1 - b * 0.6, ear: -b * 0.4 };
  },
  'Chews': t => ({ smile: 0.03, open: max(0, sin(t * 7)) * 0.035, width: 0.09 + cos(t * 7) * 0.015, eye: 0.65, cheek: 0.8 + sin(t * 7) * 0.4 }),
  'Angry': t => ({ smile: -0.05, width: 0.12, browY: -0.02, brow: 0.55, eye: 0.7, cheek: 0.2, ear: -0.45 + sin(t * 14) * 0.03 }),
  'Sad': () => ({ smile: -0.06, width: 0.09, browY: 0.03, brow: -0.6, eye: 0.7, cheek: 0, ear: -0.6, lookY: -0.02 }),
  'Terrified': t => ({ smile: -0.03, open: 0.11, width: 0.07, browY: 0.055, brow: -0.35, eye: 1.4, cheek: 0, ear: 0.6 + sin(t * 25) * 0.05 })
};

// Legs: [prefix of the bone names, side]
const LEGS = [['front', 'L'], ['front', 'R'], ['back', 'L'], ['back', 'R']];
const leg = (out, [part, side], upper, knee, hoof = -(upper + knee)) => {
  out[part + 'Leg' + side] = [upper, 0, 0];
  out[part + 'Shin' + side] = [knee, 0, 0];
  out[part + 'Hoof' + side] = [hoof, 0, 0];
};
const crouch = (out, a) => {
  for (const l of LEGS) leg(out, l, -a, 2 * a);
  out.move = [0, -0.63 * (1 - cos(a)), 0];
  return out;
};
const rest = t => ({
  neck: [sin(t * 1.6) * 0.03, sin(t * 0.5) * 0.2, 0],
  head: [sin(t * 1.6 + 0.6) * 0.03, sin(t * 0.5) * 0.25, sin(t * 0.7) * 0.07],
  tail: [0, 0, t % 4 < 1.2 ? sin(t * 22) * 0.4 : 0]
});
const anims = {
  'Idle': rest,
  'Walk': t => {
    const p = t * 6, out = { ...rest(t), move: [0, abs(cos(p)) * 0.035 - 0.03, 0], hips: [0, sin(p) * 0.05, sin(p) * 0.03], spine: [0, -sin(p) * 0.08, 0] };
    for (const l of LEGS) {
      const q = p + ((l[0] === 'front') === (l[1] === 'L') ? 0 : PI);   // crosses its legs
      leg(out, l, sin(q) * 0.45, max(0, -cos(q)) * 0.8);
    }
    out.neck = [sin(p * 2) * 0.05, 0, 0];
    out.head = [-sin(p * 2) * 0.05, 0, sin(p) * 0.04];
    out.tail = [0.2, 0, sin(p) * 0.35];
    return out;
  },
  // Gallop: front legs, hind legs, a short flight
  'Run': t => {
    const p = t * 12, out = rest(t);
    let low = 0.63;
    for (const l of LEGS) {
      const q = p + (l[0] === 'front' ? 0 : 2.4) + (l[1] === 'L' ? 0 : 0.45), a = sin(q) * 0.8, k = max(0, -cos(q)) * 1.3;
      leg(out, l, a, k);
      low = Math.min(low, 0.63 - 0.34 * cos(a) - 0.29 * cos(a + k));
    }
    out.move = [0, max(0, cos(p - 1.9)) ** 2 * 0.17 - low, 0];
    out.hips = [sin(p - 0.6) * 0.1, 0, 0];
    out.spine = [-sin(p - 0.6) * 0.16, 0, 0];
    out.neck = [0.3 + sin(p) * 0.12, 0, 0];
    out.head = [-0.3 - sin(p) * 0.1, 0, 0];
    out.tail = [0.7 + sin(p) * 0.3, 0, sin(p * 2) * 0.2];
    return out;
  },
  'Graze': t => {
    const out = rest(t), chew = sin(t * 7);
    out.spine = [0.5, 0, 0];
    for (const side of ['L', 'R']) leg(out, ['front', side], -1.25, 1.5, -0.75);
    out.neck = [1.5 + sin(t * 1.5) * 0.05, sin(t * 0.8) * 0.15, 0];
    out.head = [-0.75 + chew * 0.04, 0, cos(t * 7) * 0.04];
    return out;
  },
  'Bleats': t => {
    const b = t % 2 < 1.3 ? sin(t % 2 / 1.3 * PI) : 0;
    return { ...rest(t), neck: [b * 0.25, 0, 0], head: [-b * 0.55, 0, sin(t * 45) * b * 0.02] };
  },
  'Jump': t => {
    const u = (t * 1.1) % 1, air = u > 0.35 && u < 0.9 ? sin((u - 0.35) / 0.55 * PI) : 0;
    const out = crouch(rest(t), u <= 0.35 ? sin(u / 0.35 * PI) * 0.7 : 0);
    if (air) {
      out.move = [0, air * 0.8, 0];
      out.hips = [-cos((u - 0.35) / 0.55 * PI) * 0.25, 0, 0];
      for (const l of LEGS) leg(out, l, l[0] === 'front' ? -air * 0.7 : air * 0.6, air * 0.5, air * 0.3);
    }
    out.tail = [air * 0.9, 0, 0];
    return out;
  },
  'Dance': t => {
    const p = t * PI * 2, sway = sin(p / 2), out = crouch(rest(t), 0.15 + abs(sin(p)) * 0.35);
    out.hips = [0, sway * 0.18, 0];
    out.spine = [0, -sway * 0.3, 0];
    out.neck = [abs(sin(p)) * 0.2, sway * 0.2, sway * 0.2];
    out.head = [0, sway * 0.2, sway * 0.3];
    out.tail = [0.3, 0, sin(p * 2) * 0.7];
    const lift = max(0, sway), side = t % 4 < 2 ? 'L' : 'R';
    leg(out, ['front', side], -0.4 - lift * 0.9, 0.8 + lift * 0.7);
    return out;
  },
  'Shake off': t => {
    const k = t % 3 < 1.6 ? sin(t % 3 / 1.6 * PI) : 0, w = sin(t * 26) * k;
    return { ...crouch(rest(t), 0.12 + k * 0.2), hips: [0, 0, w * 0.08], spine: [0, 0, -w * 0.12], neck: [k * 0.2, 0, w * 0.25], head: [0, 0, -w * 0.5], tail: [0, 0, w] };
  }
};

// Curly ball: a surface bulging around evenly spread points
function woolGeometry(puffs) {
  const geo = new THREE.SphereGeometry(1, 96, 64), pos = geo.attributes.position, v = new THREE.Vector3();
  const pts = Array.from({ length: puffs }, (_, i) => {
    const y = 1 - (i + 0.5) / puffs * 2, r = sqrt(1 - y * y), a = i * 2.39996;
    return new THREE.Vector3(cos(a) * r, y, sin(a) * r);
  });
  const R2 = 6.6 / puffs;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    let d = 4;
    for (const p of pts) d = Math.min(d, v.distanceToSquared(p));
    v.multiplyScalar(0.88 + 0.18 * sqrt(max(0, 1 - d / R2)));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  // smooth the seam where the sphere's mesh joins
  const n = geo.attributes.normal, w = new THREE.Vector3();
  for (let j = 0; j <= 64; j++) {
    const a = j * 97, b = a + 96;
    v.fromBufferAttribute(n, a).add(w.fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return geo;
}

function build(kit) {
  const { root, group, bone, add, mat, ball, capsule } = kit;
  const M = {
    wool: new THREE.MeshStandardMaterial({ color: '#f8f1e4', roughness: 1 }),
    skin: mat('#d8a585', 0.7), pink: mat('#e88f8c', 0.7), brown: mat('#6b4636', 0.8), hoof: mat('#3a2a26', 0.5),
    white: mat('#ffffff', 0.15), black: mat('#1a100d', 0.15),
    mouth: new THREE.MeshBasicMaterial({ color: '#4a1519', side: THREE.DoubleSide })
  };
  const big = woolGeometry(80), small = woolGeometry(34);

  // Body: rump and chest bend in the spine bone
  const hips = bone(root, 'hips', 0, 1, -0.4);
  const spine = bone(hips, 'spine', 0, 0.02, 0.4);
  const breath = [
    add(hips, big, M.wool, [0, 0.05, 0], [0.62, 0.57, 0.62]),
    add(spine, big, M.wool, [0, 0.09, 0.02], [0.66, 0.6, 0.55], [0, 1, 0]),
    add(spine, big, M.wool, [0, 0.06, 0.36], [0.6, 0.58, 0.58], [0, 2, 0])
  ].map(m => [m, m.scale.clone()]);
  const tail = bone(hips, 'tail', 0, 0.2, -0.56);
  add(tail, small, M.wool, [0, -0.1, -0.08], [0.14, 0.21, 0.14], [0.35, 0, 0]);

  // Legs
  const hoofGeo = new THREE.CylinderGeometry(0.095, 0.12, 0.14, 28);
  for (const [part, side] of LEGS) {
    const s = side === 'L' ? 1 : -1, front = part === 'front';
    const upper = bone(front ? spine : hips, part + 'Leg' + side, s * 0.29, front ? -0.27 : -0.25, front ? 0.42 : -0.1);
    add(upper, small, M.wool, [0, -0.02, 0], front ? [0.19, 0.23, 0.2] : [0.21, 0.26, 0.25]);
    add(upper, capsule(0.09, 0.26), M.skin, [0, -0.2, 0]);
    const shin = bone(upper, part + 'Shin' + side, 0, -0.34, 0);
    add(shin, capsule(0.08, 0.2), M.skin, [0, -0.13, 0]);
    const hoof = bone(shin, part + 'Hoof' + side, 0, -0.29, 0);
    add(hoof, hoofGeo, M.hoof, [0, -0.05, 0.015]);
  }

  // Neck and head
  const neck = bone(spine, 'neck', 0, 0.3, 0.72);
  add(neck, small, M.wool, [0, 0.12, 0.03], [0.32, 0.38, 0.32], [0.4, 0, 0]);
  const head = bone(neck, 'head', 0, 0.4, 0.2);
  add(head, ball, M.skin, [0, 0, 0], [0.3, 0.32, 0.34]);
  add(head, ball, M.skin, [0, -0.12, 0.28], [0.25, 0.22, 0.28]);
  add(head, small, M.wool, [0, 0.25, -0.1], [0.32, 0.23, 0.31]);
  add(head, ball, M.pink, [0, -0.03, 0.54], [0.075, 0.048, 0.04]);
  for (const s of [-1, 1]) add(head, ball, M.brown, [s * 0.03, -0.035, 0.575], [0.012, 0.016, 0.01]);

  const surface = (x, y) => max(
    0.28 + 0.28 * sqrt(max(0, 1 - (x / 0.25) ** 2 - ((y + 0.12) / 0.22) ** 2)),
    0.34 * sqrt(max(0, 1 - (x / 0.3) ** 2 - (y / 0.32) ** 2)));
  const eyes = [], pupils = [], brows = [], cheeks = [], ears = [];
  for (const s of [-1, 1]) {
    const eye = group(head, s * 0.155, 0.1, 0.26);
    add(eye, ball, M.white, [0, 0, 0], [0.085, 0.092, 0.06]);
    const pupil = group(eye);
    add(pupil, ball, M.black, [0, 0, 0], [0.05, 0.06, 0.028]);
    add(pupil, ball, M.white, [0.018, 0.024, 0.024], [0.014, 0.016, 0.008]);
    eyes.push(eye);
    pupils.push(pupil);
    brows.push(add(head, capsule(0.02, 0.085), M.brown, [s * 0.155, 0.22, 0.285]));
    cheeks.push(add(head, ball, M.pink, [s * 0.19, -0.08, surface(0.19, -0.08) - 0.004], [0.04, 0.03, 0.015], [0, s * 0.8, 0]));
    const ear = group(head, s * 0.25, 0.08, -0.02);
    add(ear, ball, M.skin, [s * 0.18, 0, 0], [0.2, 0.095, 0.04]);
    add(ear, ball, M.pink, [s * 0.18, 0, 0.022], [0.14, 0.055, 0.026]);
    ears.push(ear);
  }

  // The mouth is a mesh stuck to the surface of the muzzle
  const COLS = 24, ROWS = 6;
  const mouthGeo = new THREE.PlaneGeometry(1, 1, COLS, ROWS);
  const mouth = new THREE.Mesh(mouthGeo, M.mouth);
  mouth.frustumCulled = false;
  head.add(mouth);
  const tongue = add(head, ball, M.pink, [0, 0, 0]);

  const update = (now, t) => {
    const lips = u => {
      const mid = -0.19 + now.smile * (u * u - 0.4), half = 0.007 + now.open / 2 * sqrt(max(0, 1 - u * u));
      return [mid + half, mid - half];
    };
    const pos = mouthGeo.attributes.position;
    for (let j = 0, i = 0; j <= ROWS; j++) for (let c = 0; c <= COLS; c++, i++) {
      const u = c / COLS * 2 - 1, [top, bottom] = lips(u);
      const x = u * now.width, y = top + (bottom - top) * j / ROWS;
      pos.setXYZ(i, x, y, surface(x, y) + 0.006);
    }
    pos.needsUpdate = true;
    const ty = lips(0)[1] + now.open * 0.25;
    tongue.visible = now.open > 0.05;
    tongue.position.set(0, ty, surface(0, ty) + 0.004);
    tongue.scale.set(now.width * 0.5, max(0.001, now.open * 0.22), 0.012);

    const blink = t % 3.3 > 3.15 ? 0.1 : 1;
    [-1, 1].forEach((s, i) => {
      eyes[i].scale.y = max(0.05, now.eye * blink);
      pupils[i].position.set(-s * 0.008 + now.lookX, now.lookY, 0.046);
      brows[i].position.y = 0.22 + now.browY;
      brows[i].rotation.z = PI / 2 + s * now.brow;
      const c = 0.6 + now.cheek * 0.5;
      cheeks[i].scale.set(0.04 * c, 0.03 * c, 0.015);
      ears[i].rotation.z = s * (now.ear - 0.3);
    });
    const b = 1 + sin(t * 1.8) * 0.012;
    for (const [m, s] of breath) m.scale.copy(s).multiplyScalar(b);
  };
  return { rootBone: 'hips', update };
}

const pair = (name, l, r) => ({ [name + 'L']: l, [name + 'R']: r });

export default {
  id: 'sheep',
  name: 'Sheep',
  type: 'animal',
  build,
  anims,
  faces,
  animFace: { 'Dance': 'Happy', 'Run': 'Happy', 'Jump': 'Happy', 'Bleats': 'Bleats', 'Graze': 'Chews' },
  neutral: NEUTRAL,
  // name, minimum, maximum
  morphs: {
    smile: ['Smile', -0.08, 0.08], open: ['Mouth open', 0, 0.14], width: ['Mouth width', 0.05, 0.17],
    browY: ['Brow height', -0.03, 0.06], brow: ['Brow slant', -0.7, 0.7], eye: ['Eyes open', 0.05, 1.5],
    cheek: ['Cheeks', 0, 1.5], ear: ['Ears', -0.9, 0.9], lookX: ['Look sideways', -0.03, 0.03], lookY: ['Look up', -0.03, 0.03]
  },
  // default folders in the left panel
  folders: { anim: { 'Motion': ['Walk', 'Run', 'Jump'], 'Emotes': ['Dance', 'Bleats', 'Graze', 'Shake off'] } },
  labels: {
    hips: 'Rump', spine: 'Chest', neck: 'Neck', head: 'Head', tail: 'Tail',
    ...pair('frontLeg', 'Left front leg', 'Right front leg'), ...pair('frontShin', 'Left front shin', 'Right front shin'), ...pair('frontHoof', 'Left front hoof', 'Right front hoof'),
    ...pair('backLeg', 'Left hind leg', 'Right hind leg'), ...pair('backShin', 'Left hind shin', 'Right hind shin'), ...pair('backHoof', 'Left hind hoof', 'Right hind hoof')
  },
  yaw: 0.6,
  view: { cam: [4.4, 2.3, 3.8], target: [0.1, 1, 0.1] },
  closeup: { cam: [1.35, 1.95, 2.9], target: [0.55, 1.7, 0.8] }
};
