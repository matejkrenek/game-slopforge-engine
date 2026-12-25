// Shadow maps that are not drawn whole in every picture. What stands still is drawn once into a map of its own, the light then gets a copy of it with only what moves drawn over,
// and only the part of the map where something moves is touched at all. Nobody has to say what moves: a thing that changed is drawn every time until it rests for a while.
//   const shadows = createShadows(renderer);                    from then on it does the work of renderer.shadowMap
//   shadows.world(scene, layers) before the world is drawn, shadows.hand(layers, camera) before the things in the hand, both once for every picture
// Whatever else draws the scene (surroundings.js) gets whole maps in the ordinary way
// What moves is drawn from a rougher shape where the map could not show the real one, see coarse.js
// object.userData.inner = true: it is inside of something else that casts, so it is left out in the world
// object.userData.shade = a rougher shape for the maps that the thing brings itself, with the attributes its own depth material needs
// object.userData.steady = pictures after which it counts as standing still, for a thing that changes now and then, always the same number of them
import * as THREE from 'three';
import { coarse, roughen } from './coarse.js';

const PICK = 29;                        // layer of what is drawn into a map just now, nobody else may use it
const REST = 12, LONGEST = 1200;        // pictures without a change after which a thing counts as standing still, the most when it moves again and again
const AWAY = 120;                       // pictures without a thing after which it did not only blink: another scene was drawn meanwhile, so it does not count as one that moves again
const FORGET = 2000;                    // pictures after which the map of a lamp that is not there any more is thrown away
const SMALL = 2.4, EDGE = 6;            // pixels of the map: radius of a thing whose shadow nobody would see, border around what moves (the soft edge reads over it)
const { min, max, ceil, floor } = Math;

// Everything about casters is in plain arrays side by side, because all of them are looked at in every picture: a list of objects would be all over the memory
function createList() {
  let room = 256;
  const list = {
    count: 0, objects: [], above: new Int32Array(room),              // above = the nearest caster over it in the tree, -1 = none
    layers: new Int32Array(room), moves: new Uint8Array(room), place: new Float32Array(room * 4), grain: new Float32Array(room),   // place = middle and radius in the world, grain = radius of one thing where many are drawn at once
    add(object, above) {
      if (list.count === room) { room *= 2; for (const k of ['above', 'layers', 'moves', 'place', 'grain']) { const old = list[k]; list[k] = new old.constructor(old.length * 2); list[k].set(old); } }
      list.objects[list.count] = object; list.above[list.count] = above;
      return list.count++;
    }
  };
  return list;
}

export function createShadows(renderer) {
  const maps = renderer.shadowMap, whole = maps.render, known = new WeakMap(), lamps = new Map(), list = createList(), picked = [], eye = { layers: new THREE.Layers() };
  const root = { visible: true, layers: { test: () => false }, children: picked };   // stands for the scene, so that nothing but the picked things is gone through
  const sphere = new THREE.Sphere(), v = new THREE.Vector3(), old = new THREE.Vector4(), around = new THREE.Box3(), each = new THREE.Matrix4();
  // three.js gives it pictures of what casts. A solid thing needs none of them, and with them its program would be another one than the one that was prepared
  const solid = () => { const m = make(); for (const [k, value] of [['map', null], ['alphaMap', null], ['displacementMap', null], ['alphaTest', 0]]) Object.defineProperty(m, k, { get: () => value, set() {} }); return m; };
  const make = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), kinds = { still: solid(), skinned: solid(), instanced: solid(), coloured: solid() }, cut = new Map(), ours = new WeakSet(Object.values(kinds));
  let mode = null, scene = null, layers = 1, held = 0, picture = 0, standing = 0;   // standing = raised whenever what stands still is not the same
  eye.layers.set(PICK);

  // A copy of one part of a map: colour is the distance packed into a pixel, it goes to the depth too, so that what moves is hidden behind what stands
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { map: { value: null } }, depthFunc: THREE.AlwaysDepth, blending: THREE.NoBlending, toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: '#include <packing>\nuniform sampler2D map;\nvoid main() { vec4 c = texelFetch(map, ivec2(gl_FragCoord.xy), 0); gl_FragColor = c; gl_FragDepth = min(unpackRGBAToDepth(c), 1.0); }'
  })), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  sheet.frustumCulled = false;
  let ready = false;

  // What it casts its shadow with. three.js has one material for everything and looks for its program again whenever a skinned or instanced thing comes after another one, so each kind has its own.
  // What is cut out of a picture has one for each of its materials
  function depthOf(object) {
    const { material } = object, now = object.customDepthMaterial;
    if (now && !ours.has(now)) return now;
    if (Array.isArray(material)) return object.customDepthMaterial = object.isSkinnedMesh ? kinds.skinned : object.isInstancedMesh ? object.instanceColor ? kinds.coloured : kinds.instanced : undefined;
    const kind = object.isSkinnedMesh ? 'skinned' : object.isInstancedMesh ? object.instanceColor ? 'coloured' : 'instanced' : 'still';
    if (!(material.alphaTest > 0 && (material.map || material.alphaMap)) && !material.displacementMap) return now === kinds[kind] ? now : object.customDepthMaterial = kinds[kind];
    let own = cut.get(material);
    if (!own) {
      cut.set(material, own = {});
      material.addEventListener('dispose', function over() { material.removeEventListener('dispose', over); cut.delete(material); for (const k in own) own[k].dispose(); });
    }
    let m = own[kind];
    if (!m) { ours.add(m = own[kind] = make()); for (const k of ['map', 'alphaMap', 'alphaTest', 'displacementMap']) m[k] = material[k]; }
    return object.customDepthMaterial = m;
  }

  // --- What casts and whether it changed
  function look(object, above) {
    if (!object.visible) return;
    if (object.isMesh && object.castShadow && object.material.visible !== false && (!object.isInstancedMesh || object.count)) above = note(object, above);
    const { children } = object;
    for (let i = 0; i < children.length; i++) look(children[i], above);
  }
  function note(object, above) {
    const i = list.add(object, above), { geometry } = object, at = i * 4, { place } = list, world = object.matrixWorld.elements;
    list.layers[i] = object.layers.mask;
    depthOf(object);
    let k = known.get(object);
    if (!k) known.set(object, k = { matrix: new Float64Array(16), rest: 0, need: object.userData.steady ?? REST, seen: -1, form: 0, drawn: 0, version: 0, count: 0, still: false, turn: 0, x: 0, y: 0, z: 0, r: 0, one: 0 });
    let same = k.seen === picture - 1 && !object.isSkinnedMesh && k.form === geometry.id && k.drawn === geometry.drawRange.count && k.version === (object.isInstancedMesh ? object.instanceMatrix.version : geometry.attributes.position.version) && k.count === (object.count ?? 0);
    if (same) for (let n = 0; n < 16; n++) if (k.matrix[n] !== world[n]) { same = false; break; }
    if (!same) {
      k.matrix.set(world); k.form = geometry.id; k.drawn = geometry.drawRange.count; k.count = object.count ?? 0;
      k.version = object.isInstancedMesh ? object.instanceMatrix.version : geometry.attributes.position.version;
      if (k.still) { k.still = false; k.turn++; k.need = object.userData.steady ?? (picture - k.seen > AWAY ? k.need : min(LONGEST, k.need * 4)); standing++; }
      k.rest = 0;
      list.grain[i] = 0; measure(object, place, at); k.one = list.grain[i] ||= place[at + 3];
      k.x = place[at]; k.y = place[at + 1]; k.z = place[at + 2]; k.r = place[at + 3];
    } else {
      place[at] = k.x; place[at + 1] = k.y; place[at + 2] = k.z; place[at + 3] = k.r; list.grain[i] = k.one;
      if (!k.still && ++k.rest >= k.need && list.layers[i] & 1) { k.still = true; standing++; }
    }
    k.seen = picture;
    list.moves[i] = k.still ? 0 : 1;
    return i;
  }
  // The ball around a thing in the world
  function measure(object, place, at) {
    const { geometry, matrixWorld } = object;
    if (object.isSkinnedMesh) {
      // Around its joints, clothes and flesh are no further than this from them
      const { bones } = object.skeleton;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < bones.length; i++) {
        const e = bones[i].matrixWorld.elements, x = e[12], y = e[13], z = e[14];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      place[at] = (x0 + x1) / 2; place[at + 1] = (y0 + y1) / 2; place[at + 2] = (z0 + z1) / 2;
      place[at + 3] = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.3;
      return;
    }
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (object.isInstancedMesh) {
      // Around all of them. A few cases on the ground would otherwise have the whole map copied in every picture
      around.makeEmpty(); let one = 0;
      for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, each); sphere.copy(geometry.boundingSphere).applyMatrix4(each.premultiply(matrixWorld)); around.expandByPoint(v.copy(sphere.center).addScalar(sphere.radius)).expandByPoint(v.copy(sphere.center).addScalar(-sphere.radius)); one = max(one, sphere.radius); }
      around.getBoundingSphere(sphere);
      list.grain[at / 4] = one;
      place[at] = sphere.center.x; place[at + 1] = sphere.center.y; place[at + 2] = sphere.center.z; place[at + 3] = sphere.radius;
      return;
    }
    sphere.copy(geometry.boundingSphere).applyMatrix4(matrixWorld);
    place[at] = sphere.center.x; place[at + 1] = sphere.center.y; place[at + 2] = sphere.center.z; place[at + 3] = sphere.radius;
  }

  // --- Parts of a map, pixels: [left, bottom, right, top], left over right = nothing
  const nothing = r => { r[0] = r[1] = Infinity; r[2] = r[3] = -Infinity; }, any = r => r[0] < r[2] && r[1] < r[3];
  const join = (a, b) => { a[0] = min(a[0], b[0]); a[1] = min(a[1], b[1]); a[2] = max(a[2], b[2]); a[3] = max(a[3], b[3]); };
  const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const box = new Float64Array(4), hand = new Float64Array(4);
  // Where the shadow map of a lamp shows thing number i, into `box`. false = it is out of it, or too small to be seen
  function find(lamp, i) {
    const { view, lens, size, ortho } = lamp, { place } = list, at = i * 4, r = place[at + 3], one = list.grain[i];
    box[0] = box[1] = 0; box[2] = box[3] = size;
    const x0 = place[at], y0 = place[at + 1], z0 = place[at + 2], half = size / 2;
    const x = view[0] * x0 + view[4] * y0 + view[8] * z0 + view[12], y = view[1] * x0 + view[5] * y0 + view[9] * z0 + view[13], far = -(view[2] * x0 + view[6] * y0 + view[10] * z0 + view[14]);
    if (far + r < lamp.near || far - r > lamp.far) return false;
    if (ortho) {
      const X = x * lens[0] + lens[12], Y = y * lens[5] + lens[13], a = r * lens[0], b = r * lens[5];
      if (one * lens[0] * half < SMALL) return false;
      box[0] = (X - a + 1) * half; box[2] = (X + a + 1) * half; box[1] = (Y - b + 1) * half; box[3] = (Y + b + 1) * half;
    } else {
      if (far - r <= lamp.near) return true;
      if (one * lens[0] / max(lamp.near, far - r + one) * half < SMALL) return false;
      const n = 1 / (far - r), f = 1 / (far + r), a = (x - r) * lens[0], b = (x + r) * lens[0], c = (y - r) * lens[5], d = (y + r) * lens[5];
      box[0] = (min(a * n, a * f) + 1) * half; box[2] = (max(b * n, b * f) + 1) * half; box[1] = (min(c * n, c * f) + 1) * half; box[3] = (max(d * n, d * f) + 1) * half;
    }
    if (box[2] <= 0 || box[3] <= 0 || box[0] >= size || box[1] >= size) return false;
    box[0] = max(0, floor(box[0]) - EDGE); box[1] = max(0, floor(box[1]) - EDGE); box[2] = min(size, ceil(box[2]) + EDGE); box[3] = min(size, ceil(box[3]) + EDGE);
    return true;
  }

  // --- Drawing. Only what is picked, by the way of three.js, so every kind of a thing is drawn as it always was
  function pick(i) { picks.push(i); list.objects[i].layers.mask |= 1 << PICK; }
  const picks = [];
  // How large a pixel of the map is on thing number i, m. A little nearer to the lamp than its middle: the ball around it is much larger than the thing itself
  function pixel({ view, lens, size, ortho, near: from }, i) {
    const { place } = list, at = i * 4, r = place[at + 3];
    if (ortho) return 2 / (lens[0] * size);
    return 2 * max(from, -(view[2] * place[at] + view[6] * place[at + 1] + view[10] * place[at + 2] + view[14]) - r / 2) / (lens[0] * size);
  }
  function draw(light, clear) {
    const lamp = lamps.get(light);
    if (!shadows.full) for (const i of picks) {
      const object = list.objects[i];
      if (object.userData.shade && object.customDepthMaterial && pixel(lamp, i) > 0.004) { swapped.push(object, object.geometry); object.geometry = object.userData.shade; continue; }
      if (!list.moves[i] || !ours.has(object.customDepthMaterial) || object.customDepthMaterial.alphaTest > 0) continue;
      const shape = coarse(object, pixel(lamp, i));
      if (shape) { swapped.push(object, object.geometry); object.geometry = shape; }
    }
    // One under another picked one is reached through that one
    for (const i of picks) { let a = list.above[i]; while (a >= 0 && !(list.objects[a].layers.mask & 1 << PICK)) a = list.above[a]; if (a < 0) picked.push(list.objects[i]); }
    const own = renderer.clear;
    renderer.clear = clear ?? own;
    one[0] = light; maps.needsUpdate = true;
    try { whole.call(maps, one, root, eye); } finally { renderer.clear = own; for (let i = 0; i < swapped.length; i += 2) swapped[i].geometry = swapped[i + 1]; swapped.length = 0; for (const i of picks) list.objects[i].layers.mask &= ~(1 << PICK); picks.length = picked.length = 0; }
  }
  const one = [null], swapped = [];
  const copy = (lamp, part) => () => {
    const { state } = renderer;
    if (!any(part)) return;
    state.setScissorTest(true);
    state.scissor(old.set(part[0], part[1], part[2] - part[0], part[3] - part[1]));
    state.viewport(v4.set(0, 0, lamp.size, lamp.size));
    sheet.material.uniforms.map.value = lamp.still.texture;
    sheet.material.uniformsNeedUpdate = true;
    renderer.renderBufferDirect(flat, null, sheet.geometry, sheet.material, sheet, null);
    if (!lamp.cut) state.setScissorTest(false);
  };
  const v4 = new THREE.Vector4();

  // The map of what stands still has to be drawn again, only an empty one is the same from everywhere. Without this, things that stood before the light moved would leave their shadows in it
  function stale(lamp) { lamp.standing = -1; if (lamp.sign !== '') lamp.sign = null; }

  function lampOf(light) {
    let lamp = lamps.get(light);
    if (!lamp) {
      lamps.set(light, lamp = { still: null, size: 0, view: null, lens: null, ortho: false, near: 0, far: 0, was: new Float64Array(33), standing: -1, sign: '', last: 0, touched: new Float64Array(4), cut: false, map: null });   // sign = what the map of still things shows, '' = it is empty, null = it was drawn from another place
    }
    const { shadow } = light, { camera } = shadow;
    if (!shadow.map) camera.updateProjectionMatrix();
    shadow.updateMatrices(light);
    lamp.view = camera.matrixWorldInverse.elements; lamp.lens = camera.projectionMatrix.elements; lamp.ortho = !!camera.isOrthographicCamera; lamp.near = camera.near; lamp.far = camera.far;
    let moved = lamp.size !== shadow.mapSize.x || lamp.map !== shadow.map || !shadow.map;
    for (let i = 0; i < 16; i++) { if (lamp.was[i] !== lamp.view[i] || lamp.was[i + 16] !== lamp.lens[i]) { moved = true; lamp.was[i] = lamp.view[i]; lamp.was[i + 16] = lamp.lens[i]; } }
    lamp.last = picture;
    if (moved) stale(lamp);
    if (lamp.size !== shadow.mapSize.x) { lamp.still?.dispose(); lamp.still = null; lamp.size = shadow.mapSize.x; }
    return lamp;
  }

  // The map of what stands still in the light of this lamp, drawn again only when that is not the same
  function stand(light, lamp) {
    if (lamp.standing === standing) return;
    lamp.standing = standing;
    let sign = '';
    for (let i = 0; i < list.count; i++) if (!list.moves[i] && list.layers[i] & 1 && !list.objects[i].userData.inner && find(lamp, i)) { const k = known.get(list.objects[i]); sign += list.objects[i].id + ':' + k.turn + ' '; pick(i); }
    if (sign === lamp.sign && lamp.still) { for (const i of picks) list.objects[i].layers.mask &= ~(1 << PICK); picks.length = 0; return; }
    lamp.sign = sign;
    const { shadow } = light, own = shadow.map;
    if (!lamp.still) lamp.still = new THREE.WebGLRenderTarget(lamp.size, lamp.size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    shadow.map = lamp.still;
    try { draw(light, null); } finally { shadow.map = own; }
    lamp.touched[0] = lamp.touched[1] = 0; lamp.touched[2] = lamp.touched[3] = lamp.size;
    shadows.redrawn++;
  }

  function lit(light) {
    const lamp = lampOf(light), inHand = mode === 'hand', { touched } = lamp;
    if (!inHand || lamp.standing < 0) stand(light, lamp);
    nothing(hand);
    if (inHand) {
      // Shadows on the hands: only the part of the map where the hands, what they hold and the body of the player are
      for (let i = 0; i < list.count; i++) if (list.layers[i] & held && !(list.layers[i] & 1) && find(lamp, i)) join(hand, box);
      if (lamp.map !== light.shadow.map) { hand[0] = hand[1] = 0; hand[2] = hand[3] = lamp.size; }
      if (!any(hand)) return;
    }
    if (!inHand) nothing(fresh);
    for (let i = 0; i < list.count; i++) {
      if (!list.moves[i] || !(list.layers[i] & layers) || !inHand && list.objects[i].userData.inner || !find(lamp, i)) continue;
      if (inHand) { if (!meet(box, hand)) continue; } else join(fresh, box);
      pick(i);
    }
    if (inHand) { lamp.cut = true; draw(light, copy(lamp, hand)); renderer.state.setScissorTest(false); lamp.cut = false; join(touched, hand); return; }
    // Where something was the last time and where something is now
    join(touched, fresh);
    if (lamp.map !== light.shadow.map || !light.shadow.map) { touched[0] = touched[1] = 0; touched[2] = touched[3] = lamp.size; }
    if (any(touched)) draw(light, copy(lamp, touched));
    lamp.map = light.shadow.map;
    touched.set(fresh);
  }
  const fresh = new Float64Array(4);

  maps.render = (lights, from, camera) => {
    if (!maps.enabled || !maps.autoUpdate && !maps.needsUpdate) return;
    if (!mode) {   // somebody else draws the scene: all of it, in the ordinary way
      whole.call(maps, lights, from, camera);
      for (const light of lights) { const lamp = lamps.get(light); if (lamp) lamp.map = null; }
      return;
    }
    if (mode === 'world') { first?.(); picture++; list.count = 0; look(scene, -1); gone(); }
    const plain = [];
    for (const light of lights) {
      if (light.isPointLight || !light.shadow) { plain.push(light); continue; }
      if (near && !light.isDirectionalLight && v.setFromMatrixPosition(light.matrixWorld).distanceTo(near.position) >= light.shadow.camera.far + 1) continue;
      lit(light);
    }
    if (plain.length) { maps.needsUpdate = true; const { mask } = camera.layers; camera.layers.mask = layers; whole.call(maps, plain, from, camera); camera.layers.mask = mask; }
    maps.needsUpdate = false;
    then?.();
  };
  let near = null, then = null, first = null, stood = 0;
  // Something that stood there is not there any more
  function gone() { let n = 0; for (let i = 0; i < list.count; i++) if (!list.moves[i]) n++; if (n === stood) return; stood = n; standing++; for (const [light, lamp] of lamps) if (picture - lamp.last > FORGET) { lamp.still?.dispose(); lamps.delete(light); } }
  // The sheet goes to the graphics card before the first copy
  function prepare() {
    const small = new THREE.WebGLRenderTarget(1, 1), before = renderer.getRenderTarget(), alone = new THREE.Scene();
    alone.add(sheet); renderer.setRenderTarget(small); renderer.render(alone, flat); renderer.setRenderTarget(before);
    sheet.removeFromParent(); small.dispose(); ready = true;
  }

  const shadows = {
    full: false,  // true = the real shapes everywhere, to compare both pictures while testing
    redrawn: 0,   // how many times a map of what stands still was drawn
    get list() { return list; },
    // mask = layers that cast into the world, after = something to draw between the shadows and the world, already into its target
    // before = to be done before anything of the scene is looked at
    world(of, mask, after = null, before = null) { then = after; first = before; if (!ready) prepare(); mode = 'world'; scene = of; layers = mask; near = null; maps.needsUpdate = true; },
    // mask = layers that cast on the things in the hand, own = layers of the player, only lamps that reach the camera count
    hand(mask, own, camera) { mode = 'hand'; layers = mask; held = own; then = null; near = camera; maps.needsUpdate = true; },
    // All maps whole again in the next picture, for tests
    forget() { for (const lamp of lamps.values()) { lamp.map = null; lamp.standing = -1; lamp.sign = null; } },
    // Gives the memory of all maps back, the next picture makes them again
    rest() { for (const [light, { still }] of lamps) { still?.dispose(); light.shadow.map?.dispose(); light.shadow.map = null; } lamps.clear(); },
    // The light goes away for some time
    drop(light) { lamps.get(light)?.still?.dispose(); lamps.delete(light); },
    // Rougher shapes for the maps, work in small steps
    *shapes(meshes) { for (const o of meshes) if (o.castShadow) yield* roughen(o); },
    // Materials that will be needed for these meshes, see ready.js
    pairs(meshes) { return meshes.filter(o => o.castShadow).map(o => [o, depthOf(o)]).filter(([, m]) => m); },
    sheet,
    done() { mode = null; near = then = null; maps.needsUpdate = false; },
    dispose() { for (const { still } of lamps.values()) still?.dispose(); lamps.clear(); sheet.geometry.dispose(); sheet.material.dispose(); for (const m of Object.values(kinds)) m.dispose(); for (const own of cut.values()) for (const k in own) own[k].dispose(); cut.clear(); maps.render = whole; }
  };
  return shadows;
}
