// What a project built on the engine sets through extend({ project })
export const PROJECT = {
  hero: 'sheep',   // id of the main character: portrait, start in the world, UI background. Others of type `enemy` inherit its animation sounds
  hide: [],
  empty: false,    // true = start from an empty canvas: without the engine's own sounds (except those of the editors' interface) and particle effects
  extras: []        // ids of characters standing with the hero in the UI background
  // hide = ids of editor views the project does not use, e.g. a 2D game: ['model', 'world', 'cutscenes']
};
