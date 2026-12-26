import { createRequire } from 'node:module';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CIVIC_WORLD_LIGHTS } from '../../../constants/civicSquareLighting';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { DISTANCE_LOD } from '../../performance/DistanceLod';
import {
  FRONT_PARKLAND_TREES,
  groundedTreePosition,
  MAIN_EXTERIOR_TREES,
  PARKLAND_TREES,
  treeJitterFromPosition,
} from '../../exterior/ExteriorVegetation';
import { getFloraTreeFields } from '../../exterior/LandscapeDressing';
import { buildMillOSProcFloraPlacements } from '../../exterior/ProcFloraDressing';
import { exportCivicOccluders } from '../CivicSquareLighting';
import { foliageJitter } from '../InstancedFoliage';
import { CANAL_LIMES, CANAL_POLLARDS } from './CanalPlanting';
import { growLime, growPollard } from './grownTrees';
import { fieldPlace, parkPlace } from './oldPlaces';
import { KIND_SIZE, placeTree, type StandTree } from './placing';
import { buildTreeLevel } from './treeLevels';
import { TREE_KINDS, type BakedTree, type TreeKind } from './treeKinds';
import { shapeFromBark, type TreeShape } from './treeShape';
import {
  FOREST_TIERS,
  inPlanView,
  KINDS,
  planView,
  setTreeShape,
  ValleyForest,
} from './ValleyForest';

const LEVELS = ['close', 'near', 'mid', 'far'] as const;
const FILES: Record<BakedTree, string> = {
  ptgEnglishOak: 'ptg-english-oak',
  ptgEnglishOakOld: 'ptg-english-oak-old',
  ptgEuropeanBeech: 'ptg-european-beech',
  ptgSilverBirch: 'ptg-silver-birch',
  ptgSilverBirchTall: 'ptg-silver-birch-tall',
  ptgWeepingWillow: 'ptg-weeping-willow',
  ptgAppleTree: 'ptg-apple-tree',
  ptgEuropeanRowan: 'ptg-european-rowan',
};
const shapes = {} as Record<TreeKind, TreeShape>;
const levels = new Map<string, THREE.BufferGeometry>();
const level = (kind: TreeKind, name: (typeof LEVELS)[number]) => {
  const key = kind + name;
  let made = levels.get(key);
  if (!made) {
    const spec = TREE_KINDS[kind];
    made = buildTreeLevel(shapes[kind], spec.dress, spec[name], KINDS.indexOf(kind) + 1.5);
    levels.set(key, made);
  }
  return made;
};
const triangles = (g: THREE.BufferGeometry) => g.index!.count / 3;

/** The very models the game ships, unpacked. */
beforeAll(async () => {
  const draco = createRequire(import.meta.url)('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
    'meshopt.decoder': MeshoptDecoder,
  });
  for (const kind of KINDS) {
    const { baked } = TREE_KINDS[kind];
    if (!baked) {
      shapes[kind] = kind === 'pollard' ? growPollard() : growLime();
      continue;
    }
    const doc = await io.read(`public/models/world/${FILES[baked]}.glb`);
    let bark: THREE.BufferGeometry | undefined, leaves: THREE.BufferGeometry | undefined;
    for (const mesh of doc.getRoot().listMeshes())
      for (const part of mesh.listPrimitives()) {
        const g = new THREE.BufferGeometry();
        const array = (name: string) => Float32Array.from(part.getAttribute(name)!.getArray()!);
        g.setAttribute('position', new THREE.BufferAttribute(array('POSITION'), 3));
        g.setAttribute('uv', new THREE.BufferAttribute(array('TEXCOORD_0'), 2));
        g.setIndex(Array.from(part.getIndices()!.getArray()!));
        const material = part.getMaterial()!;
        if (material.getAlphaMode() === 'MASK' || /_leaf_/i.test(material.getName())) leaves ??= g;
        else bark ??= g;
      }
    shapes[kind] = shapeFromBark(bark!, leaves!).shape;
  }
  for (const kind of KINDS) setTreeShape(kind, shapes[kind]);
}, 240_000);

describe('kinds of branching tree', () => {
  it('KIND_SIZE says how big each kind is', () => {
    for (const kind of KINDS) {
      const [reach, height] = KIND_SIZE[kind];
      expect(Math.abs(shapes[kind].radius / reach - 1), `${kind} reach`).toBeLessThan(0.12);
      expect(Math.abs(shapes[kind].height / height - 1), `${kind} height`).toBeLessThan(0.08);
    }
  });

  it('gets lighter with distance and stays inside what one mesh may hold', () => {
    const most = { close: 14_000, near: 6200, mid: 800, far: 170 };
    for (const kind of KINDS) {
      const counts = LEVELS.map((name) => triangles(level(kind, name)));
      for (let i = 0; i < 4; i++) {
        // The valley's few willows carry five boughs at the farthest, for their bare months.
        const more = kind === 'willow' && LEVELS[i] === 'far' ? 40 : 0;
        expect(counts[i], `${kind} ${LEVELS[i]}`).toBeLessThanOrEqual(most[LEVELS[i]] + more);
        if (i > 0) expect(counts[i]).toBeLessThan(counts[i - 1]);
        expect(level(kind, LEVELS[i]).getAttribute('position').count).toBeLessThan(65_536);
      }
    }
  });

  it('keeps one outline at every level: height, reach, and the crown band by band', () => {
    // Reach of the leaves in each of six bands of the tree's height.
    const outline = (g: THREE.BufferGeometry, tall: number) => {
      const p = g.getAttribute('position'),
        seed = g.getAttribute('leafSeed');
      const bands = new Float32Array(6);
      let top = 0;
      for (let i = 0; i < p.count; i++) {
        if (seed.getX(i) < 0) continue;
        top = Math.max(top, p.getY(i));
        const band = Math.min(5, Math.max(0, Math.floor((p.getY(i) / tall) * 6)));
        bands[band] = Math.max(bands[band], Math.hypot(p.getX(i), p.getZ(i)));
      }
      return { bands, top };
    };
    for (const kind of KINDS) {
      const { height, radius } = shapes[kind];
      const near = outline(level(kind, 'near'), height);
      for (const name of ['mid', 'far'] as const) {
        const other = outline(level(kind, name), height);
        expect(Math.abs(other.top - near.top) / height, `${kind} ${name} top`).toBeLessThan(0.12);
        // A band with only a few stray leaves in it says nothing about the outline.
        for (let b = 1; b < 6; b++)
          if (near.bands[b] > radius * 0.45)
            expect(
              Math.abs(other.bands[b] - near.bands[b]) / radius,
              `${kind} ${name} band ${b}`
            ).toBeLessThan(0.36);
      }
    }
  });

  it('joins every far bole to its crown: no bare post, no gap', () => {
    for (const kind of KINDS) {
      const g = level(kind, 'far');
      const p = g.getAttribute('position'),
        seed = g.getAttribute('leafSeed');
      let boleTop = 0,
        lowest = Infinity;
      for (let i = 0; i < p.count; i++) {
        if (seed.getX(i) < 0) boleTop = Math.max(boleTop, p.getY(i));
        else lowest = Math.min(lowest, p.getY(i));
      }
      expect(boleTop - lowest, kind).toBeGreaterThan(0.08 * shapes[kind].height);
    }
  });

  it('draws no root that ends in the air', () => {
    for (const kind of KINDS)
      for (const name of LEVELS) {
        const g = level(kind, name);
        const p = g.getAttribute('position'),
          seed = g.getAttribute('leafSeed'),
          index = g.index!;
        // Join the bark's corners into limbs, then find each limb's height and its tip, drawn last.
        const of = Array.from({ length: p.count }, (_, i) => i);
        const top = (i: number): number => (of[i] === i ? i : (of[i] = top(of[i])));
        for (let i = 0; i < index.count; i += 3) {
          of[top(index.getX(i + 1))] = top(index.getX(i));
          of[top(index.getX(i + 2))] = top(index.getX(i));
        }
        const limbs = new Map<number, { high: number; tip: number }>();
        for (let i = 0; i < p.count; i++) {
          if (seed.getX(i) >= 0) continue;
          const limb = limbs.get(top(i)) ?? { high: -9, tip: 0 };
          limb.high = Math.max(limb.high, p.getY(i));
          limb.tip = p.getY(i);
          limbs.set(top(i), limb);
        }
        const bare = [...limbs.values()].filter((l) => l.high < 0.8 && l.tip > 0.05);
        expect(bare, `${kind} ${name}`).toEqual([]);
      }
  });

  it('makes the same tree every time', () => {
    const { dress, mid } = TREE_KINDS.lime;
    const again = buildTreeLevel(growLime(), dress, mid, KINDS.indexOf('lime') + 1.5);
    expect(again.getAttribute('position').array).toEqual(
      level('lime', 'mid').getAttribute('position').array
    );
  });
});

/** Every list of trees E2 draws, where the game stands them on Medium. */
function valley(): StandTree[] {
  const flora = buildMillOSProcFloraPlacements(48, 0.5);
  return [
    ...[MAIN_EXTERIOR_TREES, PARKLAND_TREES, FRONT_PARKLAND_TREES].flatMap((list) =>
      list.map(({ position, scale = 1 }) =>
        parkPlace(
          position,
          groundedTreePosition(position, 'medium'),
          scale * treeJitterFromPosition(position).jitter
        )
      )
    ),
    ...getFloraTreeFields().flatMap((field) =>
      field
        .filter((t) => t.type !== 'pine')
        .map((t) =>
          fieldPlace(
            t.position,
            (t.type ?? 'oak') as 'oak' | 'birch',
            (t.scale ?? 1) * foliageJitter(t.position).scaleJitter
          )
        )
    ),
    ...KINDS.flatMap((kind) => {
      const { baked } = TREE_KINDS[kind];
      return baked
        ? flora[baked].map(({ position, scale, yaw }) => ({ kind, position, scale, yaw }))
        : [];
    }),
    ...CANAL_LIMES,
    ...CANAL_POLLARDS,
  ];
}

describe('placing', () => {
  it('gives a place the same tree every time, near the size the old one had', () => {
    let near = 0,
      all = 0;
    for (const tree of valley()) {
      const [x, , z] = tree.position;
      const placed = placeTree(tree, x, z);
      expect(placeTree(tree, x, z)).toEqual(placed);
      if (tree.kind) continue;
      const [reach, height] = KIND_SIZE[placed.kind];
      expect(reach * placed.scale[0]).toBeLessThan(tree.reach! * 1.45 + 0.7);
      all++;
      if (Math.abs(Math.log((height * placed.scale[1]) / tree.height!)) < 0.5) near++;
    }
    expect(near / all).toBeGreaterThan(0.85);
  });

  it('keeps willows to the water and mixes kinds everywhere', () => {
    const seen = new Map<TreeKind, number>();
    for (const tree of valley()) {
      const { kind } = placeTree(tree, tree.position[0], tree.position[2]);
      seen.set(kind, (seen.get(kind) ?? 0) + 1);
    }
    for (const kind of KINDS) expect(seen.get(kind) ?? 0, kind).toBeGreaterThan(2);
  });
});

describe('the view on the plan', () => {
  it('holds a circle ahead and at the edges, and drops one behind', () => {
    const view = planView({ x: 0, y: 0, z: -1 }, 1, 0.6);
    expect(inPlanView(view, 0, -50, 1)).toBe(true);
    expect(inPlanView(view, 0, 50, 1)).toBe(false);
    expect(inPlanView(view, 45, -44, 2)).toBe(true);
    expect(inPlanView(view, 60, -30, 2)).toBe(false);
    // Looking down a hill opens the wedge; straight down sees all round.
    expect(planView({ x: 0, y: -0.7, z: -0.714 }, 1, 0.6).half).toBeGreaterThan(view.half);
    expect(planView({ x: 0, y: -1, z: 0 }, 1, 0.6).half).toBe(Infinity);
  });
});

describe('the forest', () => {
  const plant = (trees: readonly StandTree[]) => {
    const forest = new ValleyForest();
    forest.plant([{ anchor: new THREE.Group(), trees }]);
    return forest;
  };
  const camera = (position: readonly number[], target: readonly number[], fov: number) => {
    const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.5, 1200);
    c.position.fromArray(position as number[]);
    c.lookAt(new THREE.Vector3().fromArray(target as number[]));
    c.updateMatrixWorld();
    return c;
  };
  /** A level is built a frame; run until nothing changes. */
  const settle = (forest: ValleyForest, c: THREE.Camera, tier = FOREST_TIERS.medium) => {
    let quiet = 0;
    for (let i = 0; i < 90 && quiet < 2; i++) quiet = forest.update(c, tier) ? 0 : quiet + 1;
    return forest.cost();
  };
  const shown = (forest: ValleyForest, name: string) =>
    forest.group.children
      .filter((m) => m.name.endsWith(name))
      .reduce((n, m) => n + (m as THREE.InstancedMesh).count, 0);

  it('hands the lamp shadow bake each bole without its leaves, wherever the camera looks', () => {
    const lamp = CIVIC_WORLD_LIGHTS.find(({ id }) => id === 'tree-inner')!;
    const [x, , z] = lamp.position;
    // Nothing is listed for drawing yet: no camera has looked.
    const forest = plant([{ position: [x + 1.2, 0, z] }, { position: [x + 400, 0, z] }]);
    const { objects, vertices, triangles } = exportCivicOccluders(
      new THREE.Scene().add(forest.group)
    );
    expect(objects).toEqual([
      expect.objectContaining({
        name: expect.stringMatching(/^valley-tree-.+-bole$/),
        instances: 1,
      }),
    ]);
    const kind = objects[0].name.replace(/^valley-tree-(.+)-bole$/, '$1') as TreeKind;
    const tree = level(kind, 'near');
    const seed = tree.getAttribute('leafSeed');
    const bark = Array.from(tree.index!.array).filter((v) => seed.getX(v) < 0).length / 3;
    expect(triangles.length / 3).toBe(bark);
    expect(bark).toBeLessThan(tree.index!.count / 3);
    const heights = vertices.filter((_, i) => i % 3 === 1);
    expect(heights.reduce((a, b) => Math.min(a, b))).toBeLessThan(0.1);
    expect(heights.reduce((a, b) => Math.max(a, b))).toBeGreaterThan(3);
    forest.dispose();
  });

  it('costs less than the trees it replaces from every camera of the site, on Medium', () => {
    const forest = plant(valley());
    for (const [name, view] of Object.entries(SITE_LAYOUT.cameras)) {
      const {
        position,
        target,
        fov = 50,
      } = view as {
        position: readonly number[];
        target: readonly number[];
        fov?: number;
      };
      const cost = settle(forest, camera(position, target, fov));
      // The eight kinds of baked tree alone were 761,000 to 862,000 triangles, drawn whole from anywhere.
      expect(cost.triangles, name).toBeLessThan(260_000);
      expect(cost.triangles + cost.shadeTriangles, name).toBeLessThan(330_000);
      expect(cost.draws, name).toBeLessThanOrEqual(38);
    }
    forest.dispose();
  });

  it('draws only a few trees whole, and hands each over without losing or doubling it', () => {
    const row = Array.from(
      { length: 40 },
      (_, i): StandTree => ({
        kind: 'lime',
        position: [0, 0, -4 - i * 3],
        scale: [1, 1, 1],
        yaw: 0,
      })
    );
    const forest = plant(row);
    settle(forest, camera([0, 1.7, 0], [0, 1.7, -10], 60));
    expect(shown(forest, 'close')).toBeLessThanOrEqual(FOREST_TIERS.medium.closest);
    expect(shown(forest, 'close')).toBeGreaterThan(0);
    // Each tree's shares over the levels: one of 0, or a pair f and -f.
    const shares = new Map<number, number[]>();
    for (const mesh of forest.group.children as THREE.InstancedMesh[]) {
      const fade = mesh.geometry.getAttribute('treeFade');
      if (!fade) continue;
      for (let i = 0; i < mesh.count; i++) {
        const z = mesh.instanceMatrix.array[i * 16 + 14];
        shares.set(z, [...(shares.get(z) ?? []), fade.getX(i)]);
      }
    }
    expect(shares.size).toBe(row.length);
    let pairs = 0;
    for (const [z, list] of shares) {
      if (list.length === 1) expect(list[0], `tree at ${z}`).toBe(0);
      else {
        expect(list).toHaveLength(2);
        expect(list[0] + list[1]).toBeCloseTo(0);
        pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(2);
    forest.dispose();
  });

  it('writes no list while nothing moves, and leaves casters out of the main pass', () => {
    const forest = plant([{ kind: 'pollard', position: [0, 0, -9], scale: [1, 1, 1], yaw: 0 }]);
    const c = camera([0, 1.7, 0], [0, 1.7, -10], 60);
    settle(forest, c);
    expect(forest.update(c, FOREST_TIERS.medium)).toBe(false);
    const shadow = forest.group.children.find((m) =>
      m.name.endsWith('-shadow')
    ) as THREE.InstancedMesh;
    expect(shadow.count).toBe(0);
    shadow.onBeforeShadow(null!, null!, null!, null!, null!, null!, null!);
    expect(shadow.count).toBe(1);
    shadow.onAfterShadow(null!, null!, null!, null!, null!, null!, null!);
    expect(shadow.count).toBe(0);
    forest.dispose();
  });

  it('draws one level throughout when distance levels are switched off for a comparison', () => {
    const forest = plant([
      { kind: 'lime', position: [0, 0, -9] },
      { kind: 'lime', position: [0, 0, -200] },
    ]);
    const before = DISTANCE_LOD.enabled;
    DISTANCE_LOD.enabled = false;
    settle(forest, camera([0, 1.7, 0], [0, 1.7, -10], 60));
    expect(shown(forest, 'near')).toBe(2);
    DISTANCE_LOD.enabled = before;
    forest.dispose();
  });
});
