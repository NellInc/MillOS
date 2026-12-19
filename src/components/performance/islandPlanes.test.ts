import * as T from 'three';
import { expect, it } from 'vitest';
import { coveredBatch, fitStaticIslands, installFrameTransforms } from './staticVisibility';
import { setVisualTerm } from '../../runtime/visualTerms';

it('retains stock matrices under motion, pivots, hidden children and custom camera updates', () => {
  const scene = new T.Scene(),
    parent = new T.Group(),
    leaf = new T.Mesh(),
    camera = new T.PerspectiveCamera();
  scene.add(parent);
  parent.add(leaf);
  leaf.add(camera);
  leaf.visible = false;
  leaf.position.set(1, 2, 3);
  leaf.rotation.y = 0.5;
  parent.pivot = new T.Vector3(2, 1, 0);
  const release = installFrameTransforms(scene);
  try {
    for (let i = 0; i < 12; i++) {
      parent.position.z = i;
      parent.scale.set(-1, 2, i);
      parent.rotation.y = i > 6 ? 0.4 : 0;
      setVisualTerm('frameTransforms', 0);
      scene.updateMatrixWorld();
      const expected = [parent, leaf, camera].map((x) => x.matrixWorld.clone());
      for (const x of [parent, leaf, camera]) x.matrixWorld.identity();
      setVisualTerm('frameTransforms', 1);
      scene.updateMatrixWorld();
      expect([parent, leaf, camera].map((x) => x.matrixWorld)).toEqual(expected);
    }
  } finally {
    setVisualTerm('frameTransforms', 1);
    release?.();
  }
  expect(Object.hasOwn(scene, 'updateMatrixWorld')).toBe(false);
});

it('keeps an opening in a multi-island draw, and fails open on changed instance data', () => {
  const a = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 2);
  const boxes = [-6, 6].map((x, i) => {
    a.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 0, -6));
    return new T.Box3().setFromCenterAndSize(new T.Vector3(x, 0, -6), new T.Vector3(1, 1, 1));
  });
  fitStaticIslands(a, boxes);
  expect(coveredBatch(a, (b) => b.max.x < 0)).toBe(false);
  expect(coveredBatch(a, (b) => b.max.x < 0 || b.min.x > 0)).toBe(true);
  a.instanceMatrix.needsUpdate = true;
  expect(coveredBatch(a, () => true)).toBe(false);
});
