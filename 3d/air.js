// Air that is seen: beams of the light with a shadow between things that stand in its way, and a haze around lamps. Drawn small and spread out, so it costs little.
// Values are look.air of picture.js: { beams, lamps, thick, low, reach, tint }
//   thick = share of light one metre of air turns to the eye, about 0.004 (clear) to 0.03 (dusty), beams and lamps = how much of it from each kind, 0 = none
//   low = how quickly it gets thinner with height, 1/m (0 = the same everywhere), reach = metres to which beams are looked for, tint = colour of the dust
// light.userData.air = share of one light, 0 = it is not seen in the air
import * as THREE from 'three';

const LAMPS = 12, FADE = [26, 40];   // the most lamps at once, metres from the eye between which their haze disappears
const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const MARCH = `
#include <packing>
varying vec2 vUv;
uniform highp sampler2D distances, sunMap;
uniform vec4 lens;
uniform mat4 view, sunMatrix;
uniform vec3 sun, sunWay, tint;
uniform float thick, low, reach, time;
uniform vec4 lampAt[${LAMPS}];     // place, how far it shines
uniform vec3 lampLight[${LAMPS}];
uniform vec4 lampCone[${LAMPS}];   // way of a cone and the cosine of its half, -2 = to all sides
uniform int lamps;
float dust(vec3 p) { return 1.0 + 0.45 * sin(p.x * 0.7 + time * 0.23 + 2.0 * sin(p.z * 0.31 + time * 0.11)) * sin(p.z * 0.6 - time * 0.17 + p.y * 1.1); }
void main() {
  float far = texture2D(distances, vUv).x;
  vec3 ray = vec3((vUv * 2.0 - 1.0) * lens.xy, -1.0);
  float stretch = length(ray), end = min(far * stretch, reach);
  vec3 eye = view[3].xyz, way = mat3(view) * (ray / stretch), sum = vec3(0.0);
  if (sun != vec3(0.0)) {
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), size = end / float(STEPS), lit = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = eye + way * size * (float(i) + turn);
      vec3 s = (sunMatrix * vec4(p, 1.0)).xyz;
      float seen = s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || s.z > 1.0 ? 1.0 : step(s.z - 0.0015, unpackRGBAToDepth(textureLod(sunMap, s.xy, 0.0)));
      lit += seen * exp(-low * max(p.y, 0.0)) * dust(p);
    }
    float k = dot(way, sunWay), g = 0.6;   // dust sends the most light on, the way it came
    sum += sun * lit * size * thick * (0.35 + 0.65 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * k, 1.5));
  }
  // Haze around a lamp, exactly: light falls with the square of the distance all along the look
  for (int i = 0; i < lamps; i++) {
    vec3 to = lampAt[i].xyz - eye;
    float along = dot(to, way), off = sqrt(max(dot(to, to) - along * along, 0.0025)), all = min(far * stretch, along + lampAt[i].w);
    if (off > lampAt[i].w || all <= 0.0) continue;
    float haze = (atan((all - along) / off) + atan(along / off)) / off * pow(1.0 - off / lampAt[i].w, 2.0);
    if (lampCone[i].w > -1.5) {   // only under its shade: how the light goes at the nearest place of the look
      vec3 p = eye + way * clamp(along, 0.0, all) - lampAt[i].xyz;
      haze *= smoothstep(lampCone[i].w - 0.12, lampCone[i].w + 0.25, dot(normalize(p), lampCone[i].xyz));
    }
    sum += lampLight[i] * max(haze, 0.0) * thick;
  }
  gl_FragColor = vec4(min(sum * tint, 30.0), min(far, 1e4));
}`;
// Neighbours at about the same distance are put together, so that edges of things stay
const SPREAD = `
varying vec2 vUv;
uniform sampler2D map;
uniform vec2 way;
void main() {
  vec4 c = texture2D(map, vUv);
  vec3 sum = c.rgb; float all = 1.0;
  for (int i = -4; i <= 4; i++) {
    if (i == 0) continue;
    vec4 s = texture2D(map, vUv + way * float(i));
    float w = exp(-0.09 * float(i * i)) * max(0.02, 1.0 - abs(s.a - c.a) / (0.12 * c.a + 0.05));
    sum += s.rgb * w; all += w;
  }
  gl_FragColor = vec4(sum / all, c.a);
}`;

export function createAir() {
  const list = (n, make) => Array.from({ length: n }, make), white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const u = {
    distances: { value: null }, sunMap: { value: white }, lens: { value: new THREE.Vector4() }, view: { value: new THREE.Matrix4() }, sunMatrix: { value: new THREE.Matrix4() }, sun: { value: new THREE.Vector3() }, sunWay: { value: new THREE.Vector3() }, tint: { value: new THREE.Color() },
    thick: { value: 0 }, low: { value: 0 }, reach: { value: 30 }, time: { value: 0 }, lampAt: { value: list(LAMPS, () => new THREE.Vector4()) }, lampLight: { value: list(LAMPS, () => new THREE.Vector3()) }, lampCone: { value: list(LAMPS, () => new THREE.Vector4()) }, lamps: { value: 0 }
  };
  const common = { vertexShader: VERTEX, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false };
  const march = new THREE.ShaderMaterial({ ...common, fragmentShader: MARCH, uniforms: u, defines: { STEPS: 12 } }), spread = new THREE.ShaderMaterial({ ...common, fragmentShader: SPREAD, uniforms: { map: { value: null }, way: { value: new THREE.Vector2() } } });
  const eye = new THREE.Vector3(), at = new THREE.Vector3(), to = new THREE.Vector3(), near = [], away = new Map(), byDistance = (a, b) => away.get(a) - away.get(b);
  return {
    materials: [march, spread],
    steps(n) { if (n && march.defines.STEPS !== n) { march.defines.STEPS = n; march.needsUpdate = true; } },
    // Reads the lights of the scene. False = there is nothing to be seen in the air
    ready(look, lights, camera, distances, steps) {
      if (!look || !steps) return false;
      const { beams = 1, lamps = 1, thick = 0.008, low = 0, reach = 30, tint = '#ffffff' } = look;
      this.steps(steps);
      const y = Math.tan(camera.getEffectiveFOV() * Math.PI / 360);
      u.lens.value.set(y * camera.aspect, y, 0, 0); u.view.value.copy(camera.matrixWorld); u.distances.value = distances;
      u.thick.value = thick; u.low.value = low; u.reach.value = reach; u.tint.value.set(tint); u.time.value = performance.now() / 1000 % 3600;
      u.sun.value.setScalar(0); u.sunMap.value = white;
      eye.setFromMatrixPosition(camera.matrixWorld);
      near.length = 0; away.clear();
      for (const l of lights) {
        const share = l.userData.air ?? 1;
        if (!share || !l.visible || !l.intensity) continue;
        if (l.isDirectionalLight) {
          if (!beams || !l.castShadow || !l.shadow.map) continue;
          u.sun.value.set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * beams * share);
          u.sunMap.value = l.shadow.map.texture; u.sunMatrix.value.copy(l.shadow.matrix);
          u.sunWay.value.setFromMatrixPosition(l.matrixWorld).sub(at.setFromMatrixPosition(l.target.matrixWorld)).normalize();
        } else if (lamps && (l.isPointLight || l.isSpotLight)) {
          const d = at.setFromMatrixPosition(l.matrixWorld).distanceTo(eye);
          if (d < FADE[1]) { away.set(l, d); near.push(l); }
        }
      }
      near.sort(byDistance);
      const n = u.lamps.value = Math.min(LAMPS, near.length);
      for (let i = 0; i < n; i++) {
        const l = near[i], k = l.intensity * lamps * (l.userData.air ?? 1) * Math.min(1, (FADE[1] - away.get(l)) / (FADE[1] - FADE[0]));
        at.setFromMatrixPosition(l.matrixWorld);
        u.lampAt.value[i].set(at.x, at.y, at.z, l.distance || 9);
        u.lampLight.value[i].set(l.color.r * k, l.color.g * k, l.color.b * k);
        if (l.isSpotLight) { to.setFromMatrixPosition(l.target.matrixWorld).sub(at).normalize(); u.lampCone.value[i].set(to.x, to.y, to.z, Math.cos(l.angle)); } else u.lampCone.value[i].set(0, 0, 0, -2);
      }
      return n > 0 || u.sun.value.x + u.sun.value.y + u.sun.value.z > 0;
    },
    dispose() { march.dispose(); spread.dispose(); white.dispose(); }
  };
}
