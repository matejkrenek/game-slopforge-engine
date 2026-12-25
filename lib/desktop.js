// The program around the page when a game runs as an app (desktop/), null in a browser:
// read(name), write(name, text), remove(name) plain files with saved data (a game uses storage/ instead), fullscreen { on(), set(yes) }, quit()
export const desktop = globalThis.desktop ?? null;
