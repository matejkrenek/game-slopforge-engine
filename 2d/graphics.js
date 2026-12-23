// Drawing of a 2D game: WebGL2, one draw call per layer, tens of thousands of sprites and shapes per frame. Coordinates are game pixels, y goes down
import { canvasOf, drawText, FONTS, measure } from '../ui/pixels.js';
import { edgeOf, frameCount, onSprite, picture, spriteOf } from './sprites.js';

const WORDS = 16, SHAPE = { sprite: 0, rect: 1, disc: 2, ring: 3, glow: 4 }, TAU = Math.PI * 2;
const VERT = `#version 300 es
layout(location=0) in vec4 box; layout(location=1) in vec4 turn; layout(location=2) in vec4 uv; layout(location=3) in vec4 tint; layout(location=4) in vec4 flash; layout(location=5) in vec2 more;
uniform vec2 view, cam, texSize; uniform float zoom, px, snap;
out vec2 at, tex; out vec4 color, white; flat out vec4 arc, kind, inside; flat out vec2 size;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1), v = corner - 0.5, half_ = view * 0.5;
  vec2 mid = (box.xy - cam) * zoom + half_, full = box.zw * zoom;
  if (snap > 0.5) { vec2 odd = turn.y == 0.0 ? abs(full) * 0.5 : vec2(0.0); mid = floor(mid - odd + 0.5) + odd; }
  vec2 p = v * full;
  p = vec2(p.x * turn.x - p.y * turn.y, p.x * turn.y + p.y * turn.x) + mid;
  gl_Position = vec4(p.x / half_.x - 1.0, 1.0 - p.y / half_.y, 0.0, 1.0);
  at = v * 2.0; tex = (uv.xy + corner * uv.zw) / texSize; inside = vec4(min(uv.xy, uv.xy + uv.zw) + 0.5, max(uv.xy, uv.xy + uv.zw) - 0.5) / texSize.xyxy; color = tint; white = flash; arc = uv; kind = vec4(turn.zw, more); size = full * px;
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 at, tex; in vec4 color, white; flat in vec4 arc, kind, inside; flat in vec2 size;
uniform sampler2D atlas; uniform float snap;
out vec4 result;
float bayer(ivec2 p) { int x = p.x & 3, y = p.y & 3, v = x ^ y; return float(((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y & 2) >> 1)) / 16.0; }
void main() {
  vec4 c = vec4(1.0);
  // Mirrored and turned pictures would reach one pixel past their edge, where the atlas may keep something of a picture that was there before
  if (kind.x < 0.5) c = texture(atlas, snap > 0.5 ? clamp(tex, inside.xy, inside.zw) : tex);
  else if (kind.x > 1.5) {
    float d = length(at), soft = snap > 0.5 ? 0.0001 : 3.0 / max(size.x, 1.0);
    if (kind.x > 3.5) { float a = pow(max(0.0, 1.0 - d), 2.0); c.a = snap > 0.5 ? floor(a * 7.0 + bayer(ivec2(gl_FragCoord.xy))) / 7.0 : a; }
    else {
      c.a = 1.0 - smoothstep(1.0 - soft, 1.0, d);
      if (kind.x > 2.5) {
        c.a *= smoothstep(1.0 - kind.y - soft, 1.0 - kind.y, d);
        if (arc.y < 6.283) { float w = mod(atan(at.y, at.x) - arc.x, 6.2831853); if (w > arc.y) discard; }
      }
    }
  }
  c *= color;
  if (c.a < 0.004) discard;
  c.rgb = mix(c.rgb, white.rgb, white.a);
  result = vec4(c.rgb * c.a, c.a * (1.0 - kind.z));
}`;
const FULL = `#version 300 es
out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;
const BLUR = `#version 300 es
precision highp float; in vec2 uv; out vec4 result; uniform sampler2D image; uniform vec2 way; uniform float cut;
void main() {
  vec3 s = vec3(0.0); float w[5] = float[](0.227, 0.194, 0.121, 0.054, 0.016);
  for (int i = -4; i <= 4; i++) { vec3 c = texture(image, uv + way * float(i)).rgb; float l = max(c.r, max(c.g, c.b)); s += c * (cut > 0.0 ? smoothstep(cut, 1.0, l) : 1.0) * w[abs(i)]; }
  result = vec4(s, 1.0);
}`;
// The world as a ball: distances from the middle are measured along its surface. What is squeezed at its edge is an average of a few places
const GLOBE = `#version 300 es
precision highp float; out vec4 result; uniform sampler2D image; uniform vec2 view, big, drift; uniform float r, px, snap, air; uniform vec3 rim, sky;
float bayer(ivec2 p) { int x = p.x & 3, y = p.y & 3, v = x ^ y; return float(((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y & 2) >> 1)) / 16.0; }
float flat_(float v) { return snap > 0.5 ? floor(v * 9.0 + bayer(ivec2(gl_FragCoord.xy))) / 9.0 : v; }
float chance(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 at(vec2 p) { vec2 q = big * 0.5 + p; return snap > 0.5 ? texelFetch(image, ivec2(clamp(floor(q), vec2(0.0), big - 1.0)), 0).rgb : texture(image, q / vec2(textureSize(image, 0))).rgb; }
void main() {
  vec2 p = gl_FragCoord.xy - view * 0.5; float d = length(p), t = d / r;
  if (t >= 1.0) {
    vec2 s = floor(p / px + drift); float star = chance(s);
    vec3 c = sky + (star > 0.9965 ? vec3(0.35 + 0.5 * fract(star * 7919.0)) : vec3(0.0));
    result = vec4(mix(c, rim, flat_(air * 0.75 * exp((1.0 - t) * 22.0))), 1.0);
    return;
  }
  float along = t < 0.02 ? 1.0 : asin(t) / t, more = min(12.0, 1.0 / sqrt(1.0 - t * t)) - 1.0;
  vec2 way = d > 0.0 ? p / d : vec2(0.0);
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += at(p * along + way * more * (float(i) - 1.5) * 0.25);
  c *= 0.25 * (1.0 - 0.6 * flat_(pow(t, 5.0)));
  result = vec4(mix(c, rim, flat_(air * 0.65 * pow(t, 14.0))), 1.0);
}`;
const LAST = `#version 300 es
precision highp float; in vec2 uv; out vec4 result; uniform sampler2D image, blur; uniform float bloom; uniform vec4 fade;
void main() { vec3 c = texture(image, uv).rgb; c += texture(blur, uv).rgb * bloom * (1.0 - c); result = vec4(mix(c, fade.rgb, fade.a), 1.0); }`;

// Shaders of games: a rectangle of the world painted by their own code, for things too large or too alive to be sprites, such as a sun or a black hole.
// makeShader({ id, code }), the code is GLSL with `vec4 paint(vec2 p)`: p = pixels from the middle of the rectangle, y goes down. It returns light: rgb is added, a = how much of what is behind it covers.
// There is `half_` (half of its size), `bayer(p)` for shades made of whole pixels, and uniforms of its own, set by g.shade(id, x, y, w, h, { name: number, [2 to 4 numbers] or '#rrggbb' })
const SHADERS = new Map(), PAINTS = `#version 300 es
uniform vec4 where; uniform vec2 view; out vec2 spot;
void main() { vec2 v = vec2(gl_VertexID & 1, gl_VertexID >> 1) - 0.5, p = v * where.zw + where.xy; spot = p; gl_Position = vec4(p.x / view.x * 2.0, -p.y / view.y * 2.0, 0.0, 1.0); }`;
const PAINTED = code => `#version 300 es
precision highp float;
in vec2 spot; out vec4 result; uniform vec4 where; uniform float zoom_;
#define half_ (where.zw * 0.5 / zoom_)
float bayer(vec2 q) { ivec2 p = ivec2(floor(q)); int x = p.x & 3, y = p.y & 3, v = x ^ y; return float(((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y & 2) >> 1)) / 16.0; }
${code}
void main() { result = paint((spot - where.xy) / zoom_); if (max(max(result.r, result.g), max(result.b, result.a)) < 0.004) discard; }`;
export function makeShader(s) { SHADERS.set(s.id, s); }

const packed = new Map();
const pack = (color, alpha = 1) => {
  let c = packed.get(color);
  if (c === undefined) {
    const long = color.length < 6 ? '#' + [...color.slice(1)].map(x => x + x).join('') : color;
    c = [parseInt(long.slice(5, 7) + long.slice(3, 5) + long.slice(1, 3), 16), long.length > 7 ? parseInt(long.slice(7, 9), 16) / 255 : 1];
    if (packed.size > 4000) packed.clear();
    packed.set(color, c);
  }
  return (c[0] | Math.round(Math.max(0, Math.min(1, alpha * c[1])) * 255) << 24) >>> 0;
};
const WHITE = 0xffffffff, NONE = {};

export function createGraphics(canvas, camera, { look = 'pixel', background = '#07060d', bloom = 0 } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is not available');
  const pixel = look === 'pixel', max = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)), SIDE = Math.min(2048, max);
  let programs, quad, buffer, room = 0, atlas, targets = [], big = null, W = 1, H = 1, density = 1;

  // --- Atlas: every picture is drawn once, on its first use, and stays in one texture. When there is no room left, those not seen for the longest time give theirs up and are drawn again if they come back.
  // It is cut into shelves, each with free places: { y, h, spans: [{ x, w }] from the left, used: how many pictures are on it }. Empty shelves next to each other are one
  let shelves = [], bottom = 0, deep = SIDE * 2, entries = new Map(), glyphs = new Map(), full = false, tick = 0;
  function place(w, h) {
    let best = null, at = null;
    for (const s of shelves) if (s.used && s.h >= h && s.h < h * 1.4 + 4 && (!best || s.h < best.h)) { const span = s.spans.find(p => p.w >= w); if (span) { best = s; at = span; } }
    if (!best) {
      const i = shelves.reduce((b, s, i) => !s.used && s.h >= h && (b < 0 || s.h < shelves[b].h) ? i : b, -1);
      if (i >= 0) { const s = shelves[i]; if (s.h > h) shelves.splice(i + 1, 0, { y: s.y + h, h: s.h - h, spans: [{ x: 0, w: SIDE }], used: 0 }); s.h = h; best = s; }
      else {
        while (bottom + h > deep && deep < max) grow();
        if (bottom + h > deep) return null;
        shelves.push(best = { y: bottom, h, spans: [{ x: 0, w: SIDE }], used: 0 });
        bottom += h;
      }
      [at] = best.spans;
    }
    const spot = { x: at.x + 1, y: best.y + 1, w: w - 2, h: h - 2, shelf: best };
    at.x += w; at.w -= w; best.used++;
    if (!at.w) best.spans.splice(best.spans.indexOf(at), 1);
    return spot;
  }
  function release({ x, w, shelf: s }) {
    if (!s) return;
    const from = x - 1, to = x + w + 1, i = s.spans.findIndex(p => p.x >= to), at = i < 0 ? s.spans.length : i;
    s.spans.splice(at, 0, { x: from, w: to - from });
    for (const n of [at, at - 1]) { const p = s.spans[n], q = s.spans[n + 1]; if (p && q && p.x + p.w === q.x) { p.w += q.w; s.spans.splice(n + 1, 1); } }
    if (--s.used) return;
    s.spans = [{ x: 0, w: SIDE }];
    let n = shelves.indexOf(s);
    if (shelves[n - 1]?.used === 0) { shelves[n - 1].h += s.h; shelves.splice(n--, 1); }
    if (shelves[n + 1]?.used === 0) { shelves[n].h += shelves[n + 1].h; shelves.splice(n + 1, 1); }
    if (n === shelves.length - 1) bottom = shelves.pop().y;
  }
  // The oldest pictures make room for at least a part of the atlas, never those of the picture being drawn
  function evict() {
    let room = SIDE * deep / 8;
    const old = [...entries].filter(([, e]) => !e.missing && e.used < tick - 1 && e.shots.length).sort((a, b) => a[1].used - b[1].used);
    for (const [id, e] of old) { if (room <= 0) break; for (const s of e.shots) if (s) room -= (s.w + 2) * (s.h + 2); forget(id); }
    return old.length > 0;
  }
  function forget(id) { for (const s of entries.get(id)?.shots ?? []) if (s) release(s); entries.delete(id); }
  function put(img) {
    const w = img.width + 2, h = img.height + 2;
    if (w > SIDE) { console.error('A picture is wider than ' + (SIDE - 2)); return { x: 0, y: 0, w: 0, h: 0 }; }
    let spot = place(w, h);
    while (!spot && evict()) spot = place(w, h);
    if (!spot) { full = true; return { x: 0, y: 0, w: 0, h: 0 }; }   // emptied and drawn again before the next frame
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (!pixel) gl.texSubImage2D(gl.TEXTURE_2D, 0, spot.x - 1, spot.y - 1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(w * h * 4));   // nothing of what was there before shines in from the edge
    gl.texSubImage2D(gl.TEXTURE_2D, 0, spot.x, spot.y, gl.RGBA, gl.UNSIGNED_BYTE, img);
    return spot;
  }
  // Twice as deep. The graphics card copies what is there by itself
  function grow() {
    const from = gl.createFramebuffer(), old = atlas, was = deep;
    deep *= 2;
    atlas = texture(SIDE, deep, !pixel);
    gl.bindFramebuffer(gl.FRAMEBUFFER, from);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, old, 0);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, SIDE, was);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(from); gl.deleteTexture(old);
  }
  function wipe() { shelves = []; entries.clear(); glyphs.clear(); bottom = 0; full = false; }
  function entry(id) {
    let e = entries.get(id);
    if (e) { e.used = tick; return e; }
    const s = typeof id === 'string' ? spriteOf(id) : null;
    if (s) e = { s, n: frameCount(s), turns: s.turns ?? 0, shots: [], edge: edgeOf(s) && pixel ? 2 : 0, used: tick };
    else { e = { missing: true }; console.error('Unknown sprite: ' + id); }
    entries.set(id, e);
    return e;
  }
  const shot = (e, f, turn) => e.shots[f * (e.turns || 1) + turn] ??= put(picture(e.s, f, turn, density));
  onSprite(forget);

  // --- GL
  function texture(w, h, smooth) {
    const t = gl.createTexture(), f = smooth ? gl.LINEAR : gl.NEAREST;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  // The card puts programs together by itself meanwhile (`at` waits for it), so all are begun at once and nothing stands still when one is needed for the first time
  function program(vert, frag) {
    const p = gl.createProgram(), all = [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].map(([type, source]) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); return s; });
    gl.linkProgram(p);
    let at = null;
    return {
      p,
      get done() { return !!at || !aside || gl.getProgramParameter(p, aside.COMPLETION_STATUS_KHR); },
      get at() {
        if (at) return at;
        if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(all.map(s => gl.getShaderInfoLog(s)).filter(Boolean).join('\n') || gl.getProgramInfoLog(p));
        at = {};
        for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
        return at;
      }
    };
  }
  // Shaders of a game. One that is not ready yet is not drawn, a broken one is reported once and never drawn
  let painters = new Map(), aside = null;
  function painter(id) {
    const s = SHADERS.get(id);
    let was = painters.get(id);
    if (!was || was.s !== s) painters.set(id, was = { s, made: s ? program(PAINTS, PAINTED(s.code)) : null, ok: false });
    if (!s && !was.told) { was.told = true; console.error('Unknown shader: ' + id); }
    if (!was.made || !was.ok && !was.made.done) return null;
    if (!was.ok) try { was.ok = !!was.made.at; } catch (e) { console.error(e); was.made = null; }
    return was.made;
  }
  function paint({ id, x, y, w, h, values }, cx, cy, z) {
    const made = painter(id);
    if (!made) return;
    gl.useProgram(made.p);
    gl.uniform4f(made.at.where, (x - cx) * z, (y - cy) * z, w * z, h * z); gl.uniform2f(made.at.view, W, H); gl.uniform1f(made.at.zoom_, z);
    for (const [k, v] of Object.entries(values)) {
      if (!made.at[k]) continue;
      const list = typeof v === 'string' ? [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16) / 255) : [v].flat();
      gl['uniform' + list.length + 'f'](made.at[k], ...list);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(programs.main.p);
  }
  function setup() {
    painters = new Map(); aside = gl.getExtension('KHR_parallel_shader_compile');
    programs = { main: program(VERT, FRAG), blur: program(FULL, BLUR), last: program(FULL, LAST), globe: program(FULL, GLOBE) };
    for (const id of SHADERS.keys()) painter(id);
    quad = gl.createVertexArray();
    buffer = gl.createBuffer();
    room = 0;
    gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [[0, 4, 0], [1, 4, 16], [2, 4, 32], [5, 2, 56]].forEach(([i, n, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, WORDS * 4, at); gl.vertexAttribDivisor(i, 1); });
    [[3, 48], [4, 52]].forEach(([i, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.UNSIGNED_BYTE, true, WORDS * 4, at); gl.vertexAttribDivisor(i, 1); });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    wipe();
    atlas = texture(SIDE, deep, !pixel);
    targets = []; big = null;
    if (W > 1) makeTargets();
  }
  const target = (w, h) => { const t = texture(w, h, true), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
  function makeTargets() {
    for (const t of big ? [...targets, big] : targets) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); }
    big = null;   // made when a globe is first drawn
    const small = pixel ? 2 : 4, w = Math.max(1, canvas.width / small | 0), h = Math.max(1, canvas.height / small | 0);
    targets = [target(canvas.width, canvas.height), target(w, h), target(w, h)];
  }
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', setup);

  // --- Layers: drawn in the order in which they were first used, or by `z`
  const layers = new Map();
  let now, order = [];
  function push(x, y, w, h, cos, sin, shape, a, u, v, uw, vh, tint, flash, add) {
    let i = now.n * WORDS;
    if (i + WORDS > now.f.length) { const f = new Float32Array(now.f.length * 2); f.set(now.f); now.f = f; now.u = new Uint32Array(f.buffer); }
    const { f, u: words } = now;
    f[i] = x; f[i + 1] = y; f[i + 2] = w; f[i + 3] = h; f[i + 4] = cos; f[i + 5] = sin; f[i + 6] = shape; f[i + 7] = a;
    f[i + 8] = u; f[i + 9] = v; f[i + 10] = uw; f[i + 11] = vh; words[i + 12] = tint; words[i + 13] = flash; f[i + 14] = add; f[i + 15] = 0;
    now.n++;
  }
  const g = {
    gl, canvas, camera, background, bloom, fade: ['#000000', 0],   // fade = [colour, 0 to 1] over the whole picture
    count: 0,   // how many things were drawn in the last frame
    // Where the next drawing goes. parallax 0 = stuck to the screen but in world units, 1 = the world; screen: true = coordinates of the view (0, 0 is the top left corner)
    layer(id, o = NONE) {
      let l = layers.get(id);
      if (!l) { const f = new Float32Array(WORDS * 256); layers.set(id, l = { f, u: new Uint32Array(f.buffer), n: 0, paints: [], z: o.z ?? layers.size, parallax: o.parallax ?? 1, screen: !!o.screen }); order = [...layers.values()].sort((a, b) => a.z - b.z); }
      if (o.parallax !== undefined) l.parallax = o.parallax;
      now = l;
      return g;
    },
    // o: { rot, scale, frame, t (time for the animation), alpha, tint, flash 0 to 1, flashColor, add 0 to 1 (light), flip, w, h }
    sprite(id, x, y, o = NONE) {
      const e = entry(id);
      if (e.missing) return;
      const { s } = e, f = (e.n > 1 ? Math.floor(o.frame ?? (o.t ?? 0) * (s.fps ?? 8)) : 0), k = o.scale ?? 1, rot = o.rot ?? 0;
      const frame = o.frame === undefined && s.once ? Math.min(e.n - 1, f) : (f % e.n + e.n) % e.n, turn = e.turns ? (Math.round(rot / TAU * e.turns) % e.turns + e.turns) % e.turns : 0, p = shot(e, frame, turn);
      const free = !e.turns && rot, w = (o.w ?? p.w / density) * k, h = (o.h ?? p.h / density) * k;
      push(x, y, w, h, free ? Math.cos(rot) : 1, free ? Math.sin(rot) : 0, 0, 0, o.flip ? p.x + p.w : p.x, p.y, o.flip ? -p.w : p.w, p.h, o.tint || o.alpha !== undefined ? pack(o.tint ?? '#ffffff', o.alpha) : WHITE, o.flash > 0 ? pack(o.flashColor ?? '#ffffff', o.flash) : 0, o.add ?? 0);
    },
    // An object from a pool between its last two steps: { x, y, rot, sprite, scale, frame, t, tint, flash, alpha }
    object(e, alpha = 1, o = e) {
      const x = e.px + (e.x - e.px) * alpha, y = e.py + (e.y - e.py) * alpha;
      if (!camera.sees(x, y, e.r ?? 32)) return;
      let turn = e.rot - e.prot;
      if (turn > Math.PI) turn -= TAU; else if (turn < -Math.PI) turn += TAU;
      const real = e.rot;
      e.rot = e.prot + turn * alpha;
      g.sprite(o.sprite ?? e.sprite, x, y, o === e ? e : { ...o, rot: o.rot ?? e.rot });
      e.rot = real;
    },
    rect(x, y, w, h, color, { alpha = 1, add = 0, rot = 0 } = NONE) { push(x + w / 2, y + h / 2, w, h, Math.cos(rot), Math.sin(rot), 1, 0, 0, 0, 0, 0, pack(color, alpha), 0, add); },
    line(x0, y0, x1, y1, color, { width = 1, alpha = 1, add = 0 } = NONE) { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l) push((x0 + x1) / 2, (y0 + y1) / 2, l, width, dx / l, dy / l || 1e-6, 1, 0, 0, 0, 0, 0, pack(color, alpha), 0, add); },
    disc(x, y, r, color, { alpha = 1, add = 0 } = NONE) { push(x, y, r * 2, r * 2, 1, 0, 2, 0, 0, 7, 0, 0, pack(color, alpha), 0, add); },
    // from, sweep = a part of the ring in radians
    ring(x, y, r, color, { width = 1, alpha = 1, add = 0, from = 0, sweep = 7 } = NONE) { push(x, y, r * 2, r * 2, 1, 0, 3, Math.min(1, width / Math.max(r, 0.01)), from, sweep, 0, 0, pack(color, alpha), 0, add); },
    // Soft light, adds up by default
    glow(x, y, r, color, { alpha = 1, add = 1 } = NONE) { push(x, y, r * 2, r * 2, 1, 0, 4, 0, 0, 0, 0, 0, pack(color, alpha), 0, add); },
    // Painted by a shader of the game, see makeShader. It lies under everything else in its layer. x, y = its middle
    shade(id, x, y, w, h, values = NONE) { now.paints.push({ id, x, y, w, h, values }); },
    // Text in the world, x, y = its middle line. Fonts and edges as in the UI
    text(text, x, y, { font = 'text', color = '#ffffff', align = 0.5, alpha = 1, edge = 'outline', scale = 1 } = NONE) {
      text = String(text);
      const f = FONTS[font], tint = pack(color, alpha);
      let left = x - measure(text, font) * scale * align;
      for (const ch of text) {
        const wide = measure(ch, font), key = font + edge + ch;
        if (ch !== ' ') {
          let p = glyphs.get(key);
          if (!p) { const c = canvasOf(Math.ceil(wide) + 6, f.line + 6); drawText(c.getContext('2d'), ch, 3, 3, wide + 2, f.line, { font, edge }); glyphs.set(key, p = put(c)); }
          push(left + (p.w / 2 - 3) * scale, y, p.w * scale, p.h * scale, 1, 0, 0, 0, p.x, p.y, p.w, p.h, tint, 0, 0);
        }
        left += wide * scale;
      }
    },
    // Is every frame of a sprite, or every n-th one, ready to be drawn at once?
    has(id, n = 1) { const e = entries.get(id); if (!e?.s) return false; e.used = tick; for (let f = 0; f < e.n; f += n) if (!e.shots[f * (e.turns || 1)]) return false; return true; },
    // The same as prepare in small pieces, a chore (lib/chores.js): stage.warm(ids). n = only every n-th frame. A sprite that takes long to draw can have *ahead(frame), which does it in pieces
    *warm(ids, n = 1) {
      for (const id of ids) for (let f = 0, t = 0; ;) {
        const e = entry(id);
        if (e.missing || f >= e.n) break;
        if (!e.shots[f * (e.turns || 1) + t]) { if (e.s.ahead) { yield* e.s.ahead(f); yield; } if (entries.get(id) === e) shot(e, f, t); yield; }
        if (++t >= (e.turns || 1)) { t = 0; f += n; }
      }
    },
    // Draws sprites ahead, so that the first use does not slow the game down
    prepare(ids) { for (const id of ids) { const e = entry(id); if (!e.missing) for (let f = 0; f < e.n; f++) for (let t = 0; t < (e.turns || 1); t++) shot(e, f, t); } },
    size: id => { const e = entry(id); return e.missing ? { w: 0, h: 0 } : { w: e.s.w ?? e.s.rows?.[0].length ?? e.s.frames[0][0].length, h: e.s.h ?? e.s.rows?.length ?? e.s.frames[0].length }; },
    resize(w, h, px = 1) {
      W = w; H = h; camera.w = w; camera.h = h;
      canvas.width = Math.round(w * px); canvas.height = Math.round(h * px);
      if (!pixel && density !== Math.ceil(px)) { density = Math.ceil(px); wipe(); }
      makeTargets();
    },
    begin() { tick++; if (full) wipe(); for (const l of order) { l.n = 0; l.paints.length = 0; } now = order[0]; if (!now) g.layer('main'); },
    end() {
      const soft = g.bloom > 0, { at, p } = programs.main;
      const plain = !soft && !(g.fade[1] > 0), ball = camera.globe, px = canvas.width / W, first = plain ? null : targets[0];
      // A ball shows more than fits in the picture, so it is drawn into a larger one first. Even differences keep whole pixels in their places
      const wider = v => ball ? v + 2 * Math.ceil(v * (camera.wide - 1) / 2) + 2 : v, VW = wider(W), VH = wider(H), bw = Math.round(VW * px), bh = Math.round(VH * px);
      if (ball) big ??= target(Math.ceil(canvas.width * Math.PI / 2 + 6 * px), Math.ceil(canvas.height * Math.PI / 2 + 6 * px));
      gl.bindFramebuffer(gl.FRAMEBUFFER, ball ? big.f : first?.f ?? null);
      gl.viewport(0, 0, bw, bh);
      const [r, gr, b] = [1, 3, 5].map(i => parseInt(g.background.slice(i, i + 2), 16) / 255);
      gl.clearColor(r, gr, b, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p);
      gl.bindVertexArray(quad);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.uniform2f(at.view, VW, VH);
      gl.uniform2f(at.texSize, SIDE, deep);
      gl.uniform1f(at.snap, pixel ? 1 : 0);
      gl.uniform1f(at.px, px);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      g.count = 0;
      for (const l of order) {
        if (!l.n && !l.paints.length) continue;
        g.count += l.n;
        const z = l.screen ? 1 : camera.zoom, stay = l.screen ? 0 : 1;
        let x = l.screen ? W / 2 : camera.x * l.parallax + camera.ox / z, y = l.screen ? H / 2 : camera.y * l.parallax + camera.oy / z;
        if (pixel && stay) { x = Math.round(x * z) / z; y = Math.round(y * z) / z; }
        for (const p of l.paints) paint(p, x, y, z);
        if (!l.n) continue;
        gl.uniform2f(at.cam, x, y);
        gl.uniform1f(at.zoom, z);
        if (l.n > room) { room = Math.max(4096, l.n * 2); gl.bufferData(gl.ARRAY_BUFFER, room * WORDS * 4, gl.DYNAMIC_DRAW); }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.f, 0, l.n * WORDS);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.n);
      }
      if (plain && !ball) return;
      gl.disable(gl.BLEND);
      const pass = (prog, to, image, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to?.f ?? null); gl.viewport(0, 0, to?.w ?? canvas.width, to?.h ?? canvas.height); gl.useProgram(prog.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, image.t); gl.uniform1i(prog.at.image, 0); set(prog.at); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      gl.bindVertexArray(null);
      const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
      if (ball) pass(programs.globe, first, big, u => {
        gl.uniform2f(u.view, canvas.width, canvas.height); gl.uniform2f(u.big, bw, bh); gl.uniform2f(u.drift, Math.round(camera.x * 0.06), Math.round(-camera.y * 0.06));
        gl.uniform1f(u.r, ball.r * px); gl.uniform1f(u.px, px); gl.uniform1f(u.snap, pixel ? 1 : 0); gl.uniform1f(u.air, ball.rim ? 1 : 0);
        gl.uniform3f(u.rim, ...rgb(ball.rim ?? '#000000')); gl.uniform3f(u.sky, ...rgb(ball.sky ?? g.background));
      });
      if (plain) { gl.enable(gl.BLEND); return; }
      const [scene, one, two] = targets;
      if (soft) {
        pass(programs.blur, one, scene, u => { gl.uniform2f(u.way, 1 / one.w, 0); gl.uniform1f(u.cut, 0.45); });
        pass(programs.blur, two, one, u => { gl.uniform2f(u.way, 0, 1 / one.h); gl.uniform1f(u.cut, 0); });
      }
      pass(programs.last, null, scene, u => {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, two.t); gl.uniform1i(u.blur, 1); gl.activeTexture(gl.TEXTURE0);
        gl.uniform1f(u.bloom, soft ? g.bloom : 0); gl.uniform4f(u.fade, ...rgb(g.fade[0]), g.fade[1]);
      });
      gl.enable(gl.BLEND);
    },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  };
  setup();
  return g;
}
