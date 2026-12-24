// The logo of the studio in 3D: the lamps of a hall go on, then RATOS, a striped beam and PRESENTS are slammed into a frame, the last one red hot. The camera goes around it and dives through the O of the name.
// Everything is counted from the time alone, so any moment can be drawn. Slams sit on the sound `studio`, which begins at LEAD
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { random } from '../world/helpers.js';
import { DEPTH, ROWS, W, rowOfLetters, solid } from './letters.js';
import { metals, reflections } from './metal.js';
import { buildHall } from './hall.js';

export const LEAD = 1.7, LONG = 6.9, DIVE = 5.85;   // the slams begin, all is over, the camera sets off into the O
const LANDS = [0.3, 0.95, 1.55].map(t => t + LEAD), CALM = 2.45 + LEAD;   // until when the last word trembles
const FLIGHT = [0.3, 0.26, 0.4], POWER = [0.22, 0.1, 0.45], WIDE = 1920, VIEW = 36;
const clamp = v => Math.max(0, Math.min(1, v)), ease = v => v * v * (3 - 2 * v), mix = (a, b, k) => a + (b - a) * k;
const O = new THREE.Vector3(2.14, 6.85, 0);   // the hole of the letter
// When, where the camera is, what it looks at
const CAMERA = [
  [0, -6.2, 0.7, 5.5, 0.5, 5.4, -6], [1.2, -3.6, 1.2, 11.5, 0, 5, -2], [LANDS[0], -1.6, 2.4, 16, 0, 5.2, 0], [LANDS[1], 0.8, 3, 17, 0, 4.7, 0], [LANDS[2], 0.6, 2.2, 15.5, 0, 4.4, 0],
  [LANDS[2] + 0.3, -0.6, 2.2, 18.6, 0, 4.4, 0], [4.4, -5, 2.8, 17, 0.1, 4.4, 0.4], [DIVE, 1, 5, 17.6, 0.6, 5, 0.4], [DIVE + 0.6, O.x + 0.1, O.y, 7.5, O.x, O.y, 0], [LONG, O.x, O.y, 0.2, O.x, O.y, -6]
];
// Mirrored lamps are far brighter than the picture and would flood it with light
const LIMIT = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 at; void main() { vec3 c = texture2D(tDiffuse, at).rgb; float top = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(top >= 0.0 && top < 1000.0 ? c * min(1.0, 3.2 / max(top, 0.001)) : vec3(0.0), 1.0); }'
};
// A smooth way through the points
function along(keys, t, i, at) {
  let n = 0; while (n < keys.length - 2 && t > keys[n + 1][0]) n++;
  const slope = k => k <= 0 || k >= keys.length - 1 ? 0 : (keys[k + 1][i] - keys[k - 1][i]) / (keys[k + 1][0] - keys[k - 1][0]);
  const [a, b] = [keys[n], keys[n + 1]], d = b[0] - a[0], u = clamp((t - a[0]) / d), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[i] + (u3 - 2 * u2 + u) * d * slope(n) + (3 * u2 - 2 * u3) * b[i] + (u3 - u2) * d * (n + 1 === keys.length - 1 ? (b[i] - a[i]) / d : slope(n + 1));
}

export function createScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW, 16 / 9, 0.05, 90);
  renderer.debug.checkShaderErrors = false;   // asking about them makes the whole page wait for the graphics card
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = new THREE.Color('#040405'); scene.fog = new THREE.FogExp2('#0c0705', 0.016);
  scene.environment = reflections(renderer);
  const metal = metals(), hall = buildHall(scene, metal), composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.05);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(new ShaderPass(LIMIT)); composer.addPass(bloom); composer.addPass(new OutputPass());

  const key = new THREE.SpotLight('#fff1dc', 1, 60, 0.62, 0.6, 1.4); key.position.set(-8, 15, 15); key.target.position.set(0, 4, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.camera.near = 5;
  const cold = new THREE.SpotLight('#7fc8ff', 1, 50, 0.7, 0.8, 1.4); cold.position.set(14, 5, 8); cold.target.position.set(0, 4, 0);
  const back = new THREE.PointLight('#ff6a20', 160, 30, 1.6), flash = new THREE.PointLight('#ffb070', 0, 40, 1.5); back.position.set(0, 5, -3);
  scene.add(key, key.target, cold, cold.target, back, flash);

  const mesh = (geometry, material, to, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  const nut = new THREE.CylinderGeometry(0.15, 0.17, 0.16, 6).rotateX(Math.PI / 2);
  function word(text) {
    const group = new THREE.Group(), face = metal.face(), edge = metal.edge(); scene.add(group);
    const { depth, bolt } = ROWS[text], front = DEPTH - depth;   // all rows end at the same place in front
    const letters = rowOfLetters(text).map(l => { const m = mesh(l.geometry, [face, edge], group, l.x, l.y); for (const [x, y] of l.bolts) mesh(nut, metal.chrome, m, x, y, depth + 0.05 * bolt).scale.setScalar(bolt); return { m, x: l.x, y: l.y, z: front }; });
    return { group, letters, face, edge };
  }
  const name = word('RATOS'), presents = word('PRESENTS');
  // A plate between them, beams with warning stripes shoot out of it to both sides
  const it = new THREE.Group(), plate = new THREE.Shape([[-1.5, -0.62], [1.5, -0.62], [1.75, -0.35], [1.75, 0.35], [1.5, 0.62], [-1.5, 0.62], [-1.75, 0.35], [-1.75, -0.35]].map(p => new THREE.Vector2(...p))); scene.add(it);
  it.position.y = 4.25;
  mesh(solid(plate, 1.5, 0.1), metal.paint, it, 0, 0, 0.35);
  for (const x of [-1.2, 0, 1.2]) mesh(nut, metal.chrome, it, x, 0, 1.9);
  const beam = solid(new THREE.Shape([[0, -0.42], [3.6, -0.42], [3.35, 0.42], [0, 0.42]].map(p => new THREE.Vector2(...p))), 1.1, 0.07), beams = [1, -1].map(side => { const m = mesh(side > 0 ? beam : beam.clone().rotateZ(Math.PI), metal.stripes, it, 0, 0, 0.45); return { m, side }; });

  // --- Sparks, bolts torn off by the slams, dust
  const rnd = random('forge'), LOW = ROWS.PRESENTS.w, PLACES = [[W, 5.2, 90], [3.4, 4.25, 40], [LOW * 1.05, 0.3, 230]];
  const bits = (n, make) => LANDS.flatMap((at, i) => Array.from({ length: Math.round(PLACES[i][2] * n) }, () => make(at, i, PLACES[i])));
  const sparks = bits(1, (at, i, [w, y]) => { const a = rnd() * Math.PI, v = 4 + rnd() * (i === 2 ? 15 : 10); return { at, x: (rnd() - 0.5) * w, y: y + (i === 2 ? 0 : (rnd() - 0.5) * 2), z: 1.7, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 + 1, vz: rnd() * 9, long: 0.5 + rnd() * 1.3 }; });
  // Later ones drip from the hot letters
  for (let i = 0; i < 70; i++) sparks.push({ at: LANDS[2] + 0.5 + rnd() * 1.9, x: (rnd() - 0.5) * LOW, y: 3.3 + rnd() * 1.2, z: 1.8, vx: (rnd() - 0.5) * 2.5, vy: rnd() * 2, vz: rnd() * 2, long: 0.6 + rnd() * 0.8 });
  const scraps = bits(0.13, (at, i, [w, y]) => ({ at, x: (rnd() - 0.5) * w, y: y + 0.3, z: 1.6, vx: (rnd() - 0.5) * 11, vy: 3 + rnd() * 7, vz: 3 + rnd() * 9, long: 1.8, spin: rnd() * 14, turn: rnd() * 6 }));
  const swarm = (list, geometry, material) => { const m = new THREE.InstancedMesh(geometry, material, list.length); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
  const sparkMesh = swarm(sparks, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ fog: false })), scrapMesh = swarm(scraps, new THREE.CylinderGeometry(0.13, 0.13, 0.14, 6), metal.chrome);
  sparks.forEach((_, i) => sparkMesh.setColorAt(i, new THREE.Color(1, 1, 1)));
  const G = 15;
  // Where a thrown piece is, it jumps off the floor
  function fly(s, p, out) {
    const hit = (s.vy + Math.sqrt(s.vy * s.vy + 2 * G * s.y)) / G; let y, vy;
    if (p < hit) { y = s.y + s.vy * p - G * p * p / 2; vy = s.vy - G * p; } else { const up = (G * hit - s.vy) * 0.4, q = p - hit; y = Math.max(0.05, up * q - G * q * q / 2); vy = y > 0.05 ? up - G * q : 0; }
    out.position.set(s.x + s.vx * p, y, s.z + s.vz * p); return vy;
  }
  const puff = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#ffffff'); r.addColorStop(1, '#ffffff00'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const dust = Array.from({ length: 40 }, (_, i) => { const late = i >= 10, side = rnd() * 2 - 1, m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: late ? '#8a6a55' : '#6a6a70', transparent: true, depthWrite: false })); scene.add(m); return { m, at: LANDS[late ? 2 : 0], x: side * (late ? 5 : 4), y: late ? 0.4 : 5, vx: side * (late ? 5 : 2), z: 1.5 + rnd() * 1.5, size: 1.4 + rnd() * 2.2, long: 1.3 + rnd() * 1.4, thick: late ? 0.22 : 0.12 }; });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a40').multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); ring.position.set(0, 0.06, 1); scene.add(ring);

  // How far a word is from its place: 1 = it sets off from behind the camera, 0 = it is there. Then it springs a little
  const come = (t, i) => 1 - clamp((t - LANDS[i] + FLIGHT[i]) / FLIGHT[i]) ** 2.2, spring = (t, i) => t < LANDS[i] ? 0 : Math.exp(-(t - LANDS[i]) * 13) * Math.sin((t - LANDS[i]) * 55);
  const it3 = new THREE.Object3D(), ahead = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), warm = new THREE.Color();
  function pose(t) {
    const light = hall.update(t), since = LANDS.map(at => t - at), shout = since[2] > 0 && t < CALM ? 1 : 0;
    scene.environmentIntensity = 0.06 + light * 0.95; scene.environmentRotation.set(0.1 * Math.sin(t * 0.9), -1.2 + t * 0.62 + 1.4 * ease(clamp((t - 4.3) / 1.1)), 0);
    key.intensity = light * 480; cold.intensity = 40 + light * 200; back.intensity = 70 + light * 40;
    for (const [w, i, spin] of [[name, 0, -2.2], [presents, 2, 1.1]]) {
      const k = come(t, i), s = spring(t, i); w.group.visible = t > LANDS[i] - FLIGHT[i];
      w.letters.forEach(({ m, x, y, z }, n) => {
        const side = (n - (w.letters.length - 1) / 2) * 3 / (w.letters.length - 1), tremble = i === 2 ? shout * 0.018 : 0;
        m.position.set(x * (1 + k * 0.7) + Math.sin(t * 143 + n * 2) * tremble, y + k * (i ? 5 : 1.5) + Math.sin(t * 171 + n * 3) * tremble, z + k * 24 + s * 0.35);
        m.rotation.set(k * spin, k * side * 0.6, k * side * 0.5 + s * 0.03 * side);
      });
    }
    { const k = come(t, 1), s = spring(t, 1); it.visible = t > LANDS[1] - FLIGHT[1]; it.position.z = k * 20 + s * 0.25; it.rotation.set(0, 0, k * 5); }
    for (const { m, side } of beams) { const open = 1 - (1 - clamp(since[1] / 0.2)) ** 3; m.visible = open > 0; m.position.x = side * mix(-1.7, 1.6, open); }
    // The name is only warm, PRESENTS comes red hot and cools down
    const heat = since[2] < 0 ? 1.5 : 1.5 * (1 - clamp(since[2] / 1.35)) ** 1.6 + shout * 0.25 * (0.5 + 0.5 * Math.sin(t * 60)), spark = 0.8 * (1 - clamp(since[0] / 0.5)) ** 2;
    // Glowing steel mirrors little
    for (const [w, h] of [[name, spark], [presents, heat]]) { w.face.emissiveIntensity = h; w.edge.emissiveIntensity = h * 1.6; for (const m of [w.face, w.edge]) m.color.setScalar(1 - 0.85 * clamp(h * 1.4)); }
    flash.intensity = 0; since.forEach((s, i) => { if (s >= 0 && s < 0.5) { flash.intensity = 260 * [1, 0.6, 2][i] * (1 - s / 0.5) ** 3; flash.position.set(0, PLACES[i][1] + 0.6, 4.5); } });
    sparks.forEach((s, i) => {
      const p = t - s.at, on = p > 0 && p < s.long;
      if (on) { const vy = fly(s, p, it3); ahead.set(s.vx, vy, s.vz); const v = ahead.length(); it3.quaternion.setFromUnitVectors(Z, ahead.divideScalar(v)); const fade = 1 - p / s.long; it3.scale.set(0.035 * fade + 0.012, 0.035 * fade + 0.012, 0.08 + v * 0.045); sparkMesh.setColorAt(i, warm.setRGB(9 * fade + 1, 4.5 * fade * fade + 0.2, 1.4 * fade ** 4)); } else it3.scale.setScalar(0);
      it3.updateMatrix(); sparkMesh.setMatrixAt(i, it3.matrix);
    });
    scraps.forEach((s, i) => { const p = t - s.at; if (p > 0) { fly(s, Math.min(p, s.long), it3); it3.rotation.set(s.turn + s.spin * Math.min(p, 1.3), s.turn, 0); it3.scale.setScalar(1); } else it3.scale.setScalar(0); it3.updateMatrix(); scrapMesh.setMatrixAt(i, it3.matrix); });
    sparkMesh.instanceMatrix.needsUpdate = scrapMesh.instanceMatrix.needsUpdate = sparkMesh.instanceColor.needsUpdate = true;
    for (const d of dust) { const p = (t - d.at) / d.long, out = 1 - (1 - clamp(p)) ** 2; d.m.visible = p > 0 && p < 1; d.m.position.set(d.x + d.vx * out, d.y + out * 1.1, d.z + out); d.m.scale.setScalar(d.size * (0.6 + out * 1.6)); d.m.material.opacity = d.thick * (1 - clamp(p)) * clamp(p * 12); }
    const wave = since[2] / 0.55; ring.visible = wave > 0 && wave < 1; ring.scale.setScalar(2 + ease(clamp(wave)) * 16); ring.material.opacity = 0.8 * (1 - clamp(wave)) ** 2;
    // The camera. A narrow picture is seen from farther away
    const far = Math.max(1, 1.5 / camera.aspect), [x, y, z, lx, ly, lz] = [1, 2, 3, 4, 5, 6].map(i => along(CAMERA, t, i)), shake = since.reduce((s, v, i) => v > 0 ? s + POWER[i] * Math.exp(-v * 6.5) : s, 0) + shout * 0.012;
    camera.position.set(x + Math.sin(t * 97) * shake, y + Math.cos(t * 83) * shake, t > DIVE ? z * mix(far, 1, clamp((t - DIVE) / (LONG - DIVE))) : z * far);
    camera.up.set(Math.sin(t * 61) * shake * 0.12 + 0.35 * (1 - ease(clamp(t / LANDS[0]))), 1, 0); camera.lookAt(lx, ly, lz);
  }
  let drawn = '';
  const render = (t, w, h) => {
    const k = Math.min(1, WIDE / w), cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k)), { domElement } = renderer;
    if (domElement.width !== cw || domElement.height !== ch) { renderer.setPixelRatio(1); renderer.setSize(cw, ch, false); composer.setPixelRatio(1); composer.setSize(cw, ch); camera.aspect = cw / ch; camera.updateProjectionMatrix(); }
    const now = [t, cw, ch].join();
    if (now !== drawn) { drawn = now; pose(t); composer.render(); }
    return domElement;
  };
  // Shaders are compiled by the graphics card while the page goes on, then everything is drawn once, so that nothing is missing or late when the logo starts
  const breath = () => new Promise(done => setTimeout(done, 30));
  async function warmUp() {
    pose(3.3);
    renderer.setRenderTarget(composer.readBuffer);   // shaders differ by where they draw
    const compiled = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await compiled;
    for (const t of [1, 3.3]) { await breath(); if (closed) return; render(t, 64, 36); }
  }
  let closed = false;
  return {
    ready: warmUp().catch(e => console.error('Logo', e)),
    // Draws the moment t in the size of w x h and returns the canvas
    render,
    close() {
      closed = true;
      scene.traverse(o => { o.geometry?.dispose(); o.dispose?.(); for (const m of [o.material].flat()) { if (!m) continue; for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } });
      composer.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }
  };
}
