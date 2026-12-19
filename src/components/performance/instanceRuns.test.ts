import { expect, it } from 'vitest';
import * as THREE from 'three';
import { instanceRuns } from './passBatches';

it('submits exact adjacent instance rows, respecting colours, live counts, shadows and transforms', () => {
  const runs = instanceRuns(),
    geometry = new THREE.BoxGeometry(),
    material = new THREE.MeshStandardMaterial();
  const make = (id: number) => {
    const object = new THREE.InstancedMesh(geometry, material, 3);
    object.count = 2;
    for (let i = 0; i < 2; i++) {
      object.setMatrixAt(i, new THREE.Matrix4().makeTranslation(id, i, 0));
      object.setColorAt(i, new THREE.Color(id, i, 0));
    }
    return {
      id,
      object,
      material,
      geometry,
      groupOrder: 0,
      renderOrder: 0,
      z: id,
      group: null,
      materialVariant: 2,
    };
  };
  const a = make(1),
    b = make(2),
    c = make(3),
    d = make(4),
    e = make(5);
  const old = a.object;
  b.object.count = 1;
  c.object.receiveShadow = true;
  d.object.matrixWorld.makeTranslation(1, 0, 0);
  const list = [a, b, c, d, e];
  runs.combine(list);
  expect(list.map((x) => x.id)).toEqual([1, 3, 4, 5]);
  expect(a.object.count).toBe(3);
  expect(old.count).toBe(2);
  expect([...a.object.instanceMatrix.array.slice(0, 48)]).toEqual([
    ...old.instanceMatrix.array.slice(0, 32),
    ...b.object.instanceMatrix.array.slice(0, 16),
  ]);
  expect([...a.object.instanceColor!.array.slice(0, 9)]).toEqual([1, 0, 0, 1, 1, 0, 2, 0, 0]);
  const pair = [make(7), make(8)];
  runs.combine(pair);
  expect(pair[0].object).toBe(a.object);
  expect(pair[0].object.instanceMatrix.array[12]).toBe(7);
  const local = [make(9), make(10)];
  material.defines = { MILL_GRAIN_FEED: 1 };
  runs.combine(local);
  expect(local).toHaveLength(2);
  material.defines = {};
  geometry.setAttribute('decal', new THREE.InstancedBufferAttribute(new Float32Array(3), 1));
  runs.combine(local);
  expect(local).toHaveLength(2);
  expect(runs.stage.children).toHaveLength(0);
  runs.dispose();
});
