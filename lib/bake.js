// Joins the static parts of a group into one mesh per material, so gear draws fast
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function bake(group) {
  const byMaterial = new Map(), used = new Set(), m = new THREE.Matrix4();
  const collect = (o, matrix) => {
    for (const c of o.children) {
      c.updateMatrix();
      const at = matrix.clone().multiply(c.matrix);
      if (c.isMesh) {
        const parts = byMaterial.get(c.material) ?? byMaterial.set(c.material, []).get(c.material);
        const flat = c.geometry.clone();
        if (!flat.index) flat.setIndex([...Array(flat.attributes.position.count).keys()]);
        for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
        if (c.isInstancedMesh) for (let i = 0; i < c.count; i++) { c.getMatrixAt(i, m); parts.push(flat.clone().applyMatrix4(m.premultiply(at))); }
        else parts.push(flat.applyMatrix4(at));
        used.add(c.geometry);
      }
      collect(c, at);
    }
  };
  collect(group, new THREE.Matrix4());
  group.clear();
  for (const [material, parts] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  used.forEach(g => g.dispose());
}
