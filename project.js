// What a project built on the engine sets through extend({ project })
export const PROJECT = {
  hero: 'sheep',   // id of the main character: portrait, start in the world, UI background. Others of type `enemy` inherit its animation sounds
  hide: [],
  extras: []        // ids of characters standing with the hero in the UI background
  // hide = ids of editor views the project does not use, e.g. a 2D game: ['model', 'world', 'cutscenes']
};
