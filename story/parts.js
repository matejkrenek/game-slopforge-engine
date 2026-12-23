// Small things that both halves of the Story view share
import { icon } from '../lib/library.js';

export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const button = (text, click, name, props) => { const b = el('button', { type: 'button', ...props }, ...(name ? [icon(name)] : []), text); b.addEventListener('click', click); return b; };
export const iconButton = (name, label, click, props) => { const b = button('', click, name, { title: label, ...props }); b.setAttribute('aria-label', label); return b; };

// The bottom line of a list: buttons, whether it is saved, and for a while the way back after deleting
export function createFoot(status) {
  const box = el('div', { className: 'foot' }), state = el('span', { role: 'status' });
  let undo = null, timer = 0;
  const api = {
    box,
    draw(...buttons) { state.textContent = status(); box.replaceChildren(...(undo ? [undo] : buttons), state); },
    deleted(name, back, redraw) {
      clearTimeout(timer);
      const end = () => { undo = null; redraw(); };
      undo = button(`Undo deleting ${name.length > 14 ? name.slice(0, 13) + '…' : name}`, () => { clearTimeout(timer); back(); end(); }, 'undo');
      timer = setTimeout(end, 10000);
    }
  };
  return api;
}
