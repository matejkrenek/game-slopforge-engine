// Starts the engine with its editors in an empty page. first = id of the view that opens the first time
// play = id of the view that is the game itself: with the developer mode off (lib/dev.js) the page is only that view, without editors
import icons from './icons.js';
import { PANELS } from './lib/editors.js';
import { startViews } from './lib/views.js';
import { startDev } from './lib/dev.js';
import { TABLES, openTables } from './lib/tables.js';

export function start({ first = 'model', play = '' } = {}) {
  if (play) startDev();
  if (TABLES.some(t => t.apply)) openTables();   // numbers of the game as they were tuned, before anything reads them
  document.body.insertAdjacentHTML('afterbegin', icons + PANELS);
  startViews(first, play);
}
