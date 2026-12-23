// Three levels of quality. scale = share of the screen's resolution, dpr = the most pixels per point of the screen, samples = smoothing of edges,
// ao = samples of the shading of corners (0 = off), shadow = size of the shadow maps, bloom = levels of the glow
export const QUALITY = {
  low: { name: 'Low', scale: 0.75, dpr: 1, samples: 2, ao: 0, shadow: 1024, bloom: 3 },
  medium: { name: 'Medium', scale: 1, dpr: 1.25, samples: 4, ao: 8, shadow: 2048, bloom: 4 },
  high: { name: 'High', scale: 1, dpr: 2, samples: 4, ao: 16, shadow: 4096, bloom: 5 }
};
const ORDER = ['high', 'medium', 'low'];

// Goes one level down when the picture is slower than `least` frames per second for two seconds. Never back up: whether there is room to spare cannot be told from a steady 60
export function createWatch(picture, least = 50) {
  let time = 0, frames = 0, rest = 3;
  return dt => {
    if (dt > 0.09) return;   // a hidden tab or loading, not a slow picture
    if (rest > 0) { rest -= dt; return; }
    time += dt; frames++;
    if (time < 2) return;
    const next = ORDER[ORDER.indexOf(picture.quality) + 1];
    if (frames / time < least && next) { picture.setQuality(next); rest = 3; }
    time = frames = 0;
  };
}
