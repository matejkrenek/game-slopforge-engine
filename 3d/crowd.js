// Bodies in one piece for a crowd of figures of puppet.js: skin and clothes that bend in the joints, wounds painted where bullets went in, limbs that come off. All bodies of one model are drawn at once.
//   const puppets = createPuppets(scene, dummy, { draw: false }), crowd = createCrowd(scene, { man: await loadModel(url), ... }, { rest: puppets.rest, most: 24 });
//   const body = crowd.add('man', one, { dye, tone, glow });   one = a figure of puppets, from now on it is hit in the shape of this body too
//   one.jaw = 0.4 (rad the mouth is open); body.wound(part, point, size); body.sever('fore_L', way, power); body.remove(); ... crowd.update(dt, { watch }) after puppets.update(dt), watch = Vector3 of the eyes they look for, see face.js
// A model may be in a hard crust of up to 24 plates, that break off one by one: body.plates = null or [{ name, parts it covers, middle, size, near: numbers of those beside it }], body.broken = bits of those that are gone,
//   body.plateOf(part, face) = the plate that triangle of one.targets belongs to, -1 = skin (face = `face` of a hit of ballistics.js), body.plateNear(part, point) = the whole one nearest to a point in the world, body.plateAt(n) = its middle in the world, body.chip(n, part, point, size) = a dent in it, body.shed(n, way, power, { onLand, flies }) = it comes off in one piece. Bullets go through where one was
// crowd.tape = how all of them are drawn, one of the `extras` of a replay (replay.js), and tape.where(moment, body) = [x, y, z] of its pelvis then, or null, tape.where(moment, body, 'head', [0, 0.1, -0.2]) = of a joint, or of a place that goes with it, in m of the figure without a turn (it looks to -Z). Until the next update() they stay as the replay left them
// The model is one mesh that stands like the figure without a turn: joints where the figure has them, numbers of its parts (PARTS of puppet.js, then the jaw) in skinIndex, and these `extras`: jaw = where the jaw hangs, soft = { part: [first, count] of the index },
// lod = indices of a rougher shape as text, for shadows, eyes = [middle of the left eyeball, of the right one], face = { shapes: SHAPES of face.js, far, count, data }: how the face moves, as text: numbers of `count` points, then for each of them and each shape its way (127 = far, m) and the change of its normal (127 = 2). Without `face` it is stiff. hangs = chains that hair and loose cloth hang on, see hangs.js: their pieces are more bones, skinIndex goes on with them after the jaw. plates = its crust as above, _mark.w * 255 = the number of the plate, 1 = no crust. `lod` has no crust. `rest` = { part: [x, y, z] of its joint } when it does not stand like the figures of puppet.js, see hound.js. An attribute _mark says what of it can be dyed and what are the eyes. tools/blender/zombies.py of MakeItQuick makes one
import * as THREE from 'three';
import { SHAPES, createFace } from './face.js';
import { restOf } from './hound.js';
import { PARTS } from './puppet.js';
import { createHangs } from './hangs.js';
import { bytes } from './read.js';
import { quicken } from './triangles.js';

const JAW = PARTS.length, BONES = JAW + 1, WOUNDS = 10, FACE = BONES * 3 + WOUNDS + 3, MOODS = Math.ceil(SHAPES.length / 4), WIDE = FACE + MOODS + 1;   // texels of one body: three for each bone, wounds, then [parts that are off, wounds, light of the eyes, plates that are off], dye, tone, how much of each shape of the face, where the eyes look and, where something hangs, three for each piece of it
const PIECES = 6, SHARDS = 8, STAY = 12;                                 // limbs and plates of one model that may lie around, s until they sink
const FLAT = [0.86, 0.02, 0.86], CUT = [0.02, 0.42, 0.86], TINY = [0.03, 0.03, 0.03], SMALL = [0.55, 0.02, 0.3];              // SMALL = for legs that do not hang straight down. What is left of a limb is pressed into a lid over the stump, and the rest of a body into nothing behind a piece
export const UNDER = { chest: ['chest', 'head', 'arm_L', 'fore_L', 'hand_L', 'arm_R', 'fore_R', 'hand_R'], head: ['head'], ...Object.fromEntries(['L', 'R'].flatMap(s => [['arm', 'fore', 'hand'], ['thigh', 'shin', 'foot']].flatMap(l => l.map((n, i) => [`${n}_${s}`, l.slice(i).map(k => `${k}_${s}`)])))) };
const { min, max, random, PI, hypot } = Math;

const BEND = `
  uniform highp sampler2D bones;
  attribute vec4 skinIndex, skinWeight;
  varying vec3 vRest;
  varying float vOff;
  flat varying int vBody;
  mat4 boneOf(float n) { int i = int(n + 0.5) * 3; if (i >= ${BONES * 3}) i += ${WIDE - BONES * 3}; vec4 a = texelFetch(bones, ivec2(i, gl_InstanceID), 0), b = texelFetch(bones, ivec2(i + 1, gl_InstanceID), 0), c = texelFetch(bones, ivec2(i + 2, gl_InstanceID), 0);
    return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0); }
  float offOf(float n, int mask) { return n > ${BONES - 0.5} ? 0.0 : float((mask >> int(n + 0.5)) & 1); }
`, SKINNED = `
  mat4 bent = boneOf(skinIndex.x) * skinWeight.x + boneOf(skinIndex.y) * skinWeight.y + boneOf(skinIndex.z) * skinWeight.z + boneOf(skinIndex.w) * skinWeight.w;
`, PLACED = `
  transformed = (bent * vec4(transformed, 1.0)).xyz;
  vRest = position; vBody = gl_InstanceID;
  int mask = int(texelFetch(bones, ivec2(${BONES * 3 + WOUNDS}, gl_InstanceID), 0).x + 0.5);
  vOff = dot(vec4(offOf(skinIndex.x, mask), offOf(skinIndex.y, mask), offOf(skinIndex.z, mask), offOf(skinIndex.w, mask)), skinWeight);
`;
// The face, before the bones bend it. `face` = the row of the point in `faces`, from 1
const FACES = `
  uniform highp sampler2D faces;
  uniform float faceFar;
  uniform vec3 eyeL, eyeR;
  attribute float face;
  vec3 look(vec3 p, vec2 a) { float s = sin(a.y), c = cos(a.y); p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); s = sin(a.x); c = cos(a.x); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
`, FACED = `
  vec3 faced = position;
  if (face > 0.5) {
    int row = int(face - 0.5);
    for (int i = 0; i < ${SHAPES.length}; i++) {
      float k = texelFetch(bones, ivec2(${FACE} + i / 4, gl_InstanceID), 0)[i % 4];
      if (abs(k) > 0.004) { faced += texelFetch(faces, ivec2(row, i * 2), 0).xyz * faceFar * k; objectNormal += texelFetch(faces, ivec2(row, i * 2 + 1), 0).xyz * 2.0 * k; }
    }
  }
  if (_mark.y > 0.5) {
    vec4 looks = texelFetch(bones, ivec2(${FACE + MOODS}, gl_InstanceID), 0);
    vec2 a = position.x < 0.0 ? looks.xy : looks.zw;
    vec3 middle = position.x < 0.0 ? eyeL : eyeR;
    faced = look(position - middle, a) + middle; objectNormal = look(objectNormal, a);
  }
`;
// A plate that is off is pressed into nothing. Under 0 = all but these: a plate that flies away, without the body
const PLATED = `
  { int plate = int(_mark.w * 255.0 + 0.5), broken = int(texelFetch(bones, ivec2(${BONES * 3 + WOUNDS}, gl_InstanceID), 0).w);
    if (broken < 0 ? plate > 23 || ((-broken - 1) >> plate & 1) == 1 : plate < 24 && (broken >> plate & 1) == 1) transformed = vec3(0.0); }
`;
const FLESH = `
  uniform highp sampler2D bones;
  varying vec3 vRest;
  varying float vOff;
  varying vec4 vMark;
  flat varying int vBody;
  float grainOf(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    #define H(o) fract(sin(dot(i + o, vec3(127.1, 311.7, 74.7))) * 43758.5453)
    return mix(mix(mix(H(vec3(0, 0, 0)), H(vec3(1, 0, 0)), f.x), mix(H(vec3(0, 1, 0)), H(vec3(1, 1, 0)), f.x), f.y), mix(mix(H(vec3(0, 0, 1)), H(vec3(1, 0, 1)), f.x), mix(H(vec3(0, 1, 1)), H(vec3(1, 1, 1)), f.x), f.y), f.z); }
`, PAINTED = `
  vec4 state = texelFetch(bones, ivec2(${BONES * 3 + WOUNDS}, vBody), 0), dye = texelFetch(bones, ivec2(${BONES * 3 + WOUNDS + 1}, vBody), 0), tone = texelFetch(bones, ivec2(${BONES * 3 + WOUNDS + 2}, vBody), 0);
  bool crust = vMark.w < 0.95;
  diffuseColor.rgb *= mix(crust ? vec3(dot(tone.rgb, vec3(0.333))) : tone.rgb, dye.rgb, vMark.x);
  if (crust && !gl_FrontFacing) diffuseColor.rgb *= vec3(0.6, 0.55, 0.48);
  float raw = 0.0, wet = 0.0, chipped = -1.0;
  int hurts = int(state.y + 0.5);
  if (hurts > 0 || vOff > 0.02) {
    for (int i = 0; i < hurts; i++) { vec4 w = texelFetch(bones, ivec2(${BONES * 3} + i, vBody), 0); vec3 d = vRest - w.xyz; if (w.w < 0.0) { if (crust) chipped = max(chipped, 1.0 - length(d) / -w.w); continue; } float low = d.y < 0.0 ? 0.42 : 1.0; wet = max(wet, 1.0 - length(d * vec3(1.0, low, 1.0)) / (w.w * 3.6)); raw = max(raw, crust ? 0.0 : 1.0 - length(d) / w.w); }
    float g = grainOf(vRest * 70.0) * 0.6 + grainOf(vRest * 190.0) * 0.4, fibre = grainOf(vRest * vec3(420.0, 70.0, 420.0)), pit = raw;
    raw = smoothstep(0.02, 0.2, max(raw - 0.55 * g * step(raw, 0.8), smoothstep(0.35, 0.6, vOff + 0.25 * (g - 0.5))));
    // Blood runs down in streams and dries brown on its edge
    float stream = grainOf(vRest * vec3(150.0, 14.0, 150.0));
    wet = max(raw, smoothstep(0.3, 0.55, max(wet, smoothstep(0.0, 0.3, vOff)) + 0.45 * (mix(g, stream, 0.6) - 0.5)));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.012, 0.007), vec3(0.052, 0.003, 0.002), wet) * (0.6 + 0.8 * g), wet * 0.93);
    // Muscle in fibres, bits of fat, black in the middle of a hole
    vec3 meat = mix(vec3(0.022, 0.001, 0.001), vec3(0.135, 0.014, 0.009), fibre * (0.35 + 0.65 * g));
    meat = mix(meat, vec3(0.2, 0.1, 0.035), smoothstep(0.62, 0.85, g) * smoothstep(0.45, 0.7, fibre) * 0.6) * (1.0 - 0.85 * smoothstep(0.5, 0.95, pit));
    diffuseColor.rgb = mix(diffuseColor.rgb, meat, raw);
    // A dent in the crust: white chalk, black in the middle, with cracks around
    if (chipped > -1.0) {
      float dent = smoothstep(0.42, 0.62, chipped + 0.35 * g), split = smoothstep(0.05, 0.0, abs(grainOf(vRest * 55.0) - 0.5)) * smoothstep(-0.9, 0.1, chipped);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.009, 0.007), split * 0.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.39, 0.33) * (0.55 + 0.7 * g) * (1.0 - 0.88 * smoothstep(0.78, 0.95, chipped)), dent);
    }
  }
`;

// Joints of a figure without a turn, from the joints of its parts
const plain = m => { const d = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(d, q, s); return { d, q, s }; };

// models = { name: from loadModel() }, rest = puppets.rest for models without a `rest` of their own, most = bodies of one model at once, floor(x, z) = height of the ground where pieces fall
export function createCrowd(scene, models, { rest, most = 24, floor = () => 0 } = {}) {
  const kinds = {}, list = [], pieces = [], m = new THREE.Matrix4(), n = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
  const number = Object.fromEntries(PARTS.map((p, i) => [p, i]));
  for (const [name, model] of Object.entries(models)) kinds[name] = createKind(name, model);

  function createKind(name, model) {
    let from = null;
    model.root.traverse(o => { if (o.isMesh) from = o; });
    const { jaw, soft, lod, eyes, face, hangs: chains, plates = null } = from.userData, own = restOf(model) ?? rest, joints = PARTS.map(p => own[p]), { geometry } = from, hangs = chains ? createHangs(chains, { rest: own, floor }) : null, wide = WIDE + (hangs?.count ?? 0) * 3, rows = most + PIECES + (plates ? SHARDS : 0), data = new Float32Array(wide * rows * 4), bones = new THREE.DataTexture(data, wide, rows, THREE.RGBAFormat, THREE.FloatType);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.35);   // around the pelvis, however it is bent
    const moves = face && movesOf(name, geometry, face);
    const patch = (s, painted) => {
      const faced = painted && !!moves;   // nobody sees a face in a shadow
      s.uniforms.bones = { value: bones };
      if (faced) Object.assign(s.uniforms, { faces: { value: moves }, faceFar: { value: face.far }, eyeL: { value: new THREE.Vector3(...eyes[0]) }, eyeR: { value: new THREE.Vector3(...eyes[1]) } });
      s.vertexShader = (painted || plates ? 'attribute vec4 _mark;\n' : '') + (painted ? 'varying vec4 vMark;\n' : '') + BEND + (faced ? FACES : '') + s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${faced ? FACED : ''}${painted ? SKINNED : ''}\nobjectNormal = ${painted ? 'mat3(bent) * objectNormal' : 'objectNormal'};`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${faced ? 'transformed = faced;' : ''}${painted ? '' : SKINNED}${PLACED}${plates ? PLATED : ''}${painted ? 'vMark = _mark;' : ''}`);
    };
    const material = from.material.clone();
    if (plates) material.side = THREE.DoubleSide;   // one looks into a plate that lies there
    material.onBeforeCompile = s => {
      patch(s, true);
      s.fragmentShader = FLESH + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${PAINTED}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, max(raw, wet * 0.7));')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vMark.y * state.z * diffuseColor.rgb;');
    };
    material.customProgramCacheKey = () => 'crowd' + (moves ? '-face' : '') + (plates ? '-crust' : '');
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = s => patch(s, false);
    depth.customProgramCacheKey = () => 'crowd-depth' + (plates ? '-crust' : '');
    const mesh = new THREE.InstancedMesh(geometry, material, rows);
    mesh.name = name; mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.raycast = () => {};
    mesh.customDepthMaterial = depth;
    if (lod) {
      const raw = bytes(lod), shape = new THREE.BufferGeometry();
      for (const k of ['position', 'skinIndex', 'skinWeight', ...plates ? ['_mark'] : []]) shape.setAttribute(k, geometry.attributes[k]);
      shape.setIndex(new THREE.BufferAttribute(new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), 1));
      shape.boundingSphere = geometry.boundingSphere;
      mesh.userData.shade = shape;   // see shadows.js
    }
    scene.add(mesh);
    // What bullets meet: every part apart, seen from its joint
    const P = geometry.attributes.position, { index } = geometry, number = c => { const n = Math.round(geometry.attributes._mark.getW(c) * 255); return n < 24 ? n : -1; }, shapes = Object.fromEntries(PARTS.map((p, i) => {
      const [first, count] = soft[p], known = new Map(), at = [], order = new Uint16Array(count);
      for (let k = 0; k < count; k++) { const c = index.getX(first + k); if (!known.has(c)) { known.set(c, at.length / 3); at.push(P.getX(c) - joints[i].x, P.getY(c) - joints[i].y, P.getZ(c) - joints[i].z); } order[k] = known.get(c); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(new THREE.BufferAttribute(order, 1)); g.computeVertexNormals();
      if (plates) g.userData.plates = Int8Array.from({ length: count / 3 }, (_, k) => number(index.getX(first + k * 3)));
      return [p, g];
    }));
    return { name, mesh, bones, moves, data, wide, shapes, hangs, plates, rest: own, joints, slant: own !== rest, jaw: new THREE.Vector3(...jaw), bodies: [] };
  }

  // Its shapes as a picture: a column for each point that moves, two rows for each shape
  function movesOf(name, geometry, { shapes, count, data }) {
    if (shapes.join() !== SHAPES.join()) throw new Error(`The face of "${name}" has the shapes ${shapes.join(', ')}, it needs ${SHAPES.join(', ')}`);
    const raw = bytes(data), points = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + count * 2)), from = new Int8Array(raw.buffer, raw.byteOffset + count * 2), rows = SHAPES.length * 2, to = new Int8Array(count * rows * 4), column = new Float32Array(geometry.attributes.position.count);
    points.forEach((p, i) => { column[p] = i + 1; for (let r = 0; r < rows; r++) for (let k = 0; k < 3; k++) to[(r * count + i) * 4 + k] = from[(i * rows + r) * 3 + k]; });
    geometry.setAttribute('face', new THREE.BufferAttribute(column, 1));
    const picture = new THREE.DataTexture(to, count, rows, THREE.RGBAFormat, THREE.ByteType);
    picture.internalFormat = 'RGBA8_SNORM'; picture.needsUpdate = true;
    return picture;
  }

  // Bone i of a row, seen from `origin`: `matrix` carries points as they are seen from its zero, which is `joint` of the body that stands. flat = [x, y, z] pressed together in `joint`, the zero of the matrix is in `to` then
  function put({ data, wide }, row, i, matrix, joint, origin, flat = null, to = null) {
    const e = matrix.elements, o = (row * wide + (i < BONES ? i * 3 : WIDE + (i - BONES) * 3)) * 4, [a, b, c] = flat ?? [1, 1, 1], { x, y, z } = joint;
    const hx = to ? joint.x - to.x : 0, hy = to ? joint.y - to.y : 0, hz = to ? joint.z - to.z : 0;
    for (let k = 0; k < 3; k++) {
      const X = e[k] * a, Y = e[k + 4] * b, Z = e[k + 8] * c;
      data[o + k * 4] = X; data[o + k * 4 + 1] = Y; data[o + k * 4 + 2] = Z;
      data[o + k * 4 + 3] = e[k] * hx + e[k + 4] * hy + e[k + 8] * hz + e[k + 12] - (k ? k > 1 ? origin.z : origin.y : origin.x) - X * x - Y * y - Z * z;
    }
  }
  function look({ data, wide }, row, { mask, broken, wounds, glow, dye, tone, face }) {
    let o = (row * wide + BONES * 3) * 4;
    wounds.forEach((d, i) => data.set(d, o + i * 4));
    o += WOUNDS * 4;
    data[o] = mask; data[o + 1] = wounds.length; data[o + 2] = glow; data[o + 3] = broken;
    data[o + 4] = dye.r; data[o + 5] = dye.g; data[o + 6] = dye.b; data[o + 8] = tone.r; data[o + 9] = tone.g; data[o + 10] = tone.b;
    data.set(face.moods, o + 12); data.set(face.eyes, o + 12 + MOODS * 4);
  }
  // What hangs on parts that are gone is pressed into nothing in `lid`, where they were
  function hung(kind, row, hang, origin, has, lid, matrix) {
    for (let i = 0; i < kind.hangs.count; i++) if (has(kind.hangs.parts[i])) put(kind, row, BONES + i, hang.bones[i], kind.hangs.joints[i], origin); else put(kind, row, BONES + i, matrix, kind.rest[lid], origin, TINY, kind.rest[lid]);
  }
  const PARENT = Object.fromEntries(PARTS.map(p => { const [k, s] = p.split('_'), up = { chest: 'pelvis', head: 'chest', arm: 'chest', fore: 'arm', hand: 'fore', thigh: 'pelvis', shin: 'thigh', foot: 'shin' }[k]; return [p, up && (['arm', 'fore', 'thigh', 'shin'].includes(up) ? `${up}_${s}` : up)]; }));
  const jawed = (kind, matrix, angle, to) => { to.copy(matrix).multiply(n.makeTranslation(v.copy(kind.jaw).sub(kind.rest.head))).multiply(n.makeRotationX(-angle)); return to; };

  function draw(kind, row, body) {
    const { one, off } = body, { rest } = kind, o = w.setFromMatrixPosition(one.frames.pelvis);
    kind.mesh.setMatrixAt(row, m.makeTranslation(o.x, o.y, o.z));
    PARTS.forEach((p, i) => {
      let root = p;
      if (off.has(p)) while (off.has(PARENT[root])) root = PARENT[root];
      if (off.has(p)) { const up = PARENT[root]; put(kind, row, i, one.frames[up], rest[root], o, kind.slant ? p === root ? SMALL : TINY : root.startsWith('arm') ? p === root ? CUT : TINY : FLAT, rest[up]); } else put(kind, row, i, one.frames[p], rest[p], o);
    });
    if (off.has('head')) put(kind, row, JAW, one.frames.chest, rest.head, o, FLAT, rest.chest);
    else put(kind, row, JAW, jawed(kind, one.frames.head, one.jaw, jawAt), kind.jaw, o);
    if (kind.hangs) hung(kind, row, body.hang, o, p => !off.has(p), 'chest', one.frames.chest);
    look(kind, row, body);
  }
  const jawAt = new THREE.Matrix4();

  // A limb that flies away: turns as it goes, bounces and lies
  function drawPiece(kind, row, piece) {
    const o = piece.at, { rest } = kind;
    kind.mesh.setMatrixAt(row, m.makeTranslation(o.x, o.y - piece.sunk, o.z));
    PARTS.forEach((p, i) => {
      const own = piece.own[p];
      if (own) put(kind, row, i, n.compose(o, piece.turn, ONE).multiply(own), rest[p], o);
      else put(kind, row, i, n.compose(o, piece.turn, ONE).multiply(piece.own[piece.part]), rest[piece.part], o, TINY, rest[piece.part]);
    });
    const head = piece.own.head;
    if (head) put(kind, row, JAW, jawed(kind, m.compose(o, piece.turn, ONE).multiply(head), 0.35, jawAt), kind.jaw, o);
    else put(kind, row, JAW, n.compose(o, piece.turn, ONE).multiply(piece.own[piece.part]), rest[piece.part], o, TINY, rest[piece.part]);
    if (kind.hangs) hung(kind, row, piece.hang, o, p => !!piece.own[p], piece.part, n.compose(o, piece.turn, ONE).multiply(piece.own[piece.part]));
    look(kind, row, piece);
  }
  function fly(p, dt) {
    if ((p.age += dt) > STAY) p.sunk += dt * 0.12;
    if (p.still) return;
    p.speed.y -= 9.81 * dt; p.at.addScaledVector(p.speed, dt);
    const spin = p.spin.length();
    if (spin > 1e-3) p.turn.premultiply(q.setFromAxisAngle(v.copy(p.spin).divideScalar(spin), spin * dt)).normalize();
    // It lies on its two ends
    const ground = floor(p.at.x, p.at.z);
    let deep = 0;
    for (const s of [-1, 1]) {
      v.copy(p.along).multiplyScalar(s).applyQuaternion(p.turn);
      const under = ground + p.thick - (p.at.y + v.y);
      if (under <= 0) continue;
      deep = max(deep, under);
      const down = p.speed.y + (p.spin.z * v.x - p.spin.x * v.z);
      if (down < 0) { const hit = -down * 1.25; p.speed.y += hit * 0.5; const l = max(0.004, p.along.lengthSq()); p.spin.x -= v.z * hit / l * 0.42; p.spin.z += v.x * hit / l * 0.42; if (-down > 1) p.onLand?.(-down, p.at); }
      p.speed.x *= 0.75; p.speed.z *= 0.75; p.spin.multiplyScalar(0.8);
    }
    p.at.y += deep;
    if (deep > 0 && p.speed.lengthSq() < 0.05 && spin < 1.2) { if ((p.quiet += dt) > 0.15) p.still = true; } else p.quiet = 0;
  }

  // As the graphics card gets it, so a replay needs nothing of the figures. Wounds and what is off are those of the earlier moment
  const TURNS = BONES * 3 * 4, LOOKS = FACE * 4, all = Object.values(kinds);
  const larger = (a, n) => { if (a.length >= n) return a; const b = new Float32Array(Math.ceil(n * 1.5)); b.set(a); return b; };
  const tape = {
    take(into) {
      into ??= all.map(() => ({ rows: 0, ids: [], places: new Float32Array(0), data: new Float32Array(0) }));
      all.forEach((kind, n) => {
        const to = into[n], ROW = kind.wide * 4, rows = kind.mesh.count, places = kind.mesh.instanceMatrix.array;
        let row = 0;
        for (const body of kind.bodies) if (row < rows) to.ids[row++] = body;
        for (const p of pieces) if (p.kind === kind && row < rows) to.ids[row++] = p;
        to.rows = to.ids.length = row;
        to.places = larger(to.places, row * 3); to.data = larger(to.data, row * ROW);
        for (let i = 0; i < row; i++) for (let k = 0; k < 3; k++) to.places[i * 3 + k] = places[i * 16 + 12 + k];
        to.data.set(kind.data.subarray(0, row * ROW));
      });
      return into;
    },
    copy: from => from.map(({ rows, ids, places, data }, n) => ({ rows, ids: ids.slice(), places: places.slice(0, rows * 3), data: data.slice(0, rows * all[n].wide * 4) })),
    show(a, b, k) {
      all.forEach((kind, n) => {
        const from = a[n], to = b[n], { data, mesh } = kind, ROW = kind.wide * 4;
        for (let i = 0; i < from.rows; i++) {
          const j = !k ? -1 : to.ids[i] === from.ids[i] ? i : to.ids.indexOf(from.ids[i]), o = i * ROW, u = j * ROW, A = from.data, B = to.data, P = from.places, Q = to.places, at = c => j < 0 ? P[i * 3 + c] : P[i * 3 + c] + (Q[j * 3 + c] - P[i * 3 + c]) * k;
          for (let x = 0; x < ROW; x++) data[o + x] = j >= 0 && (x < TURNS || x >= LOOKS) ? A[o + x] + (B[u + x] - A[o + x]) * k : A[o + x];
          mesh.setMatrixAt(i, m.makeTranslation(at(0), at(1), at(2)));
        }
        const before = mesh.count;
        mesh.count = from.rows; kind.seen = Infinity;
        if (from.rows || before) mesh.instanceMatrix.needsUpdate = kind.bones.needsUpdate = true;
      });
    },
    where(moment, body, part = null, [ax, ay, az] = [0, 0, 0]) {
      for (const [n, { rows, ids, places, data }] of (moment ?? []).entries()) {
        const i = ids.indexOf(body);
        if (i < 0 || i >= rows) continue;
        const at = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]];
        if (!part) return at;
        const { x, y, z } = all[n].joints[number[part]], o = i * all[n].wide * 4 + number[part] * 12;
        return at.map((v, k) => v + data[o + k * 4] * (x + ax) + data[o + k * 4 + 1] * (y + ay) + data[o + k * 4 + 2] * (z + az) + data[o + k * 4 + 3]);
      }
      return null;
    }
  };

  const crowd = {
    list, pieces, kinds, tape,
    get meshes() { return Object.values(kinds).map(k => k.mesh); },
    // null = there are too many of that model
    add(name, one, { dye = '#fff', tone = '#fff', glow = 0.25 } = {}) {
      const kind = kinds[name];
      if (kind.bodies.length >= most) return null;
      one.targets.forEach(o => {
        const { plates } = (o.geometry = kind.shapes[o.userData.part]).userData;
        o.userData.skips = plates ? n => plates[n] >= 0 && (body.broken >> plates[n] & 1) === 1 : null;
        if (plates) quicken(o);
      });
      const inRest = (part, point) => v.copy(point).applyMatrix4(n.copy(one.frames[part]).invert()).add(kind.joints[number[part]]);
      const { rest } = kind, body = {
        plates: kind.plates, broken: 0, plateOf: (part, face) => kind.shapes[part].userData.plates?.[face] ?? -1,
        plateNear(part, point) {
          inRest(part, point);
          let best = Infinity, found = -1;
          kind.plates?.forEach(({ parts, middle }, i) => { if (body.broken >> i & 1 || !parts.includes(part)) return; const d = hypot(v.x - middle[0], v.y - middle[1], v.z - middle[2]); if (d < best) { best = d; found = i; } });
          return found;
        },
        // Its middle in the world
        plateAt(plate) { const { parts: [part], middle } = kind.plates[plate]; return new THREE.Vector3(...middle).sub(kind.joints[number[part]]).applyMatrix4(one.frames[part]); },
        chip(plate, part, point, size = 0.03) {
          inRest(part, point);
          const chips = body.wounds.filter(w => w.plate !== undefined);
          if (chips.length > 5 || body.wounds.length === WOUNDS) body.wounds.splice(chips.length > 5 ? body.wounds.indexOf(chips[0]) : 0, 1);
          body.wounds.push(Object.assign([v.x, v.y, v.z, -size], { plate }));
        },
        shed(plate, way = null, power = 1, { flies = true, onLand = null } = {}) {
          if (!kind.plates?.[plate] || body.broken >> plate & 1) return false;
          const { parts: [part], size } = kind.plates[plate];
          if (flies) {
            const at = body.plateAt(plate), back = new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z), out = at.clone().sub(w.setFromMatrixPosition(one.frames[part])).setY(0);
            const speed = new THREE.Vector3((random() - 0.5) * 0.8, 0.7 + random() * 1.1, (random() - 0.5) * 0.8);
            if (out.lengthSq() > 1e-4) speed.addScaledVector(out.normalize(), 0.7 + random() * 0.7);
            if (way) speed.addScaledVector(way, 0.5 * power);
            const long = size.indexOf(max(...size)), along = new THREE.Vector3().setComponent(long, size[long] * 0.8).applyMatrix4(n.extractRotation(one.frames[part]));
            const same = pieces.filter(p => p.kind === kind && p.shard), face = createFace();
            if (same.length >= SHARDS) pieces.splice(pieces.indexOf(same[0]), 1);
            pieces.push({ kind, part, shard: true, face, hang: null, own: Object.fromEntries(PARTS.map(p => [p, back.clone().multiply(one.frames[p])])), at, turn: new THREE.Quaternion(), along, thick: 0.03, speed, spin: new THREE.Vector3((random() - 0.5) * 11, (random() - 0.5) * 6, (random() - 0.5) * 11), sunk: 0, age: 0, quiet: 0, still: false, onLand,
              mask: 0, broken: -(0xffffff & ~(1 << plate)) - 1, wounds: body.wounds.filter(x => x.plate === plate).map(x => x.slice()), glow: 0, dye: body.dye.clone(), tone: body.tone.clone() });
          }
          body.broken |= 1 << plate; body.wounds = body.wounds.filter(x => x.plate !== plate);
          return true;
        },
        one, name, glow, face: createFace(), hang: kind.hangs?.create(), mask: 0, wounds: [], off: one.gone, dye: new THREE.Color(dye), tone: new THREE.Color(tone),
        // point = in the world, size = radius of the hole, m
        wound(part, point, size = 0.03) {
          inRest(part, point);
          if (body.wounds.length === WOUNDS) body.wounds.shift();
          body.wounds.push([v.x, v.y, v.z, size]);
        },
        // The part and all that hangs on it comes off. way = unit vector, false = it is off already
        sever(part, way = null, power = 1, { flies = true, onLand = null } = {}) {
          if (one.gone.has(part)) return false;
          const lost = UNDER[part].filter(p => !one.gone.has(p)), { d, s } = plain(one.frames[part]);
          if (flies) {
            const far = lost.length > 1 ? rest[part].distanceTo(rest[lost.at(-1)]) + 0.08 : part === 'head' ? 0.2 : 0.18, middle = new THREE.Vector3(0, (part === 'head' ? 0.5 : -0.5) * far * s.x, 0).applyMatrix4(m.extractRotation(one.frames[part])).add(d), back = m.makeTranslation(-middle.x, -middle.y, -middle.z).clone();
            const speed = new THREE.Vector3((random() - 0.5) * 1.6, 1.6 + random() * 1.6, (random() - 0.5) * 1.6);
            if (way) speed.addScaledVector(way, 1.2 + power * 1.3);
            let same = 0;
            for (const p of pieces) if (p.kind === kind && !p.shard) same++;
            if (same >= PIECES) pieces.splice(pieces.findIndex(p => p.kind === kind && !p.shard), 1);
            const along = v.set(0, far * 0.42 * s.x, 0).applyMatrix4(n.extractRotation(one.frames[part])).clone();
            const face = createFace();
            face.rest();
            pieces.push({ kind, part, face, hang: kind.hangs?.create(), own: Object.fromEntries(lost.map(p => [p, back.clone().multiply(one.frames[p])])), at: middle, turn: new THREE.Quaternion(), along, thick: part === 'head' ? 0.1 : 0.055, speed, spin: new THREE.Vector3((random() - 0.5) * 16, (random() - 0.5) * 8, (random() - 0.5) * 16), sunk: 0, age: 0, quiet: 0, still: false, onLand,
              mask: 0x7fff & ~lost.reduce((a, p) => a | 1 << number[p], 0), broken: body.broken, wounds: body.wounds.map(x => x.slice()), glow: 0, dye: body.dye.clone(), tone: body.tone.clone() });
          }
          for (const p of lost) { one.gone.add(p); body.mask |= 1 << number[p]; }
          return true;
        },
        remove() { const i = list.indexOf(body); if (i >= 0) { list.splice(i, 1); kind.bodies.splice(kind.bodies.indexOf(body), 1); } }
      };
      list.push(body); kind.bodies.push(body);
      return body;
    },
    clear() { list.length = pieces.length = 0; for (const k of Object.values(kinds)) k.bodies.length = 0; },
    // sees = (figure) => whether anybody can see it now, those who are seen come first. Then leaveUnseen(leave) keeps the others out of the picture of the world, see `unseen` in picture.js
    // watch = the eyes they look for, Vector3 in the world, or (figure) => Vector3 when each looks for somebody else
    leaveUnseen(leave) { for (const { mesh, bodies, seen } of Object.values(kinds)) if (seen < bodies.length && mesh.count === bodies.length) if (seen) leave(mesh, seen); else leave(mesh); },
    update(dt, { watch = null, sees = null } = {}) {
      for (const body of list) if (!body.off.has('head') && !body.one.mute) body.face.update(dt, body.one, typeof watch === 'function' ? watch(body.one) : watch);
      for (let i = pieces.length - 1; i >= 0; i--) { fly(pieces[i], dt); if (pieces[i].sunk > 0.4) pieces.splice(i, 1); }
      for (const kind of Object.values(kinds)) {
        let row = 0;
        kind.seen = kind.bodies.length;
        if (sees) { const hidden = kind.bodies.filter(b => !sees(b.one)); if (hidden.length) { kind.seen -= hidden.length; kind.bodies = [...kind.bodies.filter(b => !hidden.includes(b)), ...hidden]; } }
        for (const body of kind.bodies) { if (body.hang) kind.hangs.step(body.hang, body.one.frames, dt); draw(kind, row++, body); }
        for (const p of pieces) if (p.kind === kind) { if (p.hang && kind.hangs.parts.some(k => p.own[k])) { m.compose(p.at, p.turn, ONE); kind.hangs.step(p.hang, Object.fromEntries(Object.entries(p.own).map(([k, o]) => [k, m.clone().multiply(o)])), dt); } drawPiece(kind, row++, p); }
        const before = kind.mesh.count;
        kind.mesh.count = row;
        if (row || before) { kind.mesh.instanceMatrix.needsUpdate = kind.bones.needsUpdate = true; }
      }
    },
    dispose() { for (const { mesh, bones, moves, shapes } of Object.values(kinds)) { mesh.removeFromParent(); mesh.material.dispose(); mesh.customDepthMaterial.dispose(); mesh.userData.shade?.dispose(); mesh.dispose(); bones.dispose(); moves?.dispose(); for (const g of Object.values(shapes)) g.dispose(); } }
  };
  return crowd;
}
