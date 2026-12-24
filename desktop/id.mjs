// The name Windows knows the program by: the installer gives it to shortcuts and the program to its window, so that both are one icon on the taskbar. An update finds the old version by it
export const idOf = game => `com.${word(game.company)}.${word(game.program)}`;
const word = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '');
