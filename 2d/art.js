// The user's edits of sprites and effects from the Sprites view. Every 2D game opens them once
import { openStore } from '../lib/store.js';
import { setEdits } from './sprites.js';
import { setEffectEdits } from './particles.js';

export const isSprite = s => typeof s?.name === 'string' && s.w > 0 && s.h > 0 && Array.isArray(s.frames) && s.frames.length > 0 && s.frames.every(f => typeof f === 'string' && f.length === s.w * s.h) && Array.isArray(s.colors);
export const isEffect = e => typeof e?.name === 'string' && Array.isArray(e.parts);
let open = null;
const listeners = new Set();
let status = '';
export const artStatus = () => status;
export function openArt(changed) {
  if (changed) listeners.add(changed);
  const tell = () => { for (const fn of listeners) fn(); }, told = s => { status = s; tell(); };
  open ??= { sprites: openStore(list => { setEdits(list); tell(); }, told, 'sprites', isSprite), effects: openStore(list => { setEffectEdits(list); tell(); }, told, 'effects', isEffect) };
  return open;
}
