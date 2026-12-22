// Picture of a world: low resolution, outlines and fewer shades like lib/pixel.js, but in one pass and with outlines that work from far away
import * as THREE from 'three';

// fixed = pixel size in canvas points; without it by height
export function createImage(renderer, scene, camera, fixed) {
  const target = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const uniforms = { color: { value: target.texture }, depth: { value: target.depthTexture }, size: { value: new THREE.Vector2() }, px: { value: 1 }, near: { value: 1 }, far: { value: 1 }, soft: { value: 0 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D color, depth; uniform vec2 size; uniform float px, near, far, soft;
      // inverse distance: on a flat surface it grows evenly, so a jump = a real edge
      float inv(ivec2 p) { float z = texelFetch(depth, clamp(p, ivec2(0), ivec2(size) - 1), 0).x; return (far - z * (far - near)) / (near * far); }
      float bayer(ivec2 p) { int x = p.x & 3, y = p.y & 3, v = x ^ y; return float(((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y & 2) >> 1)) / 16.0 - 0.47; }
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy / px);
        vec4 texel = texelFetch(color, p, 0);
        if (texel.a < 0.5) discard;
        vec3 c = pow(clamp(texel.rgb, 0.0, 1.0), vec3(1.0 / 2.2));
        float w = inv(p), d = 1.0 / w;
        float l = max(max(c.r, c.g), c.b), q = floor(l * 13.0 + 0.5 + bayer(p) * 0.5 * (1.0 - soft)) / 13.0;
        if (soft < 0.5) c *= q / max(l, 0.001);
        float a = inv(p + ivec2(1, 0)) + inv(p - ivec2(1, 0)), b = inv(p + ivec2(0, 1)) + inv(p - ivec2(0, 1));
        float jump = 2.0 * d * (1.0 - min(a, b) / (2.0 * w));
        c = mix(c, c * c * 0.35 + vec3(0.03, 0.02, 0.06), smoothstep(0.3, 0.75, jump / (1.0 + d * 0.012)) * 0.85);
        gl_FragColor = vec4(c, 1.0);
      }`
  }));
  quad.frustumCulled = false;
  const screen = new THREE.Scene().add(quad), full = new THREE.Vector2();
  let on = true;
  function resize() {
    renderer.getDrawingBufferSize(full);
    const px = on ? fixed ?? Math.max(2, Math.round(full.y / 330)) : 1;
    uniforms.px.value = px;
    uniforms.soft.value = on ? 0 : 1;
    uniforms.size.value.set(Math.ceil(full.x / px), Math.ceil(full.y / px));
    target.setSize(uniforms.size.value.x, uniforms.size.value.y);
  }
  return {
    resize, setOn(v) { on = v; resize(); },
    render(over) {
      const { background } = scene;
      uniforms.near.value = camera.near;
      uniforms.far.value = camera.far;
      scene.background = null;
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      over.background = background;
      renderer.render(over, camera);   // background only
      over.background = null;
      scene.background = background;
      renderer.autoClear = false;
      renderer.render(screen, camera);
      renderer.render(over, camera);   // markers on top
      renderer.autoClear = true;
    }
  };
}
