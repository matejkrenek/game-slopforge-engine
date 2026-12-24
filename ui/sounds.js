// UI sounds: what plays on press, hover, screen opening and on events in the game.
// An element can have its own `snd: { press, hover, enter }` ('' = silence, missing = the shared sound). Shared settings are in the database, collection `cues`, record `ui`.
// Game: const sfx = createUiSounds(); host.onSound = sfx.on; after a press sfx.use(element, succeeded); every frame sfx.watch(data)
import { FOLDERS, sounds } from '../sound/sounds.js';
import { createMixer } from '../sound/mixer.js';
import { openStore } from '../lib/store.js';
import { ratio } from './data.js';

// Shared sounds: key: [name, default sound]
export const COMMON = {
  'Buttons': { press: ['Press', 'click'], hover: ['Hover', 'hover'], take: ['Take an offer', 'pickup'] },
  'Slots': { cd1: ['Attack', 'swing-sword'], cd2: ['Roll', 'roll'], cd3: ['Spell', 'fireball'], cd4: ['Potion', 'potion'], deny: ['Cannot be used', 'error'], ready: ['Recharged', 'charged'] },
  'Gear': { wear: ['Put on', 'wear-armor'], weapon: ['Take a weapon', 'draw-sword'], strip: ['Take off', 'pickup'] },
  'In game': {
    hurt: ['Losing health', 'hit-body'], heal: ['Gaining health', 'healing'], low: ['Low health', 'heart'], coin: ['Gold', 'coins'], kill: ['Enemy killed', 'hit-slash'],
    level: ['New level', 'new-level'], wave: ['New wave', 'horn'], boss: ['Boss hit', 'hit-body'], bossDead: ['Boss defeated', 'crushing-blow']
  }
};
export const OPEN = { hud: 'close-window', gear: 'open-window', pause: 'open-window' };   // screen opening, the others have 'open-window'
export const HOVER = new Set(['button', 'choice']);   // kinds of elements that sound on hover
const defaults = () => Object.fromEntries(Object.values(COMMON).flatMap(g => Object.entries(g).map(([k, [, id]]) => [k, id])));
const FIRST = ['Interface', 'Items'];
const VOL = { hover: 0.5, ready: 0.5, hurt: 0.7, boss: 0.5, kill: 0.6, coin: 0.6 };

export function createUiSounds(onChange = () => {}) {
  const DEFAULTS = defaults();
  let own = new Map(), map = {}, seen = null, muted = false;
  const base = new Map(sounds.map(s => [s.id, s])), get = id => own.get(id) ?? base.get(id), nameOf = id => get(id)?.name ?? id;
  const mixer = createMixer(get);
  openStore(list => { own = new Map(list.map(s => [s.id, s])); onChange(); }, () => {}, 'sounds', c => typeof c?.name === 'string' && Array.isArray(c.layers) && c.layers.length > 0);
  const store = openStore(list => { map = list[0]?.map ?? {}; onChange(); }, () => {}, 'cues', c => c?.id === 'ui' && !!c.map && typeof c.map === 'object');

  // key = a key from COMMON or 'open:<screen>'
  const common = key => map[key] ?? (key.startsWith('open:') ? OPEN[key.slice(5)] ?? 'open-window' : DEFAULTS[key] ?? '');
  const keyOf = (el, what) => what === 'press' && el.cd ? el.cd : what === 'press' && /^do:(take|choice)/.test(el.action ?? '') ? 'take' : what;
  const inherited = (el, what) => what === 'enter' ? '' : what === 'hover' && !HOVER.has(el.type) ? '' : common(keyOf(el, what));
  const of = (el, what) => el.snd?.[what] ?? inherited(el, what);
  const play = (id, vol = 1) => { if (id && !muted) mixer.play(id, { vol }); };
  const shout = key => play(common(key), VOL[key]);

  return {
    common, inherited, nameOf,
    get muted() { return muted; },
    mute(on) { muted = on; if (on) mixer.stop(); },
    set(key, id) { map = { ...map, [key]: id }; store.save({ id: 'ui', kind: 'ui', map }); },
    play: (key, vol) => play(common(key), vol),   // key from COMMON
    volume: v => mixer.volume(v),   // 0 to 1, all UI sounds
    preview: id => { mixer.stop(); if (id) mixer.click(id); },
    stop: () => { seen = null; mixer.stop(); },
    prepareIds: keys => mixer.prepare(keys.map(common)),
    prepare: (screens = []) => mixer.prepare([...Object.keys(DEFAULTS).map(common), ...screens.flatMap(s => [common('open:' + s.id), ...s.els.flatMap(e => Object.values(e.snd ?? {}))])]),
    ready: ids => mixer.ready(ids),   // ids of sounds needed right now, a promise
    // Events from runtime.js: 'open' with a screen id, 'hover' and 'enter' with an element
    on(what, x) { if (what === 'open') play(common('open:' + x)); else play(of(x, what), VOL[what]); },
    use: (el, ok = true) => ok ? play(of(el, 'press')) : shout('deny'),
    wear: (item, on) => shout(!on ? 'strip' : item?.type === 'weapon' ? 'weapon' : 'wear'),
    // Compares the data with the previous frame and plays sounds for what changed
    watch(d) {
      const p = seen;
      seen = { ...d };
      if (!p || d.time < p.time) return;   // the beginning or a new game
      const up = k => d[k] > p[k], down = k => d[k] < p[k];
      if (down('hp')) shout('hurt');
      if (d.hp > p.hp + 1) shout('heal');
      if (ratio(d, 'hp') < 0.3 && ratio(p, 'hp') >= 0.3) shout('low');
      if (up('gold')) shout('coin');
      if (up('kills')) shout('kill');
      if (up('level')) shout('level');
      if (up('wave')) shout('wave');
      if (down('boss')) shout('boss');
      if (up('boss') || d.boss <= 0 && p.boss > 0) shout('bossDead');
      if (['cd2', 'cd3', 'cd4'].some(k => d[k] >= 1 && p[k] < 1)) shout('ready');
    },
    // Sounds to choose from: [group, [[id, name]]]
    options() {
      const folders = Object.entries(FOLDERS).sort(([a], [b]) => FIRST.includes(b) - FIRST.includes(a));
      const mine = [...own.values()].filter(s => !base.has(s.id)).map(s => [s.id, s.name]);
      return [...(mine.length ? [['Custom', mine]] : []), ...folders.map(([f, list]) => [f, list.map(s => [s.id, nameOf(s.id)])])];
    }
  };
}
