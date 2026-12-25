// Blood of figures that are hit: a mist and drops at the wound, more of them where the bullet leaves, spatter on what is behind, stains on the clothes, drops under a wounded one and a pool under one who lies.
//   const blood = createBlood(scene); blood.follow(figure);          everything else comes from figure.onHit, see figure.js
//   blood.surround({ things, walls });                              meshes it falls on and the boxes around them (person.walls), without them there is only the floor
//   every frame, after the figures: blood.update(dt); blood.clear() = everything is clean, clothes are cleaned by figure.rise()
//   blood.settle();                                                 those who bled stand up again or are gone, what they left stays
//   blood.now = 12.5; blood.rewind(9); ... blood.resume();          now = any number that grows, each new mark gets it. Between rewind() and resume() only marks from before are there, and what comes meanwhile goes away again, for a replay
import * as THREE from 'three';
import { createParticles3d } from './particles.js';
import { later, rough } from './surfaces.js';
import { crosses, packBoxes } from './boxes.js';
import { quicken } from './triangles.js';

const { abs, min, max, sqrt, exp, hypot, PI } = Math, GRAVITY = 9.81;
const MIST = [0.17, 0.006, 0.005], FINE = [0.13, 0.004, 0.003];   // light, as in particles.js
const DROPS = 220, CASTS = 6, SPENT = 1.5, CLOSE = 3.2, BLEEDS = 7, POOLS = 2;   // drops in the air, looks for a surface in one frame, ms after which the next one waits, m behind the wound where a wall still gets the spray, s, pools under one figure
const CELL = 128, CELLS = 4;

// Drawn in small steps, until then there is nothing wet in it. Heights of 4 x 4 shapes: drops that fell from above, drops that came aside with a tail (to +Y), fine spatter, pools. What is over a level is wet, so a pool grows by lowering it
let picture = null;
function shapes() {
  if (picture) return picture;
  const all = CELL * CELLS, data = new Uint8Array(all * all), edge = rough('blood-edge', 11, 11, 3), wide = rough('blood-pool', 5, 5, 4), chance = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const dots = (i, n, near, far, size) => Array.from({ length: n }, (_, k) => { const a = chance(i, k) * PI * 2, d = near + (far - near) * chance(i + 40, k) ** 0.8; return [Math.cos(a) * d, Math.sin(a) * d, size * (0.3 + chance(i + 80, k) ** 2)]; });
  const over = (list, x, y) => { let h = 0; for (const [u, w, r] of list) { const d = hypot(x - u, y - w) / r; if (d < 1.6) h = max(h, 1 - d * 0.5); } return h; };
  const cells = [];
  for (let i = 0; i < CELLS; i++) {
    const round = dots(i, 9, 0.62, 0.86, 0.05), spray = dots(i + 10, 46, 0, 0.88, 0.055), tail = Array.from({ length: 4 }, (_, k) => [0.06 * (chance(i, k + 90) - 0.5), 0.5 + 0.1 * k + 0.04 * chance(i, k + 70), 0.05 - k * 0.008]);
    cells[i] = (x, y, r, a) => max(1 - r / (0.5 + 0.3 * (edge(a, 0.1 + i * 0.23) - 0.5) + 0.12 * max(0, Math.sin(a * 6.2832 * (9 + i) + i)) ** 6) * 0.5, over(round, x, y));
    cells[i + 4] = (x, y) => { const k = max(0, min(1, (y + 0.35) / 1.1)), w = 0.3 * (1 - k) ** 1.4 + 0.02, d = y < -0.35 ? hypot(x / 0.3, (y + 0.35) / 0.3) : abs(x + (edge(y * 0.4 + 0.5, i * 0.2 + 0.1) - 0.5) * 0.12) / w; return max(y > 0.75 ? 0 : 1 - d * 0.5, over(tail, x, y)); };
    cells[i + 8] = (x, y) => over(spray, x, y);
    cells[i + 12] = (x, y, r) => max(0, 1 - r * (0.42 + 1.5 * wide(x * 0.2 + 0.2 + i * 0.21, y * 0.2 + 0.3 + i * 0.13)));
  }
  const row = j => { for (let i = 0; i < all; i++) {
    const x = (i % CELL + 0.5) / CELL * 2 - 1, y = (j % CELL + 0.5) / CELL * 2 - 1, r = hypot(x, y), away = max(abs(x), abs(y));
    data[j * all + i] = max(0, min(1, cells[(j / CELL | 0) * CELLS + (i / CELL | 0)](x, y, r, Math.atan2(y, x) / (PI * 2) + 0.5))) * min(1, (1 - away) / 0.06) * 255;
  } };
  picture = new THREE.DataTexture(data, all, all, THREE.RedFormat);
  picture.magFilter = THREE.LinearFilter; picture.minFilter = THREE.LinearMipmapLinearFilter; picture.generateMipmaps = true; picture.anisotropy = 4; picture.needsUpdate = true;
  later(function* () { for (let j = 0; j < all; j++) { row(j); yield; } picture.needsUpdate = true; }());
  return picture;
}
const FALLEN = 0, ASIDE = 4, SPRAY = 8, POOL = 12;

// Flat wet marks on anything, all drawn at once
function createSpots(scene, most, now) {
  const geo = new THREE.PlaneGeometry(1, 1), kind = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(THREE.DynamicDrawUsage);   // shape, how much of it is wet
  geo.setAttribute('kind', kind);
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  material.onBeforeCompile = s => {
    s.uniforms.shapes = { value: shapes() };
    s.vertexShader = 'attribute vec2 kind;\nvarying vec4 vSpot;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpot = vec4((vec2(mod(kind.x, ${CELLS}.0), floor(kind.x / ${CELLS}.0)) + uv) / ${CELLS}.0, kind);`);
    s.fragmentShader = 'uniform sampler2D shapes;\nvarying vec4 vSpot;\n' + s.fragmentShader.replace('#include <color_fragment>', `
      float kind_ = vSpot.z, high = texture2D(shapes, vSpot.xy).r, level = 1.0 - 0.5 * vSpot.w, soft = clamp(fwidth(high), kind_ > 11.5 ? 0.004 : 0.012, 0.25);
      float seen = smoothstep(level - soft, level + soft, high), deep = smoothstep(level, level + (kind_ > 11.5 ? 0.07 : 0.22), high);
      if (seen < 0.01) discard;
      diffuseColor = vec4(mix(vec3(0.17, 0.006, 0.004), vec3(0.052, 0.0012, 0.001), deep), seen * mix(0.86, 0.97, deep));`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.3;');   // a blue sky in it would make it purple
  };
  material.customProgramCacheKey = () => 'blood';
  const mesh = new THREE.InstancedMesh(geo, material, most), o = new THREE.Object3D(), to = new THREE.Vector3(), up = new THREE.Vector3();
  mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.raycast = () => {}; mesh.renderOrder = 2;
  scene.add(mesh);
  let next = 0, kept = null;
  const born = new Float64Array(most), { instanceMatrix } = mesh, none = new THREE.Matrix4().makeScale(0, 0, 0);
  // Only what changed goes to the graphics card
  const sent = (i, n = 1) => { instanceMatrix.addUpdateRange(i * 16, n * 16); kind.addUpdateRange(i * 2, n * 2); kind.needsUpdate = instanceMatrix.needsUpdate = true; };
  return {
    rewind(t) {
      kept = { next, count: mesh.count, places: instanceMatrix.array.slice(0, mesh.count * 16), kinds: kind.array.slice(0, mesh.count * 2), born: born.slice(0, mesh.count) };
      for (let i = 0; i < mesh.count; i++) if (born[i] > t) mesh.setMatrixAt(i, none);
      if (mesh.count) sent(0, mesh.count);
    },
    resume() {
      if (!kept) return;
      instanceMatrix.array.set(kept.places); kind.array.set(kept.kinds); born.set(kept.born);
      next = kept.next; mesh.count = kept.count; kept = null;
      if (mesh.count) sent(0, mesh.count);
    },
    mesh, get count() { return mesh.count; },
    // along = where the tail points, null = any way. Gives the number of the mark
    add(shape, point, normal, wide, long = wide, along = null, wet = 1) {
      const i = next++ % most;
      o.position.copy(point).addScaledVector(normal, 0.0006 + 0.0000012 * (next % 500));   // later ones lie over earlier ones
      if (along) up.copy(along).addScaledVector(normal, -along.dot(normal));
      if (!along || up.lengthSq() < 1e-6) up.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).addScaledVector(normal, -up.dot(normal));
      o.up.copy(up.normalize());
      o.lookAt(to.copy(o.position).add(normal));
      o.scale.set(wide, long, 1);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix); kind.setXY(i, shape + Math.floor(Math.random() * CELLS), wet);
      born[i] = now(); sent(i);
      mesh.count = min(next, most);
      return i;
    },
    // One that runs down: its upper end stays, the tail goes on
    run(i, top, normal, wide, long) {
      o.up.copy(up.set(0, -1, 0).addScaledVector(normal, normal.y).normalize());
      o.position.copy(top).addScaledVector(normal, 0.0009).addScaledVector(o.up, long * 0.28);
      o.lookAt(to.copy(o.position).add(normal)); o.scale.set(wide, long, 1); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix); sent(i);
    },
    get last() { return next; }, most,
    wet(i, k) { kind.setY(i, k); sent(i); },
    clear() { next = mesh.count = 0; kept = null; },
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose(); mesh.dispose(); }
  };
}

// floor = its height where nothing else is known, most = marks that stay, amount = how much of everything
export function createBlood(scene, { floor = 0, most = 4000, amount = 1, random = Math.random, ...options } = {}) {
  const rnd = (a, b) => a + random() * (b - a), ball = k => { const p = new THREE.Vector3(); do p.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)); while (p.lengthSq() > 1); return p.multiplyScalar(k); };
  const particles = createParticles3d(scene, { most: 600, random, ...options }), spots = createSpots(scene, most, () => blood.now), pools = createSpots(scene, 40, () => blood.now), UP = new THREE.Vector3(0, 1, 0);
  const beads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.15, 0.004, 0.003), roughness: 0.12 }), DROPS);
  beads.count = 0; beads.frustumCulled = false; beads.castShadow = false; beads.receiveShadow = true; beads.raycast = () => {};
  scene.add(beads);
  const drops = [], landing = [], wounds = [], puddles = [], runs = [], ray = new THREE.Raycaster(), v = new THREE.Vector3(), w = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), size = new THREE.Vector3();
  let things = [], walls = packBoxes([]), time = 0, kept = null;

  // The first surface on a way: { point, normal } or null
  function meet(from, dir, far) {
    ray.set(from, dir); ray.near = 0; ray.far = far;
    const hit = things.length ? ray.intersectObjects(things, false).find(h => h.face) : null;
    if (hit) { const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld); if (normal.dot(dir) > 0) normal.negate(); return { point: hit.point, normal, far: hit.distance }; }
    const d = dir.y < -1e-6 ? (floor - from.y) / dir.y : -1;
    return d >= 0 && d <= far ? { point: from.clone().addScaledVector(dir, d), normal: UP.clone(), far: d } : null;
  }
  function drop(at, speed, r, late = 0) {
    if (drops.length >= DROPS) return;
    drops.push({ p: at.clone().addScaledVector(speed, late), v: speed, r, age: 0 });
  }
  // What a drop leaves: round from above, long when it came along the surface
  function land({ from, dir, r, speed }, hit) {
    const steep = max(0.16, -dir.dot(hit.normal)), wide = r * rnd(3.2, 4.8) * (1 + min(1, speed / 9) * 0.5);
    if (steep > 0.6) spots.add(FALLEN, hit.point, hit.normal, wide * 2);
    else spots.add(ASIDE, hit.point, hit.normal, wide * 2, wide * 2 * min(3.6, 0.8 / steep), dir);
  }

  // Where much of it hit a wall it runs down
  function start({ point, normal }) {
    if (abs(normal.y) > 0.4) return;
    const wide = rnd(0.012, 0.026), r = { i: spots.add(ASIDE, point, normal, wide, wide, w.set(0, -1, 0)), born: spots.last, point: point.clone(), normal, wide, to: rnd(0.08, 0.42), age: -rnd(0, 0.5), pace: rnd(1.2, 3.5) };
    runs.push(r);
  }

  // Out of a wound: way = where to, k = how much, wide = radians
  function spill(at, way, k, wide, { fast = 7, mist = 1 } = {}) {
    const aim = s => way.clone().add(ball(wide)).normalize().multiplyScalar(s);
    for (let i = Math.round(11 * k * mist); i > 0; i--) particles.emit({ at: at.clone().add(ball(0.012)), speed: aim(rnd(0.6, fast)), life: rnd(0.2, 0.55), size: [0.02, rnd(0.08, 0.2) * min(1.4, 0.7 + 0.4 * k)], color: MIST, opacity: rnd(0.35, 0.75), rise: 0.03, fade: 1.3, drag: 9, fall: 0.9, stir: 0.3, spin: rnd(-2, 2), lit: true });
    for (let i = Math.round(34 * k); i > 0; i--) particles.emit({ at: at.clone().add(ball(0.006)), speed: aim(rnd(1.5, fast * 1.5)), life: rnd(0.15, 0.5), size: [rnd(0.002, 0.0055), 0.0016], color: FINE, opacity: 0.95, shape: 'dot', stretch: 0.006, fade: 0.3, drag: 3, fall: 9.8, lit: true, floor });
    for (let i = Math.round(rnd(9, 14) * k); i > 0; i--) drop(at.clone().add(ball(0.008)), aim(rnd(0.12, 1) ** 1.3 * fast).addScaledVector(UP, rnd(0, 0.9)), rnd(0.0013, 0.0042) * (random() < 0.12 ? 1.5 : 1));
  }
  // A wall close behind gets what flies quicker than any drop that is drawn
  function spray(at, way, k) {
    const hit = meet(at.clone().addScaledVector(way, 0.02), way, CLOSE);
    if (!hit) return;
    const far = hit.far, wide = (0.1 + 0.13 * far) * sqrt(min(1.6, k)), late = far / 14;
    for (let i = Math.round(rnd(3, 5) * min(1.5, k) * (1 - far / CLOSE * 0.6)); i > 0; i--) landing.push({ wait: late, from: at.clone(), dir: way.clone().add(ball(0.06 + wide / max(far, 0.3) * 0.5)).normalize(), far: CLOSE + 0.6, spray: rnd(0.07, 0.17) });
    for (let i = Math.round(rnd(6, 11) * k * (1 - far / CLOSE * 0.6)); i > 0; i--) landing.push({ wait: late, from: at.clone(), dir: way.clone().add(ball(wide / max(far, 0.3))).normalize(), far: CLOSE + 0.6, r: rnd(0.0016, 0.0052), speed: 9 });
    for (let i = Math.round(rnd(1, 4) * min(1.5, k) * (1 - far / CLOSE)); i > 0; i--) landing.push({ wait: late, from: at.clone(), dir: way.clone().add(ball(wide / max(far, 0.3) * 0.6)).normalize(), far: CLOSE + 0.6, r: rnd(0.0055, 0.0095), speed: 9, run: true });
  }

  // e = what figure.onHit gives
  function hit(figure, { part, at, normal, way, power = 1, deadly = false, limp = false }) {
    const mesh = figure.targets.find(o => o.userData.part === part), k = amount * min(1.7, max(0.25, power)) * (part === 'head' ? 1.35 : /hand|foot|fore|shin/.test(part) ? 0.65 : 1) * (limp ? 0.7 : 1);
    if (!at) { if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere(); at = mesh.localToWorld(mesh.geometry.boundingSphere.center.clone()); }
    const marks = figure.stains?.hit({ part, at, way, size: (part === 'head' ? 0.042 : 0.05) * sqrt(k) * rnd(0.85, 1.25), out: power > 0.6 ? 1.4 : 0 });
    // Without clothes there the place goes with the part that was hit
    const local = mesh.worldToLocal(at.clone()), loose = { gone: false, where: to => mesh.localToWorld(to.copy(local)), normal: normal ?? way.clone().negate() };
    const entry = marks?.entry ?? loose, exit = marks?.exit ?? null, from = entry.where(new THREE.Vector3()).addScaledVector(entry.normal, 0.006), own = !!figure.own;
    // Nobody wants a red cloud in his own eyes
    spill(from, entry.normal.clone().addScaledVector(way, -0.5).normalize(), 0.5 * k, 0.55, { fast: 2.6, mist: own ? 0 : 1 });
    if (power > 0.6 || exit) {   // a pellet stays inside, but the spray behind is seen all the same
      const behind = exit ? exit.where(new THREE.Vector3()) : at.clone().addScaledVector(way, 0.12), share = power > 0.6 ? 1 : 0.4;
      spill(behind, way, k * share, 0.36, { mist: own ? 0 : 1.2 });
      spray(behind, way, k * share);
    }
    const bleeding = exit ?? entry;
    wounds.push({ figure, spot: bleeding, power: k, age: 0, next: rnd(0.15, 0.4), still: 0, was: bleeding.where(new THREE.Vector3()), pooled: false });
    if (wounds.length > 40) wounds.shift();
  }

  // One who lies still bleeds under himself, at most in a few places
  function pool(one) {
    one.pooled = true;
    const mine = puddles.filter(p => p.figure === one.figure);
    if (mine.length >= POOLS || mine.some(p => hypot(p.x - one.was.x, p.z - one.was.z) < 0.4)) { const p = mine[0]; if (p) p.to = min(1, p.to + 0.08); return; }
    const under = meet(v.copy(one.was).addScaledVector(UP, 0.05).clone(), w.set(0, -1, 0).clone(), 0.8);
    if (!under || under.normal.y < 0.9) return;
    const wide = rnd(0.85, 1.15) * min(1.25, 0.75 + 0.3 * one.power);
    puddles.push({ figure: one.figure, i: pools.add(POOL, under.point, under.normal, wide, wide * rnd(0.85, 1), null, 0.05), x: one.was.x, z: one.was.z, age: 0, to: rnd(0.72, 0.9), wet: 0.05 });
    if (puddles.length > 40) puddles.shift();
  }

  const lists = { drops, landing, wounds, puddles, runs }, empty = () => { for (const k in lists) lists[k].length = 0; };
  const dry = p => { p.wet = p.to; p.age = 1e3; pools.wet(p.i, 0.05 + 1.4 * p.wet); };

  const blood = {
    now: 0,
    rewind(t) { blood.resume(); kept = Object.fromEntries(Object.entries(lists).map(([k, l]) => [k, l.slice()])); empty(); spots.rewind(t); pools.rewind(t); particles.clear(); },
    resume() {
      if (!kept) return;
      empty();
      for (const k in lists) lists[k].push(...kept[k]);
      kept = null; spots.resume(); pools.resume(); particles.clear();
    },
    settle() {
      for (const one of wounds) if (one.figure.limp && !one.pooled) pool(one);   // there was no time for it
      for (const p of puddles) if (p.figure) { dry(p); p.figure = null; }
      for (const r of runs) if (spots.last - r.born < spots.most) spots.run(r.i, r.point, r.normal, r.wide, r.wide + r.to);
      wounds.length = runs.length = 0;
    },
    particles, get count() { return spots.count; }, get pools() { return puddles.length; },
    follow(figure) { const before = figure.onHit; figure.onHit = e => { before?.(e); if (!e.blunt) hit(figure, e); }; return figure; },
    hit,
    // Another place: what it falls on there. Everything that was somewhere is gone
    surround({ things: meshes = [], walls: boxes = [] }) { blood.clear(); things = meshes; for (const o of meshes) quicken(o); walls = packBoxes(boxes); },
    update(dt) {
      if (dt <= 0) { particles.draw(); return; }
      time += dt;
      particles.update(dt);
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i], from = w.copy(d.p), keep = exp(-dt * 0.5);
        d.age += dt; d.v.multiplyScalar(keep); d.v.y -= GRAVITY * dt;
        d.p.addScaledVector(d.v, dt);
        const down = d.p.y <= floor + 0.04, near = down || crosses(walls, from.x, from.y, from.z, d.p.x, d.p.y, d.p.z);
        if (near) {
          const speed = d.v.length(), dir = d.v.clone().divideScalar(speed), back = 0.05, look = { wait: 0, from: from.clone().addScaledVector(dir, -back), dir, far: speed * dt + back + (down ? 0.3 : 0), r: d.r, speed };
          if (down || landing.length < 40) landing.push(down ? look : Object.assign(look, { drop: d }));
        }
        if (down || d.age > 4 || d.landed) { drops[i] = drops.at(-1); drops.pop(); }
      }
      // Only a few looks in one frame, the rest waits: nobody sees which drop was the first
      let looks = CASTS;
      const began = performance.now();
      for (let i = 0; i < landing.length && looks && performance.now() - began < SPENT; i++) {
        const l = landing[i];
        l.wait -= dt;
        if (l.wait > 0) continue;
        landing.splice(i--, 1);
        if (l.drop?.landed) continue;
        looks--;
        const found = meet(l.from, l.dir, l.far);
        if (!found) continue;
        if (l.drop) l.drop.landed = true;
        if (l.spray) spots.add(SPRAY, found.point, found.normal, l.spray * 2, l.spray * 2 * min(2, 1 / max(0.3, -l.dir.dot(found.normal))), l.dir); else if (l.run) { land(l, found); start(found); }
        else land(l, found);
      }
      for (const figure of new Set(wounds.map(o => o.figure))) figure.stains?.update(dt);
      for (let i = wounds.length - 1; i >= 0; i--) {
        const one = wounds[i], now = one.spot.where(v), speed = now.distanceTo(one.was) / dt;
        if (one.spot.gone) { wounds.splice(i, 1); continue; }
        one.age += dt; one.was.copy(now);
        if (one.age < BLEEDS && (one.next -= dt) <= 0) {
          one.next = rnd(0.12, 0.5) * (1 + one.age / BLEEDS * 2.5) / max(0.4, one.power);
          if (!one.figure.limp || now.y > floor + 0.35) drop(now, ball(0.25), rnd(0.0018, 0.0036));
        }
        if (one.figure.limp && !one.pooled) {
          one.still = speed < 0.12 && now.y < floor + 0.6 ? one.still + dt : 0;
          if (one.still > 0.35) pool(one);
        }
      }
      for (let i = runs.length - 1; i >= 0; i--) {
        const r = runs[i];
        r.age += dt;
        if (r.age > 14 || spots.last - r.born >= spots.most) { runs.splice(i, 1); continue; }   // its mark belongs to another one now
        if (r.age > 0) spots.run(r.i, r.point, r.normal, r.wide, r.wide + r.to * (1 - exp(-r.age / r.pace)));
      }
      for (const p of puddles) {
        if (p.age > 40) continue;
        p.age += dt;
        p.wet = p.to * (1 - exp(-p.age / 7)); pools.wet(p.i, 0.05 + 1.4 * p.wet);
      }
      beads.count = drops.length;
      drops.forEach((d, i) => { const speed = d.v.length(), long = 1 + min(2.2, speed * 0.28); beads.setMatrixAt(i, m.compose(d.p, q.setFromUnitVectors(UP, v.copy(d.v).divideScalar(speed || 1)), size.set(d.r / sqrt(long), d.r * long, d.r / sqrt(long)))); });
      beads.instanceMatrix.needsUpdate = true;
      particles.draw();
    },
    clear() { empty(); beads.count = 0; kept = null; spots.clear(); pools.clear(); particles.clear(); particles.draw(); },
    dispose() { blood.clear(); particles.dispose(); spots.dispose(); pools.dispose(); beads.removeFromParent(); beads.geometry.dispose(); beads.material.dispose(); beads.dispose(); }
  };
  return blood;
}
