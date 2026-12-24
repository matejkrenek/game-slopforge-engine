// Materials that light meets in their own way, more than colour, roughness and metal say. Used by arms.js for gloves and the hand under them.
//   dressed(material)  cloth, leather and rubber in one picture. The alpha of its colour says what every place is: 0.5 = smooth rubber, 0.62 = leather with a polish over it, 0.75 = plain, 1 = soft cloth.
//                      Cloth has fuzz that catches light from aside, so its edge is lighter, leather and rubber reflect the lamps once more from their surface
//   flesh(material)    skin: light goes into it and comes out red nearby, so shadows on it have soft warm edges
//   copyOf(material)   a clone that still is one of them, clone() alone forgets it
import * as THREE from 'three';

const kinds = new WeakMap();
// A steep thread or crease at the edge of the hand may look away from the eye, there it would be black
const FACING = `#include <normal_fragment_maps>
{ vec3 eye = normalize(vViewPosition); normal = normalize(normal + eye * max(0.0, 0.12 - dot(normal, eye))); }`;
// Skin in the full strength of its colour would be lighter than white cloth of the gloves, all of them are dark because hands are right under the lamps
const HELD = 0.6;

function made(material, how, change) {
  const m = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(m, material);
  m.defines = { STANDARD: '', PHYSICAL: '' };
  change(m);
  kinds.set(m, how);
  return m;
}

export function dressed(material) {
  return made(material, dressed, m => {
    m.sheen = 1; m.sheenColor.set('#fff'); m.sheenRoughness = 0.42;
    m.clearcoat = 1; m.clearcoatRoughness = 0.34;
    m.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat kind = clamp(sampledDiffuseColor.a * 2.0 - 1.0, 0.0, 1.0);')
        .replace('#include <normal_fragment_maps>', FACING)
        // Fuzz has the colour of the threads, only lighter
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          float fuzz = smoothstep(0.5, 1.0, kind), gloss = (1.0 - smoothstep(0.2, 0.46, kind)) * mix(0.22, 0.42, min(kind * 4.0, 1.0));
          material.sheenColor = fuzz * (diffuseColor.rgb * 0.7 + dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) * 0.35 + 0.010);
          material.clearcoat = gloss;
          material.clearcoatRoughness = clamp(mix(0.26, roughnessFactor, 0.6), 0.06, 1.0);`)
        // The gloss follows the shape with its grain, not the smooth one under it
        .replace('#include <clearcoat_normal_fragment_begin>', '#ifdef USE_CLEARCOAT\nvec3 clearcoatNormal = normal;\n#endif');
    };
    m.customProgramCacheKey = () => 'fabric';
  });
}

export function flesh(material) {
  return made(material, flesh, m => {
    m.specularIntensity = 0.75;
    m.onBeforeCompile = shader => {
      const from = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
      if (!chunk.includes(from)) return;   // another version of three.js: ordinary light
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb *= ${HELD};`)
        .replace('#include <normal_fragment_maps>', FACING)
        // Every colour goes another way through the skin, red the furthest
        .replace('#include <lights_physical_pars_fragment>', chunk.replace(from, `
          const vec3 through = vec3(0.24, 0.09, 0.05);
          vec3 soft = clamp((dot(geometryNormal, directLight.direction) + through) / ((1.0 + through) * (1.0 + through)), 0.0, 1.0) * directLight.color;
          reflectedLight.directDiffuse += soft * BRDF_Lambert(material.diffuseColor);`))
        // Corners are red, not grey
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n#ifdef USE_AOMAP\nreflectedLight.indirectDiffuse *= pow(vec3(max(ambientOcclusion, 0.02)), vec3(-0.25, 0.0, 0.03));\n#endif');
    };
    m.customProgramCacheKey = () => 'flesh';
  });
}

export function copyOf(material) {
  const how = kinds.get(material);
  if (!how) return material.clone();
  const m = how(material);
  m.color.copy(material.color);
  return m;
}
