// The smallest multiplayer game on the engine: two beetles in two browsers shoot at each other. One player makes the room and sends the link, the other opens it.
// Everybody moves their own beetle, the host alone decides who was hit
import { createStage2d, createPool, createRoom, joinRoom, invitation, createTrail, place, pointOf, createElement as E, VERSION } from '../engine.js';

const GAME = { game: 'slopforge-duel', version: 1 };
const W = 300, H = 160, LIVES = 5, TINTS = ['#ffffff', '#ff9a8a'];
const text = (id, name, a, x, value) => ({ id, ...E('text', { name, a, x, y: 8, w: 200, h: 16, text: value, font: 'num', align: a === 'lt' ? 0 : a === 'rt' ? 1 : 0.5, edge: 'outline' }) });
export const screensDuel = () => [{ id: 'duel', name: '1v1 demo', under: '', pan: 0, music: '', v: VERSION, els: [text('duel-0', 'Mine', 'lt', 8, 'You {mine}'), text('duel-1', 'Ping', 'ct', 0, '{ping} ms'), text('duel-2', 'Theirs', 'rt', -8, 'Friend {theirs}')] }];

// Everything the two browsers say to each other: 'me' where I am (fast), 'shot' I fired, 'hit' and 'score' from the host
function createDuel(host, room) {
  const side = room.hosting ? 0 : 1, shots = createPool(), trail = createTrail({ angles: ['rot'] });
  const me = place({ r: 7, vx: 0, vy: 0, sprite: 'demo-beetle', tint: TINTS[side] }, 0, 0), foe = place({ r: 7, sprite: 'demo-beetle', tint: TINTS[1 - side], seen: false }, 0, 0);
  let load = 0, tick = 0, score = [0, 0], lives = [LIVES, LIVES];   // score and lives of the host and of the guest
  const start = () => { place(me, side ? 100 : -100, 0, side ? Math.PI : 0); me.vx = me.vy = 0; };
  const show = () => Object.assign(stage.data, { mine: score[side], theirs: score[1 - side], ping: Math.round(((room.hosting ? foe.player?.ping : room.players.get('host')?.ping) ?? 0) * 1000) });
  const fire = (from, rot, whose) => {
    shots.add({ ...from, r: 2, rot, vx: Math.cos(rot) * 340, vy: Math.sin(rot) * 340, life: 1.2, whose });
    stage.particles.play('sparks', from.x, from.y, { angle: rot, scale: 0.6 });
    stage.sfx.play('swing-light', { ...from, vol: 0.5, rate: 1.6 });
  };
  const hurt = who => {   // who = side of the one who was hit
    const e = who === side ? me : foe;
    stage.particles.play('debris', e.x, e.y); stage.sfx.play('hit-body', e); stage.camera.shake(who === side ? 0.4 : 0.1);
  };
  const stage = createStage2d(host, {
    live: ['duel'], background: '#1f3528', bloom: 0.5, actions: { fire: ['Mouse0', 'Space', 'Pad7'] }, data: { mine: 0, theirs: 0, ping: 0 },
    update(dt, s) {
      const { input } = s, { move, aim, pointer } = input;
      me.px = me.x; me.py = me.y; me.prot = me.rot;
      me.vx += (move.x * 130 - me.vx) * dt * 9; me.vy += (move.y * 130 - me.vy) * dt * 9;
      me.x = Math.max(-W, Math.min(W, me.x + me.vx * dt)); me.y = Math.max(-H, Math.min(H, me.y + me.vy * dt));
      me.rot = aim ? Math.atan2(aim.y, aim.x) : Math.atan2(pointer.y - me.y, pointer.x - me.x);
      if ((load -= dt) <= 0 && (aim || input.down('fire'))) {
        const m = pointOf(me.sprite, 'muzzle', me.x, me.y, me.rot);
        load = 0.2;
        fire(m, me.rot, side);
        room.send('shot', { x: m.x, y: m.y, rot: me.rot });
      }
      if (tick++ % 2 === 0) room.send('me', { t: room.time(), x: me.x, y: me.y, rot: me.rot }, { fast: true });
      const there = trail.at(room.time());
      foe.px = foe.x; foe.py = foe.y; foe.prot = foe.rot;
      if (there) { if (foe.seen) Object.assign(foe, there); else place(foe, there.x, there.y, there.rot); foe.seen = true; }
      for (const b of shots) {
        b.x += b.vx * dt; b.y += b.vy * dt;
        const target = b.whose === side ? foe : me, hit = Math.hypot(b.x - target.x, b.y - target.y) < target.r + b.r + 2 && (target === me || foe.seen);
        if ((b.life -= dt) < 0 || hit) shots.remove(b);
        if (hit && room.hosting) wound(1 - b.whose);
      }
      show();
    },
    draw(g, alpha, s) {
      g.layer('ground');
      for (const x of [-W, W]) g.line(x, -H, x, H, '#6fae7a', { width: 2 });
      for (const y of [-H, H]) g.line(-W, y, W, y, '#6fae7a', { width: 2 });
      g.layer('bodies');
      if (foe.seen) g.object(foe, alpha);
      g.object(me, alpha);
      g.layer('light');
      for (const b of shots) { const x = b.px + (b.x - b.px) * alpha, y = b.py + (b.y - b.py) * alpha; g.line(x - b.vx * 0.02, y - b.vy * 0.02, x, y, '#ffe9a0', { width: 2, add: 0.6 }); }
      s.particles.draw(g);
    }
  });
  // Only the host comes here
  function wound(who) {
    hurt(who);
    const over = --lives[who] <= 0;
    if (over) { score[1 - who]++; lives = [LIVES, LIVES]; }
    room.send('hit', { who });
    if (over) { room.send('score', score); start(); }
  }
  // What comes from another browser may be anything, so look before using it
  const numbers = (d, ...keys) => d && keys.every(k => Number.isFinite(d[k]));
  room.on('me', (d, from) => { if (numbers(d, 't', 'x', 'y', 'rot')) { foe.player = from; trail.add(d.t, { x: d.x, y: d.y, rot: d.rot }); } });
  room.on('shot', d => { if (numbers(d, 'x', 'y', 'rot')) fire({ x: d.x, y: d.y }, d.rot, 1 - side); });
  room.on('hit', d => hurt(d.who));
  room.on('score', s => { score = s; start(); });
  room.on('leave', () => { foe.seen = false; trail.clear(); });
  stage.track(shots);
  start();
  return Object.assign(stage, { me, foe, shots });
}

export function createDuelView(root) {
  let stage = null, room = null, busy = false;
  const panel = Object.assign(document.createElement('div'), { style: 'position:absolute;inset:0;z-index:2;display:grid;place-content:center;justify-items:center;gap:12px;padding:16px;text-align:center;background:#1f3528' });
  const play = Object.assign(document.createElement('div'), { style: 'position:absolute;inset:0' });
  root.append(play, panel);
  const button = (name, run) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'main', textContent: name }); b.addEventListener('click', () => run(b)); return b; };
  const say = (words, ...more) => { panel.hidden = false; panel.replaceChildren(Object.assign(document.createElement('p'), { textContent: words }), ...more); };

  function menu(words = 'Two players, two browsers. Move with WASD, shoot with the mouse.') {
    const code = invitation();
    say(words, ...code ? [button('Join the game', () => enter(joinRoom(code, GAME)))] : [], button('Make a room', () => enter(createRoom(GAME))));
  }
  function wait() {
    const link = Object.assign(document.createElement('input'), { readOnly: true, value: room.link, ariaLabel: 'Link to the room', style: 'width:min(440px,80vw);padding:8px' });
    say('Send this link to a friend. The game begins when they open it.', link, button('Copy the link', async b => { try { await navigator.clipboard.writeText(room.link); b.textContent = 'Copied'; } catch { link.select(); } }));
  }
  async function enter(coming) {
    if (busy) return;
    busy = true;
    say('Connecting…');
    try { room = await coming; } catch (e) { return menu(e.message); } finally { busy = false; }
    room.on('close', () => { stage?.dispose(); stage = room = null; menu('The other player has left.'); });
    room.on('leave', () => { stage.stop(); wait(); });
    room.on('join', begin);
    if (room.hosting) wait(); else begin();
  }
  function begin() { panel.hidden = true; stage ??= createDuel(play, room); stage.start('duel'); }
  return {
    show() { if (!room && !busy) menu(); else if (stage && panel.hidden) stage.start('duel'); },
    hide() { stage?.stop(); },
    get stage() { return stage; }, get room() { return room; }
  };
}
