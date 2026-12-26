// One light grey cloth in any colour, or in camouflage of four colours.
//   dye(material, '#334')                                    multiplies the picture of the material
//   dye(material, ['#a98', '#564', '#432', '#111'], url)     spots of four colours: the picture at url has black where the first one is, red, green and blue where the second, the third and the fourth are, on the same places as the colours of the material
//   dye(material, null)                                      only the picture, for one that has its own colours
// WHITE = how light the cloth in the pictures is. A colour given here comes out as it is, not darker
import * as THREE from 'three';
import { fileOf } from './pictures.js';

const WHITE = 0.6, pictures = new Map(), loading = new Map(), dyed = new WeakMap();

function pictureOf(url) {
  const key = String(url);
  if (!pictures.has(key)) {
    const t = new THREE.Texture();
    loading.set(key, fileOf(key).blob().then(blob => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(image => { t.image = image; t.needsUpdate = true; }).catch(e => { pictures.delete(key); console.error(e); }));   // decoded away from the page
    t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    pictures.set(key, t);
  }
  return pictures.get(key);
}

// Ends when the picture of the spots is there, so that a camouflage is right from its first moment
export function loadSpots(url) { pictureOf(url); return loading.get(String(url)); }

// Whether dye() with these colours makes another program for the material
export const redyes = (material, color) => Array.isArray(color) && !dyed.has(material);

export function dye(material, color, spots = null) {
  const many = Array.isArray(color), at = (to, c) => to.set(c).multiplyScalar(1 / WHITE);
  if (!many) { if (color === null) material.color.set('#fff'); else at(material.color, color); if (!dyed.has(material)) return; }
  if (many && !spots) throw new Error('Camouflage needs the picture of its spots');
  let own = dyed.get(material);
  if (!own) {
    own = { spots: { value: pictureOf(spots) }, colors: { value: [0, 1, 2, 3].map(() => new THREE.Color()) }, on: { value: 0 } };
    dyed.set(material, own);
    const before = material.onBeforeCompile, key = material.customProgramCacheKey();   // stains.js may draw in it too
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, { spots: own.spots, spotColors: own.colors, spotted: own.on });
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D spots; uniform vec3 spotColors[4]; uniform float spotted;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nif (spotted > 0.5) { vec3 s = smoothstep(0.25, 0.6, texture2D(spots, vMapUv).rgb); diffuseColor.rgb *= mix(mix(mix(spotColors[0], spotColors[1], s.r), spotColors[2], s.g), spotColors[3], s.b); }');
    };
    material.customProgramCacheKey = () => 'dye ' + key;
    material.needsUpdate = true;
  }
  if (many) own.spots.value = pictureOf(spots);   // another piece has its spots elsewhere
  own.on.value = many ? 1 : 0;
  if (many) { material.color.set('#fff'); own.colors.value.forEach((c, i) => at(c, color[i])); }
}
