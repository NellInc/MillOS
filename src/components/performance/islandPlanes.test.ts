import * as T from 'three';
import { expect, it } from 'vitest';
import { coveredBatch, fitStaticIslands } from './staticVisibility';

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
