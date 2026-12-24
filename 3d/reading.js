// Reads models away from the page: numbers of a weapon take tens of milliseconds, in a worker nothing on the page waits for them. Where a worker is not allowed, they are read here.
//   const { glb, sources } = await readModel(url);     see read() in read.js
import { read } from './read.js';

let worker = null, broken = false;
const waiting = new Map();   // url: what to do with the answer, null = read it here
function away(url) {
  try {
    if (!worker) {
      worker = new Worker(new URL('./read.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => { waiting.get(data.url)?.(data.model); waiting.delete(data.url); };
      worker.onerror = e => { e.preventDefault?.(); broken = true; worker = null; for (const done of waiting.values()) done(null); waiting.clear(); };
    }
    return new Promise(done => { waiting.set(url, done); worker.postMessage(url); });
  } catch { broken = true; return null; }
}
// Ask for every address once at a time
export async function readModel(url) { return !broken && typeof Worker !== 'undefined' && await away(url) || read(url); }
