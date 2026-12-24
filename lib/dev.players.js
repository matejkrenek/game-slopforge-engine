// Instead of dev.js on the page for players: there is no developer mode, no shortcut or address turns it on
export const dev = { on: false, set() {}, watch() { return () => {}; } };
export function startDev() {}
