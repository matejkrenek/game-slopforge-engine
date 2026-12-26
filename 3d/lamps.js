// Many small lamps in a building that stands still, with shadows. three.js would need a cube of pictures for each of them and there is no room for that in a material, so without this file their light goes through walls.
// What every lamp sees is drawn once, all of them into one picture, and materials of the building look there. In a fight it costs a look for each lamp that reaches a pixel, and a lamp behind a wall costs nothing more
//   const lamps = createLamps(scene, { around });  lamps.add(light);  m.wall = lamps.on(m.wall);      while a place is being built, before its materials are drawn
// light = a PointLight in `scene` that never moves. hangs: true = it hangs under a ceiling: it shines down and to the sides, the ceiling gets only what comes back from the room
// on(material) = a copy of it that knows these lamps. The copies of all places share their programs, so another place costs no shader
// around = light that has bounced from walls and floors, { map, box: [x0, z0, x1, z1], own }: a picture of the place from above. rgb = that light, a = how open the ground is there, 0 = right under a thing. own = share of the usual light from everywhere that stays
// bounced = a colour that light is multiplied by, white at first. It is painted once, so whoever dims or recolours the lamps later sets this too: lamps.bounced.setRGB(0.2, 0.02, 0.02) when only an alarm is left. It costs nothing
// Things that cast shadows are those with castShadow. The rest of the scene, such as people, is lit as before
// lightFromScene() and stage.prepare() draw the picture by themselves, stage.drop() throws it away
import * as THREE from 'three';
import { BACK } from './lights.js';

const SIDE = 512, WIDE = 2, NEAR = 0.12, HIGH = 0.02, MOST = 16;   // texels of the view straight down, tiles beside each other, m where a view begins, m a surface lies nearer than it is, lamps
const STEP = 1e-3;   // the number of a lamp travels in its `decay`, which every material gets anyway: 2.001 = the first one, 2 = not one of ours

// Written out one by one: with a loop around looks into a shadow map ANGLE (Chrome on Windows) marks every `if` around it FLATTEN, and all lamps are then computed for every pixel, also those behind walls and out of reach.
// It took 1.9 of 6.2 ms in the hospital. Extension WEBGL_debug_shaders shows what it made
const LOOKS = Array.from({ length: 6 }, (_, i) => { const [x, y] = [Math.cos, Math.sin].map(f => (f(i * 2.399963) * Math.sqrt((i + 0.5) / 6) * 0.011).toFixed(6)); return `
  uv = clamp( at + vec2( turned.x * ${x} - turned.y * ${y}, ( turned.y * ${x} + turned.x * ${y} ) / frame.w ), least, 1.0 - least );
  sum += textureLod( lampMap, vec3( ( tile + vec2( ( frame.x + uv.x ) / 3.0, frame.y + uv.y * frame.w ) ) / vec2( ${WIDE}.0, ${MOST / WIDE}.0 ), z ), 0.0 );`; }).join('');

const HEAD = `
uniform highp sampler2DShadow lampMap;
uniform sampler2D aroundMap;
uniform vec4 aroundBox;
uniform vec3 aroundTint;
uniform float aroundOwn, lampFar[ ${MOST} ], lampHangs[ ${MOST} ];
vec3 lampPlace, lampNormal;
// Where a point is in the picture of the lamp n, way = from the lamp to it: one view straight down, then four to the sides, of which there is only the lower half
float lampLit( float n, vec3 way, float far ) {
  vec3 a = abs( way );
  vec2 tile = vec2( mod( n, ${WIDE}.0 ), floor( n / ${WIDE}.0 ) ), at;
  float deep, dot_ = 1.0 / ${SIDE}.0, room = 0.0;
  vec4 frame;   // of the view in its tile, so that the edges of two views never mix
  if ( - way.y >= max( a.x, a.z ) ) { deep = - way.y; at = vec2( way.x, way.z ) / deep * 0.5 + 0.5; frame = vec4( 0.0, 0.0, 1.0, 1.0 ); }
  else {
    bool x = a.x > a.z;
    deep = x ? a.x : a.z;
    at = vec2( ( x ? way.z : way.x ) / deep * 0.5 + 0.5, min( way.y / deep, 0.0 ) + 1.0 );
    frame = vec4( 1.0 + ( x ? 0.0 : 1.0 ), ( ( x ? way.x : way.z ) > 0.0 ? 0.0 : 0.5 ), 1.0, 0.5 );
  }
  float z = ( far + ${NEAR} ) / ( far - ${NEAR} ) - 2.0 * far * ${NEAR} / ( ( far - ${NEAR} ) * max( deep - ${HIGH}, ${NEAR} ) );
  z = z * 0.5 + 0.5;
  float turn = 6.2832 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), sum = 0.0;
  vec2 turned = vec2( cos( turn ), sin( turn ) ), least = vec2( dot_, dot_ / frame.w ) * 1.5;
  vec2 uv;
${LOOKS}
  return sum / 6.0;
}
float lampShare( vec3 to, float decay ) {
  float n = floor( ( decay - 2.0 ) / ${STEP} + 0.5 ) - 1.0;
  if ( n < 0.0 ) return 1.0;
  int i = int( n );
  vec3 way = - ( vec4( to, 0.0 ) * viewMatrix ).xyz;
  float down = - way.y / length( way ), share = 1.0;
  if ( lampHangs[ i ] > 0.5 ) share *= smoothstep( -0.12, 0.35, down ) * ( 0.72 + 0.5 * down );
  return share > 0.0 ? share * lampLit( n, way + lampNormal * 0.03, lampFar[ i ] ) : 0.0;
}
`;
const FOUND = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const begin = THREE.ShaderChunk.lights_fragment_begin;
if (!begin.includes(FOUND)) console.warn('lamps.js: another version of three.js, lamps shine through walls');
// Before the lamps: where this pixel is. After all light: what bounced around the place
const BEGIN = `
lampPlace = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz;
lampNormal = normalize( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz );
` + begin.replaceAll(FOUND, `${FOUND}
    if ( directLight.visible && dot( geometryNormal, directLight.direction ) > ${BACK} ) { directLight.color *= lampShare( pointLight.position - geometryPosition, pointLight.decay ); directLight.visible = directLight.color != vec3( 0.0 ); }`);
const END = `#include <lights_fragment_end>
{
  vec2 at = ( lampPlace.xz + lampNormal.xz * 0.2 - aroundBox.xy ) / ( aroundBox.zw - aroundBox.xy );
  vec4 around = textureLod( aroundMap, at, 0.0 );
  float free = mix( around.a, 1.0, smoothstep( 0.0, 0.9, lampPlace.y ) );
  vec3 more = around.rgb * aroundTint * free;
  reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * aroundOwn * free + more * ( 1.0 - 0.25 * lampNormal.y ) * BRDF_Lambert( material.diffuseColor );
  reflectedLight.indirectSpecular *= clamp( 0.12 + dot( more, vec3( 0.3 ) ), 0.0, 1.3 );
}`;

const DEPTHS = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, fog: false });
const OPEN = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); OPEN.needsUpdate = true;
export function createLamps(scene, { around = null } = {}) {
  const list = [], fill = v => new Array(MOST).fill(v), uniforms = {
    lampMap: { value: null }, aroundMap: { value: around?.map ?? OPEN }, aroundBox: { value: new THREE.Vector4(...around?.box ?? [0, 0, 1, 1]) }, aroundOwn: { value: around?.own ?? 1 }, aroundTint: { value: new THREE.Color(1, 1, 1) },
    lampFar: { value: fill(1) }, lampHangs: { value: fill(0) }
  };
  let target = null;
  const picture = () => {
    const depth = new THREE.DepthTexture(SIDE * 3 * WIDE, SIDE * MOST / WIDE, THREE.UnsignedShortType);
    depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
    return new THREE.WebGLRenderTarget(depth.image.width, depth.image.height, { format: THREE.RedFormat, depthTexture: depth, generateMipmaps: false });
  };
  // Exists from the beginning, so that a material never asks for a picture that is not there
  target = picture(); uniforms.lampMap.value = target.depthTexture;
  const lamps = scene.userData.lamps = {
    bounced: uniforms.aroundTint.value,
    add(light, { hangs = false } = {}) {
      if (list.length === MOST) { console.warn(`lamps.js: more than ${MOST} lamps, this one shines through walls`); return light; }
      const i = list.push(light) - 1;
      light.decay = 2 + (i + 1) * STEP; uniforms.lampFar.value[i] = light.distance; uniforms.lampHangs.value[i] = hangs ? 1 : 0;
      return light;
    },
    on(material) {
      if (!material.isMeshStandardMaterial) return material;
      const m = material.clone(), { onBeforeCompile, defines } = material, key = material.customProgramCacheKey();
      m.defines = { ...defines };   // clone() forgets those that are not its own, such as the grain of close.js
      m.onBeforeCompile = (s, renderer) => {
        onBeforeCompile.call(material, s, renderer);
        Object.assign(s.uniforms, uniforms);
        s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${HEAD}`).replace('#include <lights_fragment_begin>', BEGIN).replace('#include <lights_fragment_end>', END);
      };
      m.customProgramCacheKey = () => 'lamps ' + key;
      return m;
    },
    // Draws what the lamps see, a part at a time. Only what casts shadows is asked
    *draw(renderer) {
      const eye = new THREE.PerspectiveCamera(90, 1, NEAR, 10), bare = new THREE.Scene(), way = new THREE.Vector3();
      const things = [];
      scene.updateMatrixWorld(true);
      scene.traverseVisible(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.castShadow && o.material.visible) things.push(o); });
      // Stand-ins with the same shapes, so nothing in the place itself is touched
      for (const o of things) { const twin = new THREE.Mesh(o.geometry, DEPTHS); twin.matrixAutoUpdate = false; twin.matrix.copy(o.matrixWorld); bare.add(twin); }
      const VIEWS = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
      for (let n = 0; n < list.length; n++) {
        const light = list[n], x = n % WIDE * SIDE * 3, y = Math.floor(n / WIDE) * SIDE, was = renderer.getRenderTarget(), { autoClear } = renderer, { needsUpdate } = renderer.shadowMap;
        light.getWorldPosition(eye.position);
        renderer.shadowMap.needsUpdate = false; renderer.autoClear = false;
        VIEWS.forEach(([a, b, c], i) => {
          // Camera whose picture has the axes that lampLit() expects: right = +x or +z, up = +y, for the view down up = +z. Such axes are mirrored for some of them, both sides are drawn anyway
          const side = i > 0, far = light.distance, right = side ? a ? [0, 0, 1] : [1, 0, 0] : [1, 0, 0], up = side ? [0, 1, 0] : [0, 0, 1];
          eye.projectionMatrix.set(1, 0, 0, 0, 0, side ? 2 : 1, side ? -1 : 0, 0, 0, 0, -(far + NEAR) / (far - NEAR), -2 * far * NEAR / (far - NEAR), 0, 0, -1, 0);
          eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
          eye.matrixAutoUpdate = false; eye.matrixWorldAutoUpdate = false;
          eye.matrixWorld.set(right[0], up[0], -a, eye.position.x, right[1], up[1], -b, eye.position.y, right[2], up[2], -c, eye.position.z, 0, 0, 0, 1);
          eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
          const view = side ? [x + SIDE * (a ? 1 : 2), y + (a + c > 0 ? 0 : SIDE / 2), SIDE, SIDE / 2] : [x, y, SIDE, SIDE];
          target.viewport.set(...view); target.scissor.set(...view); target.scissorTest = true;
          renderer.setRenderTarget(target); renderer.clear(false, true, false);
          renderer.render(bare, eye);
        });
        renderer.autoClear = autoClear; renderer.shadowMap.needsUpdate = needsUpdate; renderer.setRenderTarget(was);
        yield;
      }
      bare.clear();
    },
    dispose() { target?.depthTexture.dispose(); target?.dispose(); target = null; if (around?.map) around.map.dispose(); }
  };
  return lamps;
}
