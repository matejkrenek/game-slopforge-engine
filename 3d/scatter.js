// Where the pellets of one shot go: count pairs [right, up], radians from the way of the barrel, all within `spread`. Never two on one side and none on the other:
// one goes near the middle, the others around it, each in its own ring and its own part of the circle, only not quite evenly
export function scatter(count, spread, random = Math.random) {
  const first = random() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const r = spread * Math.sqrt((i + random()) / count), a = first + i * 2.4 + (random() - 0.5) * 0.7;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}
