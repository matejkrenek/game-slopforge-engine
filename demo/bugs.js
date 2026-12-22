// The smallest 2D game on the engine: a beetle shoots crawling bugs. Moves with WASD, a finger or a gamepad, aims with the mouse
import { createStage2d, createPool, createGrid, createBackdrop2d, collide, place, pointOf, createElement as E, VERSION } from '../engine.js';

const C = { k: '#120b10', a: '#2f7d6b', b: '#52b98a', c: '#a6e6a0', d: '#7a2f3f', e: '#c4504a', f: '#f0a05a', w: '#fff6d8', y: '#ffd24a' };
export const bugs = [
  { id: 'demo-beetle', name: 'Beetle', turns: 32, outline: true, colors: C, points: { muzzle: [11, 0] }, rows: [
    '..a..a..a.....', '...a..a..a....', '...aaaaaaa....', '..abbbbbabaa..', '.abcccbbabbwa.', '.abbbbbbabbba.', '.aaaaaaaaabbbb', '.abbbbbbabbba.', '.abbbbbbabbwa.', '..abbbbbabaa..', '...aaaaaaa....', '...a..a..a....', '..a..a..a.....'] },
  { id: 'demo-bug', name: 'Bug', turns: 24, outline: true, fps: 8, colors: C, frames: [
    ['..d..d..d..', '...d.d.d...', '..ddddddd..', '.deeeeedfd.', '.defffedeyd', '.deeeeedfd.', '..ddddddd..', '...d.d.d...', '..d..d..d..'],
    ['.d..d..d...', '..d..d.d...', '..ddddddd..', '.deeeeedfd.', '.defffedeyd', '.deeeeedfd.', '..ddddddd..', '..d..d.d...', '.d..d..d...']] },
  { id: 'demo-grass', name: 'Grass', colors: { a: '#2c4a34', b: '#3b6340' }, rows: ['b...b..', '.b.b..b', '.a.b.b.', '..aaa..'] }
];
export const screens2d = () => [{
  id: 'bugs', name: '2D demo', under: '', pan: 0, music: '', v: VERSION,
  els: [E('bar', { name: 'Health', a: 'lt', x: 8, y: 8, w: 116, h: 15, value: 'hp', label: '{hp}' }), E('text', { name: 'Score', a: 'rt', x: -8, y: 8, w: 160, h: 16, text: '{score}', font: 'num', align: 1, edge: 'outline' })].map((e, i) => ({ id: 'bugs-' + i, ...e }))
}];

function createGame(host) {
  const enemies = createPool(), shots = createPool(), grid = createGrid(48), me = place({ r: 7, vx: 0, vy: 0, sprite: 'demo-beetle' }, 0, 0);
  const ground = createBackdrop2d([{ parallax: 1, count: 14, sprites: ['demo-grass'], size: [1, 1] }], 'demo');
  let wait = 0, load = 0;
  const reset = s => { enemies.clear(); shots.clear(); place(me, 0, 0, 0); me.vx = me.vy = 0; Object.assign(s.data, { hp: 100, max_hp: 100, score: 0, time: 0 }); };
  const stage = createStage2d(host, {
    live: ['bugs'], background: '#1f3528', bloom: 0.5, actions: { fire: ['Mouse0', 'Space', 'Pad7'] },
    update(dt, s) {
      const { input, particles, sfx, data } = s, { move, aim, pointer } = input;
      me.px = me.x; me.py = me.y; me.prot = me.rot;
      me.vx += (move.x * 130 - me.vx) * dt * 9; me.vy += (move.y * 130 - me.vy) * dt * 9;
      me.x += me.vx * dt; me.y += me.vy * dt;
      me.rot = aim ? Math.atan2(aim.y, aim.x) : Math.atan2(pointer.y - me.y, pointer.x - me.x);
      if ((load -= dt) <= 0 && (aim || input.down('fire'))) {
        const m = pointOf(me.sprite, 'muzzle', me.x, me.y, me.rot);
        load = 0.11;
        shots.add({ ...m, r: 2, rot: me.rot, vx: Math.cos(me.rot) * 420, vy: Math.sin(me.rot) * 420, life: 0.8 });
        particles.play('sparks', m.x, m.y, { angle: me.rot, scale: 0.6 });
        sfx.play('swing-light', { ...m, vol: 0.5, rate: 1.6 });
      }
      if ((wait -= dt) <= 0 && enemies.size < 300) { const a = Math.random() * 6.3; wait = 0.12; enemies.add({ x: me.x + Math.cos(a) * 380, y: me.y + Math.sin(a) * 380, r: 6, hp: 3, vx: 0, vy: 0, t: Math.random(), flash: 0, sprite: 'demo-bug' }); }
      for (const e of enemies) {
        const a = Math.atan2(me.y - e.y, me.x - e.x);
        e.vx += (Math.cos(a) * 45 - e.vx) * dt * 4; e.vy += (Math.sin(a) * 45 - e.vy) * dt * 4;
        e.x += e.vx * dt; e.y += e.vy * dt; e.rot = a; e.t += dt; e.flash = Math.max(0, e.flash - dt * 8);
      }
      grid.clear();
      for (const e of enemies) grid.add(e);
      grid.pairs(enemies, (a, b) => { if (a.id < b.id) collide(a, b, 0.2); });
      for (const b of shots) {
        const hit = grid.ray(b.x, b.y, b.x + b.vx * dt, b.y + b.vy * dt, b.r);
        b.x += b.vx * dt; b.y += b.vy * dt;
        if ((b.life -= dt) < 0) shots.remove(b);
        if (!hit) continue;
        const e = hit.o;
        shots.remove(b);
        e.flash = 1; e.vx += b.vx * 0.3; e.vy += b.vy * 0.3;
        particles.say(1, e.x, e.y - 8, { font: 'digits' });
        if (--e.hp > 0) continue;
        enemies.remove(e);
        data.score += 10;
        particles.play('explosion', e.x, e.y, { scale: 0.6 });
        sfx.play('hit-body', e);
        s.camera.shake(0.12);
      }
      grid.near(me.x, me.y, me.r, e => { data.hp -= 6; enemies.remove(e); particles.play('debris', e.x, e.y); s.camera.shake(0.5); });
      data.time += dt;
      if (data.hp <= 0) reset(s);
    },
    draw(g, alpha, s) {
      ground.draw(g, s.time);
      g.layer('bodies');
      for (const e of enemies) g.object(e, alpha);
      g.object(me, alpha);
      g.layer('light');
      for (const b of shots) { const x = b.px + (b.x - b.px) * alpha, y = b.py + (b.y - b.py) * alpha; g.line(x - b.vx * 0.02, y - b.vy * 0.02, x, y, '#ffe9a0', { width: 2, add: 0.6 }); }
      s.particles.draw(g);
      g.layer('text');
      s.particles.drawText(g);
    }
  });
  stage.track(enemies, shots);
  stage.camera.follow(me, { smooth: 6 });
  reset(stage);
  return Object.assign(stage, { enemies, shots });
}
export function createBugsView(root) {
  let stage = null;
  return { show() { stage ??= createGame(root); stage.start('bugs'); }, hide() { stage?.stop(); } };
}
