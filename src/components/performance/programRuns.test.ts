import { expect, it } from 'vitest';
import * as THREE from 'three';
import { scheduleOpaque } from './passBatches';
it('joins disjoint opaque program runs and keeps depth ties, orders and custom draws stable', () => {
  const camera = new THREE.PerspectiveCamera();
  const g = new THREE.BoxGeometry();
  g.computeBoundingSphere();
  const renderer = {
    capabilities: {},
    properties: { get: (m: THREE.Material) => ({ currentProgram: { id: m.userData.program } }) },
  } as unknown as THREE.WebGLRenderer;
  function make(id: number, z: number) {
    const material = new THREE.MeshStandardMaterial();
    material.userData.program = id % 2;
    const object = new THREE.Mesh(g, material);
    object.position.z = -z;
    object.updateMatrixWorld();
    return {
      id,
      object,
      geometry: g,
      material,
      materialVariant: 0,
      groupOrder: 0,
      renderOrder: 0,
      z,
      group: null,
    };
  }
  const run = (middle: ReturnType<typeof make>) => {
    const items = [make(1, 10), middle, make(3, 12)];
    scheduleOpaque(items, camera, renderer);
    return items.map((x) => x.id);
  };
  expect(run(make(2, 40))).toEqual([1, 3, 2]);
  expect(run(make(2, 12))).toEqual([1, 2, 3]);
  const m = make(2, 40);
  m.renderOrder = 1;
  expect(run(m)).toEqual([1, 2, 3]);
  m.renderOrder = 0;
  m.object.onBeforeRender = () => {};
  expect(run(m)).toEqual([1, 2, 3]);
});
