// What the page may ask the program for, window.desktop. The engine takes it through lib/desktop.js
const { contextBridge, ipcRenderer } = require('electron');

const ask = (...what) => { const { value, error } = ipcRenderer.sendSync(...what); if (error) throw new Error(error); return value; };
let full = ask('is-fullscreen'), free = ask('is-free');
const freeNow = free.now;
ipcRenderer.on('fullscreen', (e, on) => { full = on; });

contextBridge.exposeInMainWorld('desktop', {
  read: name => ask('read', name),
  write: (name, text) => { ask('write', name, text); },
  remove: name => { ask('remove', name); },
  fullscreen: {
    on: () => full,
    set: on => ipcRenderer.send('set-fullscreen', on)
  },
  // More pictures than the screen shows. now = it is so, next = it will be so after the next start
  free: {
    now: () => freeNow,
    next: () => free.next,
    set: on => { free = { ...free, next: !!on }; ipcRenderer.send('set-free', !!on); }
  },
  quit: () => ipcRenderer.send('quit')
});
