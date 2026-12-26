// A laser and a light on a weapon: a thin beam in the air with its dot, or a cone of light, and the glare whoever looks into them sees. gun.attach() of firearm.js takes an option with `beam` and does the rest, gun.beam.on = false switches it off.
//   beam: { kind: 'laser' or 'light', from: name of the empty node where the light comes out, lens: name of the mesh that shines, colour, zero: m where it crosses the line of the sights (25),
//     power: of a light, how bright it is from 9 m on (60), angle: of a light, half of its cone in radians (0.36) }
// It always goes where the weapon points, so while the hands do something else with it the beam goes there too.
// There is one real light in a scene for all of them, torchOf(): the number of lights is a part of every program of the graphics card, and one more costs something at every pixel. The player has it first, then whoever is the nearest with a light. Of the others the glare is still seen.
// The light has no shadow. It ends a little behind what it falls on, so it does not come out of the other side of a wall
import * as THREE from 'three';

const FAR = 80, PANES = 3, { min, max } = Math;   // m a beam goes, sheets of glass it goes through
const COMMON = { transparent: true, forceSinglePass: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
const flat = new THREE.PlaneGeometry(2, 2), at = new THREE.Vector3(), eye = new THREE.Vector3(), size = new THREE.Vector2();

// Never thinner than a pixel: then it only gets weaker, so it does not blink
const LINE = `
uniform vec3 from, to;
uniform float high;
varying float vAlong, vAside, vFar;
void main() {
  float k = position.y * 0.5 + 0.5, reach = length(to - from);
  k *= k;   // more of it near the weapon does not matter, both ends are straight
  vec3 p = mix(from, to, k), way = (to - from) / max(reach, 1e-4), look = p - cameraPosition;
  vec3 aside = normalize(cross(way, look) + vec3(1e-6));
  float pixel = 2.0 * max(-(viewMatrix * vec4(p, 1.0)).z, 0.02) / (projectionMatrix[1][1] * high), wide = max(0.0022, 1.6 * pixel);
  vAlong = k * reach; vAside = position.x; vFar = 0.0022 / wide;
  gl_Position = projectionMatrix * viewMatrix * vec4(p + aside * position.x * wide, 1.0);
}`;
const GLOW = `
varying float vAlong, vAside, vFar;
uniform vec3 colour;
uniform float time, power;
void main() {
  float core = exp(-5.0 * vAside * vAside), dust = 0.7 + 0.3 * sin(vAlong * 5.3 + time * 1.7) * sin(vAlong * 1.9 - time * 0.9) + 0.25 * sin(vAlong * 31.0 - time * 2.3);
  float seen = smoothstep(0.0, 0.25, vAlong) * (0.35 + 0.65 * exp(-vAlong * 0.12)) * max(sqrt(vFar), 0.3);
  gl_FragColor = vec4(colour * power * core * dust * seen, 1.0);
}`;
// A round spot turned to the eye. It stands a little in front of what it lies on
const SPOT = `
uniform vec3 place;
uniform float wide, least, high, lift;
varying vec2 vAt;
void main() {
  vec4 p = viewMatrix * vec4(place, 1.0);
  float pixel = 2.0 * max(-p.z, 0.02) / (projectionMatrix[1][1] * high), r = max(wide, least * pixel);
  p.xyz *= 1.0 - min(0.5, (lift + r * 0.5) / max(length(p.xyz), 1e-3));
  p.xy += position.xy * r;
  vAt = position.xy;
  gl_Position = projectionMatrix * p;
}`;
const DOT = `
varying vec2 vAt;
uniform vec3 colour;
uniform float power;
void main() {
  float d = length(vAt);
  if (d > 1.0) discard;
  float core = 1.0 - smoothstep(0.16, 0.26, d), halo = exp(-d * d * 9.0) * (1.0 - d);
  gl_FragColor = vec4(power * (colour * (halo * 0.9 + core * 5.0) + vec3(core * 1.6)), 1.0);
}`;
const GLARE = `
varying vec2 vAt;
uniform vec3 colour;
uniform float power;
void main() {
  float d = length(vAt);
  if (d > 1.0) discard;
  float rays = pow(abs(cos(atan(vAt.y, vAt.x) * 3.0 + 0.4)), 14.0) * exp(-d * 4.0), ball = exp(-d * d * 60.0) * 6.0 + exp(-d * 6.0);
  gl_FragColor = vec4((colour * (ball + 0.35 * rays) + vec3(exp(-d * d * 160.0) * 4.0)) * power * (1.0 - d) * (1.0 - d), 1.0);
}`;
const material = (vertexShader, fragmentShader, uniforms) => new THREE.ShaderMaterial({ ...COMMON, vertexShader, fragmentShader, uniforms: Object.fromEntries(Object.entries({ colour: new THREE.Color(), power: 1, high: 1080, ...uniforms }).map(([k, value]) => [k, { value }])) });

// The light of all torches in a scene. Ask for it before the materials of the scene are made.
// Somebody in a group of his own, who comes into scenes that are drawn already (createDouble with a group for its scene), brings no light there: all programs of that scene would be made again and the page would stand for seconds.
// He shares the one of the scene his group is in, before it is in any only the glare of his torch is seen
const torches = new WeakMap();
export function torchOf(scene) {
  while (scene.parent) scene = scene.parent;
  let torch = torches.get(scene);
  if (torch) return torch;
  const lamp = new THREE.SpotLight('#ffffff', 0, 0, 0.36, 0.9, 1), wishes = new Map();
  lamp.userData.air = 0.12; lamp.userData.held = 0;   // it stands in front of the hands and shines away from them
  // It gets weaker with distance itself and not with its square: eyes get used to what is near, a real one would burn it out
  if (scene.isScene) scene.add(lamp, lamp.target);
  function shine() {
    let best = null;
    for (const w of wishes.values()) if (!best || w.rank > best.rank) best = w;
    if (!best) { lamp.intensity = 0; return; }
    lamp.color.copy(best.colour); lamp.angle = best.angle; lamp.intensity = best.power; lamp.distance = best.far;
    lamp.position.copy(best.at); lamp.target.position.copy(best.at).add(best.way);
    lamp.updateMatrixWorld(); lamp.target.updateMatrixWorld();
  }
  torch = {
    lamp,
    // wish = { at, way, colour, angle, power, far, rank }, null = it does not shine
    ask(who, wish) { if (wish) wishes.set(who, wish); else if (!wishes.delete(who)) return; shine(); }
  };
  torches.set(scene, torch);
  return torch;
}

// For one weapon, made with it so that its programs are ready before the first one is put on. find(from, way, far) = the first thing in the way as { point, distance, clear: it is glass } or null
//   beams.fit(option.beam, object) or fit(null); every picture: beams.update({ at: where it comes out as it is seen, way, own: true = by the one whose eyes are the picture }), null = it is not seen now
export function createBeams(scene, find) {
  const torch = torchOf(scene), root = new THREE.Group(), who = {}, colour = new THREE.Color(), way = new THREE.Vector3(), from = new THREE.Vector3(), start = new THREE.Vector3(), seen = new THREE.Vector3();   // seen = the eye of the last picture
  const make = m => { const mesh = new THREE.Mesh(flat, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3; mesh.raycast = () => {}; mesh.onBeforeRender = tall; root.add(mesh); return mesh; };
  const line = make(material(LINE, GLOW, { from: new THREE.Vector3(), to: new THREE.Vector3(), time: 0 })), dot = make(material(SPOT, DOT, { place: new THREE.Vector3(), wide: 0.02, least: 6, lift: 0.004 })), glare = make(material(SPOT, GLARE, { place: new THREE.Vector3(), wide: 0.1, least: 8, lift: 0.03 }));
  let spec = null, lens = null, node = null, on = true, shines = null;
  scene.add(root);
  // How many rows the picture has, and for the glare how straight into it this eye looks: seen from behind there is none
  function tall(renderer, _, camera) {
    const { uniforms: u } = this.material;
    u.high.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
    if (this === glare) {
      seen.setFromMatrixPosition(camera.matrixWorld);
      eye.copy(seen).sub(u.place.value);
      const far = eye.length(), straight = max(0, eye.dot(way) / max(far, 1e-3)), laser = spec?.kind === 'laser';
      u.power.value = laser ? 0.4 * straight ** 8 + 3 * straight ** 300 : 0.5 * straight ** 2 + 9 * straight ** 24;
      u.wide.value = laser ? 0.03 + 0.012 * far : 0.07 + far * (0.02 + 0.06 * straight ** 24);
    }
    this.material.uniformsNeedUpdate = true;
  }
  const lit = () => { if (lens) lens.material.emissiveIntensity = on ? spec.kind === 'laser' ? 9 : 40 : 0; };
  function hide() { line.visible = dot.visible = glare.visible = false; shines = null; torch.ask(who, null); }
  // Through glass
  function meet(far) {
    let gone = 0;
    start.copy(from);
    for (let i = 0; i <= PANES; i++) {
      const hit = find(start, way, far - gone);
      if (!hit) return null;
      gone += hit.distance;
      if (!hit.clear) return { point: hit.point, distance: gone };
      gone += 0.002; start.copy(from).addScaledVector(way, gone);
    }
    return null;
  }
  const beams = {
    root,
    get spec() { return spec; }, get node() { return node; },
    get on() { return on; }, set on(yes) { on = !!yes; lit(); if (!on) hide(); },
    // { at, way, kind } of the light that shines now, null = none, for whoever is dazzled by it
    get shines() { return shines; },
    fit(its, object = null) {
      hide();
      spec = its ?? null; lens = node = null;
      if (!spec) return;
      node = object.getObjectByName(spec.from); lens = object.getObjectByName(spec.lens);
      if (!node || !lens) throw new Error(`There is no "${node ? spec.lens : spec.from}" for the beam`);
      colour.set(spec.colour);
      if (!lens.userData.shines) { lens.userData.shines = true; lens.material = new THREE.MeshStandardMaterial({ color: '#8a8f93', roughness: 0.12, metalness: 0.1, emissive: colour, emissiveIntensity: 0 }); lens.castShadow = false; }
      for (const m of [line, dot, glare]) m.material.uniforms.colour.value.copy(colour);
      lit();
    },
    update(state) {
      if (!spec || !on || !state) { if (shines) hide(); return; }
      from.copy(state.at); way.copy(state.way);
      const hit = meet(FAR), far = hit?.distance ?? FAR, laser = spec.kind === 'laser';
      shines = { at: from, way, kind: spec.kind };
      glare.visible = true; glare.material.uniforms.place.value.copy(from);
      line.visible = laser; dot.visible = laser && !!hit;
      if (laser) {
        const { uniforms: u } = line.material;
        u.from.value.copy(from); u.to.value.copy(from).addScaledVector(way, far); u.time.value = performance.now() / 1000 % 1000; u.power.value = 0.8;
        if (hit) { dot.material.uniforms.place.value.copy(hit.point); dot.material.uniforms.wide.value = 0.016 + 0.0016 * far; }
        return;
      }
      // The same for a near wall. That of somebody else falls on this one from the front, a full one would burn out all that is in the hands
      const { power = 60, angle = 0.36 } = spec;
      torch.ask(who, { at: from, way, colour, angle, power: power * (state.own ? 1 : 0.35) * min(1, 0.1 + far / 9), far: hit ? far * 1.35 + (state.own ? 2.5 : 0.5) : FAR, rank: state.own ? Infinity : 1 / max(0.1, seen.distanceTo(from)) });
    },
    dispose() { hide(); root.removeFromParent(); for (const m of [line, dot, glare]) m.material.dispose(); }
  };
  return beams;
}
