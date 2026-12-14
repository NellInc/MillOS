import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { onRailwayRoad } from '../../constants/railwayRoadLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { GENERATED_ASSET_PATHS } from '../../utils/modelLoader';
import { sampleLakeBankHeight, sampleLakeBasinHeight } from '../terrain/lakeBasin';
import { MILLOS_RIVER_CONFIG, sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { meadowSiteClear, onLakesideWalk, publicRealmHardstandClear } from './LandscapeDressing';
import { inPerimeterKerbFootprint } from './perimeterKerbLayout';
import { FARM_TREES, VILLAGE_TREES } from './landmarkTreePositions';
import {
  buildMillOSProcFloraPlacements,
  floraPockets,
  shadeFloraPart,
  FARM_ORCHARD_POCKETS,
  getExistingWorldTreeXZ,
  MILLOS_PROC_FLORA_IDS,
  MIN_PROC_TREE_SPACING,
  PROC_FLORA_TREE_IDS,
  procFloraRiparianClear,
  procFloraUplandClear,
  VILLAGE_FRINGE_POCKETS,
  type MillOSProcFloraAssetId,
  type ProcFloraPlacement,
} from './ProcFloraDressing';

it('grounds the whole plant and keeps the loader colours and shared geometry intact', () => {
  const source = new THREE.BufferGeometry();
  source.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 4, 0, 0, 8, 0], 3));
  const baked = new THREE.Float32BufferAttribute([0.4, 0.5, 0.4, 0.4, 0.5, 0.4, 0.4, 0.5, 0.4], 3);
  source.setAttribute('color', baked);
  const shaded = shadeFloraPart(source, 8, true);
  const colors = shaded.getAttribute('color');
  expect(colors.getY(0)).toBeLessThan(colors.getY(1));
  expect(colors.getY(1)).toBeLessThan(colors.getY(2));
  expect(colors.getX(0)).toBeLessThan(colors.getZ(0));
  expect(colors.getX(2)).toBeGreaterThan(colors.getZ(2));
  expect(shaded.getAttribute('position')).toBe(source.getAttribute('position'));
  expect(source.getAttribute('color')).toBe(baked);
  expect(baked.getY(0)).toBe(0.5);
  expect(baked.getY(2)).toBe(0.5);
  shaded.dispose();
  source.dispose();
});

const RIPARIAN_FLORA_IDS: ReadonlySet<MillOSProcFloraAssetId> = new Set([
  'ptgWeepingWillow',
  'ptgLadyFern',
  'ptgAutumnFern',
  'ptgYellowFlagIris',
  'ptgMarshMarigold',
  'ptgRiverBasalt',
]);

const DETAIL_CLUTTER_IDS: readonly MillOSProcFloraAssetId[] = [
  'ptgLadyFern',
  'ptgAutumnFern',
  'ptgFlyAgaric',
  'ptgYellowFlagIris',
  'ptgMarshMarigold',
  'ptgOxeyeDaisy',
  'ptgEnglishBluebell',
  'ptgCommonPoppy',
  'ptgWildDaffodil',
  'ptgCornflower',
  'ptgCommonYarrow',
];

const PERSISTENT_LANDMARK_IDS: readonly MillOSProcFloraAssetId[] = [
  'ptgEnglishOak',
  'ptgEnglishOakOld',
  'ptgSilverBirch',
  'ptgSilverBirchTall',
  'ptgWeepingWillow',
  'ptgAppleTree',
  'ptgEuropeanBeech',
  'ptgEuropeanRowan',
  'ptgCommonHazel',
  'ptgDogRose',
  'ptgBlackthorn',
  'ptgFallenOakLog',
  'ptgMossyFallenTimber',
  'ptgGraniteBoulder',
  'ptgRiverBasalt',
];

it('culls dense crowns in local pockets without changing any plant, colour or shadow donor', () => {
  const layout = buildMillOSProcFloraPlacements(128, 1);
  for (const plants of Object.values(layout)) {
    const order = plants.slice();
    const cells = floraPockets(plants, 12000);
    expect(cells.length).toBeLessThanOrEqual(8);
    expect(cells.flat()).toHaveLength(plants.length);
    expect(new Set(cells.flat())).toEqual(new Set(plants));
    expect(plants).toEqual(order);
    for (const cell of cells) {
      expect(cell.length).toBeGreaterThan(0);
      const ids = cell.map((plant) => plants.indexOf(plant));
      expect(ids).toEqual([...ids].sort((a, b) => a - b));
    }
    expect(floraPockets(plants, 1)[0]).toBe(plants);
  }
  const hazel = floraPockets(layout.ptgCommonHazel, 8044);
  expect(hazel.length).toBeGreaterThan(1);
  const span = (points: readonly ProcFloraPlacement[]) =>
    new THREE.Box3()
      .setFromPoints(points.map((p) => new THREE.Vector3(...p.position)))
      .getSize(new THREE.Vector3())
      .length();
  expect(Math.max(...hazel.map(span))).toBeLessThan(span(layout.ptgCommonHazel) * 0.6);
  expect(floraPockets([], 100000)).toEqual([]);
});

describe('ProcFloraDressing', () => {
  it.each([64, 128])(
    'places deterministic, terrain-grounded, clearance-checked flora across all 26 species on the %i grid',
    (segments) => {
      const full = buildMillOSProcFloraPlacements(segments, 1);
      const repeat = buildMillOSProcFloraPlacements(segments, 1);
      expect(full).toEqual(repeat);

      for (const id of MILLOS_PROC_FLORA_IDS) {
        expect(full[id].length, `expected non-empty placements for ${id}`).toBeGreaterThan(0);
      }
      expect(full.ptgOxeyeDaisy.length).toBeGreaterThan(25);
      expect(full.ptgEnglishBluebell.length).toBeGreaterThan(25);
      expect(full.ptgCommonPoppy.length).toBeGreaterThan(15);
      expect(full.ptgWildDaffodil.length).toBeGreaterThan(20);
      expect(full.ptgYellowFlagIris.length).toBeGreaterThan(16);
      expect(full.ptgMarshMarigold.length).toBeGreaterThan(16);
      expect(full.ptgLadyFern.length).toBeGreaterThan(20);
      expect(full.ptgAutumnFern.length).toBeGreaterThan(12);
      expect(full.ptgRiverBasalt.length).toBeGreaterThan(10);
      expect(full.ptgFallenOakLog.length).toBeGreaterThanOrEqual(6);
      expect(full.ptgMossyFallenTimber.length).toBeGreaterThanOrEqual(6);
      expect(full.ptgFlyAgaric.length).toBeGreaterThan(10);
      expect(full.ptgWeepingWillow.length).toBeGreaterThanOrEqual(4);
      expect(full.ptgAppleTree.length).toBeGreaterThanOrEqual(4);
      expect(full.ptgEuropeanRowan.length).toBeGreaterThanOrEqual(2);

      // Verify vignette coverage across Farm Orchard, Lakeside/River, Woodland Floor, and Village Fringes.
      const inAnyPocket = (
        item: ProcFloraPlacement,
        pockets: readonly (readonly [number, number, number, number])[]
      ) =>
        pockets.some(
          ([cx, cz, rx, rz]) =>
            ((item.position[0] - cx) / (rx + 4.5)) ** 2 +
              ((item.position[2] - cz) / (rz + 4.5)) ** 2 <=
            1
        );
      expect(
        full.ptgAppleTree.filter((p) => inAnyPocket(p, FARM_ORCHARD_POCKETS)).length,
        'farm orchard apple trees'
      ).toBeGreaterThanOrEqual(4);
      expect(
        full.ptgDogRose.filter((p) => inAnyPocket(p, FARM_ORCHARD_POCKETS)).length +
          full.ptgCommonHazel.filter((p) => inAnyPocket(p, FARM_ORCHARD_POCKETS)).length,
        'farm orchard hedgerow shrubs'
      ).toBeGreaterThanOrEqual(3);
      expect(
        full.ptgWildDaffodil.filter((p) => inAnyPocket(p, FARM_ORCHARD_POCKETS)).length +
          full.ptgOxeyeDaisy.filter((p) => inAnyPocket(p, FARM_ORCHARD_POCKETS)).length,
        'farm orchard border wildflowers'
      ).toBeGreaterThanOrEqual(10);
      expect(
        full.ptgCommonHazel.filter((p) => inAnyPocket(p, VILLAGE_FRINGE_POCKETS)).length +
          full.ptgCornflower.filter((p) => inAnyPocket(p, VILLAGE_FRINGE_POCKETS)).length +
          full.ptgCommonPoppy.filter((p) => inAnyPocket(p, VILLAGE_FRINGE_POCKETS)).length +
          full.ptgCommonYarrow.filter((p) => inAnyPocket(p, VILLAGE_FRINGE_POCKETS)).length,
        'village fringe accents'
      ).toBeGreaterThanOrEqual(10);

      let minScaleY = Infinity;
      let maxScaleY = -Infinity;
      let minTint = Infinity;
      let maxTint = -Infinity;

      for (const id of MILLOS_PROC_FLORA_IDS) {
        const isRiparian = RIPARIAN_FLORA_IDS.has(id);
        for (const item of full[id]) {
          const [x, y, z] = item.position;
          const label = `${id}@(${x.toFixed(2)},${z.toFixed(2)})`;
          expect(
            [...item.position, ...item.scale, item.scaleY, item.yaw, ...item.tint].every(
              Number.isFinite
            ),
            label
          ).toBe(true);
          expect(item.scaleY, `scaleY min ${label}`).toBeGreaterThanOrEqual(0.92 - 1e-6);
          expect(item.scaleY, `scaleY max ${label}`).toBeLessThanOrEqual(1.08 + 1e-6);
          const meanXZ = (item.scale[0] + item.scale[2]) * 0.5;
          expect(item.scale[1] / meanXZ, `scaleY ratio ${label}`).toBeCloseTo(item.scaleY, 5);
          if (item.scaleY < minScaleY) minScaleY = item.scaleY;
          if (item.scaleY > maxScaleY) maxScaleY = item.scaleY;

          for (const channel of item.tint) {
            expect(channel, `tint min ${label}`).toBeGreaterThanOrEqual(0.94 - 1e-6);
            expect(channel, `tint max ${label}`).toBeLessThanOrEqual(1.06 + 1e-6);
            if (channel < minTint) minTint = channel;
            if (channel > maxTint) maxTint = channel;
          }

          expect(publicRealmHardstandClear(x, z, 0.45), `hardstand ${label}`).toBe(true);
          expect(inPerimeterKerbFootprint(x, z, 0.5), `kerb ${label}`).toBe(false);
          expect(onRailwayRoad(x, z, 0.8), `railway road ${label}`).toBe(false);
          expect(onLakesideWalk(x, z, 0.4), `lakeside walk ${label}`).toBe(false);
          expect(sampleLakeBasinHeight(x, z), `lake water ${label}`).toBeUndefined();
          expect(sampleLakeBankHeight(x, z), `lake wet bank ${label}`).toBeUndefined();
          // Strictly clear of farm core & cornfield rows.
          expect(
            x >= 49.5 && x <= 100.5 && z >= 96 && z <= 182,
            `farm core/crop field ${label}`
          ).toBe(false);

          const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
          expect(y, `not hovering ${label}`).toBeLessThanOrEqual(ground + 1e-4);
          expect(y, `not buried ${label}`).toBeGreaterThan(ground - 1.2);
          expect(ground, `above river water ${label}`).toBeGreaterThanOrEqual(
            MILLOS_RIVER_CONFIG.waterLevel + 0.6
          );

          if (isRiparian) {
            expect(procFloraRiparianClear(x, z, 0.35, segments), `riparian ${label}`).toBe(true);
          } else {
            expect(meadowSiteClear(x, z, 0.35), `meadow ${label}`).toBe(true);
            expect(procFloraUplandClear(x, z, 0.35), `upland ${label}`).toBe(true);
          }
        }
      }
      expect(maxScaleY - minScaleY, 'genuine scaleY variation').toBeGreaterThan(0.1);
      expect(maxTint - minTint, 'genuine RGB tint variation').toBeGreaterThan(0.05);
    }
  );

  it('rejects concrete kerbs, paved station aprons, crop fields, village cobbles and open water', () => {
    const blockedPoints: readonly [string, number, number][] = [
      ['SE perimeter concrete kerb', 99.5, 90.45],
      ['SE perimeter east kerb near walkway', 100.4, 89.2],
      ['lake approach brick walkway', 107.5, 88.5],
      ['Riverside station forecourt', 136, 50],
      ['visitor parking lot', 120, 50],
      ['lake water centre', 120, 120],
      ['river channel centre', 0, -145],
      ['farm cornfield interior', 75, 160],
      ['village market square', -190, 0],
    ];
    for (const [label, x, z] of blockedPoints) {
      expect(procFloraUplandClear(x, z, 0.4), `upland ${label}`).toBe(false);
      expect(procFloraRiparianClear(x, z, 0.4, 128), `riparian ${label}`).toBe(false);
    }
  });

  it('drops wildflower, fern and mushroom clutter at low density while retaining landmark trees, shrubs and stones', () => {
    const low = buildMillOSProcFloraPlacements(64, 0);
    for (const id of DETAIL_CLUTTER_IDS) {
      expect(low[id], `low-density drop ${id}`).toHaveLength(0);
    }
    for (const id of PERSISTENT_LANDMARK_IDS) {
      expect(low[id].length, `low-density keep ${id}`).toBeGreaterThan(0);
    }
  });

  it.each([64, 128])(
    'maintains >= 4.5 m trunk clearance between every ProcThreeTree tree and all other trees on the %i grid',
    (segments) => {
      const full = buildMillOSProcFloraPlacements(segments, 1);
      const procTrees = PROC_FLORA_TREE_IDS.flatMap((id) =>
        full[id].map((item) => ({ id, x: item.position[0], z: item.position[2] }))
      );
      const existingTrees = getExistingWorldTreeXZ();

      expect(procTrees.length).toBeGreaterThanOrEqual(20);
      expect(existingTrees.length).toBeGreaterThan(50);

      for (let i = 0; i < procTrees.length; i++) {
        const a = procTrees[i];
        for (let j = i + 1; j < procTrees.length; j++) {
          const b = procTrees[j];
          const dist = Math.hypot(a.x - b.x, a.z - b.z);
          expect(
            dist,
            `ProcTree overlap: ${a.id}@(${a.x.toFixed(1)},${a.z.toFixed(1)}) vs ${b.id}@(${b.x.toFixed(1)},${b.z.toFixed(1)})`
          ).toBeGreaterThanOrEqual(MIN_PROC_TREE_SPACING - 1e-6);
        }
        for (const [ex, ez] of existingTrees) {
          const dist = Math.hypot(a.x - ex, a.z - ez);
          expect(
            dist,
            `Existing tree overlap: ${a.id}@(${a.x.toFixed(1)},${a.z.toFixed(1)}) vs existing@(${ex.toFixed(1)},${ez.toFixed(1)})`
          ).toBeGreaterThanOrEqual(MIN_PROC_TREE_SPACING - 1e-6);
        }
      }
    }
  );

  it('keeps landmarkTreePositions in sync with FarmArea.tsx and VillageArea.tsx', () => {
    const parseLocalTrees = (filePath: string, constName: string) => {
      const source = readFileSync(filePath, 'utf8');
      const start = source.indexOf(`const ${constName}`);
      expect(start, `expected ${constName} in ${filePath}`).toBeGreaterThan(-1);
      const block = source.slice(start, source.indexOf('];', start));
      return [...block.matchAll(/position: \[([-\d.]+), 0, ([-\d.]+)\]/g)].map(([, x, z]) => [
        Number(x),
        Number(z),
      ]);
    };
    expect(FARM_TREES.map((t) => [t.position[0], t.position[2]])).toEqual(
      parseLocalTrees('src/components/FarmArea.tsx', 'FARM_TREES')
    );
    expect(VILLAGE_TREES.map((t) => [t.position[0], t.position[2]])).toEqual(
      parseLocalTrees('src/components/VillageArea.tsx', 'VILLAGE_TREES')
    );
  });

  it('registers every ProcThreeTree GLB in GENERATED_ASSET_PATHS and asset-manifest.json', () => {
    const root = process.cwd();
    const manifest = JSON.parse(
      readFileSync(path.join(root, 'public', 'models', 'asset-manifest.json'), 'utf8')
    ) as { assets: Array<{ file: string; license: string }> };
    const manifestFiles = new Map(manifest.assets.map((asset) => [asset.file, asset]));

    expect(MILLOS_PROC_FLORA_IDS).toHaveLength(26);
    for (const id of MILLOS_PROC_FLORA_IDS) {
      const url = GENERATED_ASSET_PATHS[id];
      const rel = url.replace(/^.*?models\//, '');
      const onDisk = path.join(root, 'public', 'models', rel);
      expect(existsSync(onDisk), onDisk).toBe(true);
      expect(manifestFiles.get(rel)?.license).toBe('MIT');
    }
  });
});
