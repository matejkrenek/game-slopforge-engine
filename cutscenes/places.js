// Cutscene places. New one = an entry in PLACES. The ground is sharp, the scenery (decor) is drawn in pixels like models
import { cameraAt, land as ground } from './timing.js';
import * as THREE from 'three';
import { createKit } from '../lib/kit.js';
import { bake } from '../lib/bake.js';
import { pixelate } from '../lib/pixel.js';
import { generate } from '../world/generator.js';
import { buildWorld } from '../world/builder.js';

const random = seed => () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
// Scatters things in a ring, the middle stays free for actors
function scatter(n, from, to, seed, put) {
  const r = random(seed);
  for (let i = 0; i < n; i++) { const a = (i + r() * 0.8) / n * Math.PI * 2, d = from + (to - from) * r(); put(Math.sin(a) * d, Math.cos(a) * d, r); }
}
const rock = new THREE.DodecahedronGeometry(1, 0), box = new THREE.BoxGeometry(1, 1, 1), spike = new THREE.ConeGeometry(1, 1, 6), log = new THREE.CylinderGeometry(0.8, 1, 1, 8);

export const PLACES = {
  studio: { name: 'Studio', sky: '#747474', ground: null, hemi: ['#dfe8ff', '#5a5266', 1.3], sun: ['#fff1dc', 2.5, [4, 8, 3]] },
  cave: {
    name: 'Cave', sky: '#14131f', fog: [9, 30], ground: ['#4a4456', '#3d384a', '#575064'], hemi: ['#8f96d8', '#2a2030', 1.1], sun: ['#ffc58a', 2.4, [3, 7, 4]],
    decor(k, g) {
      const stone = k.mat('#5b5468'), dark = k.mat('#3b3548'), gem = k.mat('#4fb8d8', 0.2);
      scatter(34, 9, 20, 7, (x, z, r) => { const h = 1.5 + r() * 5; k.add(g, spike, r() < 0.5 ? stone : dark, [x, h / 2 - 0.1, z], [0.5 + r() * 0.9, h, 0.5 + r() * 0.9], [0, r() * 6, 0]); });
      scatter(26, 6.5, 14, 11, (x, z, r) => { const s = 0.2 + r() * 0.6; k.add(g, rock, stone, [x, s * 0.4, z], [s, s * 0.8, s], [r() * 3, r() * 3, 0]); });
      scatter(9, 7, 11, 5, (x, z, r) => { for (let i = 0; i < 3; i++) k.add(g, spike, gem, [x + i * 0.22, 0.35, z + r() * 0.3], [0.13, 0.6 + r() * 0.7, 0.13], [r() - 0.5, 0, r() - 0.5]); });
    }
  },
  arena: {
    name: 'Arena', sky: '#b9a78e', fog: [16, 46], ground: ['#b89a6c', '#ab8d60', '#c4a87a'], hemi: ['#fff0d8', '#6d5a48', 1.5], sun: ['#ffe2b0', 2.7, [5, 8, 3]],
    decor(k, g) {
      const wall = k.mat('#a08d74'), dark = k.mat('#75634f'), flag = k.mat('#a3262f');
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2, x = Math.sin(a) * 15, z = Math.cos(a) * 15;
        k.add(g, box, i % 2 ? wall : dark, [x, 1.5, z], [4.1, 3, 1], [0, a, 0]);
        if (i % 3) continue;
        k.add(g, log, wall, [x * 0.95, 2.9, z * 0.95], [0.6, 5.8, 0.6]);
        k.add(g, box, flag, [x * 0.9, 3.4, z * 0.9], [1.1, 2.2, 0.08], [0, a, 0]);
      }
    }
  },
  forest: {
    name: 'Forest', sky: '#a9c8c4', fog: [12, 38], ground: ['#5f8a4a', '#557e42', '#6b9654'], hemi: ['#e6f6ff', '#4b5a3c', 1.5], sun: ['#fff3d0', 2.6, [5, 8, 4]],
    decor(k, g) {
      const bark = k.mat('#6b4c34'), leaf = k.mat('#3f7341'), light = k.mat('#558c49'), stone = k.mat('#8a8c86');
      scatter(46, 9, 26, 3, (x, z, r) => {
        const s = 0.8 + r() * 0.7;
        k.add(g, log, bark, [x, s, z], [0.28 * s, 2 * s, 0.28 * s]);
        for (let i = 0; i < 3; i++) k.add(g, spike, i % 2 ? light : leaf, [x, (2 + i * 1.1) * s, z], [(1.7 - i * 0.42) * s, 1.9 * s, (1.7 - i * 0.42) * s], [0, r() * 3, 0]);
      });
      scatter(16, 6, 12, 9, (x, z, r) => { const s = 0.2 + r() * 0.45; k.add(g, rock, stone, [x, s * 0.4, z], [s, s * 0.7, s], [r() * 3, r() * 3, 0]); });
    }
  },
  night: {
    name: 'Night', sky: '#141c33', fog: [12, 40], ground: ['#33485a', '#2d4051', '#3a5164'], hemi: ['#8fb0ff', '#1d2233', 1.2], sun: ['#b4ccff', 2.1, [-5, 8, 3]],
    decor(k, g) { PLACES.forest.decor({ ...k, mat: c => k.mat(new THREE.Color(c).lerp(new THREE.Color('#26406b'), 0.45)) }, g); }
  },
  hell: {
    name: 'Hell', sky: '#3a1012', fog: [10, 32], ground: ['#4a2624', '#3c1d1d', '#6e2f22'], hemi: ['#ff9a70', '#3a0f10', 1.4], sun: ['#ff9d5c', 2.6, [3, 7, 4]],
    decor(k, g) {
      const stone = k.mat('#4c2f30'), lava = k.mat('#ff6a2a');
      scatter(34, 8, 20, 13, (x, z, r) => { const h = 1 + r() * 5; k.add(g, spike, stone, [x, h / 2 - 0.1, z], [0.4 + r(), h, 0.4 + r()], [r() * 0.4 - 0.2, r() * 6, r() * 0.4 - 0.2]); });
      scatter(12, 7, 15, 17, (x, z, r) => k.add(g, rock, lava, [x, -0.02, z], [0.6 + r() * 1.3, 0.08, 0.5 + r()], [0, r() * 6, 0]));
    }
  }
};

function groundTexture(colors) {
  const c = document.createElement('canvas'), n = 64, r = random(42);
  c.width = c.height = n;
  const g = c.getContext('2d');
  g.fillStyle = colors[0];
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 520; i++) { g.fillStyle = colors[1 + (r() > 0.5)]; g.fillRect(Math.floor(r() * n), Math.floor(r() * n), 1 + Math.floor(r() * 3), 1 + Math.floor(r() * 2)); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.repeat.set(20, 20);
  return t;
}
// A world from the World view: the stage is at the start point, the ground has its real heights
// The world can be turned around the start (turn), the stage keeps the cutscene axes
export function buildLand(world, models, cut) {
  const data = generate(world.rules, world.seed), land = buildWorld(data, models, { hero: null }), { x, z } = data.start, base = land.heightAt(x, z);
  const spot = (a, b, turn) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)];
  const turn = cut?.intro ? bestTurn(cut, land, base, spot) : 0, at = (a, b) => land.heightAt(...spot(a, b, turn)) - base;
  land.root.rotation.y = turn;
  land.root.position.set(-x * Math.cos(turn) - z * Math.sin(turn), -base, x * Math.sin(turn) - z * Math.cos(turn));
  if (cut?.intro) tidy(cut, data, land, at, (a, b) => spot(a, b, turn));
  return { world: land, sky: land.background, fog: null, sharp: [], decor: land.root, at, dispose: () => land.dispose() };
}
// A map intro has to work on every seed: the world is turned so that actors walk on flat dry ground
const steps = cut => cut.actors.flatMap(a => a.path.flatMap((k, i) => { const n = a.path[i + 1] ?? k; return [0, 0.33, 0.67].map(u => [k.x + (n.x - k.x) * u, k.z + (n.z - k.z) * u]); }));
function bestTurn(cut, land, base, spot) {
  const points = steps(cut);
  let best = 0, least = Infinity;
  for (let i = 0; i < 16; i++) {
    const turn = i * Math.PI / 8;
    let cost = 0;
    for (const [a, b] of points) { const p = spot(a, b, turn); cost += Math.abs(land.heightAt(...p) - base) * 1.5 + (land.walkable(...p) ? 0 : 1); }
    if (cost < least - 1e-6) { least = cost; best = turn; }
  }
  return best;
}
// and things standing in the way of actors or in the camera's view are removed
function tidy(cut, data, land, at, spot) {
  const clear = steps(cut).map(p => [...spot(...p), 1.5]), before = ground.at, end = Math.max(...cut.camera.map(s => s.t + s.len));
  ground.at = at;
  for (let t = 0; t < end; t += 0.25) {
    const { cam, target } = cameraAt(cut, t);
    for (let u = 0; u < 0.95; u += 0.1) {
      const [a, y, b] = cam.map((v, i) => v + (target[i] - v) * u);
      if (y - at(a, b) < 4.5) clear.push([...spot(a, b), u ? 0.9 : 1.8]);
    }
  }
  ground.at = before;
  for (const o of data.objects) if (o.kind !== 'grass' && o.kind !== 'flowers' && clear.some(([a, b, r]) => (o.x - a) ** 2 + (o.z - b) ** 2 < r * r)) land.hide(o);
}
// { sky, fog, hemi, sun, sharp: [sharp objects], decor: Group, dispose }
export function buildPlace(id) {
  const p = PLACES[id] ?? PLACES.studio, sharp = [], decor = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), p.ground ? new THREE.MeshLambertMaterial({ map: groundTexture(p.ground) }) : new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  sharp.push(floor);
  if (!p.ground) { const grid = new THREE.GridHelper(40, 40, '#2b2b2b', '#6a6a6a'); grid.material.depthWrite = false; sharp.push(grid); }
  if (p.decor) { p.decor(createKit(), decor); bake(decor); pixelate(decor); }
  return {
    sky: new THREE.Color(p.sky), fog: p.fog ? new THREE.Fog(p.sky, ...p.fog) : null, hemi: p.hemi, sun: p.sun, sharp, decor,
    dispose() { for (const o of [...sharp, ...decor.children]) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } }
  };
}
