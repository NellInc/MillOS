import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { NodeIO } from '@gltf-transform/core';
import * as THREE from 'three';
import { createWorldRealm, FARM_REALM_GEOMETRY } from './WorldPublicRealm';
import { gardenOf } from '../garden/gardenPlot';
import { MARK_STRIDE, PLANT } from '../garden/plantMarks';
import {
  CANAL_FOOTBRIDGE_ACCESS as B,
  CANAL_BRIDGE_STEPS,
  CANAL_BYPASS_DECKS,
} from '../../constants/publicRealmLayout';
vi.mock('../../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));

// The 0.36 m stair going frees 0.70 m on each towpath. Restoring 0.46 m
// reproduced every pre-mount hash from 5c805723. Only world position,
// normal and colour change; the original UVs, counts and farm buffers remain.
// Since the narrowboat sails (E8) she carries her own ropes, and the still ones
// that tied her to the wharf are gone: 840 vertices fewer, the rest as it was.
// Leaves and flowers became plants beside the masonry (E3): 3,348 fewer in the world. The farm's
// eight herb clusters are plants too, so its masonry is pinned whole. Its track is worn into the
// ground now, and post and rail closes its fields where paving, three kerb walls and a drain
// stood (finFields): pinned whole again.
// The promenade's drain is a grating in the flags' own mesh (finStreets): the 504 vertices of its
// frame and bars are gone from here, and put back at vertex 10,824 they give the old buffer.
// The canal bridge's two flights are laid in stone blocks (endWater) where boxes and bars stood.
const retained = {
  world: {
    count: 17454,
    hashes: {
      position: '83f8569dfe618b82835fa1ce7be92dcb07439c03ac6ee096a8bb3fd800ba7724',
      normal: '5eaf8ef497fb304ac277ea994be42bca6922a5b9ae53fb0e189133d4e49c0b0b',
      uv: '58b71039283a4d4020468ad877ac5219f8aec55d9d0881704f596731d2df8b31',
      color: '0aec9a3b64eb148c7077721f6c9e0bf133cf51e55ee261fcd1f56ca8e836cf10',
    },
  },
  farm: {
    count: 4320,
    hashes: {
      position: '95125e3677de9ee361f69b3ebaa6864c6eb7e1a5bb20d44d67d8dfc16d94dda7',
      normal: '4ebd44dec66e70fc9be0d8a025b0e3fa0df1c7d56d1744e316b6b6634c088a98',
      uv: '0c9c24a5bd1bd521a72e2ec9ddbd5d46c23444d4e9d5a3adf21062f750113bfe',
      color: 'bf020553b44565a567709b0593f0b3c097d31cfcac9cd89c345bb6affed355f9',
    },
  },
};
const bounds = (g: THREE.BufferGeometry, start: number, count: number) => {
  const p = g.getAttribute('position');
  return new THREE.Box3().setFromPoints(
    Array.from({ length: count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, start + i))
  );
};
const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const hit = (meshes: THREE.Mesh[], x: number, y: number, z: number, side: number) =>
  new THREE.Raycaster(
    new THREE.Vector3(x, y, z),
    new THREE.Vector3(0, 0, side),
    0,
    1
  ).intersectObjects(meshes)[0];

describe('current public-realm recovery', () => {
  it('appends bounded detail without replacing any current joinery or flower buffer', () => {
    const world = createWorldRealm(128);
    for (const [kind, g] of [
      ['world', world.solid],
      ['farm', FARM_REALM_GEOMETRY.solid],
    ] as const) {
      const reference = retained[kind];
      for (const [name, hash] of Object.entries(reference.hashes)) {
        const a = g.getAttribute(name);
        const bytes = Buffer.from(
          a.array.buffer,
          a.array.byteOffset,
          reference.count * a.itemSize * 4
        );
        expect(createHash('sha256').update(bytes).digest('hex'), `${kind}/${name}`).toBe(hash);
      }
      expect(g.groups).toHaveLength(0);
    }
    // After the 60 mount boxes: one crossing and three flights plus two landings per bank,
    // then the gates, stiles and benches of the walk round the valley (art entry E9),
    // with two stakes and three rails (228) from the hedge to the stile.
    expect(CANAL_BYPASS_DECKS).toHaveLength(11);
    expect(world.solid.getAttribute('position').count - retained.world.count).toBe(
      (60 + CANAL_BYPASS_DECKS.length) * 36 + 4632
    );
    expect(FARM_REALM_GEOMETRY.solid.getAttribute('position').count).toBe(retained.farm.count);
    world.paving.dispose();
    world.solid.dispose();
  });
  it('ties every current sleeve and stair rail to the real fascia or stone cheek', async () => {
    const world = createWorldRealm(128);
    const old = world.solid.clone();
    old.setDrawRange(0, retained.world.count);
    const supports = [new THREE.Mesh(old, material)];
    const doc = await new NodeIO().read('public/models/world/wooden-footbridge.glb');
    for (const node of doc.getRoot().listNodes())
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        const g = new THREE.BufferGeometry().setAttribute(
          'position',
          new THREE.BufferAttribute(primitive.getAttribute('POSITION')!.getArray()!, 3)
        );
        if (primitive.getIndices())
          g.setIndex(new THREE.BufferAttribute(primitive.getIndices()!.getArray()!, 1));
        g.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()))
          .translate(0, 0, 0.02)
          .rotateY(Math.PI / 2)
          .translate(-145, 0, -50);
        supports.push(new THREE.Mesh(g, material));
      }
    const added = Array.from({ length: 60 }, (_, i) =>
      bounds(world.solid, retained.world.count + i * 36, 36)
    );
    const stations = [
      B.minX + 0.02,
      ...Array.from({ length: 10 }, (_, i) => (B.minX + B.maxX) / 2 - 6.5 + i * 1.5),
    ];
    const feet = stations.map((x) => ({ x, base: B.deckY }));
    for (const edge of [B.minX, B.maxX])
      for (const t of [0, 0.5]) {
        const outer = edge + (edge === B.minX ? -1 : 1) * B.steps * B.going;
        const x = outer + (edge - outer) * t;
        feet.push({
          x,
          base:
            CANAL_BRIDGE_STEPS.find((s) => x >= s.minX - 1e-6 && x <= s.maxX + 1e-6)?.top ??
            B.deckY,
        });
      }
    for (const side of [-1, 1])
      for (const { x, base } of feet) {
        // Support ray excludes all new brackets, so they cannot validate themselves.
        const support = [x, x - 0.025, x + 0.025]
          .map((px) => hit(supports, px, base - 0.09, B.z + side * 1.3, -side))
          .find(Boolean);
        expect(support, `${x}/${side}`).toBeDefined();
        // No two blocks of the stairs' cheeks stand quite in line (endWater).
        const back = B.halfWidth - Math.abs(support.point.z - B.z);
        expect(back).toBeGreaterThan(-0.0001);
        expect(back).toBeLessThan(0.0051);
        const plate = added.find(
          (b) =>
            b
              .getCenter(new THREE.Vector3())
              .distanceTo(new THREE.Vector3(x, base - 0.09, B.z + side * 1.255)) < 1e-4
        )!;
        const shelf = added.find(
          (b) =>
            b
              .getCenter(new THREE.Vector3())
              .distanceTo(new THREE.Vector3(x, base - 0.01, B.z + side * 1.345)) < 1e-4
        )!;
        expect(plate).toBeDefined();
        expect(shelf).toBeDefined();
        const overlap = plate.clone().intersect(shelf).getSize(new THREE.Vector3());
        expect(Math.min(...overlap.toArray())).toBeGreaterThan(0.009);
        expect(shelf.min.y).toBeLessThan(base);
        expect(shelf.max.y).toBeGreaterThan(base);
        // The actual retained rail foot intersects the shelf, not its AABB alone.
        expect(
          hit([new THREE.Mesh(old, material)], x, base + 0.002, B.z + side * 1.5, -side)
        ).toBeDefined();
      }
    for (const box of added)
      expect(Math.min(Math.abs(box.min.z - B.z), Math.abs(box.max.z - B.z))).toBeGreaterThan(1.23);
    supports.forEach((m) => m.geometry.dispose());
    world.solid.dispose();
    world.paving.dispose();
  });
  it('roots eight compact herb clusters inside the original soil and clear of the coping', () => {
    // Plants beside the masonry since E3 (`userData.garden`): what it is, where, and half its size.
    const marks = gardenOf(FARM_REALM_GEOMETRY.solid)!;
    for (let i = 0; i < 8; i++) {
      const at = marks.length - (8 - i) * MARK_STRIDE;
      const [kind, , x, y, inRow, halfX, halfY, halfZ] = marks.subarray(at, at + MARK_STRIDE);
      const z = i < 4 ? 12 : 18;
      expect(kind).toBe(PLANT.leaf);
      expect(x - halfX).toBeGreaterThan(-19.9 - 0.465);
      expect(x + halfX).toBeLessThan(-19.9 + 0.465);
      expect(inRow - halfZ).toBeGreaterThan(z - 1.715);
      expect(inRow + halfZ).toBeLessThan(z + 1.715);
      expect(y - halfY).toBeCloseTo(0.262, 5); // ground=-.02, soil centre=.282
      expect(y + halfY).toBeLessThan(0.72);
    }
  });
});
