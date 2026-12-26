// The program around a game: one window with the page from the folder site/, which build.mjs prepares. Nothing here belongs to a particular game, what does is in package.json next to this file (the field "desktop")
import { app, BrowserWindow, ipcMain, Menu, protocol, session } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openFiles } from './files.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url)), SITE = join(HERE, 'site'), ORIGIN = 'app://game';
const { desktop: game } = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));
const test = process.argv.find(a => a.startsWith('--smoke='))?.slice(8);   // --smoke=<picture>: starts, takes a picture and ends, 0 = nothing went wrong

app.setName(game.name);
if (process.platform === 'win32') app.setAppUserModelId(game.id);
app.setPath('userData', join(app.getPath('appData'), game.folder));
app.commandLine.appendSwitch('force_high_performance_gpu');   // laptops with two
// Without WebGL 2 there is no picture at all: cards that Chromium does not trust are tried anyway, and the processor draws where there is none
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
// What was left from the last time: whether the window fills the screen and whether pictures wait for the screen. The second one can be changed only here, before Chromium starts
const STATE = join(app.getPath('userData'), 'window.json'), kept = () => { try { return JSON.parse(readFileSync(STATE, 'utf8')); } catch { return {}; } };
const keep = what => { try { writeFileSync(STATE, JSON.stringify({ ...kept(), ...what })); } catch (e) { console.error(e); } };
const free = !!kept().free;
if (free) for (const name of ['disable-frame-rate-limit', 'disable-gpu-vsync']) app.commandLine.appendSwitch(name);
app.commandLine.appendSwitch('disable-component-update');   // Steam updates the app, Chromium must not download anything
// The overlay of Steam draws into the program it has started, so the picture has to be made there and not in a process of its own
if (process.platform === 'win32' && process.env.SteamAppId) app.commandLine.appendSwitch('in-process-gpu');

// --- Files with saved data ---
// Windows: %APPDATA%\<folder>\saves, Linux: ~/.local/share/<folder>/saves. The same folders are set in Steam Cloud
const saves = openFiles(join(process.platform === 'linux' ? process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share') : app.getPath('appData'), game.folder, 'saves'));
// The page waits for the answer, so a game saved while the window closes is on the disk before the program ends
const answer = fn => (e, ...args) => { try { e.returnValue = { value: fn(...args) }; } catch (error) { console.error(error); e.returnValue = { error: String(error) }; } };
for (const what of ['read', 'write', 'remove']) ipcMain.on(what, answer(saves[what]));

// --- The page ---
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'audio/mp4', glb: 'model/gltf-binary', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2' };
// Everything comes from the folder of the game, nothing from the internet. Only games with friends (net/) reach the server of PeerJS, where the players meet
const POLICY = "default-src 'self' blob: data:; connect-src 'self' blob: data: https://0.peerjs.com wss://0.peerjs.com; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);
async function serve(request) {
  const url = new URL(request.url), path = join(SITE, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (url.host !== 'game' || !path.startsWith(SITE + sep)) return new Response('', { status: 403 });
  try {
    return new Response(await readFile(path), { headers: { 'content-type': TYPES[extname(path).slice(1)] ?? 'application/octet-stream', 'content-security-policy': POLICY } });
  } catch { return new Response('', { status: 404 }); }
}

// --- The window ---
let win = null, crashed = -Infinity;
const setFull = yes => win?.setFullScreen(!!yes);

function open() {
  win = new BrowserWindow({
    title: game.name, width: 1280, height: 720, minWidth: 640, minHeight: 360, useContentSize: true, show: false, backgroundColor: game.background ?? '#000000',
    fullscreen: !test && (kept().fullscreen ?? true), icon: process.platform === 'linux' ? join(HERE, 'icon.png') : undefined,
    webPreferences: { preload: join(HERE, 'preload.cjs'), autoplayPolicy: 'no-user-gesture-required', spellcheck: false, devTools: !app.isPackaged }
  });
  const page = win.webContents;
  win.once('ready-to-show', () => win.show());
  for (const [event, full] of [['enter-full-screen', true], ['leave-full-screen', false]]) win.on(event, () => {
    page.send('fullscreen', full);
    keep({ fullscreen: full });
  });
  page.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat) return;
    if (key.key === 'F11' || key.key === 'Enter' && key.alt) { e.preventDefault(); setFull(!win.isFullScreen()); }
  });
  page.on('will-navigate', e => e.preventDefault());
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  // The saved game is at most seconds old, so the page starts again, unless it keeps falling
  page.on('render-process-gone', (e, { reason }) => {
    if (reason === 'clean-exit') return;
    console.error('The page has ended:', reason);
    if (test || performance.now() - crashed < 60000) return app.exit(1);
    crashed = performance.now();
    page.reload();
  });
  win.on('closed', () => { win = null; });
  if (test) smoke(page);
  win.loadURL(ORIGIN + '/index.html');
}

async function smoke(page) {
  const wrong = [], wait = ms => new Promise(r => setTimeout(r, ms));
  page.on('console-message', e => { console.log(`[${e.level}] ${e.message}`); if (e.level === 'error') wrong.push(e.message); });
  page.on('did-fail-load', (e, code, text) => wrong.push(text));
  await new Promise(r => page.once('did-finish-load', r));
  // The game itself may take long on a slow computer: first the page (#loading of tools/site.mjs), then whatever it says it is loading
  const ready = () => page.executeJavaScript('!document.getElementById("loading") && !!document.querySelector("canvas") && !/Loading…/.test(document.body.innerText)');
  for (const end = performance.now() + 120000; !await ready() && performance.now() < end;) await wait(500);
  if (!await ready()) wrong.push('The game is still loading after two minutes');
  await wait(10000);
  writeFileSync(test, (await page.capturePage()).toPNG());
  if (!await page.executeJavaScript('!!document.querySelector("canvas")')) wrong.push('There is no picture of the game');
  console.log(wrong.length ? 'Failed: ' + wrong.join('\n') : 'The game runs');
  app.exit(wrong.length ? 1 : 0);
}

ipcMain.on('is-free', answer(() => ({ now: free, next: !!kept().free })));
ipcMain.on('set-free', (e, yes) => keep({ free: !!yes }));
ipcMain.on('is-fullscreen', answer(() => win?.isFullScreen() ?? false));
ipcMain.on('set-fullscreen', (e, yes) => setFull(yes));
ipcMain.on('quit', () => win?.close());

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);   // and with it keys such as Ctrl + R and Ctrl + W
    session.defaultSession.setSpellCheckerEnabled(false);   // it downloads dictionaries
    session.defaultSession.setPermissionRequestHandler((page, name, done) => done(name === 'pointerLock'));
    protocol.handle('app', serve);
    open();
  });
}
