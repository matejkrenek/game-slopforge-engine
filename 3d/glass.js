// Clear glass: clearGlass({ color, body: 0.12, ... }) = a MeshStandardMaterial for panes, or for pieces with corners that have `edge`, 1 where the glass is cut and looks green.
// What it mirrors is added to what is seen through it, so a reflection of a window or of the sun is as bright as it should be, and from the side it mirrors more. body = how much of its own colour covers what is behind it. A `map` with transparency is dirt on it.
import * as THREE from 'three';

export function clearGlass({ color = '#dcebe6', body = 0.1, edges = false, ...more } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, transparent: true, depthWrite: false, opacity: body, roughness: 0.04, metalness: 0, ...more });
  m.forceSinglePass = true;
  m.onBeforeCompile = s => {
    if (edges) {
      s.vertexShader = 'attribute float edge; varying float vEdge;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = edge;');
      s.fragmentShader = 'varying float vEdge;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor = mix(diffuseColor, vec4(0.16, 0.42, 0.34, 0.8), vEdge);');
    }
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{
  float facing = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), away = 1.0 - facing;
  float mirror = 0.05 + 0.75 * away * away * away * away * away, covers = diffuseColor.a + (1.0 - diffuseColor.a) * mirror;
  outgoingLight = (totalDiffuse * diffuseColor.a + totalSpecular) / max(covers, 0.001);
  diffuseColor.a = covers;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'glass' + edges;
  return m;
}
