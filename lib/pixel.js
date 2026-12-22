// 3D + pixel art look: the model has flat shading with texels and is drawn in low resolution with outlines and dithering. The surroundings stay sharp
import * as THREE from 'three';

const ramp = (...steps) => {
  const t = new THREE.DataTexture(new Uint8Array(steps), steps.length, 1, THREE.RedFormat);
  t.needsUpdate = true;
  return t;
};
const SOFT = ramp(70, 70, 135, 200, 255), HARD = ramp(40, 90, 90, 190, 255);
const TEXELS = 16;   // texture squares per unit of length

// Model material -> pixel material. Models keep using ordinary materials, the conversion happens only here.
function convert(src) {
  if (src.isMeshBasicMaterial) return src;
  const metal = src.metalness > 0.5;
  const m = new THREE.MeshToonMaterial({ color: src.color, side: src.side, gradientMap: metal ? HARD : SOFT });
  m.flatShading = src.flatShading;
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTexel;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTexel = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)) * ${TEXELS}.0 + 0.013;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTexel;
        float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = hash(floor(vTexel) + 40.0);
        diffuseColor.rgb *= grain < 0.16 ? 0.74 : grain > 0.88 ? 1.22 : 1.0;`)
      .replace('#include <opaque_fragment>', `${metal ? `
        float shine = normal.y * 0.8 + normal.x * 0.45;
        outgoingLight += diffuseColor.rgb * (step(0.62, shine) * 0.55 + step(0.86, shine) * 0.9);` : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'pixel' + metal;
  m.userData.metal = metal;
  return m;
}
export function pixelate(root) {
  const done = new Map();
  root.traverse(o => {
    if (!o.isMesh || o.userData.pixel) return;
    if (!done.has(o.material)) done.set(o.material, convert(o.material));
    o.material = done.get(o.material);
    o.userData.pixel = true;
  });
}

const composite = {
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D color, normals, depth;
    uniform vec2 size;
    uniform float px, near, far;
    float dist(ivec2 p) {
      float z = texelFetch(depth, clamp(p, ivec2(0), ivec2(size) - 1), 0).x;
      return near * far / (far - z * (far - near));
    }
    vec3 norm(ivec2 p) { return texelFetch(normals, clamp(p, ivec2(0), ivec2(size) - 1), 0).xyz * 2.0 - 1.0; }
    float bayer(ivec2 p) {
      int x = p.x & 3, y = p.y & 3, v = x ^ y;
      return float(((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y & 2) >> 1)) / 16.0 - 0.47;
    }
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy / px);
      float d = dist(p);
      if (d > far * 0.9) discard;
      vec4 texel = texelFetch(color, p, 0);
      vec3 c = texel.rgb / max(texel.a, 0.01);
      c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
      // fewer shades, a checkerboard dither between them
      float l = max(max(c.r, c.g), c.b), n = 11.0;
      float q = floor(l * n + 0.5 + bayer(p) * 0.55) / n;
      c *= q / max(l, 0.001);
      float gap = 0.0, crease = 0.0;
      vec3 here = norm(p);
      for (int i = 0; i < 4; i++) {
        ivec2 o = p + ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1))[i];
        float e = dist(o) - d;
        gap = max(gap, e);
        if (i == 0 || i == 3) if (abs(e) < 0.12) crease = max(crease, 1.0 - dot(here, norm(o)));
      }
      if (gap > 0.16) c = c * c * 0.3 + vec3(0.03, 0.02, 0.07);
      else if (crease > 0.55) c *= 0.68;
      gl_FragColor = vec4(c, texel.a);
    }`
};

// fixed = pixel size in canvas points; without it by height
export function createPixelRenderer(renderer, scene, camera, world, fixed) {
  const target = depth => new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    ...(depth ? { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) } : { type: THREE.HalfFloatType })
  });
  const color = target(false), shape = target(true);
  const normals = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  const uniforms = {
    color: { value: color.texture }, normals: { value: shape.texture }, depth: { value: shape.depthTexture },
    size: { value: new THREE.Vector2() }, px: { value: 1 }, near: { value: camera.near }, far: { value: camera.far }
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...composite, uniforms, transparent: true, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false;
  const screen = new THREE.Scene().add(quad), over = new THREE.Scene(), full = new THREE.Vector2();
  let on = true, wire = false;
  // Particles and trails (lib/fx.js): same pixels, but no outlines
  const sparks = target(false);
  const glow = new THREE.Mesh(quad.geometry, new THREE.ShaderMaterial({
    uniforms: { color: { value: sparks.texture }, px: uniforms.px }, depthTest: false, depthWrite: false, vertexShader: composite.vertexShader,
    fragmentShader: `uniform sampler2D color; uniform float px;
      void main() { vec4 c = texelFetch(color, ivec2(gl_FragCoord.xy / px), 0); if (c.a < 0.5) discard; gl_FragColor = c; }`
  }));
  glow.frustumCulled = false;
  const front = new THREE.Scene().add(glow);
  let fx = null;
  // Wireframe: a dark fill hides the back edges, a triangle mesh goes over it
  const fill = new THREE.MeshBasicMaterial({ color: '#2b2b2b', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const lines = new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.4 });

  function resize() {
    renderer.getDrawingBufferSize(full);
    const px = on ? fixed ?? Math.max(2, Math.round(full.y / 240)) : 1;
    uniforms.px.value = px;
    uniforms.size.value.set(Math.ceil(full.x / px), Math.ceil(full.y / px));
    for (const t of [color, shape, sparks]) t.setSize(uniforms.size.value.x, uniforms.size.value.y);
  }
  // joints (layer 1), the skeleton and rotation rings stay sharp and on top
  function overlay() {
    scene.background = null;
    camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.render(over, camera);
  }
  function renderWire() {
    const { background } = scene;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    renderer.autoClear = renderer.shadowMap.autoUpdate = false;
    renderer.clearDepth();
    scene.background = null;
    world.forEach(o => { o.visible = false; });
    for (const m of [fill, lines]) {
      scene.overrideMaterial = m;
      renderer.render(scene, camera);
    }
    scene.overrideMaterial = null;
    overlay();
    world.forEach(o => { o.visible = true; });
    scene.background = background;
    renderer.autoClear = renderer.shadowMap.autoUpdate = true;
  }
  function render(model) {
    if (wire) return renderWire();
    const { background } = scene;
    // the model in low resolution, without surroundings
    scene.background = null;
    renderer.setClearColor(0, 0);
    world.forEach(o => { o.visible = false; });
    renderer.setRenderTarget(color);
    renderer.render(scene, camera);
    // its depth and normals for the outlines
    renderer.shadowMap.autoUpdate = false;
    scene.overrideMaterial = normals;
    renderer.setRenderTarget(shape);
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    if (fx) {
      renderer.setRenderTarget(sparks);
      renderer.render(fx, camera);
    }
    // sharp surroundings, the shadow is already computed
    renderer.setRenderTarget(null);
    scene.background = background;
    world.forEach(o => { o.visible = true; });
    model.visible = false;
    renderer.render(scene, camera);
    model.visible = true;
    renderer.autoClear = false;
    renderer.render(screen, camera);
    if (fx) renderer.render(front, camera);
    overlay();
    renderer.autoClear = true;
    scene.background = background;
    renderer.shadowMap.autoUpdate = true;
  }
  // Compiles the shaders ahead, exactly as render uses them later
  function compile(object) {
    renderer.setRenderTarget(color);
    renderer.compile(object, camera, scene);
    renderer.setRenderTarget(null);
  }
  return {
    over, resize, render, compile,
    setFx(effects) { fx = effects.scene; effects.uniforms.modelDepth.value = shape.depthTexture; },
    setOn(v) { on = v; resize(); }, setWire(v) { wire = v; }
  };
}
