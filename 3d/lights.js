// Light that does not reach a pixel is not computed. three.js finds out how bright each lamp is at every pixel and then goes through its whole share of the material even when that is nothing:
// a lamp too far away, out of its cone, or behind the surface. The picture is the same, a place with many small lamps is drawn much sooner. Changes the shaders of every material made after it
// Lamps to all sides are also gone through in a real loop. three.js writes the loop out, once for each lamp, which is only needed when they have shadow maps: with 16 lamps one program of a material was then made in 1 s instead of 0.25 s (Chrome on Windows)
import { ShaderChunk } from 'three';

export const BACK = -0.3;   // light goes a little around the edge of soft things such as skin (fabric.js), so only what is well turned away is left out
const NAME = 'lights_fragment_begin';
const DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const seen = 'directLight.visible && receiveShadow';
const code = ShaderChunk[NAME];
// Another version of three.js with other words in it stays as it is
if (code.includes(DIRECT) && code.includes(seen)) {
  const near = `dot( geometryNormal, directLight.direction ) > ${BACK}`;
  const quick = code.replaceAll(DIRECT, `if ( directLight.color != vec3( 0.0 ) && ${near} ) { ${DIRECT} }`).replaceAll(seen, `${seen} && ${near}`);
  const [START, END] = ['#pragma unroll_loop_start', '#pragma unroll_loop_end'], from = quick.indexOf(START, quick.indexOf('PointLight pointLight;')), to = quick.indexOf(END, from) + END.length;
  const own = quick.slice(from, to), loop = own.slice(START.length, -END.length).replace(/#if defined\( USE_SHADOWMAP \)[^]*?#endif/, '');
  ShaderChunk[NAME] = `${quick.slice(0, from)}#if NUM_POINT_LIGHT_SHADOWS > 0\n\t${own}\n\t#else\n\t${loop}\n\t#endif${quick.slice(to)}`;
}
