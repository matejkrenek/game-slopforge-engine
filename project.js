// What a project built on the engine sets through extend({ project })
export const PROJECT = {
  hero: 'sheep',   // id of the main character: portrait, start in the world, UI background. Others of type `enemy` inherit its animation sounds
  hide: [],
  empty: false,    // true = start from an empty canvas: without the engine's own sounds (except those of the editors' interface) and particle effects
  ui: 'pixel',     // look of the game UI: 'pixel' = whole game pixels, 'smooth' = full resolution of the screen (smooth fonts and lines)
  ground: '#6d7378',   // colour behind the UI in its editor when there is no 3D background
  sheet: {},       // look of downloaded pictures and videos: { back, ink, main, dim, line: colours, font: a CSS family }, see lib/sheet.js
  showcase: null,  // async () => [{ name, items: [{ name, canvas }] }] pictures made of sprites, such as whole ships. They come first in downloads of everything
  repo: '',        // 'owner/name' on GitHub, where the Export view starts the workflow Export
  extras: []        // ids of characters standing with the hero in the UI background
  // hide = ids of editor views the project does not use, e.g. a 2D game: ['model', 'world', 'cutscenes']
};
