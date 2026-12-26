// Realistic picture of a scene: physical light in high range, soft shadows, shaded corners, glow, smooth edges and film tones.
// Things in the hand (layer HELD) are drawn over the world with a camera of their own, so they never cut into a wall and keep their proportions.
// const picture = createPicture(canvas, { exposure: 1 }); picture.resize(w, h); picture.render(scene, camera, heldCamera)
import * as THREE from 'three';
import { QUALITY, graphics, mix, sharpness } from './quality.js';
import { createReady } from './ready.js';
import { createShadows } from './shadows.js';
import { createDepth } from './depth.js';
import { createAir } from './air.js';
import { bringBack, leaveEmpty, leaveOut } from './within.js';
import './lights.js';
import { betterLight, softEdges } from './lighting.js';

export const HELD = 1;   // layer of things in the hand, see hold() in stage.js
export const SHADE = 2;  // layer of things that only cast a shadow, no camera sees them: the body of the player, see figure.js

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const shader = (fragmentShader, uniforms, more) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, ...more });

// Distances in metres at half of the size, x = the world, y = the hand, NONE = nothing there. Shading of the corners looks all around every pixel: in the large depth of the graphics card
// each look would be into another part of the memory, here neighbours lie together and nothing has to be computed again
const NONE = '1e5', FAR = `
varying vec2 vUv;
uniform highp sampler2D worldDepth, heldDepth;
uniform vec4 worldLens, heldLens;   // x, y = half of the view at distance 1, z = near, w = far
float metres(float d, vec4 lens) { return d >= 1.0 ? ${NONE} : lens.z * lens.w / (lens.w - d * (lens.w - lens.z)); }
void main() { gl_FragColor = vec4(metres(texture2D(worldDepth, vUv).x, worldLens), metres(texture2D(heldDepth, vUv).x, heldLens), 0.0, 1.0); }`;

// Shaded corners: how much of the space around a point is filled. r = light 0 to 1, g = distance (negative in the hand) for the blur
const AO = `
varying vec2 vUv;
uniform highp sampler2D distances;
uniform vec4 worldLens, heldLens;
uniform vec2 dot_;
uniform vec2 reach;   // metres, in the world and in the hand
vec3 place(vec2 uv, float hand) {
  vec2 d = texture2D(distances, uv).xy;
  return hand > 0.5 ? vec3((uv * 2.0 - 1.0) * heldLens.xy * d.y, -d.y) : vec3((uv * 2.0 - 1.0) * worldLens.xy * d.x, -d.x);
}
void main() {
  vec2 here = texture2D(distances, vUv).xy;
  float hand = here.y < ${NONE} ? 1.0 : 0.0;
  if (hand < 0.5 && here.x >= ${NONE}) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
  vec3 p = place(vUv, hand);
  vec3 r = place(vUv + vec2(dot_.x, 0.0), hand) - p, l = p - place(vUv - vec2(dot_.x, 0.0), hand);
  vec3 u = place(vUv + vec2(0.0, dot_.y), hand) - p, d = p - place(vUv - vec2(0.0, dot_.y), hand);
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float size = hand > 0.5 ? reach.y : reach.x, spread = min(size / (-p.z * (hand > 0.5 ? heldLens.y : worldLens.y)) * 0.5, 0.2);
  float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float k = (float(i) + 0.5) / float(SAMPLES), a = turn + float(i) * 2.399963;
    vec3 v = place(vUv + vec2(cos(a) * worldLens.y / worldLens.x, sin(a)) * spread * k, hand) - p;
    float vv = dot(v, v), f = max(size * size - vv, 0.0) / (size * size);
    sum += f * f * max(dot(v, n) - 0.012 * -p.z * (hand > 0.5 ? 0.25 : 1.0) - 0.0004, 0.0) / (sqrt(vv) + 1e-4);
  }
  gl_FragColor = vec4(clamp(1.0 - 2.6 * sum / float(SAMPLES), 0.0, 1.0), hand > 0.5 ? p.z : -p.z, 0.0, 1.0);
}`;
const BLUR = `
varying vec2 vUv;
uniform sampler2D map;
uniform vec2 way;
void main() {
  vec2 c = texture2D(map, vUv).rg;
  float sum = c.r, all = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec2 s = texture2D(map, vUv + way * float(i)).rg;
    float w = exp(-0.12 * float(i * i)) * max(0.0, 1.0 - abs(s.g - c.g) / (0.04 * abs(c.g) + 0.002));
    sum += s.r * w; all += w;
  }
  gl_FragColor = vec4(sum / all, c.g, 0.0, 1.0);
}`;
// The world, the hand over it and the corners. Bright places keep their light: corners take only what comes from around
const JOIN = `
varying vec2 vUv;
uniform sampler2D world, held, corners, air;
uniform highp sampler2D distances;
uniform float ao, airy;
// The air is drawn at a quarter of the size: from the four places around, those as far as this one count, so that thin things keep their edges
vec3 haze() {
  vec2 size = vec2(textureSize(air, 0)), at = vUv * size - 0.5, low = floor(at), f = at - low;
  float far = min(textureLod(distances, vUv, 0.0).x, 1e4), all = 0.0;
  vec4 plain = textureLod(air, vUv, 0.0);
  if (abs(plain.a - far) < 0.04 * far) return plain.rgb;   // no edge here
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1)), k = mix(1.0 - f, f, o);
    vec4 s = textureLod(air, (low + o + 0.5) / size, 0.0);
    float w = (k.x * k.y + 0.01) / (0.02 + abs(s.a - far) / (far + 0.1));
    sum += s.rgb * w; all += w;
  }
  return sum / all;
}
void main() {
  vec4 h = texture2D(held, vUv);
  vec3 c = texture2D(world, vUv).rgb * (1.0 - h.a) + h.rgb;
  float k = mix(1.0, texture2D(corners, vUv).r, ao);
  c *= mix(k, 1.0, smoothstep(0.6, 2.5, max(c.r, max(c.g, c.b))));
  if (airy > 0.0) c += haze() * (1.0 - h.a);
  gl_FragColor = vec4(min(max(c, 0.0), 60.0), 1.0);
}`;
const DOWN = `
varying vec2 vUv;
uniform sampler2D map;
uniform vec2 dot_;
uniform float first;
vec3 at(float x, float y) { vec3 c = texture2D(map, vUv + vec2(x, y) * dot_).rgb; return first > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b))) : c; }
void main() {
  vec3 c = at(0.0, 0.0) * 0.125 + (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.125
    + (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0)) * 0.0625 + (at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0)) * 0.03125;
  gl_FragColor = vec4(first > 0.5 ? c / max(1.0 - max(c.r, max(c.g, c.b)), 0.02) : c, 1.0);
}`;
const UP = `
varying vec2 vUv;
uniform sampler2D map;
uniform vec2 dot_;
uniform float power;
vec3 at(float x, float y) { return texture2D(map, vUv + vec2(x, y) * dot_).rgb; }
void main() {
  gl_FragColor = vec4((at(0.0, 0.0) * 4.0 + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0 + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) / 16.0 * power, 1.0);
}`;
const FINAL = `
varying vec2 vUv;
uniform sampler2D map, glow;
uniform float bloom, vignette, grain, time, aspect, daze, rush, dark, sharpen, grade;
uniform vec4 film;   // how much of the colours of an old film, another number for each of its frames, pixels of the screen for one of its grains, how much of the grain
uniform vec4 shake;   // right, up in shares of the height, roll, zoom
uniform vec4 scope;   // how far the eye is in a scope, tangent of half of the angle of view, where its shadow is, see glass in person.js
const float LENS = 0.462;   // radius of the picture in a scope, shares of the height
// Lines of the scope: a thin cross with thick ends, a mark on it every 'gap', each second one longer. p in shares of the height, px = one pixel, so that they are as thick at any size
float lines(vec2 p, float gap, float px) {
  vec2 along = abs(p) / gap, off = abs(p.yx), n = floor(along + 0.5), ends = step(7.0, along);
  vec2 line = 1.0 - smoothstep(vec2(0.55), vec2(1.55), off / px / mix(vec2(1.0), vec2(3.6), ends));
  vec2 high = gap * mix(vec2(0.13), vec2(0.22), step(mod(n, 2.0), vec2(0.5)));
  vec2 mark = (1.0 - smoothstep(vec2(0.55), vec2(1.55), abs(along - n) * gap / px)) * (1.0 - smoothstep(high, high + px, off)) * step(0.5, n) * (1.0 - ends);
  vec2 all_ = max(line * smoothstep(0.24, 0.30, along), mark);   // free in the middle
  return max(all_.x, all_.y);
}
// Another one: a chevron in the middle, three smaller ones below it for far targets, marks to both sides and on the left a curve that a standing person fits under at its distance. One part is 4 mrad
uniform float reticle;   // 0 = the cross, 1 = chevrons
float stroke(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
float chevrons(vec2 p, float gap, float px) {
  p /= gap; px /= gap;
  vec2 q = vec2(abs(p.x), p.y);
  float d = stroke(q, vec2(0.0), vec2(0.95, -1.35)) - px * 0.6, n = clamp(floor(q.x + 0.5), 2.0, 10.0);
  for (int i = 0; i < 3; i++) d = min(d, stroke(q, vec2(0.0, -3.2 - 2.3 * float(i)), vec2(0.6, -4.05 - 2.3 * float(i))));
  d = min(d, stroke(q, vec2(n, 0.0), vec2(n, mod(n, 5.0) < 0.5 ? -1.0 : -0.5)));
  float x = clamp(p.x, -10.0, -2.6), away = x + 11.4, high = 7.6 / away, m = clamp(floor((x + 10.0) / 1.7 + 0.5), 0.0, 4.0) * 1.7 - 10.0, top = 7.6 / (m + 11.4) - 10.2;
  d = min(d, max(abs(p.y + 10.2 - high) / sqrt(1.0 + high * high / (away * away)), abs(p.x - x)));
  d = min(min(d, stroke(p, vec2(-10.0, -10.2), vec2(-2.6, -10.2))), stroke(p, vec2(m, top), vec2(m, top + 0.45)));
  return 1.0 - smoothstep(px * 0.55, px * 1.55, d);
}
void main() {
  vec2 q = vUv - 0.5, uv = vUv, lens = vec2(q.x * aspect, q.y);
  if (scope.x >= 0.5 && dot(lens, lens) > LENS * LENS * 1.03) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }   // the inside of the tube
  if (shake != vec4(0.0, 0.0, 0.0, 1.0)) {
    vec2 p = vec2(q.x * aspect, q.y) / shake.w;
    float s = sin(shake.z), k = cos(shake.z);
    p = vec2(p.x * k - p.y * s, p.x * s + p.y * k) - shake.xy;
    uv = vec2(p.x / aspect, p.y) + 0.5;
  }
  vec3 c = texture2D(map, uv).rgb;
  // textureLod in all these branches: with texture2D the compiler runs them in every pixel, even when they are off
  if (rush > 0.0) {
    // Speed: edges are smeared away from the middle without a change of colours. It lasts, so it is finer than the daze and its noise is another one in every frame
    vec2 way = q * (rush + daze) * smoothstep(0.03, 0.4, dot(q, q)) * 0.09, split = way * 0.22 * daze / (rush + daze);
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(time * 5.31) * 47.0, vec2(0.06711056, 0.00583715))));
    c = vec3(0.0);
    for (int i = 0; i < 14; i++) {
      vec2 at = uv - way * (float(i) + turn) / 14.0;
      c += daze > 0.0 ? vec3(textureLod(map, at - split, 0.0).r, textureLod(map, at, 0.0).g, textureLod(map, at + split, 0.0).b) : textureLod(map, at, 0.0).rgb;
    }
    c /= 14.0;
  } else if (daze > 0.0) {
    // Edges are smeared away from the middle, red the furthest. The middle, where the sights are, stays sharp
    vec2 way = q * daze * smoothstep(0.03, 0.4, dot(q, q)) * 0.09;
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    c = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      vec2 at = uv - way * (float(i) + turn) / 6.0;
      c += vec3(textureLod(map, at - way * 0.22, 0.0).r, textureLod(map, at, 0.0).g, textureLod(map, at + way * 0.22, 0.0).b) / 6.0;
    }
  }
  if (sharpen > 0.0) {
    // Smoothed edges and pictures of surfaces lose a little of their detail, this gives it back. Never lighter or darker than what is around, so nothing gets a rim
    vec2 dot_ = 1.0 / vec2(textureSize(map, 0));
    vec3 a = textureLod(map, uv + vec2(dot_.x, 0.0), 0.0).rgb, b = textureLod(map, uv - vec2(dot_.x, 0.0), 0.0).rgb, e = textureLod(map, uv + vec2(0.0, dot_.y), 0.0).rgb, f = textureLod(map, uv - vec2(0.0, dot_.y), 0.0).rgb;
    vec3 least = min(c, min(min(a, b), min(e, f))), most = max(c, max(max(a, b), max(e, f)));
    c = clamp(c + (c - (a + b + e + f) * 0.25) * sharpen, least, most);
  }
  c = mix(c, texture2D(glow, uv).rgb, bloom);
  c *= 1.0 - vignette * smoothstep(0.15, 0.75, dot(q, q) * 1.6);
  c *= 1.0 - dark * smoothstep(0.05, 0.5, dot(q, q));
  float eye = scope.x * 2.0 - 1.0;
  if (scope.x >= 0.5) {   // the nearer the eye comes, the more of the picture it sees
    float wide = 0.12 + 0.47 * eye;
    c *= (1.0 - smoothstep(wide - 0.12, wide, length(lens - scope.zw * (1.6 - eye)))) * (1.0 - 0.45 * smoothstep(0.30, LENS, length(lens)));
  } else if (scope.x > 0.0) c *= smoothstep(0.1, 1.0, -eye);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(time * 7.13) * 61.0, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor.rgb += n * (grain * (1.0 - gl_FragColor.g) + 1.0 / 255.0);
  if (grade > 0.0) {
    // The look of a film made in a studio: pale, deep contrast, cold green shadows under warm light. Blacks are a little faded, as on a print
    vec3 plain = clamp(gl_FragColor.rgb, 0.0, 1.0), d = mix(vec3(dot(plain, vec3(0.2126, 0.7152, 0.0722))), plain, 0.78);
    d = mix(d, d * d * (3.0 - 2.0 * d), 0.45);
    float l = dot(d, vec3(0.2126, 0.7152, 0.0722));
    d += mix(vec3(-0.045, 0.02, 0.03), vec3(0.065, 0.012, -0.05), smoothstep(0.12, 0.7, l)) * smoothstep(0.0, 0.12, l);
    gl_FragColor.rgb = mix(plain, d * 0.93 + vec3(0.012, 0.022, 0.02), grade);
  }
  if (film.x + film.w > 0.0) {
    // Pale colours, green shadows and yellow light, then coarse grain that is seen the most in between. Black stays black enough to see who hides in it
    vec3 plain = clamp(gl_FragColor.rgb, 0.0, 1.0), d = mix(vec3(dot(plain, vec3(0.2126, 0.7152, 0.0722))), plain, 0.75);
    d = mix(plain, (d - 0.5) * 1.08 + 0.485, film.x);
    float l = clamp(dot(d, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    d += film.x * mix(mix(vec3(-0.03, 0.008, -0.035), vec3(-0.015, 0.038, -0.045), smoothstep(0.0, 0.35, l)), vec3(0.02, 0.02, -0.07), smoothstep(0.4, 1.0, l));
    vec3 h = fract(vec3(floor(gl_FragCoord.xy / film.z), film.y).xyx * vec3(0.1031, 0.1030, 0.0973) + film.y * 0.137);
    h += dot(h, h.yzx + 33.33);
    d += (fract((h.x + h.y) * h.z) + fract((h.x + h.z) * h.y) - 1.0) * 0.17 * film.w * (0.25 + 1.5 * l * (1.0 - l));
    gl_FragColor.rgb = d;
  }
  if (scope.x >= 0.5) {
    float px = fwidth(vUv.y), r = length(lens);
    if (reticle > 0.5) gl_FragColor.rgb *= 1.0 - chevrons(lens, 0.002 / scope.y, px);
    else gl_FragColor.rgb *= 1.0 - lines(lens, 0.0025 / scope.y, px);   // 0.0025: marks lie 5 mrad apart, half a metre at a hundred
    if (reticle < 0.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.95, 0.10, 0.06), (1.0 - smoothstep(1.4, 2.4, r / px)) * smoothstep(0.2, 0.8, eye));   // the shining point in the middle
    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.035, 0.038, 0.045) * (0.6 + 0.4 * lens.y / LENS), smoothstep(LENS - 2.0 * px, LENS, r));   // the rim of the tube
  }
}`;

const NO_SHADOW = [0, 0], FILM = 18;   // FILM = how many times in a second its grain is another one

// look: exposure, bloom (0 to 1), ao (0 to 1), aoReach [metres in the world, in the hand], vignette, grain, tone (a tone mapping of three.js), sharpen (0 to 1, 0 unless said), aoSamples (fewer samples of corners than the quality says, set when the picture is made), air (what is seen in the air, see air.js, null = nothing), film (0 to 1, colours and grain of an old film, none unless said; the player may switch it off, `graphics.film`), grainy (how many times stronger the grain of that film is), grade (0 to 1, the stronger colours and contrast of a film for a scene that is only looked at, it goes off with `film`)
// lighting: true = the better model of light, see lighting.js, set when the picture is made
export function createPicture(canvas, { quality = 'high', details, lighting = false, ...look } = {}) {
  if (lighting) betterLight();
  look = { exposure: 1, bloom: 0.06, ao: 1, aoReach: [0.35, 0.02], vignette: 0.25, grain: 0.025, sharpen: 0, film: 0, grainy: 1, grade: 0, air: null, tone: lighting ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping, ...look };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // the one whose softness follows light.shadow.radius
  renderer.shadowMap.autoUpdate = false;          // once a frame, see render()
  // The player casts no shadow on the world, only on what is in the hands: the world and the hands have shadow maps of their own, drawn one after the other
  const shadows = createShadows(renderer), depth = createDepth(renderer), ready = createReady(renderer), air = createAir(), lights = [];
  let eye = null, passed = null;   // materials of the finished picture are prepared
  renderer.toneMapping = look.tone;
  renderer.info.autoReset = false;

  const full = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Scene();
  full.frustumCulled = false;
  sheet.add(full);
  sheet.matrixWorldAutoUpdate = false;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const lens = () => new THREE.Vector4(), vec = () => new THREE.Vector2();
  const far = shader(FAR, { worldDepth: null, heldDepth: null, worldLens: lens(), heldLens: lens() }), ao = shader(AO, { distances: null, worldLens: lens(), heldLens: lens(), dot_: vec(), reach: new THREE.Vector2(...look.aoReach) }, { defines: { SAMPLES: 16 } });
  const blur = shader(BLUR, { map: null, way: vec() }), join = shader(JOIN, { world: null, held: null, corners: white, ao: look.ao, air: white, distances: white, airy: 0 });
  const down = shader(DOWN, { map: null, dot_: vec(), first: 0 }), up = shader(UP, { map: null, dot_: vec(), power: 1 }, { blending: THREE.AdditiveBlending, transparent: true });
  const final = shader(FINAL, { map: null, glow: null, bloom: look.bloom, vignette: look.vignette, grain: look.grain, sharpen: look.sharpen, grade: 0, film: new THREE.Vector4(0, 0, 1, 0), time: 0, aspect: 1, daze: 0, rush: 0, dark: 0, shake: new THREE.Vector4(0, 0, 0, 1), scope: new THREE.Vector4(0, 1, 0, 0), reticle: 0 }, { toneMapped: true });

  const valuesOf = (id, details) => id === 'custom' ? mix(details) : QUALITY[id];
  let level = valuesOf(quality) ? quality : 'high', q = valuesOf(level, details), W = 0, H = 0, targets = null, size = [0, 0, 1], lines = 0, frame = 0, blank = null, resting = null;   // blank = the empty picture of the hand, while nothing is in it, resting = what programs are prepared for while there are no targets, see rest()
  const nothing = new THREE.Scene();
  const target = (w, h, more) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { type: THREE.HalfFloatType, depthBuffer: false, ...more });
  const drawn = (w, h) => target(w, h, { depthBuffer: true, samples: q.samples, depthTexture: new THREE.DepthTexture(Math.round(w), Math.round(h), THREE.UnsignedIntType) });
  function free() {
    if (!targets) return;
    const { world, held, joined, distances, corners, glow, haze } = targets;
    distances?.dispose();
    for (const t of [world, held]) t.depthTexture.dispose();
    for (const t of [world, held, joined, ...corners, ...glow, ...haze]) t.dispose();
    targets = null;
  }
  function make() {
    free();
    const [w, h, dpr] = size, k = sharpness(q, lines, h, dpr);
    W = Math.max(2, Math.round(w * k)); H = Math.max(2, Math.round(h * k));
    renderer.setPixelRatio(1);
    if (canvas.width !== W || canvas.height !== H) renderer.setSize(W, H, false);   // it would empty the canvas
    targets = {
      world: drawn(W, H), held: drawn(W, H), joined: target(W, H),
      distances: q.ao || q.air ? target(W / 2, H / 2, { format: THREE.RGFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null,
      corners: q.ao ? [0, 1].map(() => target(W / 2, H / 2, { format: THREE.RGFormat })) : [],
      haze: q.air ? [0, 1].map(() => target(W / 4, H / 4)) : [],
      glow: Array.from({ length: q.bloom }, (_, i) => target(W / 2 ** (i + 1), H / 2 ** (i + 1)))
    };
    tuned();
  }
  // Steps of loops are a part of the program. Returns what is chosen now
  function tuned() {
    const samples = Math.min(q.ao, look.aoSamples ?? q.ao);
    if (samples && ao.defines.SAMPLES !== samples) { ao.defines.SAMPLES = samples; ao.needsUpdate = true; }
    air.steps(q.air);
    return `${ao.defines.SAMPLES} ${air.materials[0].defines.STEPS}`;
  }
  const pass = (material, to, set) => {
    for (const k in set) material.uniforms[k].value = set[k];
    full.material = material;
    renderer.setRenderTarget(to);
    renderer.render(sheet, flat);
  };
  const setLens = (v, c) => { const y = Math.tan(c.getEffectiveFOV() * Math.PI / 360); v.set(y * c.aspect, y, c.near, c.far); };
  // Only through what is seen, a hidden group is not looked into
  const each = (o, does) => { if (!o.visible) return; does(o); const { children } = o; for (let i = 0; i < children.length; i++) each(children[i], does); };
  const sized = (scene, side) => { lights.length = 0; depth.clear(); each(scene, o => {
    if (o.isMesh) { leaveEmpty(o); depth.gather(o); }
    if (!o.isLight) return;
    lights.push(o);
    const s = o.shadow;
    if (!s) return;
    if (lighting) softEdges(o);
    const n = Math.max(256, Math.round(side * (o.userData.detail ?? 0.5)));   // light.userData.detail = share of the largest shadow map
    if (s.mapSize.x === n) return;
    s.mapSize.set(n, n);
    s.map?.dispose();
    s.map = null;
  }); };

  // gone = what scene.userData.unseen(camera, leave) leaves out of the world, but not out of its shadows, see rooms.js. few = [InstancedMesh, how many of its first ones are seen]
  const gone = [], few = [], plainer = [], instead = (object, shape) => plainer.push([object, shape, object.geometry]), leave = (object, count) => { if (count !== undefined) few.push([object, count, object.count]); else if (object.visible) gone.push(object); };
  // plainer = things with a simpler shape because they are far, see afar.js. One with a hole in it stays whole
  const swap = cut => { for (const f of plainer) f[0].geometry = f[cut ? 1 : 2]; for (const p of picture.cuts) p.object.geometry = cut ? p.cut : p.whole; for (const o of gone) o.visible = !cut; };

  const picture = {
    cuts: new Set(),   // things drawn without some of their triangles: { object, whole, cut }, both are geometries, see holes.js
    shadows, renderer, look, canvas,
    shade: false,  // the player has a body: it casts a shadow into the world, and the arms and the thing in the hand with it
    shock: null,   // what shakes the finished picture: { x, y, roll, zoom, daze, dark }, see senses.js. rush = edges smeared by speed, 0 = not at all, 1 = as much as the most daze, may be more
    scope: null,   // the eye is in a scope: { open, angle, shadow: [right, up], reticle: 'cross' or 'chevrons' }, see `glass` in person.js
    get quality() { return level; },
    get size() { return { w: W, h: H }; },
    // All pixels the screen has for the picture
    get full() { const [w, h, dpr] = size; return { w: Math.round(w * dpr), h: Math.round(h * dpr) }; },
    // Rows of pixels it is drawn in, see `graphics` of quality.js
    get lines() { return lines; },
    set lines(rows) {
      if (rows === lines) return;
      const [, h, dpr] = size, was = sharpness(q, lines, h, dpr);
      lines = rows;
      if (h && !resting && sharpness(q, lines, h, dpr) !== was) make();
    },
    // A level of quality.js, or 'custom' and its details
    setQuality(id, details) {
      const next = valuesOf(id, details);
      if (!next || id === level && Object.keys(next).every(key => next[key] === q[key])) return;
      level = id; q = next;
      shadows.forget();
      if (size[0] && !resting) make();
      picture.onQuality?.(id);
    },
    onQuality: null,
    resize(w, h, dpr = 1) { if (w === size[0] && h === size[1] && dpr === size[2]) return; size = [w, h, dpr]; if (!resting) make(); },
    // While nobody looks: what is seen on the canvas stays, but the memory of the graphics card for drawing it is given back, about 0.5 GB in 2560 x 1440. render() or wake() take it again
    rest() { if (resting) return; resting = drawn(1, 1); free(); shadows.rest(); },
    wake() { if (!resting) return; resting.depthTexture.dispose(); resting.dispose(); resting = null; if (size[0]) make(); },
    // held = camera for the things in the hand, null = nothing is held, touching = the hands work on something in the world, so their shadow falls on it too
    render(scene, camera, held = null, touching = false) {
      picture.wake();
      if (!targets) return;
      leaveOut(scene, camera, H);
      try { picture.draw(scene, camera, held, touching); } finally { bringBack(); }
    },
    draw(scene, camera, held, touching) {   // only render() asks for it
      eye = camera;
      const { world, held: hand, joined, distances, corners, glow, haze } = targets;
      renderer.info.reset();
      sized(scene, q.shadow);
      renderer.toneMappingExposure = look.exposure;
      gone.length = few.length = plainer.length = 0;
      if (!picture.plain) { scene.userData.unseen?.(camera, leave); scene.userData.afar?.look(camera, world.height, instead); }
      shadows.world(scene, picture.shade ? 1 | 1 << HELD | 1 << SHADE : touching ? 1 | 1 << HELD : 1, () => { swap(true); depth.draw(camera, picture.plain); swap(false); for (const f of few) f[0].count = f[1]; }, () => swap(false));
      renderer.setRenderTarget(world);
      renderer.setClearColor(0, 1);
      renderer.clear();
      renderer.autoClearDepth = false;   // the largest things are in it already
      swap(true);   // three.js takes shapes of all things before it asks for shadows
      try { renderer.render(scene, camera); } finally { swap(false); for (const f of few) f[0].count = f[2]; }
      renderer.autoClearDepth = true;
      const back = scene.background;
      renderer.setRenderTarget(hand);
      renderer.setClearColor(0, 0);
      if (!held && blank !== hand) { renderer.render(nothing, camera); blank = hand; }   // clear() alone would leave the last thing in the smoothed picture
      if (held) {
        renderer.clear();
        blank = null;
        // Lights are seen by layers too. userData.held = share of a light that reaches the things in the hand, when they stand in its way themselves
        const dimmed = [], fresh = scene.matrixWorldAutoUpdate;
        lights.forEach(o => { o.layers.enable(HELD); if (o.userData.held !== undefined) { dimmed.push([o, o.intensity]); o.intensity *= o.userData.held; } });
        scene.background = null;
        if (!touching) shadows.hand(1 | 1 << HELD, 1 << HELD | 1 << SHADE, held);
        scene.matrixWorldAutoUpdate = false;   // nothing moved since the world was drawn
        renderer.render(scene, held);
        scene.matrixWorldAutoUpdate = fresh;
        scene.background = back;
        for (const [light, full] of dimmed) light.intensity = full;
      }
      shadows.done();
      const corner = q.ao && look.ao, airy = distances && look.air && air.ready(look.air, lights, camera, distances.texture, q.air);
      if (corner || airy) {
        for (const { uniforms } of [far, ao]) { setLens(uniforms.worldLens.value, camera); setLens(uniforms.heldLens.value, held ?? camera); }
        pass(far, distances, { worldDepth: world.depthTexture, heldDepth: hand.depthTexture });
      }
      if (airy) {
        const [march, spread] = air.materials;
        pass(march, haze[0]);
        spread.uniforms.way.value.set(1 / haze[0].width, 0); pass(spread, haze[1], { map: haze[0].texture });
        spread.uniforms.way.value.set(0, 1 / haze[0].height); pass(spread, haze[0], { map: haze[1].texture });
      }
      if (corner) {
        ao.uniforms.reach.value.set(...look.aoReach);
        const w = corners[0].width, h = corners[0].height;
        ao.uniforms.dot_.value.set(1 / w, 1 / h);
        pass(ao, corners[0], { distances: distances.texture });
        blur.uniforms.way.value.set(1 / w, 0); pass(blur, corners[1], { map: corners[0].texture });
        blur.uniforms.way.value.set(0, 1 / h); pass(blur, corners[0], { map: corners[1].texture });
      }
      pass(join, joined, { world: world.texture, held: hand.texture, corners: corner ? corners[0].texture : white, ao: look.ao, air: airy ? haze[0].texture : white, distances: airy ? distances.texture : white, airy: airy ? 1 : 0 });
      let from = joined;
      glow.forEach((to, i) => { down.uniforms.dot_.value.set(1 / from.width, 1 / from.height); pass(down, to, { map: from.texture, first: i ? 0 : 1 }); from = to; });
      renderer.autoClear = false;   // each level is added to the larger one
      for (let i = glow.length - 1; i > 0; i--) { up.uniforms.dot_.value.set(1 / glow[i].width, 1 / glow[i].height); pass(up, glow[i - 1], { map: glow[i].texture }); }
      renderer.autoClear = true;
      const { x = 0, y = 0, roll = 0, zoom = 1, daze = 0, rush = 0, dark = 0 } = picture.shock ?? {};
      final.uniforms.shake.value.set(x, y, roll, zoom);
      const { open = 0, angle = 1, shadow = NO_SHADOW, reticle } = picture.scope ?? {};
      final.uniforms.scope.value.set(open, angle, ...shadow); final.uniforms.reticle.value = reticle === 'chevrons' ? 1 : 0;
      final.uniforms.film.value.set(graphics.film ? look.film : 0, Math.floor(performance.now() / 1000 * FILM) % 64, Math.max(1, H / 900), look.film * look.grainy * graphics.grain);
      pass(final, null, { aspect: W / H, daze, rush, dark, map: joined.texture, glow: glow[0].texture, bloom: look.bloom / glow.length * 2, vignette: look.vignette, grain: look.grain * graphics.grain, sharpen: look.sharpen, grade: graphics.film ? look.grade : 0, time: frame++ % 64 / 64 });
    },
    // Prepares all materials ahead, so that nothing hitches when it is first seen: how it looks, its shadow and what draws the finished picture. Best before the thing is in the scene, see stage.bring()
    // whole = the scene with the lights, when only a part of it is new
    async compile(scene, camera, whole = null) {
      const meshes = [], seen = new Map(), pairs = [];
      const take = o => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) meshes.push(o); };
      for (const root of [scene].flat()) root.traverse(take);
      if (!whole) for (const root of picture.waiting) root.traverse(take);
      const add = (mesh, material) => {
        // One mesh of each kind is enough for a material
        const kind = (mesh.isSkinnedMesh ? 1 : 0) + (mesh.isInstancedMesh ? mesh.instanceColor ? 4 : 2 : 0) + (mesh.geometry?.attributes.tangent ? 8 : 0) + (mesh.geometry?.morphAttributes.position ? 16 : 0), known = seen.get(material) ?? 0;
        if (known & 1 << kind) return;
        seen.set(material, known | 1 << kind); pairs.push([mesh, material]);
      };
      for (const o of meshes) for (const m of [o.material ?? []].flat()) add(o, m);
      for (const [o, m] of [...shadows.pairs(meshes), ...depth.pairs(meshes)]) add(o, m);
      // three.js asks every mesh with bones for its middle, to sort by, and that goes through all of its points
      for (const o of meshes) if (o.isSkinnedMesh && !o.frustumCulled && !o.boundingSphere && o.geometry.attributes.position) await ready.piece(() => o.computeBoundingSphere());
      const from = whole ?? scene, to = targets?.world ?? resting;
      const shapes = (async () => { for (const work = shadows.shapes(meshes); ;) { let step; await ready.piece(() => { step = work.next(); }); if (step.done) return; } })();
      await Promise.all([ready.programs(pairs, camera, from, to), shapes]);
      const now = tuned();   // without it they would be made for other numbers and once more in the first picture, which waits for them
      if (passed === now || !to) return;
      passed = now;
      await ready.programs([[shadows.sheet, shadows.sheet.material], ...[far, ao, blur, join, down, up, ...air.materials].map(m => [full, m])], flat, sheet, to);
      await ready.programs([[full, final]], flat, sheet, null);
    },
    // Things added to a scene that is being drawn: they are seen only when nothing about them makes the picture wait. Before that the scene is not lit and all of it is prepared at once
    async bring(objects, scene, camera) {
      if (!scene.environment) return;
      const hidden = objects.filter(o => o.visible);
      for (const o of hidden) o.visible = false;
      try { await picture.compile(objects, camera, scene); await picture.upload(objects); } finally { for (const o of hidden) o.visible = true; }
    },
    waiting: new Set(),   // roots of things that are not in the scene yet, they are prepared with all of it
    // A picture that will be needed goes to the graphics card
    ready: texture => ready.textures([texture]),
    // Pictures of all materials go to the graphics card
    async upload(scene, gentle = false) {
      const found = new Set(), roots = scene.isScene ? [scene, ...picture.waiting] : [scene].flat();
      for (const root of roots) root.traverse(o => { for (const m of [o.material ?? []].flat()) for (const t of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map(u => u?.value)]) if (t?.isTexture && !t.isRenderTargetTexture && t.version) found.add(t); });
      await ready.textures(found, gentle);
    },
    // Shapes of all things in it as well
    async shapes(scene) { const meshes = []; scene.traverse(o => { if (o.isMesh) meshes.push(o); }); await ready.shapes(meshes); },
    // Takes a scene that will not be drawn for some time off the graphics card: pictures, shapes and maps of its lamps. Programs stay, they are small and slow to make. kept = scenes that go on, nothing they have goes away
    release(scene, kept = []) {
      const has = roots => {
        const textures = new Set(), geometries = new Set();
        for (const root of roots) root.traverse(o => {
          if (o.geometry) geometries.add(o.geometry);
          for (const m of [o.material ?? []].flat()) for (const t of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map(u => u?.value)]) if (t?.isTexture && !t.isRenderTargetTexture) textures.add(t);
        });
        return { textures, geometries };
      };
      const its = has([scene]), others = has([...kept, ...picture.waiting]);
      ready.release({ textures: [...its.textures].filter(t => !others.textures.has(t)), geometries: [...its.geometries].filter(g => !others.geometries.has(g)) });
      scene.traverse(o => {
        if (o.isInstancedMesh) o.dispose();
        if (o.isLight && o.shadow) { shadows.drop(o); o.shadow.map?.dispose(); o.shadow.map = null; }
      });
    },
    // What a mesh will need once there are holes in it, see holes.js
    async holed(mesh, holes, scene) { if (eye) await ready.programs([[mesh, holes.copyOf(mesh.material)], [mesh, holes.depthOf(mesh.material.side)]], eye, scene, targets?.world ?? resting); },
    // Programs for a material on its own, see surroundings.js
    programs: (pairs, camera, scene, target) => ready.programs(pairs, camera, scene, target),
    dispose() { free(); resting?.dispose(); shadows.dispose(); depth.dispose(); air.dispose(); for (const m of [far, ao, blur, join, down, up, final]) m.dispose(); full.geometry.dispose(); white.dispose(); renderer.dispose(); }
  };
  return picture;
}
