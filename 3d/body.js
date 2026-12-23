// The body of the player, only as a shadow: nobody sees themselves in first person, but the ground does. Hands and what they hold cast their own.
//   const body = createBody(person); scene.add(body.root); body.update();   after person.update
// Feet stay where they landed while the body goes over them, knees bend by the length of the legs
import * as THREE from 'three';

const { sin, cos, max, min, PI, sqrt } = Math;
const HIP = 0.558, STANCE = 0.6;   // height of the hips from the height of the eyes, share of a step cycle a foot stays on the ground

// eye = height of the eyes the body is made for, stride as in person.js
export function createBody(person, { stride = 0.74 } = {}) {
  const root = new THREE.Group(), k = person.eye / 1.68, material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  root.name = 'body';
  const part = (geometry, parent = root) => {
    const o = new THREE.Mesh(geometry, material);
    o.castShadow = true; o.frustumCulled = false; o.raycast = () => {};
    parent.add(o);
    return o;
  };
  // A round shape along +Y from [[height, half width, half depth], ...]
  const shape = (rings, seg = 14) => {
    const position = [], index = [];
    for (const [y, w, d] of rings) for (let i = 0; i < seg; i++) { const a = i / seg * 2 * PI; position.push(cos(a) * w * k, y * k, sin(a) * d * k); }
    for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < seg; i++) { const a = r * seg + i, b = r * seg + (i + 1) % seg; index.push(a, a + seg, b, b, a + seg, b + seg); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    return g;
  };
  // Heights are from the hips. The back leans a little, the head is over the feet
  const trunk = new THREE.Group(), head = new THREE.Group();
  root.add(trunk); trunk.add(head);
  part(shape([[-0.09, 0.01, 0.01], [-0.07, 0.11, 0.09], [0, 0.17, 0.12], [0.12, 0.155, 0.11], [0.24, 0.15, 0.11], [0.38, 0.175, 0.125], [0.48, 0.2, 0.12], [0.54, 0.185, 0.095], [0.59, 0.09, 0.07], [0.62, 0.058, 0.06], [0.72, 0.055, 0.058]]), trunk);
  head.position.y = 0.66 * k;
  part(shape([[-0.02, 0.01, 0.01], [0, 0.045, 0.06], [0.05, 0.066, 0.085], [0.11, 0.076, 0.1], [0.17, 0.074, 0.098], [0.21, 0.055, 0.075], [0.235, 0.005, 0.005]]), head);
  const upper = 0.432 * k, lower = 0.412 * k, ankle = 0.09 * k;
  const legs = [-1, 1].map(side => {
    const leg = { side, thigh: part(shape([[-0.03, 0.05, 0.05], [0, 0.088, 0.092], [0.15, 0.085, 0.09], [0.32, 0.068, 0.072], [0.44, 0.06, 0.064], [0.48, 0.03, 0.035]])), shin: part(shape([[-0.03, 0.03, 0.035], [0, 0.058, 0.064], [0.12, 0.062, 0.07], [0.28, 0.05, 0.055], [0.42, 0.05, 0.055]])), foot: new THREE.Group() };
    root.add(leg.foot);
    const boot = part(shape([[-0.09, 0.03, 0.02], [-0.07, 0.042, 0.035], [0.02, 0.045, 0.045], [0.12, 0.05, 0.034], [0.19, 0.036, 0.024], [0.21, 0.01, 0.01]]), leg.foot);
    boot.rotation.x = -PI / 2; boot.position.y = -0.045 * k;
    return leg;
  });

  const hip = new THREE.Vector3(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), way = new THREE.Vector3(), bend = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const lay = (o, from, to) => { o.position.copy(from); o.quaternion.setFromUnitVectors(up, way.subVectors(to, from).normalize()); };
  function update() {
    const { phase, moving, vx, vz } = person.gait, speed = Math.hypot(vx, vz), p = person.position, c = cos(person.yaw), s = sin(person.yaw), lean = person.lean;
    root.position.copy(p); root.rotation.y = person.yaw;
    // The way it goes, seen from the body
    const gx = speed > 0.05 ? (vx * c - vz * s) / speed : 0, gz = speed > 0.05 ? (vx * s + vz * c) / speed : -1, run = max(0, min(1, (speed - 1.7) / 1.3));
    const reach = stride * sqrt(max(1, speed / 1.7)) * moving, stance = STANCE - 0.14 * run, drop = (0.012 + 0.05 * run) * moving + 0.015;
    const y = HIP * person.eye - drop - (1 - Math.abs(sin(phase))) * 0.025 * moving - lean * lean * 0.05;
    const back = 0.1 * k;   // the eyes are in front of the spine
    trunk.position.set(cos(phase) * 0.018 * moving + lean * 0.1, y, back);
    trunk.rotation.set(-0.03 - 0.12 * run - 0.03 * moving, cos(phase) * 0.06 * moving, -lean * 0.34);
    head.rotation.set(max(-0.7, min(0.6, person.pitch * 0.7)) + 0.03 + 0.1 * run, 0, lean * 0.12);
    legs.forEach((leg, i) => {
      const u = (((phase / (2 * PI) - i / 2) % 1) + 1) % 1, down = u < stance, q = down ? u / stance : (u - stance) / (1 - stance), e = q * q * (3 - 2 * q);
      const far = reach * stance * (down ? 1 - 2 * q : 2 * e - 1), lift = down ? 0 : sin(PI * q) * (0.07 + 0.16 * run) * moving;
      hip.set(leg.side * 0.09 * k + trunk.position.x * 0.6, y, back);
      foot.set(leg.side * (0.11 - 0.03 * moving) * k + gx * far, ankle + lift, back - 0.02 + gz * far - (1 - moving) * leg.side * -0.05);
      // Two bones, the knee goes forward
      way.subVectors(foot, hip);
      let d = way.length();
      const full = (upper + lower) * 0.999;
      if (d > full) { foot.copy(hip).addScaledVector(way, full / d); d = full; }
      way.normalize();
      const along = (upper * upper - lower * lower + d * d) / (2 * d);
      bend.set(leg.side * 0.12, 0, -1).addScaledVector(way, -(leg.side * 0.12 * way.x - way.z)).normalize();
      knee.copy(hip).addScaledVector(way, along).addScaledVector(bend, sqrt(max(0, upper * upper - along * along)));
      lay(leg.thigh, hip, knee); lay(leg.shin, knee, foot);
      leg.foot.position.copy(foot);
      // The heel lands first and leaves first
      leg.foot.rotation.set((down ? (q < 0.2 ? 0.3 * (1 - q * 5) : q > 0.65 ? -(q - 0.65) * 1.6 : 0) : -0.56 * (1 - e) + 0.3 * e) * moving, -leg.side * 0.1, 0);
    });
  }
  update();
  return { root, update, dispose() { root.traverse(o => o.geometry?.dispose()); material.dispose(); root.removeFromParent(); } };
}
