// Everything the graphics card needs before a thing is drawn for the first time, made in small pieces, so that no picture of the page has to wait for it:
// programs of materials are made in the background and asked about only when they are done, large pictures go to the card a few rows at a time.
//   const ready = createReady(renderer);   await ready.programs(pairs, camera, scene, target);   await ready.textures(list);
import * as THREE from 'three';
import { breath } from './surfaces.js';

const SHARE = 0.3, LEAST = 3, MOST = 8;      // of the time between two pictures of the page our work may take, ms at least and at most
const STEP = 2 ** 20, RATE = 2 ** 19;        // bytes sent at once (128 rows of a 2048 picture), bytes for each ms between two pictures of the page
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
const sent = bytes => spend(bytes / (RATE * gap));

export function createReady(renderer) {
  const gl = renderer.getContext(), { properties, state } = renderer, asked = new WeakSet();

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
  // Rows of a picture can be sent on their own only when it is a plain one
  const plain = t => {
    const { image } = t;
    if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.internalFormat || t.flipY || t.premultiplyAlpha || t.mipmaps.length || t.isCubeTexture || t.isVideoTexture || t.isCompressedTexture || t.isData3DTexture || t.isDataArrayTexture) return false;
    if (Math.max(image.width, image.height) > renderer.capabilities.maxTextureSize || properties.get(t.source).__version === t.source.version) return false;
    return t.isDataTexture ? image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray : typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap;
  };
  async function rows(t) {
    const { source, image } = t, { width, height } = image, many = Math.max(1, Math.floor(STEP / (width * 4)));
    source.dataReady = false;   // three.js makes only the room for it
    try { renderer.initTexture(t); } finally { source.dataReady = true; }
    const mine = properties.get(t), its = properties.get(source), { version } = t;
    mine.__version = its.__version = -1;   // when it is drawn meanwhile, three.js sends it whole
    const stale = () => its.__version !== -1 || t.version !== version || !mine.__webglTexture;
    const bind = () => { state.activeTexture(gl.TEXTURE0); state.bindTexture(gl.TEXTURE_2D, mine.__webglTexture); };
    for (let y = 0; y < height; y += many) {
      if (stale()) return;
      const n = Math.min(many, height - y);
      bind();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      if (t.isDataTexture) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, n, gl.RGBA, gl.UNSIGNED_BYTE, image.data, y * width * 4);
      else {
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, n, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      }
      await sent(n * width * 4);
    }
    if (stale()) return;
    if (t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter) { bind(); gl.generateMipmap(gl.TEXTURE_2D); }
    mine.__version = version; its.__version = source.version;
    t.onUpdate?.(t);
  }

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
          try { renderer.compile(stand, camera, scene); } finally { renderer.setRenderTarget(before); }
          properties.get(material).__version = material.version;   // three.js would look for the program again at the first drawing and could choose another one
        });
      }
      await link();
    },
    // Only one list goes at a time, so that they do not add up
    textures(list) {
      const run = async () => {
        for (const t of list) {
          if (has(t)) continue;
          if (t.image && bytesOf(t) > STEP && plain(t)) await rows(t);
          else { renderer.initTexture(t); await sent(bytesOf(t)); }
        }
      };
      return sending = sending.catch(() => {}).then(run);
    }
  };
}
