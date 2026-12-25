// Small things that float in the air around the player: dust, pollen, fine sand. They are in a box that goes with the eyes, so a few of them are enough for a place of any size, and they shine where the light with a shadow reaches.
//   const motes = createMotes(scene, { sun, count: 900, box: [14, 5, 14], size: 0.006, drift: [0.05, -0.01, 0.02] });   motes.update(dt);   once per step
// color = their light in the sun, dim = share of it in a shadow, lamps = lights without a shadow that they pass by (8 at most), sway = metres they are carried around
import * as THREE from 'three';

const LAMPS = 8;
export function createMotes(scene, { sun = null, lamps = [], count = 800, box = [14, 5, 14], size = 0.006, color = [1, 0.95, 0.85], dim = 0.12, drift = [0.04, -0.01, 0.02], sway = 0.25, power = 1, floor = 0, seed = 1 } = {}) {
  let s = seed * 7919 + 13;
  const next = () => (s = s * 16807 % 2147483647) / 2147483647, place = new Float32Array(count * 3), kind = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { for (let k = 0; k < 3; k++) place[i * 3 + k] = next(); kind[i * 2] = next(); kind[i * 2 + 1] = next(); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(place, 3)); geometry.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  lamps = lamps.slice(0, LAMPS);
  const uniforms = {
    box: { value: new THREE.Vector3(...box) }, eye: { value: new THREE.Vector3() }, drift: { value: new THREE.Vector3(...drift) }, tone: { value: new THREE.Vector3(...color).multiplyScalar(power) }, sunMap: { value: white }, sunMatrix: { value: new THREE.Matrix4() },
    time: { value: 0 }, size: { value: size }, scale: { value: 1000 }, dim: { value: dim }, sway: { value: sway }, low: { value: floor }, sunny: { value: sun ? 1 : 0 },
    lampAt: { value: Array.from({ length: LAMPS }, (_, i) => new THREE.Vector4(0, 0, 0, lamps[i]?.distance || 8)) }, lampLight: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) }
  };
  const material = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: `#include <packing>
attribute vec2 kind;
uniform vec3 box, eye, drift, tone; uniform float time, size, scale, dim, sway, low, sunny; uniform highp sampler2D sunMap; uniform mat4 sunMatrix; uniform vec4 lampAt[${LAMPS}]; uniform vec3 lampLight[${LAMPS}];
varying vec3 vLight;
void main() {
  float a = kind.x * 6.2832, t = time * (0.25 + kind.y * 0.5);
  vec3 p = position * box + drift * time * (0.6 + 0.8 * kind.y) + sway * vec3(sin(t + a), 0.5 * sin(t * 0.7 + a * 3.0), cos(t * 0.9 + a * 2.0));
  p = mod(p - eye + 0.5 * box, box) - 0.5 * box;   // the box goes with the eyes, the motes stay
  vec3 edge = smoothstep(vec3(0.5), vec3(0.36), abs(p) / box);
  p += eye;
  vec4 v = viewMatrix * vec4(p, 1.0);
  float away = -v.z, wide = size * (0.5 + kind.y) * scale / max(away, 0.05), light = dim;
  if (sunny > 0.5) { vec3 s = (sunMatrix * vec4(p, 1.0)).xyz; light = max(dim, s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 ? 1.0 : step(s.z - 0.002, unpackRGBAToDepth(texture2D(sunMap, s.xy)))); }
  vLight = tone * light;
  for (int i = 0; i < ${LAMPS}; i++) { vec3 d = lampAt[i].xyz - p; float q = dot(d, d); vLight += lampLight[i] * max(0.0, 1.0 - q / (lampAt[i].w * lampAt[i].w)) / (0.3 + q); }
  float glint = 0.55 + 0.45 * sin(time * (0.8 + 2.0 * kind.x) + a * 5.0);   // they turn
  vLight *= edge.x * edge.y * edge.z * smoothstep(0.25, 0.9, away) * step(low, p.y) * glint * min(1.0, wide * wide / 2.25);
  gl_PointSize = clamp(wide, 1.5, 14.0);
  gl_Position = dot(vLight, vec3(1.0)) < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
}`,
    fragmentShader: 'varying vec3 vLight; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vLight * smoothstep(1.0, 0.1, r), 1.0); }' });
  const points = new THREE.Points(geometry, material), target = new THREE.Vector2(), v = new THREE.Vector3();
  points.frustumCulled = false; points.renderOrder = 9; points.raycast = () => {}; points.name = 'motes';
  points.onBeforeRender = (renderer, _, camera) => {
    const to = renderer.getRenderTarget();
    uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);
    uniforms.scale.value = (to ? to.height : renderer.getDrawingBufferSize(target).y) / 2 * camera.projectionMatrix.elements[5];
    const map = sun?.shadow.map;
    uniforms.sunMap.value = map ? map.texture : white; if (map) uniforms.sunMatrix.value.copy(sun.shadow.matrix);
    lamps.forEach((l, i) => { v.setFromMatrixPosition(l.matrixWorld); const o = uniforms.lampAt.value[i]; o.x = v.x; o.y = v.y; o.z = v.z; uniforms.lampLight.value[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * 0.12 * power); });
    material.uniformsNeedUpdate = true;
  };
  scene.add(points);
  return { points, uniforms, update(dt) { uniforms.time.value += dt; }, dispose() { points.removeFromParent(); geometry.dispose(); material.dispose(); white.dispose(); } };
}
