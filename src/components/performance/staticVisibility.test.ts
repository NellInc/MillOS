import { expect, it } from 'vitest';
import * as THREE from 'three';
import { setVisualTerm } from '../../runtime/visualTerms';
import { collectStaticBatchCandidates, createStaticMeshBatches } from './StaticMeshBatch';

it.each([2, 32])(
  'rejects an empty aisle between %i solids, retaining the side view and shadow camera',
  (n) => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), material);
      m.position.set(i % 2 ? 3 : 25, 1, 1 + i * 0.05);
      m.castShadow = true;
      root.add(m);
    }
    root.updateMatrixWorld();
    const batches = createStaticMeshBatches(root, collectStaticBatchCandidates(root), 'aisle', 2);
    expect(batches).toHaveLength(1);
    const mesh = batches[0].mesh;
    root.updateMatrixWorld();
    const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 100);
    cam.position.set(14, 1, 12);
    cam.updateMatrixWorld();
    const f = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    );
    try {
      setVisualTerm('staticIslands', 0);
      expect(mesh.intersectsFrustum(f)).toBe(true);
      setVisualTerm('staticIslands', 1);
      expect(mesh.intersectsFrustum(f)).toBe(false);
      const sun = new THREE.OrthographicCamera(-20, 20, 20, -20, 0.1, 100);
      sun.position.copy(cam.position);
      sun.updateMatrixWorld();
      expect(
        mesh.intersectsFrustum(
          new THREE.Frustum().setFromProjectionMatrix(
            new THREE.Matrix4().multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)
          )
        )
      ).toBe(true);
      root.position.x = 11;
      root.updateMatrixWorld();
      expect(mesh.intersectsFrustum(f)).toBe(true);
    } finally {
      setVisualTerm('staticIslands', 1);
    }
  }
);
