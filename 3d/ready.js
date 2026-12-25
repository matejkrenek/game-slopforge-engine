// Everything the graphics card needs before a thing is drawn for the first time, made in small pieces, so that no picture of the page has to wait for it:
// programs of materials are made in the background and asked about only when they are done, large pictures go to the card a few rows at a time.
//   const ready = createReady(renderer);   await ready.programs(pairs, camera, scene, target);   await ready.textures(list);   await ready.shapes(meshes);
//   ready.release({ textures, geometries }) takes them off the card again. They stay in the memory of the page, so the next time they only go there once more
import * as THREE from 'three';
import { breath } from './surfaces.js';

const SHARE = 0.3, LEAST = 3, MOST = 8;      // of the time between two pictures of the page our work may take, ms at least and at most
const STEP = 2 ** 20, RATE = 2 ** 19;        // bytes sent at once (128 rows of a 2048 picture), bytes for each ms between two pictures of the page
const GENTLE = 6;                             // ms, a longer time between two pictures does not mean more bytes for what nobody waits for: often it is long just because of them
const PATIENCE = 20000;                      // ms, a program that is not done by then is waited for in the ordinary way

// One budget for everybody, also for more renderers on one page: they share the card and the page
let gap = 8, used = 0, next = null, sending = Promise.resolve();
const rest = () => next ??= (async () => {
  const from = performance.now();
  await breath();
  gap = Math.min(16, Math.max(4, 0.7 * gap + 0.3 * (performance.now() - from)));
  used = 0; next = null;
})();
const spend = share => { used += share; return used < 1 ? undefined : rest(); };
// Does a piece of work and waits when there was enough of it for this picture of the page
const piece = work => { const from = performance.now(); work(); return spend((performance.now() - from) / Math.min(MOST, Math.max(LEAST, gap * SHARE))); };
const sent = (bytes, gentle) => spend(bytes / (RATE * (gentle ? Math.min(GENTLE, gap) : gap)));

export function createReady(renderer) {
  const gl = renderer.getContext(), { properties, state } = renderer, asked = new WeakSet(), filled = new WeakMap();   // filled = version of the picture that is in a texture of the card. Textures with different settings have one picture, each is sent on its own

  // Names of its inputs are read now. That is what makes the first drawing wait, even for a program that is done
  async function link() {
    const late = performance.now() + PATIENCE;
    for (;;) {
      const waiting = renderer.info.programs.filter(p => !asked.has(p));
      if (!waiting.length) return;
      let some = false;
      for (const p of waiting) {
        if (!p.isReady() && performance.now() < late) continue;
        some = true; asked.add(p);
        await piece(() => { p.getUniforms(); p.getAttributes(); });
      }
      if (!some) await rest();
    }
  }

  const has = t => properties.get(t).__version === t.version;
  const bytesOf = ({ image }) => (image?.width ?? 0) * (image?.height ?? 0) * 4;
  // A picture drawn by code, its canvas
  const drawing = ({ image }) => typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement && !!image.getContext('2d');
  // Rows of a picture can be sent on their own only when it is a plain one
  const plain = t => {
    const { image } = t;
    if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.internalFormat || t.flipY && !drawing(t) || t.premultiplyAlpha || t.mipmaps.length || t.isCubeTexture || t.isVideoTexture || t.isCompressedTexture || t.isData3DTexture || t.isDataArrayTexture) return false;
    if (Math.max(image.width, image.height) > renderer.capabilities.maxTextureSize) return false;
    return drawing(t) || (t.isDataTexture ? image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray : typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap);
  };
  async function rows(t, gentle) {
    const { source, image } = t, { width, height } = image, many = Math.max(1, Math.floor(STEP / (width * 4)));
    source.dataReady = false;   // three.js makes only the room for it
    try { renderer.initTexture(t); } finally { source.dataReady = true; }
    const mine = properties.get(t), its = properties.get(source), { version } = t, there = mine.__webglTexture;
    if (filled.get(there) === source.version) return;   // another one with the same settings was here first
    mine.__version = its.__version = -1;   // when it is drawn meanwhile, three.js sends it whole
    const pen = drawing(t) ? image.getContext('2d') : null;
    const stale = () => mine.__version !== -1 || t.version !== version || mine.__webglTexture !== there;
    const bind = () => { state.activeTexture(gl.TEXTURE0); state.bindTexture(gl.TEXTURE_2D, mine.__webglTexture); };
    for (let y = 0; y < height; y += many) {
      if (stale()) return;
      its.__version = -1;   // another one with the same picture may have been sent
      const n = Math.min(many, height - y);
      const drawn = pen?.getImageData(0, y, width, n).data;
      bind();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!pen && t.flipY); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      if (pen) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, t.flipY ? height - y - n : y, width, n, gl.RGBA, gl.UNSIGNED_BYTE, drawn);
      else if (t.isDataTexture) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, n, gl.RGBA, gl.UNSIGNED_BYTE, image.data, y * width * 4);
      else {
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, n, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      }
      await sent(n * width * 4, gentle);
    }
    if (stale()) return;
    if (t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter) { bind(); gl.generateMipmap(gl.TEXTURE_2D); }
    mine.__version = version; its.__version = source.version; filled.set(there, source.version);
    t.onUpdate?.(t);
  }

  // Draws nothing of a shape, but three.js sends it to the card for that. What listens to `dispose` of a picture and of a shape is learned from the first ones:
  // dispose() would throw them away in all renderers of the page, and places of more stages share many of them
  let tools = null;
  function toolsOf() {
    if (tools) return tools;
    const into = new THREE.WebGLRenderTarget(1, 1), material = new THREE.ShaderMaterial({ colorWrite: false, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position, 1.0); }', fragmentShader: 'void main() {}' });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material), scene = new THREE.Scene(), camera = new THREE.Camera(), picture = new THREE.DataTexture(new Uint8Array(4), 1, 1), first = mesh.geometry;
    mesh.frustumCulled = false; scene.add(mesh);
    tools = { into, mesh, scene, camera, picture: null, shape: null };
    picture.needsUpdate = true;
    picture.addEventListener = (type, fn) => { tools.picture = fn; };
    renderer.initTexture(picture);
    first.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    first.addEventListener = (type, fn) => { tools.shape = fn; };
    send(first);
    tools.picture({ target: picture }); tools.shape({ target: first });
    return tools;
  }
  function send(geometry) {
    const { into, mesh, scene, camera } = tools, before = renderer.getRenderTarget(), { start, count } = geometry.drawRange;
    mesh.geometry = geometry; geometry.setDrawRange(0, 0);
    renderer.setRenderTarget(into);
    try { renderer.render(scene, camera); } finally { renderer.setRenderTarget(before); geometry.setDrawRange(start, count); }
  }
  const weigh = geometry => [geometry.index, ...Object.values(geometry.attributes)].reduce((n, a) => n + ((a?.array ?? a?.data?.array)?.byteLength ?? 0), 0);

  // Programs of these do not know the lights, but three.js would make another one for every number of lights in the scene. A material that more places share, such as the one that draws only depths,
  // would then be drawn with a program that is not done yet, and the picture waits for it: half a second on some cards
  const DARK = new THREE.Scene(), blind = m => m.isMeshDepthMaterial || m.isMeshDistanceMaterial || m.isShaderMaterial && !m.lights && !m.fog;

  return {
    // Any other work, cut into pieces: for (...) await ready.piece(() => ...)
    piece,
    // pairs = [[a mesh, its material], ...], target = what it is drawn into, null = the page
    async programs(pairs, camera, scene, target) {
      const one = [], stand = { traverse: fn => one.forEach(fn), traverseVisible() {} };   // stands for a scene with nothing but that one mesh
      for (const [mesh, material] of pairs) {
        one[0] = mesh.material === material ? mesh : Object.create(mesh, { material: { value: material } });
        await piece(() => {
          const before = renderer.getRenderTarget();
          renderer.setRenderTarget(target);
          try { renderer.compile(stand, camera, blind(material) ? DARK : scene); } finally { renderer.setRenderTarget(before); }
          properties.get(material).__version = material.version;   // three.js would look for the program again at the first drawing and could choose another one
        });
      }
      await link();
    },
    // Only one list goes at a time, so that they do not add up. gentle = nobody waits for them
    textures(list, gentle = false) {
      const run = async () => {
        for (const t of list) {
          if (has(t)) continue;
          if (t.image && bytesOf(t) > STEP && plain(t)) await rows(t, gentle);
          else { renderer.initTexture(t); await sent(bytesOf(t), gentle); }
        }
      };
      return sending = sending.catch(() => {}).then(run);
    },
    // Shapes of things, otherwise all of them go to the card in the first picture. Not those with bones
    async shapes(meshes) {
      const list = new Set(meshes.filter(o => o.isMesh && !o.isSkinnedMesh && o.visible && [o.material].flat().some(m => m.visible) && o.geometry.attributes.position).map(o => o.geometry));
      const { mesh, camera, scene, into } = toolsOf();
      await this.programs([[mesh, mesh.material]], camera, scene, into);
      for (const geometry of list) { send(geometry); await sent(weigh(geometry), true); }
    },
    release({ textures = [], geometries = [] }) {
      const { picture, shape } = toolsOf();
      for (const t of textures) { if (!properties.get(t).__webglInit) continue; picture({ target: t }); properties.get(t.source).__version = -1; }
      for (const g of geometries) shape({ target: g });
    }
  };
}
