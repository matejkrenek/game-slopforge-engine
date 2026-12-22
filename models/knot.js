// Knot: the simplest possible model, one bone and one shape
import * as THREE from 'three';

export default {
  id: 'knot',
  name: 'Knot',
  type: 'other',
  build(kit) {
    const center = kit.bone(kit.root, 'center', 0, 1.6, 0);
    kit.add(center, new THREE.TorusKnotGeometry(0.85, 0.3, 220, 36), kit.mat('#f6ead6', 0.25), [0, 0, 0]);
    return { rootBone: 'center' };
  },
  anims: {
    'Spins': t => ({ center: [0, t * 0.5, 0], move: [0, Math.sin(t * 1.2) * 0.1, 0] }),
    'Rolls': t => ({ center: [0, 0, -Math.sin(t) * 2], move: [Math.sin(t) * 1.6, -0.35, 0] })
  },
  labels: { center: 'Middle' },
  view: { cam: [4, 3, 6.5], target: [0, 1.4, 0] }
};
