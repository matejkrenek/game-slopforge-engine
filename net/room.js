// A room for a few players, straight between their browsers (WebRTC). Whoever makes the room is the host, the others come by its link.
// No server of our own: the free cloud of PeerJS only introduces the browsers to each other, what the game sends does not go through it.
// Everybody is connected to the host alone, so the host decides what is true. Used in demo/duel.js, described in README.md, Multiplayer
import { createClock } from './clock.js';

const SILENCE = 15, TRIES = 20;   // seconds without a word after which a player is gone, and that a connection may take to open
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';   // without those that look alike
const now = () => performance.now() / 1000;
// fn() after so many seconds in which the page could listen. While a game loads, its page may stand for many seconds and an answer that has come waits too. Returns what calls it off
function patience(seconds, fn) {
  let left = seconds * 4;
  const id = setInterval(() => { if (--left <= 0) { clearInterval(id); fn(); } }, 250);
  return () => clearInterval(id);
}
const word = (n = 10) => Array.from(crypto.getRandomValues(new Uint32Array(n)), v => LETTERS[v % LETTERS.length]).join('');
// Servers that tell a browser its address in the internet. More of them, so that one may be out of order. The TURN servers of PeerJS, which used to pass data on, no longer exist
const REACH = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
// A relay only adds a way for networks that let no other through, browsers take the straight one whenever there is any
const reach = ({ server, relay }) => {
  const config = { ...REACH, ...server?.config };
  return relay ? { ...config, iceServers: [...config.iceServers ?? [], ...[relay].flat()] } : config;
};
const PLACES = 6, STAY = 10, SHORT = 8, AVOID = 30, PASS = 3;   // of findRoom: places where players meet, s a host waits at any but the first before looking at the others again, s for one connection, s a place that did not answer is left out, s after which a full room gives its place to others
const RESTS = [1, 3, 6, 10], LOWER = 10, FIRST = 30;   // s between two looks for rooms that already go on, s after which such a room tries a place nearer to the first one, s for which a search asks a server that has not answered yet
const FULL = 4096;            // bytes that may wait in the fast channel. More would only make everything after them late
const HELD = 5000;            // messages that may wait for flow()
const AGAIN = [0, 8, 24];     // ms after which an urgent message goes once more by the fast channel. Not all at once, they would be lost together
const EVENTS = new Set(['join', 'leave', 'close']);   // of the room itself, no message can pretend to be one
const nameOf = v => typeof v === 'string' ? v.trim().slice(0, 24) : '';
const idOf = (game, code) => `slop-${String(game).replace(/[^a-z0-9]+/gi, '')}-${code}`;

// What went wrong, for a game to say in its own words by `code`
const ERRORS = {
  page: 'This page may not connect to other browsers. Published artifacts can not, the game has to run at an address of its own',
  server: 'The server that introduces players does not answer',
  missing: 'There is no such room, or its host has left',
  blocked: 'The browsers can not reach each other, one of the networks does not allow it',
  full: 'The room is full',
  private: 'Nobody else may come into the room',
  busy: 'The other player is just agreeing with somebody else',
  version: 'The other player has another version of the game',
  closed: 'The room is closed',
  lost: 'The connection is lost'
};
export class RoomError extends Error {
  constructor(code, cause) { super(ERRORS[code], { cause }); this.name = 'RoomError'; this.code = code; }
}

// Address that brings another player to the room: this page with ?join=<code>, on the same view
export function inviteLink(code, page = location.href) {
  const url = new URL(page);
  url.searchParams.delete('dev');   // the developer mode is not for the friend
  url.searchParams.set('join', code);
  return url.href;
}
// Code of the room from a link, or from what a player typed. Without an argument from the address of this page. '' = none
export function invitation(text = location.href) {
  let code = String(text).trim();
  try { code = new URL(code).searchParams.get('join') ?? ''; } catch {}
  code = code.toLowerCase().replace(/[\s-]/g, '');
  return /^[a-z0-9]{4,32}$/.test(code) ? code : '';
}

// Opens the way to the server. Resolves when it knows us by `id`
async function meet(id, options) {
  if (!globalThis.RTCPeerConnection) throw new RoomError('page');
  await import('./peerjs.js');
  return new Promise((done, fail) => {
    const peer = new globalThis.peerjs.Peer(id, { debug: 0, ...options.server, config: reach(options) });
    let refused = false;
    const see = e => { if (/^(connect-src|webrtc)/.test(e.effectiveDirective)) { refused = true; end('page'); } };
    const calm = patience(TRIES, () => end('server'));
    const tidy = () => { calm(); document.removeEventListener('securitypolicyviolation', see); peer.off('error', bad); };
    const end = (code, cause) => { tidy(); peer.on('error', () => {}); peer.destroy(); fail(new RoomError(code, cause)); };
    // The report that the page is not allowed to connect comes a moment after the error itself
    const bad = e => setTimeout(() => { if (!refused) end('server', e); }, 50);
    document.addEventListener('securitypolicyviolation', see);
    peer.on('error', bad);
    peer.once('open', () => { tidy(); done(peer); });
  });
}

// One connection: a reliable channel for what must arrive and a fast one for what is old in a moment
function createWire(conn, hear, gone) {
  const newest = Object.create(null), known = new Set();   // number of the last fast message of each name, numbers of urgent ones that have come
  let fast = null, count = 0, open = true;
  const quickly = (...message) => { if (open && fast?.readyState === 'open' && fast.bufferedAmount < FULL) fast.send(JSON.stringify(message)); };
  const wire = {
    silent: 0,   // s without a word, only those in which this page could listen
    // how: '' = arrives and in order, 'fast' = may get lost, 'urgent' = arrives as soon as it can, by both ways, but not in order
    send(type, data, how = '') {
      if (!open) return;
      if (how === 'fast' && fast?.readyState === 'open') return quickly(type, data, ++count);
      if (!conn.open) return;
      if (how !== 'urgent') return conn.send([type, data]);
      const number = ++count;
      conn.send([type, data, number]);
      for (const ms of AGAIN) if (ms) setTimeout(quickly, ms, type, data, number, true); else quickly(type, data, number, true);
    },
    // Lets the last words leave first
    close(wait = 0) { if (!open) return; open = false; if (wait) setTimeout(() => conn.close(), wait); else conn.close(); }
  };
  const take = (type, data) => { if (!open || typeof type !== 'string') return; wire.silent = 0; hear(type, data); };
  // An urgent message comes more than once, only the first one counts
  function first(number) {
    if (!Number.isInteger(number) || known.has(number)) return false;
    known.add(number);
    if (known.size > 500) known.delete(known.values().next().value);
    return true;
  }
  const lose = () => { if (open) { open = false; conn.close(); gone(); } };
  // Both sides make the same channel, so nothing has to be agreed on
  fast = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
  fast.onmessage = e => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (!Array.isArray(m)) return;
    if (m[3] === true) { if (first(m[2])) take(m[0], m[1]); return; }
    if (!(m[2] > (newest[m[0]] ?? 0))) return;   // something newer of this kind has already come
    newest[m[0]] = m[2];
    take(m[0], m[1]);
  };
  conn.on('data', m => { if (Array.isArray(m) && (m.length < 3 || first(m[2]))) take(m[0], m[1]); });
  conn.on('close', lose);
  conn.on('error', lose);
  return wire;
}

// options, the same for both functions:
//   game, version   only players with the same of both meet
//   name            of this player, at most 24 characters
//   relay           a TURN server that passes data on where the networks allow no straight way: { urls: ['turn:host:3478'], username, credential }, or a list. Anybody can read it in the page
//   server          another PeerServer or other STUN servers, as options of PeerJS: { host, port, path, secure, config: { iceServers } }
// createRoom also: max   players together with the host (2), data   anything about the game that who comes should know, such as the map, letters   how long the code is (10). 6 are enough for one that players tell each other
export async function createRoom(options) {
  for (let tries = 4; ; tries--) {
    const code = word(options.letters);
    try { return createSession(options, await meet(idOf(options.game, code), options), code, null); } catch (e) { if (!tries || e.cause?.type !== 'unavailable-id') throw e; }   // somebody has this code
  }
}
// code = also a whole link
export async function joinRoom(code, options) {
  const wanted = invitation(code);
  if (!wanted) throw new RoomError('missing');
  return enter(wanted, options);
}
// choice = of a search that looks at more places at once, see createChoice. shared = { peer, signal } a way to the server that more questions go by, it is left open when nothing comes of this one
async function enter(wanted, options, tries = TRIES, choice = null, shared = null) {
  const peer = shared?.peer ?? await meet(undefined, options), id = idOf(options.game, wanted);
  let bad = null, ended = null;
  try {
    // The same tab that comes again, such as after a reload, takes its old place
    const slot = 'room-' + wanted;
    let key = word(16);
    try { key = sessionStorage.getItem(slot) ?? key; sessionStorage.setItem(slot, key); } catch {}
    return await new Promise((done, fail) => {
      const conn = peer.connect(id, { reliable: true, metadata: { version: String(options.version ?? ''), name: nameOf(options.name), key } });
      let free = null, stopped = false;   // ends the question to the host
      if (!conn) throw new RoomError('server');   // the way to it is closed
      let session = null;
      const stop = (c, cause) => { stopped = true; calm(); free?.(); if (shared && !session) conn.close(); fail(new RoomError(c, cause)); }, calm = patience(tries, () => stop('blocked'));
      ended = () => stop('closed');
      shared?.signal.addEventListener('abort', ended);
      peer.on('error', bad = e => shared && e.type === 'peer-unavailable' && !String(e.message).endsWith(id) || stop(e.type === 'peer-unavailable' ? 'missing' : e.type === 'webrtc' ? 'blocked' : 'server', e));
      conn.on('error', e => stop('blocked', e));
      conn.on('close', () => stop('blocked'));
      conn.once('open', () => {
        const wire = createWire(conn, (type, data) => {
          if (session) return session.hear(type, data);
          if (type === '/no') { stop(ERRORS[data] ? data : 'closed'); wire.close(); }
          if (type === '/welcome') { calm(); choice?.take(peer); free?.(); session = createSession(options, peer, wanted, { wire, ...data }); done(session.room); }
        }, () => session ? session.end('lost') : stop('blocked'));
        choice?.turn().then(end => { if (stopped) { end(); return; } free = end; wire.send('/ask', choice.id); }, e => stop(e.code));
      });
    });
  } catch (e) { if (shared) peer.off('error', bad); else peer.destroy(); throw e; } finally { shared?.signal.removeEventListener('abort', ended); }
}

// Somebody who looks for a player of the same game and version at the same moment, without any code. The options of createRoom, and signal of an AbortController that ends it.
// Resolves with a room in which there already are two, so listen to `join` only for more of them. Who made it is chance: see room.hosting. It looks until it finds, only when the server does not answer at all for half a minute it throws
// There are a few places with names everybody knows. Whoever finds one free waits there as the host, whoever finds it taken goes in. Once a room is full it leaves its place to the next two
// Rooms that already go on and have a free place are found too, see room.offer: they have places of their own, and all who look knock there now and then
export const findRoom = async options => (await findAny([options], options)).room;
// The same for more games at once, each with its own options: { room, at } = the first one that was found and which of the list it is. The others are given up
export async function findAny(list, { signal } = {}) {
  const choice = createChoice(), over = new AbortController(), stop = () => over.abort();
  if (signal?.aborted) throw new RoomError('closed');
  signal?.addEventListener('abort', stop);
  try { return await Promise.race([Promise.any(list.map(async (options, at) => ({ room: await look({ ...options, signal: over.signal }, choice), at }))), visit(list, choice, over.signal)]); } catch (e) { throw e.errors?.[0] ?? e; } finally { signal?.removeEventListener('abort', stop); stop(); }
}
// Two players may meet at more places at once and both have to take the same one. So a guest asks the host first and only at one place at a time, and a host who is asked while it asks elsewhere lets wait only those with a higher number than its own: nobody can then wait in a circle
export function createChoice(id = word(16)) {
  let taken = null, asks = null;   // what was taken: the way to the server of that place; a promise while this player asks somewhere
  return {
    id,
    take(key) { taken = key; },
    // Resolves with what ends the question
    async turn() {
      while (asks) await asks;
      if (taken) throw new RoomError('closed');
      let free;
      asks = new Promise(done => { free = done; });
      return () => { if (!free) return; asks = null; free(); free = null; };
    },
    // For a host at `key`: whether the guest with the number `from` may come in
    async grant(key, from) {
      for (;;) {
        if (taken) return taken === key;
        if (!asks) { taken = key; return true; }
        if (!(from > id)) return false;
        await asks;
      }
    }
  };
}
const placed = (kind, options, place) => `${kind}-${String(options.version ?? '').replace(/[^a-z0-9]+/gi, '')}-${place}`, rest = seconds => new Promise(done => setTimeout(done, seconds * 1000));
// Rooms that go on. They keep to the first places, so where nobody is there is nobody behind it either. Resolves with the first one that lets this player in and never fails, whether there is a server look() says
function visit(list, choice, signal) {
  let way = null, won = false;   // one way to the server for all questions
  const door = options => way = Promise.resolve(way).then(peer => peer && !peer.destroyed && !peer.disconnected ? peer : meet(undefined, options)).catch(() => null);
  signal.addEventListener('abort', () => { way?.then(peer => { if (!won) peer?.destroy(); }); });
  return new Promise(done => list.forEach(async (options, at) => {
    const avoid = [], failed = [];
    for (let turn = 0; !signal.aborted; turn++) {
      for (let place = 0; place < PLACES && !signal.aborted; place++) {
        if (avoid[place] > now()) continue;
        const peer = await door(options);
        if (!peer || signal.aborted) break;
        try {
          const room = await enter(placed('open', options, place), options, SHORT, choice, { peer, signal });
          won = true;
          if (signal.aborted) room.leave(); else done({ room, at });
          return;
        } catch (e) { if (e.code === 'missing') break; if (!['full', 'busy', 'private'].includes(e.code)) { avoid[place] = now() + (failed[place] ? AVOID : 4); failed[place] = true; } }   // the first time the place may only have been left at that moment
      }
      await rest(RESTS[Math.min(turn, RESTS.length - 1)]);
    }
  }));
}
async function look({ signal, ...options }, choice) {
  const avoid = [], name = place => placed('find', options, place);
  const wanted = () => { if (signal.aborted) throw new RoomError('closed'); };
  const until = now() + FIRST;
  let known = false, wait = 1;   // the server has answered, s before it is asked again after it did not
  for (let place = 0; ; place++) {
    if (place === PLACES) { place = 0; await rest(1 + Math.random()); }
    wanted();
    if (avoid[place] > now()) continue;
    let peer;
    try { peer = await meet(idOf(options.game, name(place)), options); } catch (e) {
      wanted();
      if (e.cause?.type !== 'unavailable-id') {
        // The free server fails for a moment now and then. A page that may not connect or a computer without a network does not get better by itself
        if (!known && (e.code !== 'server' || now() > until || navigator.onLine === false)) throw e;
        await rest(wait * (0.7 + 0.6 * Math.random())); wait = Math.min(wait * 2, known ? 30 : 6); place = -1;
        continue;
      }
    }
    known = true; wait = 1;
    if (!peer) {
      let room;
      try { room = await enter(name(place), options, SHORT, choice); } catch (e) {
        if (e.code === 'busy') { await rest(0.5 + Math.random()); place = -1; } else if (e.code !== 'full') avoid[place] = now() + AVOID;
        continue;
      }
      if (signal.aborted) room.leave();
      wanted();
      return room;
    }
    if (signal.aborted) peer.destroy();
    wanted();
    const room = createSession({ ...options, passing: true, choice }, peer, name(place), null);
    if (await company(room, peer, place ? STAY + 5 * Math.random() : Infinity, signal)) return room;
    room.leave();
    wanted();
    await rest(1);   // until the server knows that the place is free
    place = -1;
  }
}
// Whether somebody comes in time
function company(room, peer, seconds, signal) {
  return new Promise(done => {
    const end = came => { calm(); off(); peer.off('disconnected', lost); signal?.removeEventListener('abort', lost); done(came); };
    const lost = () => end(false), calm = patience(seconds, lost), off = room.on('join', () => end(true));
    peer.on('disconnected', lost); signal?.addEventListener('abort', lost);   // without the server nobody can come
  });
}

// `welcome` = what the host said to a guest: { wire, you, players, data }. null = we are the host
function createSession(options, peer, code, welcome) {
  const hosting = !welcome, doubts = new Set(), wires = new Map(), players = new Map(), ears = new Map(), clock = createClock(), max = options.max ?? 2;
  let closed = false, next = 1, wait = 1, held = null;   // held = messages that wait for flow()
  // For the host: { game, max } as others look for the room, null = they do not find it; the place where they do; it is just being looked for; when it may be tried again; more ways into the room; nobody may come
  let offered = null, post = null, posting = false, later = 0, locked = false;
  const ways = new Set();
  const player = (id, name, more) => ({ id, name, ping: 0, ...more });
  if (hosting) players.set('host', player('host', nameOf(options.name)));
  else { for (const p of welcome.players) players.set(p.id, player(p.id, p.name)); wires.set('host', welcome.wire); }

  // An error in the game must not break the connection
  const tell = (event, ...values) => { for (const fn of [...ears.get(event) ?? []]) try { fn(...values); } catch (e) { console.error(e); } };
  const room = {
    code, hosting, players,                         // players: Map of id -> { id, name, ping in seconds }, with this player and in the order they came
    get link() { return inviteLink(code); },
    get me() { return players.get(hosting ? 'host' : welcome.you); },
    data: hosting ? options.data ?? null : welcome.data,
    get closed() { return closed; },
    time: () => hosting ? now() : clock.time(),     // seconds, the same moment for everybody

    // A guest speaks to the host only, the host to all or to the player `to`. fast: may get lost, for what is sent many times a second. urgent: always arrives and does not wait for what was lost before it, so it may overtake other messages
    send(type, data = null, { to, fast = false, urgent = false } = {}) {
      if (type[0] === '/' || EVENTS.has(type)) throw new Error(`A message can not be called ${type}`);
      for (const [id, wire] of wires) if (to === undefined || to === id) wire.send(type, data, urgent ? 'urgent' : fast ? 'fast' : '');
    },
    // join(player), leave(player), close(code of the reason), anything else is a message: (data, player)
    on(event, fn) {
      if (!ears.has(event)) ears.set(event, new Set());
      ears.get(event).add(fn);
      return () => ears.get(event).delete(fn);
    },
    // Between hold() and flow() messages wait and then come in their order, for a game that still makes the place where the room is played. Who comes and leaves is known at once
    // For the host: whoever looks for a game by findRoom finds this room as long as fewer than `max` are in it, also in the middle of a game. null = no more. One that came from findRoom is offered from the beginning
    offer(as) { offered = as && { game: options.game, max, ...as }; tend(); },
    // Nobody else may come, not even with the code
    get locked() { return locked; }, set locked(yes) { locked = yes; tend(); },
    // For the host: a code that brings friends, game = as they join it. A room of findRoom has none until it is asked for
    async invite({ game = options.game, letters } = {}) {
      if (!options.passing) return code;
      for (let tries = 4; ; tries--) {
        const own = word(letters);
        try { const way = await meet(idOf(game, own), options); if (closed) { way.destroy(); throw new RoomError('closed'); } open(way); return own; } catch (e) { if (!tries || e.cause?.type !== 'unavailable-id') throw e; }
      }
    },
    hold() { held ??= []; },
    flow() { const all = held ?? []; held = null; for (const [type, data, p] of all) if (!closed) tell(type, data, p); },
    leave: () => end('')
  };
  const told = (type, data, p) => { if (!held) tell(type, data, p); else if (held.length < HELD) held.push([type, data, p]); };
  const list = () => [...players.values()].map(({ id, name }) => ({ id, name }));

  // For the host `from` is the guest who speaks
  function hear(type, data, from = 'host') {
    if (closed) return;
    if (type[0] !== '/') { const p = players.get(from); if (p && !EVENTS.has(type)) told(type, data, p); return; }
    if (hosting) {
      if (type === '/ping' && Array.isArray(data)) { players.get(from).ping = Number.isFinite(data[1]) ? data[1] : 0; wires.get(from).send('/pong', [data[0], now()], 'fast'); }
      if (type === '/bye') drop(from);
      return;
    }
    if (type === '/pong') { clock.answer(data[0], data[1]); players.get('host').ping = clock.ping; }
    if (type === '/join') { players.set(data.id, player(data.id, data.name)); tell('join', players.get(data.id)); }
    if (type === '/leave') { const p = players.get(data); players.delete(data); if (p) tell('leave', p); }
    if (type === '/bye') end('closed');
  }

  function drop(id) {
    const p = players.get(id), wire = wires.get(id);
    if (!p) return;
    players.delete(id); wires.delete(id);
    wire.close();
    for (const w of wires.values()) w.send('/leave', id);
    tell('leave', p);
    tend();
  }
  // Another way into the room. Without the server the players who came by it stay, only nobody else comes
  function open(way, asks = false) {
    ways.add(way);
    way.removeAllListeners('error'); way.on('error', () => {});
    way.on('connection', conn => welcomeGuest(conn, asks));
    let wait = 1;
    way.on('open', () => { wait = 1; });
    if (!asks) way.on('disconnected', () => { setTimeout(() => { if (!closed && !way.destroyed && way.disconnected) way.reconnect(); }, wait * 1000); wait = Math.min(wait * 2, 30); });
  }
  // Keeps the room where others look for it, as long as it is offered and has a free place
  async function tend() {
    if (!hosting || closed || posting) return;
    if (options.passing && !peer.disconnected && !peer.destroyed) { if (next === 1 || offered && !locked) return; peer.disconnect(); }   // the place of findRoom is enough while it has it
    const game = offered && !locked && players.size < offered.max ? offered.game : null, leave = () => { if (!post) return; post.way.disconnect(); post = null; };
    if (post && (post.game !== game || post.way.disconnected)) leave();
    if (!game || now() < later || post && (!post.place || now() < post.lower)) return;
    posting = true;
    try {
      for (let place = 0; place < (post?.place ?? PLACES); place++) {
        let way;
        try { way = await meet(idOf(game, placed('open', options, place)), options); } catch (e) { if (e.cause?.type === 'unavailable-id') continue; throw e; }
        if (closed) { way.destroy(); return; }
        open(way, true); leave();
        post = { way, place, game };
        break;
      }
      if (post) post.lower = now() + LOWER; else later = now() + LOWER;
    } catch { later = now() + LOWER; } finally { posting = false; }
  }
  // asks = whoever comes by this way looks at more rooms at once and says when it is this one
  function welcomeGuest(conn, asks = !!options.choice) {
    conn.on('error', () => {});
    conn.once('open', () => {
      if (closed) return conn.close();
      const about = conn.metadata ?? {}, key = String(about.key ?? '');
      let id = null, agree = null;
      const wire = createWire(conn, (type, data) => { if (id) hear(type, data, id); else if (type === '/ask') agree?.(data); }, () => { doubts.delete(wire); if (id) drop(id); });
      const same = about.version === String(options.version ?? '');
      if (same) for (const p of players.values()) if (key && p.key === key) drop(p.id);
      const most = asks && offered ? Math.min(max, offered.max) : max;
      if (!same || locked || players.size >= most) { wire.send('/no', !same ? 'version' : locked ? 'private' : 'full'); return wire.close(1000); }
      const come = () => {
        id = 'guest-' + next++;
        const p = player(id, nameOf(about.name));
        Object.defineProperty(p, 'key', { value: key });   // not to be listed, whoever knows it could take the place
        for (const w of wires.values()) w.send('/join', { id, name: p.name });
        players.set(id, p); wires.set(id, wire);
        wire.send('/welcome', { you: id, players: list(), data: room.data });
        if (options.passing) offered ??= { game: options.game, max };
        tell('join', p); tend();
        if (options.passing && players.size >= max) setTimeout(() => { if (!peer.destroyed) peer.disconnect(); }, PASS * 1000);   // players who are here do not need the server
      };
      if (!asks) return come();
      // Of a search: both have to want this room and no other
      doubts.add(wire);
      agree = async from => {
        const may = !options.choice || await options.choice.grant(peer, String(from));
        if (!doubts.delete(wire) || closed) return;
        if (may && !locked && players.size < most) return come();
        wire.send('/no', may ? 'full' : 'busy'); wire.close(1000);
      };
    });
  }

  function end(reason) {
    if (closed) return;
    for (const w of wires.values()) { w.send('/bye'); w.close(200); }
    for (const w of doubts) { w.send('/no', 'busy'); w.close(200); }
    doubts.clear();
    closed = true;
    clearInterval(beat);
    removeEventListener('pagehide', bye);
    setTimeout(() => { peer.destroy(); for (const way of ways) way.destroy(); }, 300);
    tell('close', reason);
  }
  const bye = () => room.leave();
  addEventListener('pagehide', bye);

  function ask() { welcome.wire.send('/ping', [now(), clock.ping], 'fast'); }
  const beat = setInterval(() => {
    if (!hosting) ask();
    for (const [id, w] of [...wires]) if (++w.silent > SILENCE) { if (hosting) drop(id); else end('lost'); }
    tend();
  }, 1000);

  peer.removeAllListeners('error');
  peer.on('error', () => {});
  if (hosting) {
    peer.on('connection', conn => welcomeGuest(conn));
    peer.on('open', () => { wait = 1; });
    // Players who already play do not need the server, but without it the link would stop working
    peer.on('disconnected', () => { if (closed || options.passing) return;   // one of findRoom goes on by tend()
      setTimeout(() => { if (!closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, wait * 1000); wait = Math.min(wait * 2, 30); });
    return room;
  }
  for (let i = 0; i < 5; i++) setTimeout(() => { if (!closed) ask(); }, i * 60);   // the clock is right soon after coming
  return { room, hear, end };
}
