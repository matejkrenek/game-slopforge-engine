// Effects: particles, an air trail behind weapons and dust under feet. Drawn in the same pixels as the model (lib/pixel.js)
// The model describes them in `fx`: { 'Animation': { length, swing, feet, run } }, the format is in README.md
import * as THREE from 'three';

const { min, max, floor, random, hypot, PI } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), ONE = V(1, 1, 1);
const rgb = {};
const color = hex => rgb[hex] ??= [16, 8, 0].map(s => (parseInt(hex.slice(1), 16) >> s & 255) / 255);
const mix3 = (a, b, u) => a.map((x, i) => x + (b[i] - x) * u);
const spread = r => V((random() - 0.5) * 2 * r, (random() - 0.5) * 2 * r, (random() - 0.5) * 2 * r);
// What flies off on a hit (the `impact` event from lib/impact.js) by material and kind of wound
const CHIPS = {
  flesh: { color: ['#c4202c', '#6e0f1c'], g: 9 }, cloth: { color: ['#c9b79a', '#6e5a44'], g: 2, drag: 3 },
  metal: { color: ['#fff6c8', '#ff9a2e'], glow: true, g: 6, stretch: 0.03, size: 0.045 }, wood: { color: ['#b98450', '#6b4526'], g: 9, stretch: 0.02 },
  stone: { color: ['#a5a29b', '#6a6762'], g: 10 }, bone: { color: ['#f0e6ca', '#b3a684'], g: 9 }
};
const BLOWS = { fire: { color: ['#ffe27a', '#e0401c'], glow: true, drag: 2 }, lightning: { color: ['#ffffff', '#5aa8ff'], glow: true, g: 4, stretch: 0.03 }, rock: { color: ['#8d7a63', '#5d4e40'], g: 9 } };
const DUST = ['#d9c8ab', '#a4937c'], AIR = ['#f4fafc', '#b4cad6'];

// Hides what is behind the model or below ground
const HIDE = `
  uniform sampler2D modelDepth;
  varying vec3 vWorld;
  void hide() { if (vWorld.y < 0.0 || gl_FragCoord.z > texelFetch(modelDepth, ivec2(gl_FragCoord.xy), 0).x) discard; }`;

function instanced(geometry, count, uniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec4 tint; attribute vec3 core;
      varying vec4 vTint; varying vec3 vCore, vNormal2, vWorld;
      void main() {
        vec4 w = instanceMatrix * vec4(position, 1.0);
        vWorld = w.xyz; vTint = tint; vCore = core;
        vNormal2 = mat3(instanceMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `${HIDE}
      varying vec4 vTint; varying vec3 vCore, vNormal2;
      void main() {
        hide();
        vec3 n = normalize(vNormal2);
        float facing = dot(n, normalize(cameraPosition - vWorld)), sun = dot(n, vec3(0.42, 0.85, 0.32));
        vec3 hot = mix(vTint.rgb, vCore, facing > 0.85 ? 1.0 : facing > 0.6 ? 0.5 : 0.0);
        gl_FragColor = vec4(vTint.a > 0.5 ? hot : vTint.rgb * (sun > 0.5 ? 1.0 : sun > 0.0 ? 0.85 : 0.68), 1.0);
      }`
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), core = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute('tint', tint);
  geometry.setAttribute('core', core);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return {
    mesh,
    put(matrix, c, glow, inner = c) {
      if (mesh.count >= count) return;
      const i = mesh.count++;
      mesh.setMatrixAt(i, matrix);
      tint.setXYZW(i, ...c, glow ? 1 : 0);
      core.setXYZ(i, ...inner);
    },
    flush() { if (mesh.count) mesh.instanceMatrix.needsUpdate = tint.needsUpdate = core.needsUpdate = true; }
  };
}

// Trail: the surface between the paths of the weapon's base and tip. It fades by dithering and its inner edge catches up with the tip
const LINGER = 0.34, SUB = 4, SAMPLES = 44;
function ribbon(uniforms) {
  const rows = SAMPLES * SUB, geo = new THREE.BufferGeometry(), idx = [];
  const pos = new THREE.BufferAttribute(new Float32Array(rows * 6), 3), data = new THREE.BufferAttribute(new Float32Array(rows * 4), 2);
  for (let i = 0; i < rows - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geo.setAttribute('position', pos);
  geo.setAttribute('data', data);
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec2 data; varying vec2 vData; varying vec3 vWorld;
      void main() { vData = data; vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${HIDE}
      varying vec2 vData;
      void main() {
        hide();
        ivec2 p = ivec2(gl_FragCoord.xy);
        int x = p.x & 3, y = p.y & 3, v = x ^ y;
        float bayer = (float(((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y & 2) >> 1)) + 0.5) / 16.0;
        if (vData.x * (0.12 + 0.88 * vData.y * vData.y) < bayer) discard;
        gl_FragColor = vec4(vData.y > 0.86 ? vec3(0.97, 1.0, 1.0) : vData.y > 0.5 ? vec3(0.82, 0.9, 0.94) : vec3(0.68, 0.78, 0.84), 1.0);
      }`
  }));
  mesh.frustumCulled = false;
  geo.setDrawRange(0, 0);
  let list = [], fast = false;
  const A = V(), B = V();
  return {
    mesh,
    clear() { list = []; fast = false; geo.setDrawRange(0, 0); },
    // a, b = base and tip, null = no longer swinging. Returns the direction when a swing has just ended
    get fast() { return fast; },
    step(a, b, dt, limit, size) {
      for (const s of list) s.age += dt;
      let ended = null;
      const last = list.at(-1);
      if (a) {
        const move = last ? b.clone().sub(last.b).divideScalar(dt) : V(), speed = move.length();
        const force = last ? min(1, max(0, speed / limit - 1) * 1.6) : 0;
        if (force > 0.5) fast = true;
        else if (!force && fast) { fast = false; ended = last?.move ?? null; }   // after a pause the trail may be gone
        list.push({ a: a.clone(), b: b.clone(), age: 0, force, move });
      }
      while (list.length && (list[0].age > LINGER || list.length > SAMPLES)) list.shift();
      let n = 0;
      for (let i = 0; i < list.length - 1; i++) {
        const [s0, s1, s2, s3] = [list[i - 1] ?? list[i], list[i], list[i + 1], list[i + 2] ?? list[i + 1]];
        for (let k = 0; k < SUB; k++) {
          const u = k / SUB, age = min(1, (s1.age + (s2.age - s1.age) * u) / LINGER), force = s1.force + (s2.force - s1.force) * u;
          for (const [out, key] of [[A, 'a'], [B, 'b']]) for (const c of ['x', 'y', 'z']) {
            const [p0, p1, p2, p3] = [s0[key][c], s1[key][c], s2[key][c], s3[key][c]];
            out[c] = p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
          }
          A.lerp(B, age * 0.75);
          B.addScaledVector(V().subVectors(B, A).normalize(), age * 0.12 * size);
          pos.setXYZ(n * 2, A.x, A.y, A.z);
          pos.setXYZ(n * 2 + 1, B.x, B.y, B.z);
          const alpha = force * (1 - age) ** 1.2;
          data.setXY(n * 2, alpha, 0);
          data.setXY(n * 2 + 1, alpha, 1);
          n++;
        }
      }
      pos.needsUpdate = data.needsUpdate = true;
      geo.setDrawRange(0, max(0, n - 1) * 6);
      return ended;
    }
  };
}

export function createFx() {
  const scene = new THREE.Scene(), uniforms = { modelDepth: { value: null } };
  const boxes = instanced(new THREE.BoxGeometry(1, 1, 1), 1600, uniforms), balls = instanced(new THREE.IcosahedronGeometry(1, 1), 40, uniforms);
  const ribbons = [0, 1, 2].map(() => ribbon(uniforms));
  scene.add(boxes.mesh, balls.mesh, ...ribbons.map(r => r.mesh));

  let def, kit, feet = [], blade = null, size = 1, parts = [], playing = null, time = 0, mem = {};
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), scale = V();
  const place = (name, offset = [0, 0, 0]) => kit.bones[name].localToWorld(V(...offset));

  // --- Tools for the effects of single animations. Points are in the world, directions and sizes in model scale ---
  const api = {
    t: 0, dt: 0, floor: 0,   // ground height under the model
    get mem() { return mem; },
    bone: place,
    local: (x, y, z) => kit.root.localToWorld(V(x, y, z)),
    // Weapon tip, or the hand without one
    tip: () => blade ? blade.group.localToWorld(blade.b.clone()) : place('handR', [0, -0.25, 0]),
    hit: a => time < a && api.t >= a,
    during: (a, b) => api.t >= a && api.t < b,
    chance: perSecond => floor(perSecond * api.dt + random()),
    // v = direction and speed, jitter = spread of the position, spread = spread of the speed, to = the target the particle flies to
    emit(p, { n = 1, v = [0, 0, 0], world, spread: s = 0, jitter = 0, life = 0.5, size: d = 0.08, color: c = DUST, glow = false, g = 0, drag = 0, to, swirl = 0, stretch = 0 }) {
      for (let i = 0; i < n && parts.length < 1100; i++) {
        const speed = V(...v);
        if (!world) speed.multiplyScalar(size).applyQuaternion(kit.root.quaternion);
        const at = p.clone().add(spread(jitter * size));
        parts.push({
          p: at, from: at.clone(), v: speed.add(spread(s * size)), age: 0, life: life * (0.65 + random() * 0.7), d: d * size * (0.6 + random() * 0.8),
          a: color(c[0]), b: color(c.at(-1)), glow, g: g * size, drag, to, swirl: swirl * size, phase: random() * 2 * PI, stretch, floor: api.floor,
          q: new THREE.Quaternion().setFromEuler(new THREE.Euler(random() * 6, random() * 6, 0))
        });
      }
    },
    // A wave along the ground in all directions
    ring(p, { n = 26, speed = 3.5, up = 0.5, r = 0.15, ...rest }) {
      for (let i = 0; i < n; i++) {
        const a = (i + random() * 0.6) / n * 2 * PI, x = Math.sin(a), z = Math.cos(a);
        api.emit(p.clone().add(V(x * r * size, 0, z * r * size)), { v: [x * speed, up * random(), z * speed], drag: 3.5, ...rest });
      }
    },
    line(a, b, width, c, glow) {
      const d = V().subVectors(b, a), len = d.length();
      if (len < 1e-4 || width <= 0) return;
      turn.setFromUnitVectors(UP, d.divideScalar(len));
      boxes.put(matrix.compose(V().addVectors(a, b).multiplyScalar(0.5), turn, scale.set(width * size, len, width * size)), color(c), glow);
    },
    ball(p, r, rim, core) {
      if (r > 0) balls.put(matrix.compose(p, turn.setFromEuler(new THREE.Euler(random() * 6, random() * 6, 0)), scale.setScalar(r * size)), color(rim), true, color(core));
    },
    // A blow into the ground: a dust wave and flying pebbles
    slam(p, power = 1) {
      api.ring(p, { n: floor(34 * power), speed: 4.2 * power, life: 0.65, size: 0.15 });
      api.emit(p, { n: floor(18 * power), v: [0, 3.4 * power, 0], spread: 1.7, jitter: 0.25, life: 0.8, size: 0.1, g: 9, color: ['#8d7a63', '#6b5b4a'] });
    }
  };

  function clear() {
    parts = [];
    mem = {};
    playing = null;
    ribbons.forEach(r => r.clear());
    feet.forEach(f => { f.last = null; });
    boxes.mesh.count = balls.mesh.count = 0;
  }

  // A footfall raises a puff, a foot pushing into the ground throws dust behind it
  function step(f, dt) {
    const p = place(f.bone), last = f.last;
    f.last = p;
    if (!last) return;
    const lift = p.y - api.floor - f.rest, on = lift < 0.13 * size, vx = (p.x - last.x) / dt, vz = (p.z - last.z) / dt, slide = hypot(vx, vz) / size;
    const ground = p.clone().setY(api.floor + 0.04 * size);
    if (!on) f.peak = max(f.peak, lift / size);
    else {
      if (f.peak > 0.14) api.emit(ground, { n: min(16, floor(5 + f.peak * 22)), v: [vx * 0.3, 0.8 * size, vz * 0.25], world: true, spread: 0.55, jitter: 0.09, life: 0.5, size: 0.1, drag: 3, g: 0.6 });
      if (f.peak > 0.05) dispatchEvent(new CustomEvent('step', { detail: { power: f.peak * 2.5 } }));   // step sound
      f.peak = 0;
      if (slide > 1) api.emit(ground, { n: api.chance(min(90, slide * 20)), v: [vx * 0.4, (0.6 + slide * 0.16) * size, vz * 0.4], world: true, spread: 0.35, jitter: 0.08, life: 0.55, size: 0.095, drag: 2, g: 0.8 });
    }
  }

  function draw(dt) {
    const v = V();
    parts = parts.filter(o => (o.age += dt) < o.life);
    for (const o of parts) {
      const u = o.age / o.life;
      if (o.to) {
        o.p.lerpVectors(o.from, o.to(), u * u);
        const a = o.phase + u * 7, r = o.swirl * Math.sin(u * PI);
        o.p.add(v.set(Math.cos(a) * r, Math.sin(a) * r, Math.sin(a) * r * 0.4));
      } else {
        o.v.multiplyScalar(Math.exp(-o.drag * dt));
        o.v.y -= o.g * dt;
        o.p.addScaledVector(o.v, dt);
        if (o.p.y < o.floor + o.d * 0.4 && o.v.y < 0) { o.p.y = o.floor + o.d * 0.4; o.v.y *= -0.35; o.v.x *= 0.6; o.v.z *= 0.6; }
      }
      const d = o.d * min(1, 0.45 + u * 5) * (1 - u) ** 0.6;
      if (o.stretch) {
        const speed = o.v.length();
        turn.setFromUnitVectors(UP, v.copy(o.v).divideScalar(speed || 1));
        matrix.compose(o.p, turn, scale.set(d, d + speed * o.stretch, d));
      } else matrix.compose(o.p, o.q, scale.setScalar(d));
      boxes.put(matrix, mix3(o.a, o.b, u), o.glow);
    }
    boxes.flush();
    balls.flush();
  }

  function impact({ point, normal, dir, power = 0.5, material, how }) {
    if (!kit) return;
    const v = normal.clone().multiplyScalar(2.2).addScaledVector(dir, how === 'cut' ? 1.6 : 0.5).multiplyScalar((0.5 + power) * size);
    const hit = { v: v.toArray(), world: true, spread: 1.3 + power, jitter: 0.05, life: 0.55, size: 0.065 };
    api.emit(point, { ...hit, n: floor(8 + power * 22), ...CHIPS[material] });
    if (BLOWS[how]) api.emit(point, { ...hit, n: floor(10 + power * 25), ...BLOWS[how] });
    api.emit(point, { n: 5, spread: 2.5, life: 0.16, size: 0.12, color: ['#ffffff', '#ffe9b0'], glow: true });
  }
  addEventListener('impact', e => impact(e.detail));

  return {
    scene, uniforms, clear, impact,
    // A dust wave in all directions, power = strength
    slam(p, power) { if (kit) api.slam(p, power); },
    set floor(y) { api.floor = y; },
    // A puff after landing
    burst() { api.ring(kit.root.localToWorld(V(0, 0.05, 0)), { n: 18, speed: 2.6, life: 0.5, size: 0.12 }); },
    setModel(nextDef, nextKit) {
      def = nextDef;
      kit = nextKit;
      api.floor = 0;
      blade = null;
      kit.root.updateMatrixWorld(true);
      size = kit.root.scale.x;
      // Feet in the air (a ghost) raise no dust
      feet = Object.keys(kit.bones).filter(n => /foot|hoof/i.test(n)).map(bone => ({ bone, rest: place(bone).y, peak: 0, last: null })).filter(f => f.rest < 0.3 * size);
      clear();
    },
    // The weapon's edge by its dimensions
    setWeapon(group) {
      blade = null;
      if (!group) return;
      group.updateWorldMatrix(true, true);
      const box = new THREE.Box3(), inverse = group.matrixWorld.clone().invert();
      group.traverse(o => {
        if (!o.isMesh) return;
        o.geometry.computeBoundingBox();
        box.union(o.geometry.boundingBox.clone().applyMatrix4(matrix.multiplyMatrices(inverse, o.matrixWorld)));
      });
      if (box.isEmpty()) return;
      const x = max(0, box.max.x) * 0.7;
      blade = { group, a: V(x * 0.6, box.max.y * 0.42, 0), b: V(x, box.max.y * 0.97, 0) };
    },
    // name = built-in animation, null = a user's custom one. dt 0 = standing still
    update(dt, name = null, t = 0) {
      if (!dt) return clear();
      if (!def) return;
      boxes.mesh.count = balls.mesh.count = 0;
      kit.root.updateMatrixWorld(true);
      const spec = def.fx?.[name] ?? {};
      api.dt = dt;
      api.t = spec.length ? t % spec.length : t;
      if (name !== playing) { playing = name; time = api.t; mem = {}; }
      if (api.t < time) { time = -1; mem = {}; }

      feet.forEach(f => step(f, dt));
      // Without a description (custom animation) only a held weapon in a fast swing leaves a trail
      const swing = spec.swing ?? (name === null && blade ? ['weapon'] : []);
      ribbons.forEach((r, i) => {
        const s = swing[i];
        let a = null, b = null;
        if (s === 'weapon' && blade) [a, b] = [blade.a, blade.b].map(p => blade.group.localToWorld(p.clone()));
        else if (s) { const [bone, from, to] = s === 'weapon' ? ['handR', [0, 0.1, 0], [0, -0.36, 0]] : s; a = place(bone, from); b = place(bone, to); }
        const slow = !r.fast, end = r.step(a, b, dt, (s === 'weapon' && blade ? 7.5 : 5) * size, size);
        if (slow && r.fast) dispatchEvent(new CustomEvent('swing'));   // swing sound
        // Aftermath: a few streaks of air still fly on after a swing
        if (end) for (let k = 0; k < 9; k++) api.emit(a.clone().lerp(b, 0.3 + random() * 0.8), {
          v: end.clone().multiplyScalar(0.16 + random() * 0.2).toArray(), world: true, spread: 0.35, jitter: 0.08, life: 0.38, size: 0.035, color: AIR, glow: true, drag: 5, stretch: 0.09
        });
      });
      spec.run?.(api);
      time = api.t;
      draw(dt);
    }
  };
}
