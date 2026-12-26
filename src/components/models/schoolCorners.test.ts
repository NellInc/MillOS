/** The school's corner stones (ART A14): laid close, and hardly proud of the walls. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { createSchoolCornerGeometry, SCHOOL_CORNER_STONES } from './schoolCorners';

async function village(asset: string) {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(`public/models/village/${asset}.glb`);
  const primitive = document.getRoot().listNodes()[0].getMesh()!.listPrimitives()[0];
  const read = (name: string, size: number) => {
    const from = primitive.getAttribute(name)!;
    const values: number[] = [];
    for (let i = 0; i < from.getCount(); i++) values.push(...from.getElement(i, []));
    return new THREE.Float32BufferAttribute(values, size);
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', read('POSITION', 3));
  geometry.setAttribute('normal', read('NORMAL', 3));
  geometry.setAttribute('uv', read('TEXCOORD_0', 2));
  geometry.setIndex([...primitive.getIndices()!.getArray()!]);
  return geometry;
}

/** The furthest any corner stone stands out of the walls, x 5 and z 3.5, and how far up it sees one. */
function proudest(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  let most = 0;
  for (let i = 0; i < geometry.index!.count; i++) {
    const v = geometry.index!.getX(i);
    const [x, y, z] = [Math.abs(p.getX(v)), p.getY(v), Math.abs(p.getZ(v))];
    // The four corners, clear of the window boards, between the base course and the eaves moulding.
    if (x < 4.64 || z < 3.14 || y < 0.34 || y > 5.8) continue;
    most = Math.max(most, x - 5, z - 3.5);
  }
  return most;
}

describe('school corner stones', () => {
  it('stand no more than 5 cm proud, where the old ones stood 32', async () => {
    const source = await village('school');
    expect(proudest(source)).toBeGreaterThan(0.3);
    const laid = createSchoolCornerGeometry(source);
    expect(laid).not.toBe(source);
    expect(proudest(laid)).toBeLessThanOrEqual(0.05);
    // The old blocks go and thirteen courses come: 192 triangles more, no more draws.
    expect((laid.index!.count - source.index!.count) / 3).toBe(192);
  });

  it('are stacked with no bare wall between them', async () => {
    const laid = createSchoolCornerGeometry(await village('school'));
    const mesh = new THREE.Mesh(laid, new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster();
    const { bottom, top, proud, courses, joint } = SCHOOL_CORNER_STONES;
    let bare = 0;
    const steps = 1000;
    for (let i = 0; i < steps; i++) {
      const y = bottom + ((i + 0.5) / steps) * (top - bottom);
      // 20 cm in from the corner, on the end wall: long and short stones both cover it.
      ray.set(new THREE.Vector3(9, y, 3.3), new THREE.Vector3(-1, 0, 0));
      if (ray.intersectObject(mesh)[0].point.x < 5 + proud - 0.001) bare++;
    }
    expect((bare / steps) * (top - bottom)).toBeLessThan(courses * joint * 1.2);
  });

  it('face outwards and carry the same stone', async () => {
    const source = await village('school');
    const laid = createSchoolCornerGeometry(source);
    const [p, n, uv] = ['position', 'normal', 'uv'].map((name) => laid.getAttribute(name));
    const first = source.getAttribute('position').count;
    const index = laid.index!;
    for (let i = 0; i < index.count; i += 3) {
      const ids = [0, 1, 2].map((k) => index.getX(i + k));
      if (ids[0] < first) continue;
      const [a, b, c] = ids.map((v) => new THREE.Vector3().fromBufferAttribute(p, v));
      const face = b.sub(a).cross(c.sub(a)).normalize();
      expect(face.dot(new THREE.Vector3().fromBufferAttribute(n, ids[0]))).toBeGreaterThan(0.99);
      // One tile of the four by four sheet.
      expect(new Set(ids.map((v) => Math.floor(uv.getX(v) * 4))).size).toBe(1);
      expect(new Set(ids.map((v) => Math.floor(uv.getY(v) * 4))).size).toBe(1);
    }
  });

  it('leave any other model alone', async () => {
    const pub = await village('pub');
    expect(createSchoolCornerGeometry(pub)).toBe(pub);
    const box = new THREE.BoxGeometry();
    expect(createSchoolCornerGeometry(box)).toBe(box);
  });
});
