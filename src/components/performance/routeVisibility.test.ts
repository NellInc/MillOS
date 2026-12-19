import { expect, it } from 'vitest';
import * as THREE from 'three';
import { compactRouteDraws } from './passBatches';
import { visualTermSnapshot } from '../../runtime/visualTerms';

it('keeps the expensive scan out of ordinary first-person play', () => {
  expect(visualTermSnapshot().routeVisibility).toBe(0);
});

function block(x: number, z: number, size = 1) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, size, 0.4),
    new THREE.MeshStandardMaterial()
  );
  mesh.position.set(x, 0, z);
  mesh.updateMatrixWorld();
  return mesh;
}
function submit(
  objects: THREE.Mesh[],
  camera: THREE.Camera = new THREE.PerspectiveCamera(75, 1, 0.1, 300)
) {
  const list = objects.map((object) => ({
    object,
    material: object.material,
    geometry: object.geometry,
    group: null,
  })) as Parameters<typeof compactRouteDraws>[0];
  compactRouteDraws(list, camera);
  return list.map((item) => item.object.id);
}
it('culls only wholly covered draws and keeps order, picking and shadows intact', () => {
  const wall = block(0, -5, 6),
    far = block(0, -12),
    near = block(0, -3),
    edge = block(7, -12);
  far.castShadow = true;
  expect(submit([far, near, wall, edge])).toEqual([near.id, wall.id, edge.id]);
  expect(far.visible && far.castShadow).toBe(true);
  wall.position.x = 5;
  wall.updateMatrixWorld();
  expect(submit([far, wall])).toEqual([far.id, wall.id]);
});
it('keeps openings, clipped panels, alpha cutouts and shader motion', () => {
  const wall = block(0, -5, 6),
    far = block(0, -12);
  expect(submit([block(-3, -5, 4), block(3, -5, 4), far])).toContain(far.id);
  expect(submit([wall, far], new THREE.PerspectiveCamera(75, 1, 6, 300))).toContain(far.id);
  wall.material.alphaTest = 0.5;
  expect(submit([wall, far])).toContain(far.id);
  wall.material.alphaTest = 0;
  far.material.onBeforeCompile = () => {};
  expect(submit([wall, far])).toContain(far.id);
});
it('checks every active instance and re-evaluates a moving wall', () => {
  const wall = new THREE.InstancedMesh(
    new THREE.BoxGeometry(6, 6, 0.4),
    new THREE.MeshStandardMaterial(),
    1
  );
  const pair = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial(),
    2
  );
  wall.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -5));
  pair.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -12));
  pair.setMatrixAt(1, new THREE.Matrix4().makeTranslation(8, 0, -12));
  expect(submit([wall, pair])).toContain(pair.id);
  pair.count = 1;
  expect(submit([wall, pair])).toEqual([wall.id]);
  wall.setMatrixAt(0, new THREE.Matrix4().makeTranslation(8, 0, -5));
  expect(submit([wall, pair])).toContain(pair.id);
});
