// Light that does not reach a pixel is not computed. three.js finds out how bright each lamp is at every pixel and then goes through its whole share of the material even when that is nothing:
// a lamp too far away, out of its cone, or behind the surface. The picture is the same, a place with many small lamps is drawn much sooner. Changes the shaders of every material made after it
import { ShaderChunk } from 'three';

const NAME = 'lights_fragment_begin', BACK = -0.3;   // light goes a little around the edge of soft things such as skin (fabric.js), so only what is well turned away is left out
const DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const seen = 'directLight.visible && receiveShadow';
const code = ShaderChunk[NAME];
// Another version of three.js with other words in it stays as it is
if (code.includes(DIRECT) && code.includes(seen)) {
  const near = `dot( geometryNormal, directLight.direction ) > ${BACK}`;
  ShaderChunk[NAME] = code.replaceAll(DIRECT, `if ( directLight.color != vec3( 0.0 ) && ${near} ) { ${DIRECT} }`).replaceAll(seen, `${seen} && ${near}`);
}
