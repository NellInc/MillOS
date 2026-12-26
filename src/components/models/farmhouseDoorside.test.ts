import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createFarmhouseDoorsideGeometry } from './farmhouseDoorside';

async function farmhouse() {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read('public/models/farm/farmhouse.glb');
  const primitive = document.getRoot().listMeshes()[0].listPrimitives()[0];
  const geometry = new THREE.BufferGeometry();
  for (const [name, semantic, size] of [
    ['position', 'POSITION', 3],
    ['uv', 'TEXCOORD_0', 2],
  ] as const) {
    const from = primitive.getAttribute(semantic)!;
    const values: number[] = [];
    for (let i = 0; i < from.getCount(); i++) values.push(...from.getElement(i, []));
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  }
  geometry.setIndex([...primitive.getIndices()!.getArray()!]);
  return geometry;
}

/** How far the joinery on the front wall reaches along it, metres from the model's middle. */
function joinery(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  let [left, right] = [Infinity, -Infinity];
  for (let k = 0; k < geometry.index!.count; k++) {
    const i = geometry.index!.getX(k);
    const [x, y, z] = [p.getX(i) * 6.001156, p.getY(i) * 6.001156 + 2.615858, p.getZ(i) * 6.001156];
    // In front of the wall, between sill and lintel, beside the door (z -1.01 to 0.03).
    if (x < 2.336 || x > 2.4 || y < 0.9 || y > 1.95 || (z > -1.05 && z < 0.06)) continue;
    left = Math.min(left, z);
    right = Math.max(right, z);
  }
  return [left, right];
}

it('keeps the farmhouse shutters off the door and loses the one without a window', async () => {
  const source = await farmhouse();
  expect(joinery(source)[0]).toBeLessThan(-1.7);
  const tidy = createFarmhouseDoorsideGeometry(source);
  expect(tidy).not.toBe(source);
  expect(tidy.index!.count).toBeLessThan(source.index!.count);
  // Clear of the door frame by a hand at least, and still a pair.
  expect(joinery(tidy)[0]).toBeGreaterThan(0.2);
  expect(joinery(tidy)[1]).toBeLessThan(2.2);
  // The wall is whole where the wide shutters were, and its plaster faces out.
  const p = tidy.getAttribute('position');
  const near: number[] = [];
  for (let k = 0; k < tidy.index!.count; k += 3) {
    const face = [0, 1, 2].map((corner) => tidy.index!.getX(k + corner));
    if (face.some((i) => p.getX(i) * 6.001156 > 2.2)) near.push(...face);
  }
  const face = new THREE.BufferGeometry().setAttribute('position', p).setIndex(near);
  const front = new THREE.Mesh(face, new THREE.MeshBasicMaterial());
  for (let y = 0.5; y < 2.4; y += 0.055)
    for (let z = -2.2; z < 2.4; z += 0.035) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(1, (y - 2.615858) / 6.001156, z / 6.001156),
        new THREE.Vector3(-1, 0, 0)
      );
      const [hit] = ray.intersectObject(front);
      expect((hit?.point.x ?? 0) * 6.001156, `${y}, ${z}`).toBeGreaterThan(2.29);
    }
  const box = new THREE.BoxGeometry();
  expect(createFarmhouseDoorsideGeometry(box)).toBe(box);
});
