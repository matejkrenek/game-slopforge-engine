// Which gloves the player wears, remembered in this browser and the same in every view.
//   const skin = openSkin(skins, one => arms.wear(one.model)); skin.pick('rubber'); skin.next(); skin.close();
// skins = [{ id, name, model: address, none = the gloves the arms came with }], the first one is worn until another is picked. onSkin gets the whole entry, after every change
const KEY = 'skin', open = new Set();

export function openSkin(skins, onSkin = () => {}) {
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let id = read();
  const find = () => skins.find(s => s.id === id) ?? skins[0];
  const own = { set(next) { if (next === find().id) return; id = next; onSkin(find()); } };
  open.add(own);
  const skin = {
    skins,
    get now() { return find(); },
    pick(next) {
      if (!skins.some(s => s.id === next)) throw new Error(`There is no skin "${next}", there are: ${skins.map(s => s.id).join(', ')}`);
      try { localStorage.setItem(KEY, next); } catch {}
      for (const o of [...open]) o.set(next);
    },
    next() { skin.pick(skins[(skins.indexOf(find()) + 1) % skins.length].id); },
    close() { open.delete(own); }
  };
  return skin;
}
