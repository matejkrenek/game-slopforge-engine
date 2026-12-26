// Which gloves the player wears, remembered in this browser and the same in every view.
//   const skin = openSkin(skins, one => arms.wear(one.model && one)); skin.pick('rubber'); skin.next(); skin.close();
//   skin.only('rubber')   these hands alone wear it and nothing is remembered, for somebody else than the player, such as a friend in multiplayer. null = as the player again
// skins = [{ id, name, model: address, none = the gloves the arms came with, map: another picture of colours for it }], the first one is worn until another is picked. onSkin gets the whole entry, after every change
const KEY = 'skin', open = new Set();

export function openSkin(skins, onSkin = () => {}) {
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let id = read(), alone = null;
  const find = () => skins.find(s => s.id === (alone ?? id)) ?? skins[0];
  const change = fn => { const was = find(); fn(); if (find() !== was) onSkin(find()); };
  const own = { set(next) { change(() => { id = next; }); } };
  open.add(own);
  const skin = {
    skins,
    get now() { return find(); },
    pick(next) {
      if (!skins.some(s => s.id === next)) throw new Error(`There is no skin "${next}", there are: ${skins.map(s => s.id).join(', ')}`);
      try { localStorage.setItem(KEY, next); } catch {}
      for (const o of [...open]) o.set(next);
    },
    only(next) { change(() => { alone = skins.some(s => s.id === next) ? next : null; }); },
    next() { skin.pick(skins[(skins.indexOf(find()) + 1) % skins.length].id); },
    close() { open.delete(own); }
  };
  return skin;
}
