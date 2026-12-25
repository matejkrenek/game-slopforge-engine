// What the page may ask the program for, window.desktop. The engine takes it through lib/desktop.js
const { contextBridge, ipcRenderer } = require('electron');

const ask = (...what) => { const { value, error } = ipcRenderer.sendSync(...what); if (error) throw new Error(error); return value; };
let full = ask('is-fullscreen');
ipcRenderer.on('fullscreen', (e, on) => { full = on; });

contextBridge.exposeInMainWorld('desktop', {
  read: name => ask('read', name),
  write: (name, text) => { ask('write', name, text); },
  remove: name => { ask('remove', name); },
  fullscreen: {
    on: () => full,
    set: on => ipcRenderer.send('set-fullscreen', on)
  },
  quit: () => ipcRenderer.send('quit')
});
