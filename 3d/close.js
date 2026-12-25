// Fine grain of surfaces seen from near. A picture of two metres cannot hold what is seen from an arm away, so one small picture of grain, the same for all of them, is laid over it in its true size: bumps, brightness and gloss.
// It fades out a few metres away, where the first picture is enough, and there large faint stains stay, so that the repeating is not seen. Works for each material of three.js that has defines.CLOSE, see closeUp()
import { ShaderChunk, ShaderLib, DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three';

const SIZE = 512, data = new Uint8Array(SIZE * SIZE * 4), grain = new DataTexture(data, SIZE, SIZE);
grain.wrapS = grain.wrapT = RepeatWrapping; grain.magFilter = LinearFilter; grain.minFilter = LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 4;
for (const name of ['standard', 'physical']) ShaderLib[name].uniforms.closeMap = { value: grain };

const after = (name, code) => { ShaderChunk[name] += '\n' + code; };
after('map_pars_fragment', `#if defined( CLOSE ) && defined( USE_MAP )
uniform sampler2D closeMap;
vec4 closeGrain; float closeNear;
#endif`);
// closeGrain: rg = slope, b = brightness, a = large stains. Two sizes that never meet again at the same place
after('map_fragment', `#if defined( CLOSE ) && defined( USE_MAP )
{
  vec2 at = vMapUv * float( CLOSE_METRES ), along = at * CLOSE_ALONG;
  closeNear = 1.0 - smoothstep( 1.5, 7.0, length( vViewPosition ) );
  float stain = ( texture2D( closeMap, at * 0.093 ).a - 0.5 ) * 1.5;
  closeGrain = vec4( 0.0 );
  vec2 dx = dFdx( along ), dy = dFdy( along );   // read before the branch: only then the card really skips it for what is far, a plain texture2D() inside would be read everywhere
  if ( closeNear > 0.0 ) closeGrain = ( ( textureGrad( closeMap, along * 2.7, dx * 2.7, dy * 2.7 ) - 0.5 ) + ( textureGrad( closeMap, along * 0.83 + 0.37, dx * 0.83, dy * 0.83 ) - 0.5 ) * 0.8 ) * closeNear;
  closeGrain.a = stain;
}
#endif`);
after('roughnessmap_fragment', `#if defined( CLOSE ) && defined( USE_MAP )
float closeRaw = float( CLOSE ) * smoothstep( 0.15, 0.7, roughnessFactor );   // what is polished has neither bumps nor stains
diffuseColor.rgb *= max( 0.0, 1.0 + closeRaw * ( closeGrain.b * 0.6 + closeGrain.a * 0.36 ) );
roughnessFactor = clamp( roughnessFactor * ( 1.0 - float( CLOSE ) * ( closeGrain.b * 0.3 + closeGrain.a * 0.3 ) ), 0.04, 1.0 );
#endif`);
after('normal_fragment_maps', `#if defined( CLOSE ) && defined( USE_MAP ) && defined( USE_NORMALMAP_TANGENTSPACE )
normal = normalize( normal + tbn * vec3( closeGrain.rg * closeRaw * 1.25, 0.0 ) );
#endif`);

let made = false;
// Computes the grain once. noise(seed, cells, octaves, gain) makes a repeating noise of 0 to 1. Stops after every few rows
export function* makeGrain(noise) {
  if (made) return;
  made = true;
  const fine = noise('close fine', 48, 4, 0.72), pit = noise('close pit', 26, 3, 0.6), cloud = noise('close cloud', 5, 5, 0.55), height = new Float32Array(SIZE * SIZE);
  for (let j = 0, k = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++, k++) {
      const x = (i + 0.5) / SIZE, y = (j + 0.5) / SIZE, p = Math.max(0, pit(x, y) - 0.6) * 3.2;   // small holes among the grain
      height[k] = fine(x, y) - p;
      data[k * 4 + 3] = Math.max(0, Math.min(255, (0.5 + (cloud(x, y) - 0.5) * 1.7) * 255));
    }
    if (j % 8 === 7) yield;
  }
  let sum = 0, square = 0;
  for (const h of height) { sum += h; square += h * h; }
  const mean = sum / height.length, wide = Math.sqrt(square / height.length - mean * mean), byte = v => Math.max(0, Math.min(255, (0.5 + v) * 255));
  for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, k++) {
    const row = j * SIZE;
    data[k * 4] = byte((height[row + (i + SIZE - 1) % SIZE] - height[row + (i + 1) % SIZE]) / wide * 0.2);
    data[k * 4 + 1] = byte((height[(j + SIZE - 1) % SIZE * SIZE + i] - height[(j + 1) % SIZE * SIZE + i]) / wide * 0.2);
    data[k * 4 + 2] = byte((height[k] - mean) / wide * 0.17);
  }
  grain.needsUpdate = true;
}
// Gives the grain to a material whose picture is `metres` large. power: 1 = stone and plaster, less for what is smooth, along = how the grain is stretched, [0.12, 1] = wood with its fibres along u. A clone of a material loses it, call this for it again
export function closeUp(material, metres, power = 1, along = [1, 1]) {
  if (power > 0) { material.defines.CLOSE = power.toFixed(3); material.defines.CLOSE_METRES = metres.toFixed(4); material.defines.CLOSE_ALONG = `vec2( ${along.map(v => v.toFixed(3)).join(', ')} )`; }
  return material;
}
