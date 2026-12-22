// Basic shapes that the things in things.js are made of. Used by the world and by the models in the Models view
import * as THREE from 'three';

export const SHAPES = {
  cube: () => new THREE.BoxGeometry(1, 1, 1), cylinder: () => new THREE.CylinderGeometry(0.42, 0.5, 1, 7), cone: (sides = 6) => new THREE.ConeGeometry(0.5, 1, sides),
  stone: () => new THREE.IcosahedronGeometry(0.5, 0), crystal: () => new THREE.OctahedronGeometry(0.5, 0)
};
export const flat = geo => { const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); g.computeVertexNormals(); return g; };
