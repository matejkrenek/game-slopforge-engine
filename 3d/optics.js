// Sights with a pane of glass and a shining mark in it: holographic and red dot. The mark is not painted on the glass, it hangs far in front of it like in a real one:
// wherever the eye is behind the pane, the mark lies on the place the sight points to, and it is gone when the eye looks past the pane.
//   const sight = await loadModel(url);
//   fitOptic(sight.root, { glass: 'glass', panes: ['front'], mark: { colour: '#ff2a12', power: 6, shapes: [{ dot: [0, 0], size: 0.6 }, { ring: 9.9, width: 0.6 }, { line: [0, 10, 0, 14], width: 0.6 }] } })
// Angles of the mark are in milliradians, 1 = 1 cm at 10 m, x right, y up. The sight points to its own -Z. Its nodes must not be scaled
import * as THREE from 'three';

const MOST = 16;
const VERTEX = `
varying vec3 vWay;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vWay = transpose(mat3(modelMatrix)) * (at.xyz - cameraPosition);   // from the eye, seen by the sight
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
const FRAGMENT = `
varying vec3 vWay;
uniform vec4 at[${MOST}];
uniform vec2 how[${MOST}];   // width, 1 = ring
uniform int count;
uniform vec3 colour;
uniform float power;
void main() {
  if (vWay.z >= 0.0) discard;                       // from the front the mark is not seen
  vec2 p = vWay.xy / -vWay.z * 1000.0;
  float px = max(max(fwidth(p.x), fwidth(p.y)), 1e-4), near = 1e4;
  for (int i = 0; i < ${MOST}; i++) {
    if (i >= count) break;
    float d;
    if (how[i].y > 0.5) d = abs(length(p - at[i].xy) - at[i].z);
    else { vec2 a = p - at[i].xy, b = at[i].zw - at[i].xy; d = length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-6), 0.0, 1.0)); }
    near = min(near, d - max(how[i].x * 0.5, px * 0.8));   // never thinner than a pixel, so a small dot does not blink
  }
  float line = 1.0 - smoothstep(-0.5 * px, 0.5 * px, near), shine = 0.035 * exp(-max(near, 0.0) / 0.9);
  gl_FragColor = vec4(colour * power * (line + shine), line * 0.95);   // covers a bright background a little, otherwise it would be lost on white paper
}`;

export function createMark({ colour = '#ff2a12', power = 6, shapes = [{ dot: [0, 0], size: 0.6 }] } = {}) {
  if (shapes.length > MOST) throw new Error(`A mark can have ${MOST} shapes at most`);
  const at = Array.from({ length: MOST }, () => new THREE.Vector4()), how = Array.from({ length: MOST }, () => new THREE.Vector2());
  shapes.forEach((s, i) => {
    if (s.ring) { at[i].set(...(s.at ?? [0, 0]), s.ring, 0); how[i].set(s.width, 1); }
    else if (s.line) { at[i].set(...s.line); how[i].set(s.width, 0); }
    else { at[i].set(...s.dot, ...s.dot); how[i].set(s.size, 0); }
  });
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, forceSinglePass: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { at: { value: at }, how: { value: how }, count: { value: shapes.length }, colour: { value: new THREE.Color(colour) }, power: { value: power } }
  });
}

// Coated glass: a thin reflection of the surroundings, otherwise clear
export const createGlass = ({ tint = '#9db8ff', clear = 0.92 } = {}) =>
  new THREE.MeshStandardMaterial({ color: tint, metalness: 1, roughness: 0.06, transparent: true, forceSinglePass: true, opacity: 1 - clear, depthWrite: false, side: THREE.DoubleSide });

// Turns meshes of a model into panes and puts the mark into one of them. root = the model, glass = name of the mesh with the mark, panes = names of the others
export function fitOptic(root, { glass, panes = [], mark, tint, clear }) {
  const coat = createGlass({ tint, clear });
  for (const name of [...panes, glass]) {
    const o = root.getObjectByName(name);
    if (!o) throw new Error(`The sight has no pane "${name}"`);
    o.material = coat;
    o.castShadow = false;
    o.renderOrder = 1;
    if (name !== glass) continue;
    const m = new THREE.Mesh(o.geometry, createMark(mark));
    m.name = name + '_mark';
    m.renderOrder = 2;
    m.castShadow = false;
    o.add(m);
  }
  return root;
}
