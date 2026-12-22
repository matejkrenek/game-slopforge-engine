// Starts the engine with its editors in an empty page. first = id of the view that opens the first time
import page from './page.js';
import { startViews } from './lib/views.js';

export function start({ first = 'model' } = {}) {
  document.body.insertAdjacentHTML('afterbegin', page);
  startViews(first);
}
