import { createRequire } from 'node:module';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// A weeping willow without its leaves: boughs from the bole, and whole strands hanging off them.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none,E17,endFarm,E1,E2,A3,E3,B13'));

import { TREE_KINDS } from './treeKinds';
import { buildTreeLevel, NOT_IN_WINTER } from './treeLevels';
import { growLime, growPollard } from './grownTrees';
import { setTreeYear } from './treeSeason';
import { shapeFromBark, type TreeShape } from './treeShape';
import { KINDS, setTreeShape, ValleyForest } from './ValleyForest';

let shape: TreeShape;
beforeAll(async () => {
  const draco = createRequire(import.meta.url)('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
    'meshopt.decoder': MeshoptDecoder,
  });
  const doc = await io.read('public/models/world/ptg-weeping-willow.glb');
  const parts: { bark?: THREE.BufferGeometry; leaves?: THREE.BufferGeometry } = {};
  for (const mesh of doc.getRoot().listMeshes())
    for (const part of mesh.listPrimitives()) {
      const g = new THREE.BufferGeometry();
      const array = (name: string) => Float32Array.from(part.getAttribute(name)!.getArray()!);
      g.setAttribute('position', new THREE.BufferAttribute(array('POSITION'), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(array('TEXCOORD_0'), 2));
      g.setIndex(Array.from(part.getIndices()!.getArray()!));
      const material = part.getMaterial()!;
      const leafy = material.getAlphaMode() === 'MASK' || /_leaf_/i.test(material.getName());
      parts[leafy ? 'leaves' : 'bark'] ??= g;
    }
  shape = shapeFromBark(parts.bark!, parts.leaves!).shape;
}, 120_000);

const spec = TREE_KINDS.willow;
const grown = (level: 'close' | 'near' | 'mid' | 'far') => {
  const g = buildTreeLevel(shape, spec.dress, spec[level], KINDS.indexOf('willow') + 1.5);
  const at = g.getAttribute('position'),
    shift = g.getAttribute('bareShift'),
    seed = g.getAttribute('leafSeed');
  const corner = (i: number) =>
    new THREE.Vector3()
      .fromBufferAttribute(at, i)
      .add(new THREE.Vector3().fromBufferAttribute(shift, i));
  return { g, at, shift, seed, corner };
};

describe('a bare weeping willow (E17)', () => {
  it.each(['close', 'near', 'mid', 'far'] as const)(
    'hangs whole strands from its boughs at the %s level',
    (level) => {
      const { g, at, shift, seed, corner } = grown(level);
      const wood: THREE.Line3[] = [];
      const index = g.index!.array;
      for (let i = 0; i < index.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const [from, to] = [index[i + k], index[i + ((k + 1) % 3)]];
          if (seed.getX(from) < 0)
            wood.push(
              new THREE.Line3(
                new THREE.Vector3().fromBufferAttribute(at, from),
                new THREE.Vector3().fromBufferAttribute(at, to)
              )
            );
        }
      // Four corners a spray; the sprays of a strand share its number and lie in a row.
      const strands: number[][] = [];
      let last = NaN;
      for (let i = 0; i < at.count; i++) {
        if (seed.getX(i) < 0) continue;
        const own = seed.getX(i);
        for (let k = 1; k < 4; k++) expect(seed.getX(i + k)).toBe(own);
        if (own !== last) strands.push([]);
        strands[strands.length - 1].push(i);
        last = own;
        i += 3;
      }
      let hanging = 0;
      const _near = new THREE.Vector3();
      for (const strand of strands) {
        const gone = strand.flatMap((i) =>
          [0, 1, 2, 3].map((k) => shift.getX(i + k) >= NOT_IN_WINTER)
        );
        // All of a strand or none of it: a length by itself was a dash in the air.
        expect(new Set(gone).size).toBe(1);
        if (gone[0]) continue;
        hanging++;
        const top = corner(strand[0] + 2)
          .add(corner(strand[0] + 3))
          .multiplyScalar(0.5);
        const off = Math.min(
          ...wood.map((side) => side.closestPointToPoint(top, true, _near).distanceTo(top))
        );
        expect(off).toBeLessThan(0.1);
        for (let k = 1; k < strand.length; k++) {
          // Bottom left on top left, bottom right on top right: no gap down the strand.
          expect(corner(strand[k - 1]).distanceTo(corner(strand[k] + 3))).toBeLessThan(1e-4);
          expect(corner(strand[k - 1] + 1).distanceTo(corner(strand[k] + 2))).toBeLessThan(1e-4);
        }
        const foot = corner(strand[strand.length - 1]);
        expect(foot.y).toBeGreaterThan(0.1);
        expect(foot.y).toBeLessThan(top.y);
      }
      expect(hanging).toBeGreaterThan(level === 'far' ? 8 : 20);
    },
    60_000
  );
});

// Asked kind by kind, one autumn and spring took more surveys than a whole game was allowed.
it('surveys the sun shade of Low a few times in a year, not for every kind of tree', () => {
  setTreeShape('willow', shape);
  setTreeShape('lime', growLime());
  setTreeShape('pollard', growPollard());
  const forest = new ValleyForest();
  const trees = (['willow', 'lime', 'pollard'] as const).flatMap((kind, k) =>
    [0, 1, 2, 3].map((i) => ({ kind, position: [i * 20, 0, k * 20] as const }))
  );
  forest.plant([{ anchor: new THREE.Group(), trees }]);
  const key = forest.group.userData.sunCrownKey as () => number;
  setTreeYear(0);
  const summer = key();
  let last = summer,
    surveys = 0;
  for (let at = 0; at <= 1; at += 1 / 400) {
    setTreeYear(at);
    if (key() !== last) surveys++;
    last = key();
  }
  expect(surveys).toBeGreaterThan(3);
  expect(surveys).toBeLessThan(9);
  setTreeYear(0.5);
  expect(key()).not.toBe(summer);
  setTreeYear(0);
  forest.dispose();
});
