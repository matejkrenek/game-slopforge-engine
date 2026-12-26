// Sound of a weapon: every event plays the adaptive sound of the same name, lasting ones follow weapon.feel(). It has no times of its own.
//   const voice = createWeaponSound(weapon, sfx);   and in every frame: weapon.update(dt); voice.update(dt);
// Values for the layers: all numbers and words of the event, `load` = how full the magazine is (0 to 1), `round` = live | case.
// Sounds with `loop` and the names slide-move, magazine-move, trigger-move and spring-move follow { speed, tension, load } the whole time
export const LASTING = ['slide-move', 'magazine-move', 'trigger-move', 'spring-move'];

// A weapon may have sounds of its own: spec.sounds = { event: id of the sound }
// and an event may bring one, such as a shot through a suppressor: e.sound, for which the weapon may have its own too, or one more that is heard with it: e.also
export const soundName = (spec, event, e = null) => e?.sound ? spec.sounds?.[e.sound] ?? e.sound : spec.sounds?.[event] ?? event;

export function soundValues(e, spec) {
  const v = {};
  for (const [k, x] of Object.entries(e)) if (['number', 'boolean', 'string'].includes(typeof x)) v[k] = x;
  if (e.round) v.round = e.round.kind;
  v.load = Math.min(1, (e.count ?? e.rounds ?? e.left ?? 0) / spec.magazine.rounds);
  return v;
}
// Values of the lasting sounds from weapon.feel()
export function lastingValues(f) {
  return {
    'slide-move': { speed: f.slideSpeed, tension: f.slide },
    'magazine-move': { speed: f.magazineSpeed, depth: f.magazine, load: f.magazineLoad },
    'trigger-move': { speed: f.triggerSpeed, tension: f.trigger },
    'spring-move': { speed: f.slideSpeed, tension: f.slide }
  };
}

export function createWeaponSound(weapon, sfx) {
  const loops = Object.fromEntries(LASTING.map(id => [id, sfx.loop(soundName(weapon.spec, id))]));
  let waiting = [], before = weapon.state.t;
  const off = weapon.on(e => waiting.push(e));
  return {
    // After weapon.update. dt = real time of the frame in s: events keep their distances inside it, in slow motion they spread
    update(dt) {
      const now = weapon.state.t, span = now - before, scale = span > 0 ? dt / span : 0;
      for (const e of waiting) for (const id of [soundName(weapon.spec, e.name, e), e.also]) if (id) sfx.play(id, soundValues(e, weapon.spec), { delay: Math.min(dt, Math.max(0, e.t - before) * scale), pan: e.pan ?? 0 });
      waiting = [];
      before = now;
      const values = lastingValues(weapon.feel());
      for (const id of LASTING) loops[id].set(values[id]);
    },
    stop() { off(); for (const l of Object.values(loops)) l.stop(); }
  };
}
