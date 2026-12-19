import { expect, it } from 'vitest';
import * as THREE from 'three';
import { setVisualTerm } from '../../runtime/visualTerms';
import { collectStaticBatchCandidates, createStaticMeshBatches } from './StaticMeshBatch';

it('submits identical transformed corners, colours and seams in both vertex paths', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: '#865431' });
  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1 + i / 7, 2, 24), material);
    mesh.position.x = 3 * i;
    mesh.rotation.z = i * 0.2;
    root.add(mesh);
  }
  root.updateMatrixWorld(true);
  const expected = root.children.map((o) => {
    const m = o as THREE.Mesh;
    return m.geometry.toNonIndexed().applyMatrix4(m.matrixWorld);
  });
  const [batch] = createStaticMeshBatches(root, collectStaticBatchCandidates(root), 'reuse', 2);
  const mesh = batch.mesh,
    indexed = mesh.geometry;
  try {
    expect(indexed.attributes.position.count).toBeLessThan(indexed.index!.count * 0.6);
    setVisualTerm('journeyVertexReuse', 0);
    expect(mesh.geometry.index).toBeNull();
    const expanded = indexed.toNonIndexed();
    for (const key of ['position', 'normal', 'uv', 'color']) {
      const actual = Array.from(mesh.geometry.attributes[key].array);
      expect(actual).toEqual(Array.from(expanded.attributes[key].array));
      if (key !== 'color')
        expect(actual).toEqual(expected.flatMap((g) => Array.from(g.attributes[key].array)));
    }
    setVisualTerm('journeyVertexReuse', 1);
    expect(mesh.geometry).toBe(indexed);
  } finally {
    batch.releaseControl?.();
    setVisualTerm('journeyVertexReuse', 1);
  }
});
