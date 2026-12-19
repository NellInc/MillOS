import { expect, it } from 'vitest';
import * as T from 'three';
import { compactFacadeDraws } from './passBatches';

it.each([true, false])(
  'covers a machine only behind a drawn masonry face, indexed=%s',
  (indexed) => {
    const camera = new T.PerspectiveCamera(75, 1, 0.1, 300);
    camera.position.set(0, 3, 100);
    camera.updateMatrixWorld();
    const make = (x: number, z: number, size: number) => {
      const box = new T.BoxGeometry(size, size, 0.3);
      const mesh = new T.Mesh(indexed ? box : box.toNonIndexed(), new T.MeshStandardMaterial());
      mesh.position.set(x, 3, z);
      mesh.updateMatrixWorld();
      return mesh;
    };
    const left = make(-4, 80, 6),
      right = make(4, 80, 6),
      gap = make(0, 60, 1),
      behind = make(-8, 60, 1);
    left.userData.staticBatch = right.userData.staticBatch = true;
    const drawn = () => {
      const list = [left, right, gap, behind].map((object) => ({
        object,
        geometry: object.geometry,
        material: object.material,
        group: null,
      })) as Parameters<typeof compactFacadeDraws>[0];
      compactFacadeDraws(list, camera);
      return list.map((i) => i.object.id);
    };
    expect(drawn()).toEqual([left.id, right.id, gap.id]);
    left.material.transparent = true;
    expect(drawn()).toContain(behind.id);
    left.material.transparent = false;
    left.geometry.setDrawRange(0, 3);
    expect(drawn()).toContain(behind.id);
    left.geometry.setDrawRange(0, Infinity);
    // The same machine now projects through the central opening.
    camera.position.x = 8;
    camera.updateMatrixWorld();
    expect(drawn()).toContain(behind.id);
  }
);
