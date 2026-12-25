// The storage of this game: files in an app, the browser on a page
import { desktop } from '../lib/desktop.js';
import { FileStorage } from './file.js';
import { LocalStorage } from './local.js';

export const storage = desktop ? new FileStorage(desktop) : new LocalStorage();
