// Serves a project on this computer: node tools/serve.mjs [folder of the project] [port]. Files are never kept by the browser, so a change is seen after a reload
// It also makes exports for the Export view (lib/export.js): GET /export-api says what is not ready, POST { formats } makes them and sends what the command prints, GET /export-api/result lists what came out
import { spawn } from 'node:child_process';
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { settingsOf } from '../export/settings.mjs';

const root = resolve(process.argv[2] ?? '.'), port = Number(process.argv[3] ?? 8080), HERE = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'audio/mp4', glb: 'model/gltf-binary', woff2: 'font/woff2', zip: 'application/zip' };
const FORMATS = readdirSync(join(HERE, 'export', 'formats')).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4));
let last = { formats: [], failed: false }, running = false;

const json = (res, value) => res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(value));
async function ready() {
  let game;
  try { game = settingsOf(root); } catch (e) { return { error: e.message, lacks: {} }; }
  const lacks = {};
  for (const id of FORMATS) lacks[id] = (await import(pathToFileURL(join(HERE, 'export', 'formats', id + '.mjs')))).default.lacks?.({ root, game, options: {} }) || '';
  return { lacks };
}
function result() {
  return { failed: last.failed, files: last.formats.flatMap(id => {
    const at = join(root, 'dist', id);
    try { return readdirSync(at).map(name => { const s = statSync(join(at, name)); return { path: `dist/${id}/${name}`, folder: s.isDirectory(), size: s.size }; }); } catch { return []; }
  }) };
}
async function make(req, res) {
  let text = '';
  for await (const part of req) if ((text += part).length > 10000) return res.writeHead(413).end();
  let formats;
  try { formats = JSON.parse(text).formats; } catch {}
  if (!Array.isArray(formats) || !formats.length || formats.some(id => !FORMATS.includes(id))) return res.writeHead(400).end('Not formats of the export');
  if (running) return res.writeHead(409).end('Another export is still running');
  running = true;
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  const child = spawn(process.execPath, [join(HERE, 'export', 'export.mjs'), root, ...formats], { cwd: root });
  child.stdout.on('data', d => res.write(d));
  child.stderr.on('data', d => res.write(d));
  const end = code => { if (!running) return; running = false; last = { formats, failed: code !== 0 }; res.end(); };
  child.on('error', e => { res.write(String(e)); end(1); });
  child.on('close', end);
}

createServer(async (req, res) => {
  try {
    // Only pages of this server may ask, no other page open in the browser
    const own = [`localhost:${port}`, `127.0.0.1:${port}`];
    if (!own.includes(req.headers.host) || req.headers.origin && !own.some(h => req.headers.origin === 'http://' + h)) return res.writeHead(403).end();
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/export-api') return req.method === 'POST' ? await make(req, res) : json(res, await ready());
    if (path === '/export-api/result') return json(res, result());
    const file = join(root, path.endsWith('/') ? path + 'index.html' : path);
    if (!file.startsWith(root + sep)) return res.writeHead(403).end();
    const stat = statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile()) return res.writeHead(404).end();
    // Browsers ask for sounds and videos in pieces
    const [, a, b] = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/) ?? [], from = Number(a ?? 0), to = Math.min(b ? Number(b) : Infinity, stat.size - 1), part = a !== undefined && from <= to;
    res.writeHead(part ? 206 : 200, { 'content-type': TYPES[extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes', 'content-length': part ? to - from + 1 : stat.size, ...(part && { 'content-range': `bytes ${from}-${to}/${stat.size}` }) });
    if (req.method === 'HEAD' || !stat.size) return res.end();
    createReadStream(file, part ? { start: from, end: to } : {}).on('error', () => res.destroy()).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken, choose another as the last word of the command` : e); process.exit(1); })
  .listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
