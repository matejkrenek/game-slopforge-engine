// A better model of light, for games that ask for it. Nothing here runs and no shader is different until then:
//   const picture = createPicture(canvas, { lighting: true })
// 1. Shadows are sharp where a thing touches the ground and softer the further they fall. light.userData.size = how large a DirectionalLight looks from the ground, in radians (the sun is 0.0093)
// 2. Film tones that keep colours: bright red stays red instead of turning orange or white. Another `tone` of the picture turns them off
// 3. Reflections that go with the thing they are on: createReflections() below
import * as THREE from 'three';

const { ShaderChunk } = THREE;
const swap = (name, from, to) => { if (ShaderChunk[name].includes(from)) ShaderChunk[name] = ShaderChunk[name].replace(from, to); else console.warn(`lighting.js: another version of three.js, ${name} stays as it was`); };

// The radius of a shadow below zero = -(share of the map by which the edge widens over the whole depth of the map). Lamps without a size keep their usual shadows
const SOFT = `
	float softShadow( sampler2D map, vec2 mapSize, float wide, vec3 at ) {
		float turn = 6.2832 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), texel = 1.0 / mapSize.x;
		float reach = clamp( wide * at.z * 0.5, 2.0 * texel, 0.02 ), sum = 0.0, count = 0.0;
		for ( int i = 0; i < 12; i ++ ) {   // how far is what stands in the way
			float a = turn + float( i ) * 2.399963, d = unpackRGBAToDepth( textureLod( map, at.xy + vec2( cos( a ), sin( a ) ) * reach * sqrt( ( float( i ) + 0.5 ) / 12.0 ), 0.0 ) );
			if ( d < at.z ) { sum += d; count += 1.0; }
		}
		if ( count == 0.0 ) return 1.0;
		float edge = clamp( wide * ( at.z - sum / count ) * 0.5, 1.5 * texel, reach ), light = 0.0;
		for ( int i = 0; i < 24; i ++ ) {
			float a = turn + float( i ) * 2.399963;
			light += step( at.z, unpackRGBAToDepth( textureLod( map, at.xy + vec2( cos( a ), sin( a ) ) * edge * sqrt( ( float( i ) + 0.5 ) / 24.0 ), 0.0 ) ) );
		}
		return light / 24.0;
	}
`;

// The curve of Gran Turismo (Uchimura): straight in the middle, a short toe, a long shoulder. Two fifths of it by the brightest channel, which keeps the colour, the rest by each of them, which lets very bright light go white
const FILM = `
vec3 filmCurve( vec3 x ) {
	const float P = 1.0, a = 1.05, m = 0.22, l = 0.36, c = 1.38;
	float l0 = ( P - m ) * l / a, S0 = m + l0, S1 = m + a * l0, C2 = a * P / ( P - S1 );
	vec3 w0 = 1.0 - smoothstep( 0.0, m, x ), w2 = step( m + l0, x );
	return m * pow( x / m, vec3( c ) ) * w0 + ( m + a * ( x - m ) ) * ( 1.0 - w0 - w2 ) + ( P - ( P - S1 ) * exp( - C2 * ( x - S0 ) / P ) ) * w2;
}
vec3 CustomToneMapping( vec3 color ) {
	color = max( color * toneMappingExposure, 0.0 );
	float most = max( color.r, max( color.g, color.b ) ), high = filmCurve( vec3( most ) ).r;
	vec3 kept = mix( color / max( most, 1e-5 ) * high, vec3( high ), smoothstep( 1.5, 12.0, most ) );
	return clamp( mix( filmCurve( color ), kept, 0.4 ), 0.0, 1.0 );
}`;

// The last two texels of the surroundings, which nothing else uses, say where they were taken: whole 16 metres and the rest (half floats would be too rough), alpha = how high over the floor that was, 0 = not known.
// What a surface reflects from the floor is then found at its real place, so lines on a road run along the side of a car instead of being drawn on it
const PLACE = `
	vec3 fromPlace( vec3 way ) {
		ivec2 last = textureSize( envMap, 0 ) - 1;
		vec4 whole = texelFetch( envMap, last, 0 );
		if ( whole.a <= 0.0 || way.y > -0.004 ) return way;
		vec3 eye = whole.xyz * 16.0 + texelFetch( envMap, last - ivec2( 1, 0 ), 0 ).xyz, here = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz - eye;
		float high = here.y + whole.a;
		if ( high <= 0.0 ) return way;
		vec3 there = here - way * high / way.y;
		return mix( way, normalize( there ), smoothstep( 0.004, 0.03, - way.y ) );
	}
`;

let ready = false;
// Once for the page, before the first material is drawn
export function betterLight() {
  if (ready) return;
  ready = true;
  swap('shadowmap_pars_fragment', 'float getShadow(', SOFT + '\tfloat getShadow(');
  swap('shadowmap_pars_fragment', '#if defined( SHADOWMAP_TYPE_PCF )', '#if defined( SHADOWMAP_TYPE_PCF )\n\t\t\tif ( shadowRadius < 0.0 ) return mix( 1.0, softShadow( shadowMap, shadowMapSize, - shadowRadius, shadowCoord.xyz ), shadowIntensity );');
  swap('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', FILM);
  swap('envmap_physical_pars_fragment', 'vec3 getIBLRadiance(', `#ifdef ENVMAP_TYPE_CUBE_UV${PLACE}#endif\n\tvec3 getIBLRadiance(`);
  swap('envmap_physical_pars_fragment', 'envMapRotation * reflectVec, roughness', 'envMapRotation * fromPlace( reflectVec ), roughness');
}

// How wide edges of shadows get, by the size of the light. Every frame, because the range of a shadow may change
export function softEdges(light) {
  const { size } = light.userData, { camera } = light.shadow;
  if (size && light.isDirectionalLight) light.shadow.radius = -size * (camera.far - camera.near) / (camera.right - camera.left);
}

// Surroundings taken again and again from where the shiny thing is now, in pieces, so that no picture waits.
//   const around = createReflections(picture, scene, { of: [sky, ground], high: 0.6, before() {}, after() {} });
//   around.update(x, y, z) before picture.render(), with the floor under the thing. around.whole(x, y, z) takes all of it at once, which update() does by itself at the start and after a jump
// of = what is reflected, never the thing itself. Lamps of the scene shine on it as usual. before, after = around each piece, for what should not be seen there, such as the disc of the sun, which the lamp already is
// high = metres over the floor from which it is taken, sides = how many of the six sides are drawn in one picture
export const REFLECTED = 3;   // layer of what is reflected
const SIZE = 256;             // the same as in surroundings.js, otherwise every material would need another program
const JUMP = 50;              // metres after which what was taken is of no use, such as when a player is put back

export function createReflections(picture, scene, { of = [], high = 0.6, near = 0.1, far = 6000, sides = 6, before = null, after = null } = {}) {
  betterLight();
  const { renderer } = picture, cube = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType }), eye = new THREE.CubeCamera(near, far, cube), pmrem = new THREE.PMREMGenerator(renderer);
  const include = o => o.traverse(c => c.layers.enable(REFLECTED));
  of.forEach(include);
  scene.traverse(o => { if (o.isLight) o.layers.enable(REFLECTED); });
  eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem();
  for (const c of eye.children) c.layers.set(REFLECTED);
  // Writes where the surroundings were taken into their last two texels
  const place = new THREE.ShaderMaterial({ uniforms: { whole: { value: new THREE.Vector4() }, rest: { value: new THREE.Vector4() }, last: { value: 0 } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec4 whole, rest; uniform float last; void main() { gl_FragColor = gl_FragCoord.x > last ? whole : rest; }', depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), place), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), alone = new THREE.Scene();
  sheet.frustumCulled = false; alone.add(sheet);
  let side = 0, target = null;

  function draw(count) {
    const was = renderer.getRenderTarget(), fresh = scene.matrixWorldAutoUpdate, { autoUpdate, needsUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;   // shadows of the last picture are good enough
    before?.();
    for (let i = 0; i < count; i++) {
      renderer.setRenderTarget(cube, side++);
      renderer.render(scene, eye.children[side - 1]);
      scene.matrixWorldAutoUpdate = false;
    }
    after?.();
    scene.matrixWorldAutoUpdate = fresh;
    Object.assign(renderer.shadowMap, { autoUpdate, needsUpdate });
    renderer.setRenderTarget(was);
  }
  function put() {
    const { x, y, z } = eye.position, { whole, rest, last } = place.uniforms, w = v => Math.floor(v / 16), was = renderer.getRenderTarget();
    target = pmrem.fromCubemap(cube.texture, target);
    whole.value.set(w(x), w(y), w(z), high); rest.value.set(x - w(x) * 16, y - w(y) * 16, z - w(z) * 16, 1); last.value = target.width - 1;
    const { autoClear } = renderer;
    target.viewport.set(target.width - 2, target.height - 1, 2, 1); target.scissor.copy(target.viewport); target.scissorTest = true;
    renderer.autoClear = false;
    renderer.setRenderTarget(target); renderer.render(alone, flat);
    renderer.autoClear = autoClear;
    target.viewport.set(0, 0, target.width, target.height); target.scissor.copy(target.viewport); target.scissorTest = false;
    renderer.setRenderTarget(was);
    scene.environment = target.texture;   // always the same one, so materials do not look for their programs again
  }
  const stand = (x, y, z) => { eye.position.set(x, y + high, z); eye.updateMatrixWorld(true); side = 0; };
  return {
    include,
    update(x, y, z) {
      if (!target || Math.hypot(x - eye.position.x, z - eye.position.z) > JUMP) return this.whole(x, y, z);
      if (!side) stand(x, y, z);
      draw(Math.min(sides, 6 - side));
      if (side === 6) { put(); side = 0; }
    },
    whole(x, y, z) { stand(x, y, z); draw(6); put(); side = 0; },
    dispose() { cube.dispose(); target?.dispose(); pmrem.dispose(); place.dispose(); sheet.geometry.dispose(); if (scene.environment === target?.texture) scene.environment = null; }
  };
}
