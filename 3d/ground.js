// A piece of ground under somebody who moves, for looking at them: shadows fall on it and lines on it run away under their feet. It fades out around them.
//   const ground = createGround(2.6); scene.add(ground.mesh); ground.under(x, z);
import * as THREE from 'three';

// radius = how far it reaches, cell = distance of the lines, m
export function createGround(radius = 2.6, cell = 0.5) {
  const drawn = (size, paint) => { const c = document.createElement('canvas'); c.width = c.height = size; paint(c.getContext('2d'), size); return new THREE.CanvasTexture(c); };
  const map = drawn(256, (g, s) => { g.fillStyle = '#6a6e74'; g.fillRect(0, 0, s, s); g.strokeStyle = '#8b9097'; g.lineWidth = 5; g.strokeRect(0, 0, s, s); });
  const alphaMap = drawn(256, (g, s) => { const f = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); f.addColorStop(0, '#fff'); f.addColorStop(0.45, '#fff'); f.addColorStop(1, '#000'); g.fillStyle = f; g.fillRect(0, 0, s, s); });
  const n = 2 * radius / cell;
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(n, n); map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * radius, 2 * radius).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, alphaMap, transparent: true, depthWrite: false, roughness: 0.9 }));
  mesh.receiveShadow = true;
  return {
    mesh,
    under(x, z) { mesh.position.set(x, 0, z); map.offset.set(x / cell - n / 2, -z / cell - n / 2); },
    dispose() { mesh.geometry.dispose(); mesh.material.dispose(); map.dispose(); alphaMap.dispose(); }
  };
}
