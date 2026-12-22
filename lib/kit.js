// Building kit for models: bones, shapes and materials
import * as THREE from 'three';

export function createKit() {
  const root = new THREE.Group();
  const bones = {};
  return {
    root, bones,
    ball: new THREE.SphereGeometry(1, 40, 28),
    cone: new THREE.ConeGeometry(1, 1, 24),
    capsule: (r, len) => new THREE.CapsuleGeometry(r, len, 10, 24),
    mat: (color, roughness = 0.6) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
    group(parent, x = 0, y = 0, z = 0) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    },
    bone(parent, name, x = 0, y = 0, z = 0) {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      parent.add(b);
      return bones[name] = b;
    },
    add(parent, geo, material, [x, y, z], scale = [1, 1, 1], rot = [0, 0, 0]) {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.scale.set(...scale);
      m.rotation.set(...rot);
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    }
  };
}
