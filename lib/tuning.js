// A table of numbers that the code of a game already has: it reads them, the Database view changes them and they go right back where the game reads them. Nothing in the game has to ask a table.
//   extend({ tables: [tuned({ id: 'guns', name: 'Guns', one: 'Gun', things: [{ id: 'glock', name: 'Glock', of: { mechanics, shooting } }], fields: [
//     { k: 'speed', label: 'Bullet speed (m/s)', at: 'mechanics.bullet.speed', times: 0.001, type: 'range', min: 100, max: 1200, step: 5 } ] })] });
// things: `of` = an object with what the numbers are in. Those objects are changed in place, so a game has to read them when it needs them, not to copy them at its start
// Fields are those of tables.js, only numbers and `check` for true or false, and more:
//   at     the way to the number, 'recoil.kicks.fire.wrist.0', or thing => way. `k` when it is not said
//   or     the value where the code says none, such as 1 for something that is optional. Without it a thing that does not have the number does not have the field either
//   times  the table shows the number of the code multiplied by this. Or { show(number, thing), take(shown, thing) } for anything else
// Rows cannot be added or removed, and only what somebody really changed is saved, so numbers changed in the code later still count.
// No page is needed, runs in Node: table.apply({ id: 'glock', speed: 400 }) does what an edit does, a row without a value brings the original one back
const { max, min } = Math;
const holder = (of, way) => { let o = of; for (const key of way.slice(0, -1)) if ((o = o?.[key]) === null || typeof o !== 'object') return null; return o; };
const limit = (f, name, row) => typeof f[name] === 'function' ? f[name](row) : f[name];

export function tuned({ things, fields, ...table }) {
  const links = new Map(), owners = new Map(), rows = [];
  for (const thing of things) {
    const list = [], row = { id: thing.id, name: thing.name };
    for (const f of fields) {
      if (f.type === 'title') continue;
      const way = (typeof f.at === 'function' ? f.at(thing) : f.at ?? f.k).split('.');
      if (!holder(thing.of, way)) continue;
      // What two things share, such as a pistol made out of another one, is parted, so that each has its own number
      way.slice(0, -1).reduce((o, key, depth) => {
        const inner = o[key], owner = owners.get(inner);
        if (owner === undefined || owner === thing) { owners.set(inner, thing); return inner; }
        if (!depth) throw new Error(`Tuning ${table.id}: ${thing.id} and ${owner.id} have the same "${key}", they cannot be told apart`);
        o[key] = Array.isArray(inner) ? [...inner] : { ...inner };
        owners.set(o[key], thing);
        return o[key];
      }, thing.of);
      const into = holder(thing.of, way), key = way.at(-1), first = into[key];
      if (typeof first !== (f.type === 'check' ? 'boolean' : 'number') && f.or === undefined) continue;
      if (f.type === 'check') {
        row[f.k] = first ?? f.or;
        list.push({ f, set: v => { if (v !== null) into[key] = v; else if (first === undefined) delete into[key]; else into[key] = first; } });
        continue;
      }
      const { times = 1 } = f, show = times.show ?? (v => v * times), take = times.take ?? (v => v / times);
      row[f.k] = +show(first ?? f.or, thing).toPrecision(6);
      list.push({ f, set: v => { if (v === null) { if (first === undefined) delete into[key]; else into[key] = first; } else into[key] = take(v, thing); } });
    }
    rows.push(row); links.set(thing.id, list);
  }
  return {
    ...table, rows, fixed: true,
    fields: fields.map(f => f.type === 'title' ? f : { ...f, when: row => row[f.k] !== undefined && (!f.when || f.when(row)) }),
    apply(row) {
      const usual = rows.find(r => r.id === row.id);
      for (const { f, set } of links.get(row.id) ?? []) {
        const v = row[f.k];
        if (f.type === 'check') { set(typeof v !== 'boolean' || v === usual[f.k] ? null : v); continue; }
        set(!Number.isFinite(v) || v === usual[f.k] ? null : max(limit(f, 'min', usual) ?? -Infinity, min(limit(f, 'max', usual) ?? Infinity, v)));
      }
    }
  };
}
