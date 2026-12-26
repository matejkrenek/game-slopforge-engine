// Sends a finished page (tools/site.mjs) to a web hosting over FTP or SFTP: only what changed since the last time, then takes away what the page no longer has.
// SERVER=… LOGIN=… PASSWORD=… FOLDER=… node tools/upload.mjs <folder with the page> [--plan]
// SERVER is ftp.example.com (FTP with encryption), sftp://example.com:22, ftps://… (encrypted from the start) or ftp://… (without encryption, only when the hosting has nothing better). FOLDER is where the hosting has the files of the domain, such as /www
// What was sent is written in LIST on the server. Nothing that is not in it is ever deleted, so other files in the folder are safe. Needs lftp
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LIST = 'sent-files.json';
const TURNS = 3;   // how many times a file is sent when the server does not have it whole
const BATCH = 60;   // files after which the list on the server is written, so that a broken upload goes on where it ended

// The address for lftp and what has to be set for it
export function addressOf(server) {
  const [, kind = '', host] = /^(?:(\w+):\/\/)?([^/]*)\/*$/.exec(server.trim()) ?? [];
  if (!/^[\w.-]+(:\d+)?$/.test(host ?? '') || !['', 'ftp', 'ftps', 'sftp'].includes(kind)) throw new Error('The server should look like ftp.example.com or sftp://example.com, without a folder');
  return { url: `${kind || 'ftp'}://${host}`, open: kind === 'ftp', secure: kind === '' };
}

// What to do when the server has `had` and the page is `now`, both { path: hash }. The page itself goes last, so it never asks for code that is not there yet
export function planOf(had, now) {
  const last = f => /\.html$/.test(f);
  const send = Object.keys(now).filter(f => had[f] !== now[f]).sort((a, b) => last(a) - last(b) || (a < b ? -1 : 1));
  const batches = [];
  for (const f of send) {
    const at = batches.at(-1);
    if (at && at.length < BATCH && last(at[0]) === last(f)) at.push(f); else batches.push([f]);
  }
  return { batches, remove: Object.keys(had).filter(f => !(f in now)) };
}

// A list from the server decides what is deleted, so only plain paths inside the folder count
export const cleanList = list => Object.fromEntries(Object.entries(list && typeof list === 'object' ? list : {}).filter(([f, hash]) => typeof hash === 'string' && f && f !== LIST && !/[\0-\x1f\\]/.test(f) && f.split('/').every(p => p && p !== '.' && p !== '..')));

// Sizes from the listing of lftp, { path: bytes }
export const sizesIn = text => new Map([...text.matchAll(/^ *(\d+) (.+?)\r?$/gm)].map(([, size, f]) => [f, +size]));

const quoted = text => {
  if (/[\0-\x1f]/.test(text)) throw new Error('A name with a line break cannot be sent');
  return `"${text.replace(/[\\"]/g, '\\$&')}"`;
};
const filesOf = root => readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath, e.name).slice(root.length + 1).replaceAll('\\', '/'));

function upload(site, { server, login, password, folder, plan: only }) {
  const { url, open, secure } = addressOf(server), temp = mkdtempSync(join(tmpdir(), 'upload-'));
  if (open) console.log('::warning::This FTP is not encrypted, the password travels readable. Use SFTP or FTP with encryption when the hosting has it');
  const run = lines => {
    const script = join(temp, 'script');
    writeFileSync(script, [
      'set cmd:fail-exit yes', 'set net:max-retries 5', 'set net:timeout 30', 'set net:reconnect-interval-base 5', 'set net:persist-retries 3',
      'set ssl:verify-certificate yes', 'set ftp:ssl-protect-data yes', `set ftp:ssl-allow ${open ? 'no' : 'yes'}`, `set ftp:ssl-force ${secure ? 'yes' : 'no'}`, 'set sftp:auto-confirm yes',
      `open --env-password --user ${quoted(login)} ${quoted(url)}`, `cd ${quoted(folder)}`, ...lines, ''
    ].join('\n'));
    const { status, error, stdout, stderr } = spawnSync('lftp', ['--norc', '-f', script], { encoding: 'utf8', env: { ...process.env, LFTP_PASSWORD: password }, maxBuffer: 2 ** 28 });
    if (error) throw new Error(error.code === 'ENOENT' ? 'lftp is not installed' : error.message);
    if (status) {
      const said = (stderr || stdout).trim().replace(/\.$/, '') || 'lftp has failed';
      throw new Error(said + (/530|Login failed|Login incorrect/i.test(said) && !/ssl/i.test(said) ? '. Either the name or password is wrong, or the hosting lets in only some countries (servers of GitHub are mostly in the USA)' : /certificate/i.test(said) ? '. Use the name of the server that is in its certificate, the hosting says which' : ''));
    }
    return stdout;
  };
  try {
    const old = join(temp, 'old.json');
    if (run(['cls -1']).split('\n').some(f => f.trim().replace(/^.*\//, '') === LIST)) run([`get ${LIST} -o ${quoted(old)}`]);
    const had = existsSync(old) ? cleanList(JSON.parse(readFileSync(old, 'utf8'))) : {};
    const now = Object.fromEntries(filesOf(site).filter(f => f !== LIST).map(f => [f, createHash('sha256').update(readFileSync(join(site, f))).digest('hex')]));
    const { batches, remove } = planOf(had, now), count = batches.flat().length;
    console.log(`${count} files to send, ${remove.length} to delete, ${Object.keys(now).length - count} are there already`);
    if (only || !count && !remove.length) return;

    // Files that are about to change have no hash until they are sent whole
    const state = { ...had }, note = i => { const f = join(temp, `list-${i}`); writeFileSync(f, JSON.stringify(state)); return `put ${quoted(f)} -o ${LIST}`; };
    for (const f of batches.flat()) state[f] = '';
    run([note('start')]);
    let sent = 0;
    batches.forEach((batch, i) => {
      let left = batch;
      for (let turn = 0; left.length; turn++) {
        if (turn === TURNS) throw new Error(`These files did not come whole: ${left.slice(0, 5).join(', ')}`);
        const stage = join(temp, `batch-${i}-${turn}`);
        for (const f of left) { mkdirSync(dirname(join(stage, f)), { recursive: true }); symlinkSync(join(site, f), join(stage, f)); }
        run([`mirror --reverse --dereference --transfer-all --overwrite --no-perms --parallel=3 ${quoted(stage)} .`]);
        const folders = [...new Set(left.map(f => dirname(f)))];
        const there = sizesIn(run(folders.map(d => `cls -1 --size --block-size=1${d === '.' ? '' : ' ' + quoted(d + '/')}`)));
        left = left.filter(f => there.get(f) !== statSync(join(site, f)).size);
      }
      for (const f of batch) state[f] = now[f];
      run([note(i)]);
      console.log(`${sent += batch.length} of ${count}`);
    });
    if (remove.length) {
      for (const f of remove) delete state[f];
      run([...remove.map(f => `rm -f ${quoted(f)}`), note('end')]);
    }
    console.log('The page is on the server');
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = resolve(process.argv[2] ?? ''), { SERVER: server, LOGIN: login, PASSWORD: password, FOLDER: folder } = process.env;
  try {
    if (!process.argv[2] || !existsSync(join(site, 'index.html'))) throw new Error('Usage: node tools/upload.mjs <folder with index.html> [--plan]');
    if (!server || !login || !password || !folder) throw new Error('SERVER, LOGIN, PASSWORD and FOLDER have to be set');
    upload(site, { server, login, password, folder: folder.trim(), plan: process.argv.includes('--plan') });
  } catch (e) { console.error(`::error::${e.message.replaceAll('\n', ' ')}`); process.exitCode = 1; }
}
