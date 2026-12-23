// Camera: follows a target, shakes, zooms. x, y = middle of the picture, w, h = size of the view in game pixels
export function createCamera() {
  let target = null, smooth = 8, lead = 0, trauma = 0, clock = 0, lx = 0, ly = 0;
  const cam = {
    x: 0, y: 0, w: 640, h: 360, zoom: 1, wantZoom: null, bounds: null, ox: 0, oy: 0,   // bounds: { x, y, w, h } the view stays inside; ox, oy = shake
    globe: null,   // { r, rim, sky }: the world is seen as a ball around the middle of the picture. r = its radius in pixels of the view (the larger the flatter), rim = colour of its air, null = none, sky = colour behind it
    // How many times more of the world is seen than on a flat picture
    get wide() { const t = cam.globe ? Math.min(1, Math.hypot(cam.w, cam.h) / 2 / cam.globe.r) : 0; return t > 0.01 ? Math.asin(t) / t : 1; },
    // lead = how many seconds ahead of a moving target to look, smooth = speed of catching up (0 = stuck to the target)
    follow(o, options = {}) { target = o; ({ smooth = 8, lead = 0 } = options); if (options.now !== false && o) cam.jump(o.x, o.y); },
    jump(x, y) { cam.x = x; cam.y = y; lx = ly = 0; },
    zoomTo(z) { cam.wantZoom = z; },
    shake(power = 0.5) { trauma = Math.min(1, trauma + power); },
    update(dt, alpha = 1) {
      clock += dt;
      if (cam.wantZoom) cam.zoom += (cam.wantZoom - cam.zoom) * (1 - Math.exp(-dt * 5));
      if (target) {
        const k = smooth ? 1 - Math.exp(-dt * smooth) : 1, slow = 1 - Math.exp(-dt * 3);
        lx += ((target.vx ?? 0) * lead - lx) * slow; ly += ((target.vy ?? 0) * lead - ly) * slow;
        const x = (target.px ?? target.x) + (target.x - (target.px ?? target.x)) * alpha + lx, y = (target.py ?? target.y) + (target.y - (target.py ?? target.y)) * alpha + ly;
        cam.x += (x - cam.x) * k; cam.y += (y - cam.y) * k;
      }
      if (cam.bounds) {
        const b = cam.bounds, hw = cam.w / cam.zoom / 2, hh = cam.h / cam.zoom / 2;
        cam.x = b.w < hw * 2 ? b.x + b.w / 2 : Math.min(b.x + b.w - hw, Math.max(b.x + hw, cam.x));
        cam.y = b.h < hh * 2 ? b.y + b.h / 2 : Math.min(b.y + b.h - hh, Math.max(b.y + hh, cam.y));
      }
      trauma = Math.max(0, trauma - dt * 1.6);
      const s = trauma * trauma * 9;
      cam.ox = Math.sin(clock * 71) * s; cam.oy = Math.sin(clock * 83 + 2) * s;
    },
    toWorld: (x, y) => ({ x: (x - cam.w / 2) / cam.zoom + cam.x, y: (y - cam.h / 2) / cam.zoom + cam.y }),
    toScreen: (x, y) => ({ x: (x - cam.x) * cam.zoom + cam.w / 2, y: (y - cam.y) * cam.zoom + cam.h / 2 }),
    // Is a circle in the picture? Nothing outside needs to be drawn
    sees: (x, y, r = 0) => Math.abs(x - cam.x) < cam.w * cam.wide / cam.zoom / 2 + r + 12 && Math.abs(y - cam.y) < cam.h * cam.wide / cam.zoom / 2 + r + 12
  };
  return cam;
}
