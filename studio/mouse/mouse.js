// The mouse of RATOS Games. It stands on y = 0, looks to +z and is about 2.2 high. pose() sets the whole of it from numbers, it remembers nothing
import * as THREE from 'three';

const FUR = '#8c8794', PALE = '#f3e6d6', PINK = '#f0929a', SHELLS = 22;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Everything at rest. Angles in radians, hands and feet are places around the body
export const REST = {
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, py: 0, pz: 0,   // py, pz = the point it turns around
  tall: 1, belly: 0, hy: 0, hp: 0, hr: 0, hup: 0,               // squash (1 = none), how full it is, turn, nod, tilt and lift of the head
  lx: 0, ly: 0, lid: 0.1, lidR: 0, low: 0, tilt: 0, pupil: 1, eye: 1,   // look, eyelids (lidR is added to the right one), the lower ones, their slant (+ = worried), size of pupils and eyes
  smile: 0.4, open: 0, wide: 1, cheek: 0, cheekR: 0, nose: 0,
  ear: 0, earY: 0, earX: 0,                                     // ears down, bent by a movement
  hl: [-0.5, 0.52, 0.3], hrt: [0.5, 0.52, 0.3], fl: [-0.24, 0, 0.14], fr: [0.24, 0, 0.14], flp: 0, frp: 0, tail: 0, tailUp: 0
};

const HEAD = V(0, 1.02, 0.06), MUZZLE = V(0, -0.3, 1).normalize(), EYE = 0.215;
function headPoint(d, out = V()) {
  const near = Math.exp(-((1 - d.dot(MUZZLE)) / 0.13)), low = smooth(0.35, -0.6, d.y);
  return out.set(d.x * 0.56 * (1 + low * 0.1), 0.36 + d.y * 0.49, d.z * 0.49).addScaledVector(MUZZLE, near * 0.2);
}
const muzzled = d => smooth(0.62, 0.86, d.dot(MUZZLE));

export function createMouse() {
  const root = new THREE.Group(), all = new THREE.Group(), head = new THREE.Group(); root.add(all); all.add(head);
  const short = { value: 1 };

  // Its alpha only says how much of a pixel a hair covers, the picture itself stays solid.
  // Fur: the same surface many times over itself, each a bit higher, with only the hairs left of it
  const skinned = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), hairs = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  hairs.onBeforeCompile = s => {
    s.uniforms.uShort = short;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFur; varying vec3 vAt; varying float vUp; uniform float uShort;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvUp = (float(gl_InstanceID) + 1.0) / ${SHELLS}.0; vAt = aFur.xyz; float hair = aFur.w * uShort; transformed += normal * hair * vUp; transformed.y -= hair * vUp * vUp * 0.45;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vAt; varying float vUp;
      vec3 hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 at = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6) * vAt * 46.0, cell = floor(at); vec3 rnd = hash3(cell + 71.0);
      float away = length(fract(at) - 0.5 - (rnd - 0.5) * 0.4), thick = 0.78 * (1.0 - vUp / (0.45 + 0.55 * rnd.x));
      diffuseColor.a = smoothstep(thick, thick - max(0.12, fwidth(away)), away);
      if (diffuseColor.a < 0.04) discard;
      diffuseColor.rgb *= mix(0.7, 1.1, vUp) * (0.88 + 0.24 * rnd.y);`);
  };
  const one = new THREE.Matrix4();
  function furry(geometry, to) {
    const under = new THREE.Mesh(geometry, skinned), fur = new THREE.InstancedMesh(geometry, hairs, SHELLS), it = new THREE.Group();
    for (let i = 0; i < SHELLS; i++) fur.setMatrixAt(i, one);
    under.castShadow = under.receiveShadow = fur.receiveShadow = true; fur.frustumCulled = under.frustumCulled = false;
    it.add(under, fur); to.add(it); return it;
  }
  // A ball changed by a function: shape(direction) = a point, look(direction) = [how pale 0..1, length of the hair]
  function ball(shape, look, w = 56, h = 40) {
    const g = new THREE.SphereGeometry(1, w, h), p = g.attributes.position, d = V(), v = V(), color = new Float32Array(p.count * 3), fur = new Float32Array(p.count * 4), a = new THREE.Color(FUR), b = new THREE.Color(PALE), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { d.fromBufferAttribute(p, i).normalize(); shape(d, v); const [pale, hair] = look(d); p.setXYZ(i, v.x, v.y, v.z); c.lerpColors(a, b, pale).toArray(color, i * 3); fur.set([v.x, v.y, v.z, hair], i * 4); }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3)); g.setAttribute('aFur', new THREE.BufferAttribute(fur, 4)); g.computeVertexNormals();
    // The seam of the ball would be seen as a line
    const n = g.attributes.normal; for (let y = 0; y <= h; y++) { const i = y * (w + 1), j = i + w; v.fromBufferAttribute(n, i).add(d.fromBufferAttribute(n, j)).normalize(); n.setXYZ(i, v.x, v.y, v.z); n.setXYZ(j, v.x, v.y, v.z); }
    return g;
  }
  const body = furry(ball((d, o) => { const low = smooth(0.7, -0.7, d.y); return o.set(d.x * mix(0.36, 0.53, low), 0.64 + d.y * 0.58, d.z * mix(0.33, 0.48, low)); }, d => [smooth(0.5, 0.78, d.z - Math.abs(d.x) * 0.25 + 0.1), 0.085]), all);
  furry(ball(headPoint, d => [Math.max(muzzled(d), smooth(0.35, 0.7, -d.y) * smooth(-0.1, 0.4, d.z)), mix(0.085, 0.03, muzzled(d))], 72, 52), head);
  const cheeks = [-1, 1].map(side => { const m = furry(ball((d, o) => o.copy(d).multiplyScalar(0.25), d => [smooth(-0.1, 0.5, d.z - side * d.x * 0.4), 0.05], 32, 24), head); m.position.set(side * 0.3, 0.12, 0.36); return m; });
  const tuft = furry(ball((d, o) => o.set(d.x * 0.09, d.y * 0.13, d.z * 0.09), () => [0, 0.13], 20, 14), head); tuft.position.set(0, 0.86, 0.06);

  const pink = new THREE.MeshPhysicalMaterial({ color: PINK, roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color('#ffb0a8'), emissive: '#d04050', emissiveIntensity: 0.1 });
  const add = (g, m, to, x = 0, y = 0, z = 0) => { const it = new THREE.Mesh(g, m); it.position.set(x, y, z); it.castShadow = it.receiveShadow = true; to.add(it); return it; };

  // Ears: bowls, pink inside
  const ears = [-1, 1].map(side => {
    const pivot = new THREE.Group(); pivot.position.set(side * 0.34, 0.68, -0.02); head.add(pivot);
    const g = new THREE.SphereGeometry(1, 40, 28), p = g.attributes.position, color = new Float32Array(p.count * 3), a = new THREE.Color(FUR).multiplyScalar(0.95), b = new THREE.Color('#f5a3a6'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, y), front = z > 0; c.lerpColors(a, b, front ? smooth(0.9, 0.78, r) : 0).toArray(color, i * 3); p.setXYZ(i, x * 0.39, y * 0.4 + 0.33, front ? z * 0.07 - 0.13 * (1 - r * r) : z * 0.17); }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3)); g.computeVertexNormals();
    add(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.7, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffd8d0') }), pivot);
    return { pivot, side };
  });

  // Eyes: a ball, a cap with the iris and the pupil that turns, a spark that does not, two lids
  const white = new THREE.MeshPhysicalMaterial({ color: '#fffdf8', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }), iris = new THREE.MeshPhysicalMaterial({ color: '#7a3f14', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 }), black = new THREE.MeshPhysicalMaterial({ color: '#0a0608', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03 }), spark = new THREE.MeshBasicMaterial({ color: '#ffffff' }), lidSkin = new THREE.MeshStandardMaterial({ color: '#8a8593', roughness: 0.8, side: THREE.DoubleSide });
  const lashes = new THREE.TorusGeometry(EYE * 1.09, 0.011, 8, 48).rotateX(Math.PI / 2), lashSkin = new THREE.MeshStandardMaterial({ color: '#3a3440', roughness: 0.8 });
  const cap = (r, angle) => new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, angle).rotateX(Math.PI / 2);
  // Makes a cap wider or narrower, it stays on its ball
  function open(m, angle) {
    if (m.userData.angle === angle) return; m.userData.angle = angle;
    const q = m.geometry.attributes.position, r = Math.hypot(q.getX(0), q.getY(0), q.getZ(0));
    for (let j = 0, k = 0; j <= 12; j++) for (let i = 0; i <= 32; i++, k++) { const a = j / 12 * angle, b = i / 32 * Math.PI * 2; q.setXYZ(k, -Math.cos(b) * Math.sin(a) * r, -Math.sin(b) * Math.sin(a) * r, Math.cos(a) * r); }
    q.needsUpdate = true; m.geometry.computeVertexNormals();
  }
  const eyes = [-1, 1].map(side => {
    const it = new THREE.Group(); it.position.set(side * 0.2, 0.5, 0.37); it.rotation.y = side * 0.16; head.add(it);
    add(new THREE.SphereGeometry(EYE, 36, 26), white, it);
    const turn = new THREE.Group(); it.add(turn);
    const ring = add(cap(EYE * 1.012, 0.62), iris, turn), hole = add(cap(EYE * 1.022, 0.4), black, turn); for (const m of [ring, hole]) m.castShadow = false;
    const glint = add(cap(EYE * 1.04, 0.13), spark, it), small = add(cap(EYE * 1.04, 0.06), spark, it); glint.rotation.set(-0.36, -0.3, 0); small.rotation.set(0.25, 0.3, 0); glint.castShadow = small.castShadow = false;
    const lids = new THREE.Group(); it.add(lids);
    const half = new THREE.SphereGeometry(EYE * 1.09, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), up = add(half, lidSkin, lids), down = add(half, lidSkin, lids), lash = add(lashes, lashSkin, up); lash.castShadow = false;
    return { it, turn, ring, hole, lids, up, down, side };
  });
  const nose = add(new THREE.SphereGeometry(0.095, 28, 20), new THREE.MeshPhysicalMaterial({ color: '#ee6f80', roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2 }), head);
  const noseAt = headPoint(V(0, -0.14, 1).normalize()); nose.scale.set(1.15, 0.85, 0.8);
  const whiskerSkin = new THREE.MeshStandardMaterial({ color: '#f6f2ee', roughness: 0.6 }), whiskers = [];
  for (const side of [-1, 1]) for (const i of [0, 1, 2]) {
    const curve = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(side * 0.25, 0.05 - i * 0.03, 0.05), V(side * 0.52, 0.06 - i * 0.12, -0.06)), m = add(new THREE.TubeGeometry(curve, 10, 0.006, 5), whiskerSkin, head, side * 0.15, 0.2 - i * 0.045, 0.6); m.castShadow = false; whiskers.push({ m, side, i });
  }

  // A mouth drawn on the muzzle: a net between its upper and its lower edge
  const net = (w, h) => { const g = new THREE.PlaneGeometry(1, 1, w, h); return { g, w, h }; };
  const mouth = net(28, 8), tongue = net(18, 5), d3 = V(), p3 = V(), lipLine = Array.from({ length: 29 }, () => V());
  const inside = add(mouth.g, new THREE.MeshStandardMaterial({ color: '#4a0d18', roughness: 0.6, side: THREE.DoubleSide }), head), lick = add(tongue.g, new THREE.MeshPhysicalMaterial({ color: '#f0707c', roughness: 0.35, clearcoat: 0.5, side: THREE.DoubleSide }), head);
  inside.castShadow = lick.castShadow = false;
  const toothShape = new THREE.Shape(); toothShape.moveTo(-0.045, 0.02).lineTo(0.045, 0.02).lineTo(0.045, -0.08).quadraticCurveTo(0.045, -0.115, 0.015, -0.115).lineTo(-0.015, -0.115).quadraticCurveTo(-0.045, -0.115, -0.045, -0.08).closePath();
  const toothSkin = new THREE.MeshPhysicalMaterial({ color: '#fffbee', roughness: 0.2, clearcoat: 1 }), teeth = [-1, 1].map(side => { const m = add(new THREE.ExtrudeGeometry(toothShape, { depth: 0.02, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 3 }), toothSkin, head); m.castShadow = false; return { m, side }; });
  const onMuzzle = (yaw, down, off, out) => { d3.set(Math.sin(yaw) * Math.cos(down), -Math.sin(down), Math.cos(yaw) * Math.cos(down)); headPoint(d3, out); return out.addScaledVector(d3, off); };
  function drawMouth(p) {
    const wide = 0.3 * p.wide * (0.75 + 0.35 * Math.abs(p.smile)), top = u => 0.5 - p.smile * 0.17 * u * u - p.open * 0.05 * (1 - u * u), gap = u => 0.022 + p.open * 0.62 * Math.sqrt(Math.max(0, 1 - u * u * 0.98));
    const fill = ({ g, w, h }, at) => { const q = g.attributes.position; for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { at(i / w * 2 - 1, j / h); q.setXYZ(j * (w + 1) + i, p3.x, p3.y, p3.z); } q.needsUpdate = true; g.computeVertexNormals(); };
    fill(mouth, (u, v) => onMuzzle(u * wide, top(u) + gap(u) * v, 0.036, p3));
    lick.visible = p.open > 0.15;
    if (lick.visible) fill(tongue, (u, v) => { const k = u * 0.68, low = top(k) + gap(k) * 0.97, high = top(k) + gap(k) * (0.62 + 0.12 * u * u); onMuzzle(k * wide, mix(high, low, v), 0.042 + 0.03 * Math.sin(v * Math.PI) * (1 - u * u), p3); });
    for (const { m, side } of teeth) { onMuzzle(side * 0.075, top(0.2) - 0.02, 0.036, m.position); m.rotation.set(0.35 + p.open * 0.2, side * 0.08, 0); m.scale.set(1, clamp(0.55 + p.open * 1.2, 0, 1), 1); }
  }

  // Arms, legs and the tail: hoses along a curve
  function hose(n, radius, material, to, { fur = 0, tint = 0 } = {}) {
    const m = 14, g = new THREE.BufferGeometry(), count = (n + 1) * (m + 1), pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), at = new Float32Array(count * 4), color = new Float32Array(count * 3), index = [], c = new THREE.Color(FUR).lerp(new THREE.Color(PALE), tint);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const k = i * (m + 1) + j, a = j / m * Math.PI * 2, r = radius(i / n); at.set([Math.cos(a) * r, i / n * 0.5, Math.sin(a) * r, fur * smooth(1, 0.82, i / n)], k * 4); c.toArray(color, k * 3); if (i < n && j < m) index.push(k, k + m + 1, k + 1, k + 1, k + m + 1, k + m + 2); }
    g.setIndex(index); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aFur', new THREE.BufferAttribute(at, 4)); g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    const it = fur ? furry(g, to) : add(g, material, to); it.frustumCulled = false;
    const o = V(), T = V(), A = V(), B = V(), N = V(), ref = V(0.3, 0.1, 1).normalize();
    return { it, set(curve) {
      for (let i = 0; i <= n; i++) {
        curve.getPoint(i / n, o); curve.getTangent(clamp(i / n, 0.001, 0.999), T); A.crossVectors(T, ref).normalize(); B.crossVectors(A, T); const r = radius(i / n);
        for (let j = 0; j <= m; j++) { const a = j / m * Math.PI * 2, k = i * (m + 1) + j; N.copy(A).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); N.toArray(nor, k * 3); N.multiplyScalar(r).add(o).toArray(pos, k * 3); }
      }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    } };
  }
  const arms = [-1, 1].map(side => {
    const it = hose(10, k => mix(0.12, 0.085, k), null, all, { fur: 0.05 }), hand = new THREE.Group(); all.add(hand);
    add(new THREE.SphereGeometry(0.105, 24, 18), pink, hand).scale.set(1, 0.95, 0.8);
    for (const i of [-1, 0, 1]) { const f = add(new THREE.CapsuleGeometry(0.042, 0.09, 6, 12), pink, hand, i * 0.062, -0.105, 0.015); f.rotation.z = i * 0.3; }
    add(new THREE.CapsuleGeometry(0.038, 0.06, 6, 12), pink, hand, -side * 0.1, -0.01, 0.05).rotation.z = -side * 1;
    return { it, hand, side };
  });
  const legs = [-1, 1].map(side => {
    const it = hose(8, k => mix(0.17, 0.1, k), null, all, { fur: 0.05 }), foot = new THREE.Group(); all.add(foot);
    add(new THREE.SphereGeometry(1, 28, 20), pink, foot, 0, 0.075, 0.1).scale.set(0.135, 0.075, 0.24);
    for (const i of [-1, 0, 1]) add(new THREE.SphereGeometry(0.062, 18, 14), pink, foot, i * 0.082, 0.06, 0.32 - Math.abs(i) * 0.03).scale.set(1, 0.92, 1.25);
    return { it, foot, side };
  });
  const tail = hose(30, k => 0.055 * (1 - k * 0.72), pink, all), tailPoints = [0, 1, 2, 3, 4, 5].map(() => V()), tailCurve = new THREE.CatmullRomCurve3(tailPoints);
  const A = V(), B = V(), C = V(), hoseCurve = new THREE.QuadraticBezierCurve3(A, B, C);

  return {
    root,
    pose(own) {
      const p = { ...REST, ...own }, flat = 1 / Math.sqrt(p.tall);
      root.position.set(p.x, p.y, p.z); root.rotation.set(p.pitch, p.yaw, p.roll, 'YZX'); all.position.set(0, -p.py, -p.pz);
      all.scale.set(flat, p.tall, flat);
      body.scale.set(1 + p.belly * 0.42, 1 + p.belly * 0.1, 1 + p.belly * 0.5);
      head.position.copy(HEAD); head.position.y += p.hup + p.belly * 0.1; head.rotation.set(p.hp, p.hy, p.hr, 'YXZ');
      for (const [i, c] of cheeks.entries()) { const k = p.cheek + (i ? p.cheekR : 0); c.visible = k > 0.02; c.scale.setScalar(Math.max(0.01, mix(0.7, 1.12, k))); c.position.x = (i ? 1 : -1) * mix(0.2, 0.33, clamp(k)); }
      for (const { pivot, side } of ears) pivot.rotation.set(-0.12 + p.earX - p.ear * 0.35, side * 0.22, -side * (0.42 + p.ear * 1.25) + p.earY * side, 'ZXY');
      tuft.rotation.set(-0.3 + p.earX * 0.8, 0, 0);
      for (const e of eyes) {
        e.it.scale.setScalar(p.eye); e.it.scale.z *= 1 - 0.2 * clamp((p.lid + (e.side > 0 ? p.lidR : 0) - 0.7) * 3.3);   // a shut eye is flatter
         e.turn.rotation.set(-p.ly, p.lx, 0); open(e.hole, 0.4 * p.pupil); open(e.ring, 0.62 * mix(1, p.pupil, 0.45));
        const shut = clamp(p.lid + (e.side > 0 ? p.lidR : 0), -0.3, 1);
        e.lids.rotation.z = -e.side * p.tilt; e.up.rotation.x = mix(-1.2, 0.72, shut); e.down.rotation.x = Math.PI - Math.max(mix(-1.1, 0.1, clamp(p.low)), mix(-1.1, -0.66, clamp((shut - 0.6) * 2.5))); 
      }
      nose.position.copy(noseAt); nose.position.y += Math.sin(p.nose) * 0.018; nose.position.z += 0.05;
      for (const { m, side, i } of whiskers) m.rotation.set(0, side * 0.35, side * (Math.sin(p.nose + i) * 0.07 + p.earY * 0.5 - p.ear * 0.3));
      drawMouth(p);
      const full = 1 + p.belly * 0.35;
      for (const { it, hand, side } of arms) {
        const h = side < 0 ? p.hl : p.hrt; A.set(side * 0.3 * (1 + p.belly * 0.2), 0.93, 0.08); C.set(...h);
        B.addVectors(A, C).multiplyScalar(0.5); const far = A.distanceTo(C), bend = Math.sqrt(Math.max(0.02, 0.36 - far * far * 0.3)); B.x += side * bend * 0.62; B.y -= bend * 0.35; B.z -= bend * 0.15;
        it.set(hoseCurve); hand.position.copy(C); B.subVectors(C, B).normalize(); hand.quaternion.setFromUnitVectors(d3.set(0, -1, 0), B);
      }
      for (const { it, foot, side } of legs) {
        const f = side < 0 ? p.fl : p.fr, tip = side < 0 ? p.flp : p.frp; A.set(side * 0.22 * full, 0.32, 0.05); C.set(f[0], f[1] + 0.1, f[2] - 0.02); B.addVectors(A, C).multiplyScalar(0.5); B.z += 0.12; B.x += side * 0.05;
        it.set(hoseCurve); foot.position.set(...f); foot.rotation.set(tip, side * 0.28, 0);
      }
      const w = p.tail, up = p.tailUp; [[0, 0.26, -0.4], [0.28, 0.12, -0.66], [0.72, 0.1 + up * 0.2, -0.72 + w * 0.1], [1.08, 0.3 + up * 0.5, -0.66 + w * 0.15], [1.2 + w * 0.16, 0.68 + up * 0.6, -0.6], [1.02 + w * 0.34, 0.98 + up * 0.6, -0.58]].forEach((v, i) => tailPoints[i].set(...v));
      tail.set(tailCurve);
    },
    // A dizzy one: each eye turns on its own way
    eyes(dizzy, t) { if (dizzy) for (const e of eyes) e.turn.rotation.set(Math.sin(t * 15 * e.side) * 0.45 * dizzy + e.turn.rotation.x * (1 - dizzy), Math.cos(t * 15) * 0.45 * dizzy + e.turn.rotation.y * (1 - dizzy), 0); }
  };
}
