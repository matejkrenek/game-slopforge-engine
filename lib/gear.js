// Characters' gear: { model: { slot: item } }, remembered by this browser
import { SLOTS, typeOf } from './types.js';

// KEY = where the gear is stored
export function openGear(models, KEY = 'gear') {
  const byId = id => models.find(m => m.id === id), worn = {};
  try {
    for (const [id, set] of Object.entries(JSON.parse(localStorage.getItem(KEY)) ?? {}))
      worn[id] = Object.fromEntries(Object.entries(set).map(([slot, item]) => [slot, byId(item)]).filter(([slot, item]) => item && typeOf(item).slot === slot));
  } catch {}
  const save = (model, set) => {
    worn[model.id] = set;
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(worn).map(([id, s]) =>
        [id, Object.fromEntries(Object.entries(s).map(([slot, item]) => [slot, item.id]))]))));
    } catch {}
  };
  const api = {
    // The model's slots with the items on offer, an empty array = the model wears no gear
    slots: model => (model.slots ?? typeOf(model).slots ?? []).map(id => ({ id, name: SLOTS[id], items: models.filter(m => typeOf(m).slot === id) })),
    // What the model is wearing: { slot: item }, ready for viewer.equip and model.hold
    of: model => worn[model.id] ?? {},
    // A two-handed weapon and a shield exclude each other, the last one put on stays
    wear(model, slot, item) {
      const next = { ...api.of(model), [slot]: item };
      if (!item) delete next[slot];
      if (next.weapon?.hands === 2 && next.shield) delete next[slot === 'shield' ? 'weapon' : 'shield'];
      save(model, next);
    },
    wearAll: model => { for (const { id, items } of api.slots(model)) if (items[0] && !api.of(model)[id]) api.wear(model, id, items[0]); },
    // A whole set at once, nothing else stays
    wearSet(model, set) {
      api.strip(model);
      for (const { id, items } of api.slots(model)) { const item = items.find(m => m.set === set); if (item) api.wear(model, id, item); }
    },
    // Which set is worn completely, otherwise ''
    setOf(model) {
      const on = Object.values(api.of(model)), set = on[0]?.set;
      return set && on.every(m => m.set === set) ? set : '';
    },
    strip: model => save(model, {})
  };
  return api;
}
