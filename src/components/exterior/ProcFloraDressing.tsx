/**
 * ProcFloraDressing — instanced English countryside flora, wildflowers, shrubs,
 * ferns, fungi, fallen timber and stones baked from ProcThreeTree
 * (threejs-tree-gen v2.2.0, MIT) via `npm run bake:procthreetree`.
 *
 * Every asset is pre-baked to a grounded, self-contained WebP+Draco GLB
 * registered in `public/models/asset-manifest.json`, keeping runtime startup
 * cost and JS bundle size at zero while adding varied botanical silhouettes
 * across meadow knolls, river & lake banks, farm orchards and village fringes.
 */
import React, { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { nearRiverFootbridge, SITE_LAYOUT } from '../../constants/siteLayout';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  GENERATED_ASSET_PATHS,
  useDracoGLTF,
  type GeneratedAssetId,
} from '../../utils/modelLoader';
import { GeneratedBoundary } from '../models/GeneratedModel';
import { useVegetationDensity } from '../scenery/InstancedFoliage';
import { treeSeed } from '../scenery/treeForms';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { TREE_KINDS, type TreeKind } from '../scenery/valleyTrees/treeKinds';
import { TreeStand } from '../scenery/valleyTrees/TreeStand';
import { LAKE_BASIN, sampleLakeBankHeight, sampleLakeBasinHeight } from '../terrain/lakeBasin';
import {
  getDistanceToRiver,
  getRiverCenterZ,
  MILLOS_RIVER_CONFIG,
  MILLOS_TERRAIN_REGIONS,
  regionClearance,
  sampleTerrainGroundHeight,
  signedDistanceToShape,
} from '../terrain/splatMapGenerator';
import { getTerrainGridSegments, TerrainChannel } from '../terrain/terrainTypes';
import {
  FOREGROUND_POCKETS,
  MEADOW_POCKETS,
  meadowSiteClear,
  publicRealmHardstandClear,
} from './LandscapeDressing';
import { FRONT_PARKLAND_TREES, MAIN_EXTERIOR_TREES, PARKLAND_TREES } from './ExteriorVegetation';
import { getLandmarkTreeWorldXZ } from './landmarkTreePositions';
import { withYardStrips } from '../truckbay/yardStripPlanting';
import { growDrifts, layStones, setOut, type Clear } from './wildFlora/drifts';
import { dressFlora } from './wildFlora/floraMaterial';
import { WildFlora, type WildLayout } from './wildFlora/WildFlora';

export type MillOSProcFloraAssetId = Extract<
  GeneratedAssetId,
  | 'ptgEnglishOak'
  | 'ptgEnglishOakOld'
  | 'ptgSilverBirch'
  | 'ptgSilverBirchTall'
  | 'ptgWeepingWillow'
  | 'ptgAppleTree'
  | 'ptgEuropeanBeech'
  | 'ptgEuropeanRowan'
  | 'ptgCommonHazel'
  | 'ptgDogRose'
  | 'ptgBlackthorn'
  | 'ptgLadyFern'
  | 'ptgAutumnFern'
  | 'ptgFallenOakLog'
  | 'ptgMossyFallenTimber'
  | 'ptgFlyAgaric'
  | 'ptgYellowFlagIris'
  | 'ptgMarshMarigold'
  | 'ptgOxeyeDaisy'
  | 'ptgEnglishBluebell'
  | 'ptgCommonPoppy'
  | 'ptgWildDaffodil'
  | 'ptgCornflower'
  | 'ptgCommonYarrow'
  | 'ptgGraniteBoulder'
  | 'ptgRiverBasalt'
>;

export const MILLOS_PROC_FLORA_IDS: readonly MillOSProcFloraAssetId[] = [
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
  'ptgLadyFern',
  'ptgAutumnFern',
  'ptgFallenOakLog',
  'ptgMossyFallenTimber',
  'ptgFlyAgaric',
  'ptgYellowFlagIris',
  'ptgMarshMarigold',
  'ptgOxeyeDaisy',
  'ptgEnglishBluebell',
  'ptgCommonPoppy',
  'ptgWildDaffodil',
  'ptgCornflower',
  'ptgCommonYarrow',
  'ptgGraniteBoulder',
  'ptgRiverBasalt',
];

export const PROC_FLORA_TREE_IDS: readonly MillOSProcFloraAssetId[] = [
  'ptgEnglishOak',
  'ptgEnglishOakOld',
  'ptgSilverBirch',
  'ptgSilverBirchTall',
  'ptgWeepingWillow',
  'ptgAppleTree',
  'ptgEuropeanBeech',
  'ptgEuropeanRowan',
];

/** Minimum horizontal trunk-to-trunk separation (metres) between any ProcThreeTree
 *  tree and any other ProcThreeTree or existing parkland/farm/village/lake tree. */
export const MIN_PROC_TREE_SPACING = 4.5;

/** World-space [x, z] positions of all pre-existing trees in MillOS exterior,
 *  parkland, farm, village and lakeside areas so ProcThreeTree trees never overlap them. */
export function getExistingWorldTreeXZ(): readonly (readonly [number, number])[] {
  const existing: [number, number][] = [];
  for (const tree of [...MAIN_EXTERIOR_TREES, ...PARKLAND_TREES, ...FRONT_PARKLAND_TREES]) {
    existing.push([tree.position[0], tree.position[2]]);
  }
  for (const [x, z] of getLandmarkTreeWorldXZ()) {
    existing.push([x, z]);
  }
  return existing;
}

export interface ProcFloraPlacement {
  readonly position: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
  readonly scaleY: number;
  readonly yaw: number;
  readonly tint: readonly [number, number, number];
}

export type MillOSProcFloraLayout = Record<MillOSProcFloraAssetId, readonly ProcFloraPlacement[]>;

interface MeshPrimitiveEntry {
  readonly key: string;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly isFoliage: boolean;
}

type TintStyle = 'meadow' | 'orchard' | 'birch' | 'riparian' | 'mineral';

type PocketSpec = readonly [number, number, number, number];

// Farm orchard & rural field margins — strictly outside the cornfield
// (x 51..99, z 144..181), barnyard/buildings, farm paths, railway road and lake.
export const FARM_ORCHARD_POCKETS: readonly PocketSpec[] = [
  [112, 162, 8.5, 12],
  [110, 184, 10, 6.5],
  [44, 171, 4.5, 8],
  [59, 189, 10, 5.5],
  [92, 189, 12, 6],
];

// Village cottage fringes — strictly outside the village cobble/cottage core
// (x -225..-155, z -65..65), canal towpath and tended plots.
export const VILLAGE_FRINGE_POCKETS: readonly PocketSpec[] = [
  [-196, 73, 18, 4.5],
  [-230, -54, 5, 11],
  [-231, 44, 5, 11],
  [-194, -75, 16, 5.5],
];

// Lakeside furniture/pier/overlook keep-out circles: [x, z, radius].
const LAKESIDE_KEEP_OUTS: readonly (readonly [number, number, number])[] = [
  [104.2, 108.4, 5.2], // NW timber pier & moored rowboat
  [125.6, 104.6, 4.0], // North lakeside overlook bench & lantern
  [136.0, 132.0, 4.2], // South-east overlook craft & bench
  [120.0, 142.0, 3.2], // South lakeside lantern & wildlife lectern
];

function distanceToFootprint(
  x: number,
  z: number,
  position: readonly [number, number, number],
  rotation: number,
  halfAlong: number,
  halfAcross: number
): number {
  const dx = x - position[0];
  const dz = z - position[2];
  const across = Math.abs(dx * Math.cos(rotation) - dz * Math.sin(rotation)) - halfAcross;
  const along = Math.abs(dx * Math.sin(rotation) + dz * Math.cos(rotation)) - halfAlong;
  return Math.hypot(Math.max(across, 0), Math.max(along, 0)) + Math.min(Math.max(across, along), 0);
}

function clearOfWaterAndStructures(x: number, z: number, radius: number): boolean {
  const { canal, canalBranch, ponds, nissenHuts } = SITE_LAYOUT.exteriorFeatures;
  for (const { position, length, width, rotation } of [canal, canalBranch]) {
    if (distanceToFootprint(x, z, position, rotation, length / 2, width / 2 + 0.6) < radius + 1.4) {
      return false;
    }
  }
  // Canal-to-river weir & stone outlet channel.
  if (x >= -143 - radius && x <= -107 + radius && z >= -134 - radius && z <= -104 + radius) {
    return false;
  }
  for (const { position, radius: pondRadius } of ponds) {
    if (Math.hypot(x - position[0], z - position[2]) < pondRadius + 0.8 + radius) {
      return false;
    }
  }
  for (const { position, length, rotation } of nissenHuts) {
    if (distanceToFootprint(x, z, position, rotation, length / 2, 2.7) < radius + 1.2) {
      return false;
    }
  }
  // Keep clear of village core (cottages, cobbles, gardens) and farm core + cornfield.
  if (x >= -225.5 - radius && x <= -154.5 + radius && z >= -65.5 - radius && z <= 65.5 + radius) {
    return false;
  }
  if (x >= 49.5 - radius && x <= 100.5 + radius && z >= 96 - radius && z <= 182 + radius) {
    return false;
  }
  if (nearRiverFootbridge(x, z)) return false;
  if (Math.abs(x) < 6 + radius && z > -192 - radius && z < -98 + radius) return false;
  return true;
}

function clearOfLakeWaterAndFurniture(x: number, z: number, radius: number): boolean {
  if (sampleLakeBasinHeight(x, z) !== undefined || sampleLakeBankHeight(x, z) !== undefined) {
    return false;
  }
  // Probe a small ring for non-tiny assets so canopies/stones never dip into the wet bank.
  if (radius > 0.35) {
    const probe = Math.min(radius, 1.4);
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2;
      const px = x + Math.cos(a) * probe;
      const pz = z + Math.sin(a) * probe;
      if (
        sampleLakeBasinHeight(px, pz) !== undefined ||
        sampleLakeBankHeight(px, pz) !== undefined
      ) {
        return false;
      }
    }
  }
  for (const [kx, kz, kr] of LAKESIDE_KEEP_OUTS) {
    if (Math.hypot(x - kx, z - kz) < kr + radius) return false;
  }
  return true;
}

/**
 * Dry upland clearance (meadow knolls, farm orchard margins, village fringes,
 * foreground pockets): strictly outside river bank, lake water, kerbs, roads,
 * paved paths, station aprons, village/farm cores, and terrain hardstands.
 */
export function procFloraUplandClear(x: number, z: number, radius: number): boolean {
  if (!meadowSiteClear(x, z, radius)) return false;
  if (!publicRealmHardstandClear(x, z, Math.max(0.7, radius))) return false;
  if (!clearOfWaterAndStructures(x, z, radius)) return false;
  const lakeRx = LAKE_BASIN.radiusX + 3.2 + radius;
  const lakeRz = LAKE_BASIN.radiusZ + 3.2 + radius;
  if (((x - LAKE_BASIN.x) / lakeRx) ** 2 + ((z - LAKE_BASIN.z) / lakeRz) ** 2 < 1) {
    return false;
  }
  return clearOfLakeWaterAndFurniture(x, z, radius);
}

/**
 * Dry riparian bank clearance (river upper banks & lakeside dry grass margins):
 * permits the dry upper river slope (`ground >= waterLevel + 0.65`) and dry
 * lakeside grass outside the wet bank while rejecting water, kerbs, paths,
 * bridges, piers, overlooks, roads, railway corridor and non-grass regions.
 */
export function procFloraRiparianClear(
  x: number,
  z: number,
  radius: number,
  segments: number
): boolean {
  if (Math.hypot(x, z) + radius >= SITE_LAYOUT.world.radius) return false;
  if (!publicRealmHardstandClear(x, z, Math.max(0.65, radius))) return false;
  if (!clearOfWaterAndStructures(x, z, radius)) return false;
  if (!clearOfLakeWaterAndFurniture(x, z, radius)) return false;
  for (const region of MILLOS_TERRAIN_REGIONS) {
    if (region.channel === TerrainChannel.GRASS) continue;
    if (signedDistanceToShape(x, z, region.shape) <= regionClearance(region) + radius + 0.8) {
      return false;
    }
  }
  const distRiver = getDistanceToRiver(x, z, MILLOS_RIVER_CONFIG);
  if (distRiver < MILLOS_RIVER_CONFIG.width / 2 + 16.5 + radius) return false;
  const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
  if (ground < MILLOS_RIVER_CONFIG.waterLevel + 0.65) return false;
  return true;
}

function getForegroundBounds(): readonly PocketSpec[] {
  return FOREGROUND_POCKETS.map(([x, z, rx, rz]) => [x, z, rx, rz] as const);
}

function getAllMeadowAndForegroundPockets(): readonly PocketSpec[] {
  return [
    ...MEADOW_POCKETS.map(([x, z, rx, rz]) => [x, z, rx, rz] as const),
    ...getForegroundBounds(),
  ];
}

function sampleSeatedHeight(x: number, z: number, footRadius: number, segments: number): number {
  const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
  if (footRadius <= 0.15) return ground;
  let lowest = ground;
  for (let j = 0; j < 8; j++) {
    const angle = (j * Math.PI) / 4;
    const sample =
      SITE_LAYOUT.datum.terrain +
      sampleTerrainGroundHeight(
        x + Math.cos(angle) * footRadius,
        z + Math.sin(angle) * footRadius,
        segments
      );
    if (sample < lowest) lowest = sample;
  }
  return lowest;
}

interface ScatterOptions {
  readonly clearanceRadius: number;
  readonly footRadius: number;
  readonly sink: number;
  readonly minScale: number;
  readonly maxScale: number;
  readonly maxDrop: number;
  readonly minTreeSpacing?: number;
  readonly tintStyle?: TintStyle;
}

/**
 * Deterministic subtle per-instance RGB tint multiplier in [0.94, 1.06] (±6%),
 * shifting foliage naturally between warm sunlit olive, deep English meadow
 * green, and soft birch highlights without altering species identity.
 */
function computeInstanceTint(
  seed: readonly [number, number, number],
  channelOffset: number,
  style: TintStyle = 'meadow'
): readonly [number, number, number] {
  const u = treeSeed(seed, channelOffset + 7);
  const v = treeSeed(seed, channelOffset + 8);
  const lum = 0.97 + v * 0.06;
  let rBias: number;
  let gBias: number;
  let bBias: number;
  switch (style) {
    case 'orchard':
      rBias = 1.0 + (u - 0.35) * 0.045;
      gBias = 1.0 + (0.5 - Math.abs(u - 0.5)) * 0.03;
      bBias = 0.985 + (1 - u) * 0.025;
      break;
    case 'birch':
      rBias = 0.99 + u * 0.04;
      gBias = 1.0 + u * 0.03;
      bBias = 0.98 + u * 0.035;
      break;
    case 'riparian':
      rBias = 0.975 + u * 0.05;
      gBias = 0.995 + (1 - Math.abs(u - 0.5) * 1.4) * 0.03;
      bBias = 0.98 + (1 - u) * 0.03;
      break;
    case 'mineral':
      rBias = 0.98 + u * 0.04;
      gBias = 0.985 + u * 0.035;
      bBias = 0.98 + (1 - u) * 0.035;
      break;
    case 'meadow':
    default:
      rBias = 0.97 + u * 0.06;
      gBias = 0.985 + (0.5 - Math.abs(u - 0.45)) * 0.04;
      bBias = 0.975 + (1 - u) * 0.04;
      break;
  }
  const clamp = (c: number) => Math.min(1.06, Math.max(0.94, c));
  return [clamp(rBias * lum), clamp(gBias * lum), clamp(bBias * lum)];
}

function makePlacement(
  x: number,
  y: number,
  z: number,
  s: number,
  seed: readonly [number, number, number],
  channelOffset: number,
  tintStyle?: TintStyle
): ProcFloraPlacement {
  const yaw = treeSeed(seed, channelOffset + 4) * Math.PI * 2;
  const xzJitter = 0.92 + treeSeed(seed, channelOffset + 5) * 0.16;
  const scaleY = 0.92 + treeSeed(seed, channelOffset + 6) * 0.16;
  return {
    position: [x, y, z],
    scale: [s * xzJitter, s * scaleY, s * (2 - xzJitter)],
    scaleY,
    yaw,
    tint: computeInstanceTint(seed, channelOffset, tintStyle),
  };
}

function clearOfOccupied(
  x: number,
  z: number,
  occupied: readonly (readonly [number, number])[],
  minSpacing: number
): boolean {
  if (minSpacing <= 0) return true;
  for (let i = 0; i < occupied.length; i++) {
    if (Math.hypot(x - occupied[i][0], z - occupied[i][1]) < minSpacing) return false;
  }
  return true;
}

function scatterInPockets(
  pockets: readonly PocketSpec[],
  perPocket: number,
  channelOffset: number,
  segments: number,
  options: ScatterOptions,
  occupiedTrees?: [number, number][]
): ProcFloraPlacement[] {
  const results: ProcFloraPlacement[] = [];
  if (perPocket <= 0) return results;

  for (let pocket = 0; pocket < pockets.length; pocket++) {
    const [cx, cz, rx, rz] = pockets[pocket];
    for (let i = 0; i < perPocket; i++) {
      const seed = [cx + i * 1.17 + channelOffset * 0.37, 0, cz + pocket * 3.1] as const;
      const angle = treeSeed(seed, channelOffset + 1) * Math.PI * 2;
      const radius = 0.2 + 0.78 * Math.sqrt(treeSeed(seed, channelOffset + 2));
      const x = cx + Math.cos(angle) * radius * rx;
      const z = cz + Math.sin(angle) * radius * rz;
      const s =
        options.minScale +
        treeSeed(seed, channelOffset + 3) * (options.maxScale - options.minScale);
      const clearRadius = options.clearanceRadius * s;
      if (!procFloraUplandClear(x, z, clearRadius)) continue;
      if (
        occupiedTrees &&
        options.minTreeSpacing &&
        !clearOfOccupied(x, z, occupiedTrees, options.minTreeSpacing)
      ) {
        continue;
      }

      const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
      const seated = sampleSeatedHeight(x, z, options.footRadius * s, segments);
      if (ground - seated > options.maxDrop * s) continue;

      results.push(
        makePlacement(x, seated - options.sink * s, z, s, seed, channelOffset, options.tintStyle)
      );
      if (occupiedTrees && options.minTreeSpacing) occupiedTrees.push([x, z]);
    }
  }
  return results;
}

function scatterAlongRiverbank(
  count: number,
  channelOffset: number,
  segments: number,
  bankDistMin: number,
  bankDistMax: number,
  options: ScatterOptions,
  occupiedTrees?: [number, number][]
): ProcFloraPlacement[] {
  const results: ProcFloraPlacement[] = [];
  if (count <= 0) return results;

  // River spans x in [-140, 140]; skip canal weir (x < -98), back road + footbridge
  // (x in [-36, 14]) and railway north curve (x > 106).
  const spans: readonly (readonly [number, number])[] = [
    [-96, -38],
    [16, 104],
  ];
  for (let i = 0; i < count; i++) {
    const span = spans[i % spans.length];
    const side = i % 4 < 2 ? -1 : 1;
    const seed = [i * 2.71 + channelOffset * 0.43, 0, side * 13.7 + channelOffset] as const;
    const u = treeSeed(seed, channelOffset + 1);
    const x = span[0] + u * (span[1] - span[0]);
    const dist = bankDistMin + treeSeed(seed, channelOffset + 2) * (bankDistMax - bankDistMin);
    const z = getRiverCenterZ(x, MILLOS_RIVER_CONFIG) + side * dist;
    const s =
      options.minScale + treeSeed(seed, channelOffset + 3) * (options.maxScale - options.minScale);
    if (!procFloraRiparianClear(x, z, options.clearanceRadius * s, segments)) continue;
    if (
      occupiedTrees &&
      options.minTreeSpacing &&
      !clearOfOccupied(x, z, occupiedTrees, options.minTreeSpacing)
    ) {
      continue;
    }

    const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
    const seated = sampleSeatedHeight(x, z, options.footRadius * s, segments);
    if (ground - seated > options.maxDrop * s) continue;

    results.push(
      makePlacement(x, seated - options.sink * s, z, s, seed, channelOffset, options.tintStyle)
    );
    if (occupiedTrees && options.minTreeSpacing) occupiedTrees.push([x, z]);
  }
  return results;
}

function scatterAroundLake(
  count: number,
  channelOffset: number,
  segments: number,
  ring: 'inner' | 'outer',
  options: ScatterOptions,
  occupiedTrees?: [number, number][]
): ProcFloraPlacement[] {
  const results: ProcFloraPlacement[] = [];
  if (count <= 0) return results;

  const rxMin = ring === 'inner' ? 21.8 : 27.6;
  const rxMax = ring === 'inner' ? 22.8 : 32.2;
  const rzMin = ring === 'inner' ? 16.8 : 22.6;
  const rzMax = ring === 'inner' ? 17.8 : 26.8;

  for (let i = 0; i < count; i++) {
    const seed = [LAKE_BASIN.x + i * 1.93, 0, LAKE_BASIN.z + channelOffset * 0.61] as const;
    const angle = ((i + treeSeed(seed, channelOffset + 1) * 0.85) / count) * Math.PI * 2;
    const radialT = treeSeed(seed, channelOffset + 2);
    const rx = rxMin + radialT * (rxMax - rxMin);
    const rz = rzMin + radialT * (rzMax - rzMin);
    const x = LAKE_BASIN.x + Math.cos(angle) * rx;
    const z = LAKE_BASIN.z + Math.sin(angle) * rz;
    const s =
      options.minScale + treeSeed(seed, channelOffset + 3) * (options.maxScale - options.minScale);
    if (!procFloraRiparianClear(x, z, options.clearanceRadius * s, segments)) continue;
    if (
      occupiedTrees &&
      options.minTreeSpacing &&
      !clearOfOccupied(x, z, occupiedTrees, options.minTreeSpacing)
    ) {
      continue;
    }

    const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
    const seated = sampleSeatedHeight(x, z, options.footRadius * s, segments);
    if (ground - seated > options.maxDrop * s) continue;

    results.push(
      makePlacement(x, seated - options.sink * s, z, s, seed, channelOffset, options.tintStyle)
    );
    if (occupiedTrees && options.minTreeSpacing) occupiedTrees.push([x, z]);
  }
  return results;
}

function scatterNearAnchors(
  anchors: readonly ProcFloraPlacement[],
  perAnchor: number,
  channelOffset: number,
  segments: number,
  options: ScatterOptions & { readonly minDist: number; readonly maxDist: number }
): ProcFloraPlacement[] {
  const results: ProcFloraPlacement[] = [];
  if (perAnchor <= 0 || anchors.length === 0) return results;

  for (let a = 0; a < anchors.length; a++) {
    const [ax, , az] = anchors[a].position;
    for (let i = 0; i < perAnchor; i++) {
      const seed = [ax + i * 0.89 + channelOffset * 0.29, 0, az + a * 2.13] as const;
      const angle = treeSeed(seed, channelOffset + 1) * Math.PI * 2;
      const dist =
        options.minDist + treeSeed(seed, channelOffset + 2) * (options.maxDist - options.minDist);
      const x = ax + Math.cos(angle) * dist;
      const z = az + Math.sin(angle) * dist;
      const s =
        options.minScale +
        treeSeed(seed, channelOffset + 3) * (options.maxScale - options.minScale);
      if (!procFloraUplandClear(x, z, options.clearanceRadius * s)) continue;
      const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
      const seated = sampleSeatedHeight(x, z, options.footRadius * s, segments);
      if (ground - seated > options.maxDrop * s) continue;
      results.push(
        makePlacement(x, seated - options.sink * s, z, s, seed, channelOffset, options.tintStyle)
      );
    }
  }
  return results;
}

/**
 * Deterministic terrain-grounded placement layout for all 26 ProcThreeTree
 * English countryside flora assets. Pure function so unit tests verify
 * grounding, clearances, density scaling and zone coverage without WebGL.
 */
export function buildMillOSProcFloraPlacements(
  segments: number,
  density: number
): MillOSProcFloraLayout {
  const clampedDensity = Math.max(0, Math.min(1, Number.isFinite(density) ? density : 1));
  const detailCount = (base: number) => Math.round(base * clampedDensity);
  const allMeadowForeground = getAllMeadowAndForegroundPockets();
  const foregroundBounds = getForegroundBounds();
  // Seed occupied tree positions with every pre-existing parkland, woodland,
  // farm, village and lakeside tree so no ProcThreeTree tree lands within 4.5 m.
  const occupiedTrees: [number, number][] = getExistingWorldTreeXZ().map(([x, z]) => [x, z]);

  // -------------------------------------------------------------------------
  // 1. Trees & multi-seed variations (retained at all quality tiers)
  // -------------------------------------------------------------------------
  const ptgEnglishOak = scatterInPockets(
    MEADOW_POCKETS,
    1,
    101,
    segments,
    {
      clearanceRadius: 4.2,
      footRadius: 0.7,
      sink: 0.08,
      minScale: 0.86,
      maxScale: 1.12,
      maxDrop: 0.75,
      minTreeSpacing: 4.8,
    },
    occupiedTrees
  );

  const ptgEnglishOakOld = scatterInPockets(
    MEADOW_POCKETS,
    1,
    111,
    segments,
    {
      clearanceRadius: 4.8,
      footRadius: 0.8,
      sink: 0.1,
      minScale: 0.85,
      maxScale: 1.08,
      maxDrop: 0.8,
      minTreeSpacing: 5.5,
    },
    occupiedTrees
  );

  const ptgSilverBirch = scatterInPockets(
    MEADOW_POCKETS,
    1,
    121,
    segments,
    {
      clearanceRadius: 2.8,
      footRadius: 0.45,
      sink: 0.06,
      minScale: 0.84,
      maxScale: 1.1,
      maxDrop: 0.65,
      minTreeSpacing: MIN_PROC_TREE_SPACING,
      tintStyle: 'birch',
    },
    occupiedTrees
  );

  const ptgSilverBirchTall = scatterInPockets(
    [...MEADOW_POCKETS, ...VILLAGE_FRINGE_POCKETS],
    1,
    131,
    segments,
    {
      clearanceRadius: 2.8,
      footRadius: 0.45,
      sink: 0.06,
      minScale: 0.86,
      maxScale: 1.08,
      maxDrop: 0.65,
      minTreeSpacing: MIN_PROC_TREE_SPACING,
      tintStyle: 'birch',
    },
    occupiedTrees
  );

  const ptgEuropeanBeech = scatterInPockets(
    MEADOW_POCKETS,
    1,
    141,
    segments,
    {
      clearanceRadius: 4.0,
      footRadius: 0.65,
      sink: 0.08,
      minScale: 0.85,
      maxScale: 1.08,
      maxDrop: 0.75,
      minTreeSpacing: 4.8,
      tintStyle: 'meadow',
    },
    occupiedTrees
  );

  const ptgWeepingWillow = [
    ...scatterAlongRiverbank(
      14,
      151,
      segments,
      29,
      36.5,
      {
        clearanceRadius: 3.2,
        footRadius: 0.65,
        sink: 0.09,
        minScale: 0.84,
        maxScale: 1.12,
        maxDrop: 0.85,
        minTreeSpacing: 5.2,
        tintStyle: 'riparian',
      },
      occupiedTrees
    ),
    ...scatterAroundLake(
      10,
      161,
      segments,
      'outer',
      {
        clearanceRadius: 2.8,
        footRadius: 0.6,
        sink: 0.08,
        minScale: 0.82,
        maxScale: 1.05,
        maxDrop: 0.65,
        minTreeSpacing: 5.0,
        tintStyle: 'riparian',
      },
      occupiedTrees
    ),
  ];

  // Farm Apple Orchard vignette: well-spaced apple trees with warm sunlit tint
  // along the orchard corner & meadow margins, clear of crops, barn and paths.
  const ptgAppleTree = scatterInPockets(
    FARM_ORCHARD_POCKETS,
    3,
    171,
    segments,
    {
      clearanceRadius: 2.6,
      footRadius: 0.45,
      sink: 0.06,
      minScale: 0.85,
      maxScale: 1.14,
      maxDrop: 0.55,
      minTreeSpacing: 5.0,
      tintStyle: 'orchard',
    },
    occupiedTrees
  );

  const ptgEuropeanRowan = scatterInPockets(
    [...VILLAGE_FRINGE_POCKETS, ...foregroundBounds],
    2,
    181,
    segments,
    {
      clearanceRadius: 2.4,
      footRadius: 0.42,
      sink: 0.06,
      minScale: 0.82,
      maxScale: 1.06,
      maxDrop: 0.55,
      minTreeSpacing: MIN_PROC_TREE_SPACING,
      tintStyle: 'orchard',
    },
    occupiedTrees
  );

  // -------------------------------------------------------------------------
  // 2. Shrubs, fallen timber, ferns & woodland-floor micro-vignettes
  // -------------------------------------------------------------------------
  const ptgCommonHazel = [
    ...scatterInPockets(MEADOW_POCKETS, 3, 201, segments, {
      clearanceRadius: 2.2,
      footRadius: 0.55,
      sink: 0.06,
      minScale: 0.72,
      maxScale: 1.02,
      maxDrop: 0.55,
      tintStyle: 'meadow',
    }),
    ...scatterInPockets([...FARM_ORCHARD_POCKETS, ...VILLAGE_FRINGE_POCKETS], 2, 206, segments, {
      clearanceRadius: 2.0,
      footRadius: 0.5,
      sink: 0.06,
      minScale: 0.7,
      maxScale: 0.98,
      maxDrop: 0.5,
      tintStyle: 'orchard',
    }),
  ];

  const ptgDogRose = scatterInPockets(
    [...MEADOW_POCKETS, ...FARM_ORCHARD_POCKETS, ...VILLAGE_FRINGE_POCKETS],
    2,
    211,
    segments,
    {
      clearanceRadius: 1.75,
      footRadius: 0.45,
      sink: 0.05,
      minScale: 0.76,
      maxScale: 1.06,
      maxDrop: 0.5,
      tintStyle: 'orchard',
    }
  );

  const ptgBlackthorn = scatterInPockets(MEADOW_POCKETS, 2, 221, segments, {
    clearanceRadius: 1.9,
    footRadius: 0.5,
    sink: 0.05,
    minScale: 0.74,
    maxScale: 1.02,
    maxDrop: 0.5,
    tintStyle: 'meadow',
  });

  // Woodland-floor micro-vignettes beneath mature meadow Oaks and Beeches:
  // fallen logs & mossy timber paired with Fly Agaric, Bluebells & Lady Ferns.
  const woodlandCanopyAnchors = [...ptgEnglishOakOld, ...ptgEnglishOak, ...ptgEuropeanBeech];
  const woodlandVignetteAnchors = woodlandCanopyAnchors.slice(0, 3);

  const ptgFallenOakLog = [
    ...scatterInPockets(MEADOW_POCKETS, 2, 231, segments, {
      clearanceRadius: 1.75,
      footRadius: 0.85,
      sink: 0.05,
      minScale: 0.85,
      maxScale: 1.15,
      maxDrop: 0.38,
      tintStyle: 'mineral',
    }),
    ...scatterNearAnchors(woodlandVignetteAnchors.slice(0, 2), 1, 236, segments, {
      minDist: 2.2,
      maxDist: 4.1,
      clearanceRadius: 1.65,
      footRadius: 0.8,
      sink: 0.05,
      minScale: 0.88,
      maxScale: 1.12,
      maxDrop: 0.35,
      tintStyle: 'mineral',
    }),
  ];

  const ptgMossyFallenTimber = [
    ...scatterInPockets(MEADOW_POCKETS, 2, 241, segments, {
      clearanceRadius: 1.5,
      footRadius: 0.75,
      sink: 0.05,
      minScale: 0.85,
      maxScale: 1.18,
      maxDrop: 0.38,
      tintStyle: 'meadow',
    }),
    ...scatterNearAnchors(woodlandVignetteAnchors.slice(1, 3), 1, 246, segments, {
      minDist: 2.0,
      maxDist: 3.9,
      clearanceRadius: 1.5,
      footRadius: 0.75,
      sink: 0.05,
      minScale: 0.88,
      maxScale: 1.14,
      maxDrop: 0.35,
      tintStyle: 'meadow',
    }),
  ];

  const ptgLadyFern = [
    ...scatterInPockets(MEADOW_POCKETS, detailCount(4), 251, segments, {
      clearanceRadius: 0.7,
      footRadius: 0.25,
      sink: 0.03,
      minScale: 0.75,
      maxScale: 1.15,
      maxDrop: 0.35,
      tintStyle: 'meadow',
    }),
    ...scatterNearAnchors(
      [...ptgFallenOakLog, ...ptgMossyFallenTimber],
      detailCount(2),
      256,
      segments,
      {
        minDist: 1.0,
        maxDist: 2.6,
        clearanceRadius: 0.65,
        footRadius: 0.22,
        sink: 0.03,
        minScale: 0.78,
        maxScale: 1.12,
        maxDrop: 0.32,
        tintStyle: 'meadow',
      }
    ),
    ...scatterAlongRiverbank(detailCount(20), 261, segments, 28, 36, {
      clearanceRadius: 0.65,
      footRadius: 0.25,
      sink: 0.03,
      minScale: 0.75,
      maxScale: 1.12,
      maxDrop: 0.45,
      tintStyle: 'riparian',
    }),
    ...scatterAroundLake(detailCount(20), 271, segments, 'inner', {
      clearanceRadius: 0.55,
      footRadius: 0.22,
      sink: 0.03,
      minScale: 0.72,
      maxScale: 1.08,
      maxDrop: 0.35,
      tintStyle: 'riparian',
    }),
  ];

  const ptgAutumnFern = [
    ...scatterInPockets(MEADOW_POCKETS, detailCount(3), 281, segments, {
      clearanceRadius: 0.65,
      footRadius: 0.24,
      sink: 0.03,
      minScale: 0.78,
      maxScale: 1.15,
      maxDrop: 0.35,
      tintStyle: 'orchard',
    }),
    ...scatterAlongRiverbank(detailCount(16), 291, segments, 28.5, 36.5, {
      clearanceRadius: 0.6,
      footRadius: 0.22,
      sink: 0.03,
      minScale: 0.75,
      maxScale: 1.1,
      maxDrop: 0.45,
      tintStyle: 'riparian',
    }),
    ...scatterAroundLake(detailCount(16), 301, segments, 'outer', {
      clearanceRadius: 0.6,
      footRadius: 0.22,
      sink: 0.03,
      minScale: 0.75,
      maxScale: 1.08,
      maxDrop: 0.35,
      tintStyle: 'riparian',
    }),
  ];

  // Woodland mushrooms tucked right beside fallen oak logs, mossy timber & mature oaks/beeches.
  const ptgFlyAgaric = scatterNearAnchors(
    [...ptgFallenOakLog, ...ptgMossyFallenTimber, ...woodlandCanopyAnchors],
    detailCount(2),
    311,
    segments,
    {
      minDist: 0.9,
      maxDist: 2.3,
      clearanceRadius: 0.45,
      footRadius: 0.14,
      sink: 0.015,
      minScale: 1.15,
      maxScale: 1.75,
      maxDrop: 0.3,
      tintStyle: 'orchard',
    }
  );

  // -------------------------------------------------------------------------
  // 3. Wetland & meadow wildflowers (density-scaled)
  // -------------------------------------------------------------------------
  const ptgYellowFlagIris = [
    ...scatterAroundLake(detailCount(30), 321, segments, 'inner', {
      clearanceRadius: 0.45,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.85,
      maxScale: 1.25,
      maxDrop: 0.35,
      tintStyle: 'riparian',
    }),
    ...scatterAroundLake(detailCount(10), 326, segments, 'outer', {
      clearanceRadius: 0.45,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.84,
      maxScale: 1.2,
      maxDrop: 0.35,
      tintStyle: 'riparian',
    }),
    ...scatterAlongRiverbank(detailCount(24), 331, segments, 27.5, 34.5, {
      clearanceRadius: 0.45,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.85,
      maxScale: 1.22,
      maxDrop: 0.45,
      tintStyle: 'riparian',
    }),
  ];

  const ptgMarshMarigold = [
    ...scatterAroundLake(detailCount(32), 341, segments, 'inner', {
      clearanceRadius: 0.4,
      footRadius: 0.16,
      sink: 0.02,
      minScale: 0.9,
      maxScale: 1.32,
      maxDrop: 0.35,
      tintStyle: 'riparian',
    }),
    ...scatterAlongRiverbank(detailCount(24), 351, segments, 27.5, 34, {
      clearanceRadius: 0.4,
      footRadius: 0.16,
      sink: 0.02,
      minScale: 0.9,
      maxScale: 1.28,
      maxDrop: 0.45,
      tintStyle: 'riparian',
    }),
  ];

  const ptgOxeyeDaisy = [
    ...scatterInPockets(
      [...allMeadowForeground, ...FARM_ORCHARD_POCKETS, ...VILLAGE_FRINGE_POCKETS],
      detailCount(7),
      361,
      segments,
      {
        clearanceRadius: 0.55,
        footRadius: 0.2,
        sink: 0.02,
        minScale: 0.85,
        maxScale: 1.25,
        maxDrop: 0.3,
        tintStyle: 'meadow',
      }
    ),
    ...scatterNearAnchors(ptgAppleTree, detailCount(3), 366, segments, {
      minDist: 1.4,
      maxDist: 3.4,
      clearanceRadius: 0.5,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.85,
      maxScale: 1.22,
      maxDrop: 0.3,
      tintStyle: 'orchard',
    }),
  ];

  const ptgEnglishBluebell = [
    ...scatterInPockets(MEADOW_POCKETS, detailCount(9), 371, segments, {
      clearanceRadius: 0.45,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.95,
      maxScale: 1.35,
      maxDrop: 0.3,
      tintStyle: 'meadow',
    }),
    ...scatterNearAnchors(woodlandCanopyAnchors, detailCount(4), 376, segments, {
      minDist: 1.5,
      maxDist: 4.5,
      clearanceRadius: 0.45,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.95,
      maxScale: 1.35,
      maxDrop: 0.3,
      tintStyle: 'meadow',
    }),
  ];

  const ptgCommonPoppy = scatterInPockets(
    [...FARM_ORCHARD_POCKETS, ...VILLAGE_FRINGE_POCKETS, ...allMeadowForeground],
    detailCount(5),
    381,
    segments,
    {
      clearanceRadius: 0.55,
      footRadius: 0.2,
      sink: 0.02,
      minScale: 0.85,
      maxScale: 1.22,
      maxDrop: 0.3,
      tintStyle: 'orchard',
    }
  );

  const ptgWildDaffodil = [
    ...scatterInPockets(
      [...FARM_ORCHARD_POCKETS, ...VILLAGE_FRINGE_POCKETS, ...foregroundBounds],
      detailCount(7),
      391,
      segments,
      {
        clearanceRadius: 0.45,
        footRadius: 0.16,
        sink: 0.02,
        minScale: 0.95,
        maxScale: 1.35,
        maxDrop: 0.3,
        tintStyle: 'orchard',
      }
    ),
    ...scatterNearAnchors(ptgAppleTree, detailCount(3), 396, segments, {
      minDist: 1.3,
      maxDist: 3.3,
      clearanceRadius: 0.45,
      footRadius: 0.16,
      sink: 0.02,
      minScale: 0.95,
      maxScale: 1.32,
      maxDrop: 0.3,
      tintStyle: 'orchard',
    }),
  ];

  const ptgCornflower = scatterInPockets(
    [...FARM_ORCHARD_POCKETS, ...VILLAGE_FRINGE_POCKETS, ...MEADOW_POCKETS.slice(0, 3)],
    detailCount(6),
    401,
    segments,
    {
      clearanceRadius: 0.5,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.88,
      maxScale: 1.22,
      maxDrop: 0.3,
      tintStyle: 'meadow',
    }
  );

  const ptgCommonYarrow = scatterInPockets(
    [...MEADOW_POCKETS, ...VILLAGE_FRINGE_POCKETS],
    detailCount(5),
    411,
    segments,
    {
      clearanceRadius: 0.5,
      footRadius: 0.18,
      sink: 0.02,
      minScale: 0.85,
      maxScale: 1.2,
      maxDrop: 0.3,
      tintStyle: 'meadow',
    }
  );

  // -------------------------------------------------------------------------
  // 4. Boulders & riverbank basalt stones (retained at all quality tiers)
  // -------------------------------------------------------------------------
  const ptgGraniteBoulder = scatterInPockets(
    [...allMeadowForeground, ...VILLAGE_FRINGE_POCKETS],
    2,
    421,
    segments,
    {
      clearanceRadius: 1.35,
      footRadius: 0.85,
      sink: 0.14,
      minScale: 0.55,
      maxScale: 1.05,
      maxDrop: 0.45,
      tintStyle: 'mineral',
    }
  );

  const ptgRiverBasalt = [
    ...scatterAlongRiverbank(20, 431, segments, 27.5, 35.5, {
      clearanceRadius: 0.95,
      footRadius: 0.55,
      sink: 0.1,
      minScale: 0.65,
      maxScale: 1.2,
      maxDrop: 0.5,
      tintStyle: 'mineral',
    }),
    ...scatterAroundLake(16, 441, segments, 'inner', {
      clearanceRadius: 0.75,
      footRadius: 0.45,
      sink: 0.09,
      minScale: 0.6,
      maxScale: 1.05,
      maxDrop: 0.35,
      tintStyle: 'mineral',
    }),
  ];

  return {
    ptgEnglishOak,
    ptgEnglishOakOld,
    ptgSilverBirch,
    ptgSilverBirchTall,
    ptgWeepingWillow,
    ptgAppleTree,
    ptgEuropeanBeech,
    ptgEuropeanRowan,
    ptgCommonHazel,
    ptgDogRose,
    ptgBlackthorn,
    ptgLadyFern,
    ptgAutumnFern,
    ptgFallenOakLog,
    ptgMossyFallenTimber,
    ptgFlyAgaric,
    ptgYellowFlagIris,
    ptgMarshMarigold,
    ptgOxeyeDaisy,
    ptgEnglishBluebell,
    ptgCommonPoppy,
    ptgWildDaffodil,
    ptgCornflower,
    ptgCommonYarrow,
    ptgGraniteBoulder,
    ptgRiverBasalt,
  };
}

// The baker grounds every part in the same local frame. Use the whole plant's
// height: treating the bottom leaf card as a root paints a stripe in the crown.
// Only the RGB stream is private; the loader owns the atlas, index and shape.
export function shadeFloraPart(source: THREE.BufferGeometry, height: number, foliage: boolean) {
  const position = source.getAttribute('position');
  const baked = source.getAttribute('color');
  if (!position || !baked || baked.itemSize !== 3 || !(height > 0)) return source;
  const result = new THREE.BufferGeometry();
  result.setIndex(source.index);
  for (const [name, attr] of Object.entries(source.attributes)) result.setAttribute(name, attr);
  const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / height;
    const foot = 1 - THREE.MathUtils.smoothstep(y, 0, 0.32);
    const top = THREE.MathUtils.smoothstep(y, 0.26, 0.96);
    // Cool, occluded inner leaf clusters and yellow-green new growth. Bark
    // and stone pick up only the contact shade and a quiet lift at the top.
    const light = foliage ? 0.78 + 0.4 * top : 0.98 + 0.06 * top;
    const warmth = foliage ? 0.1 * top : 0;
    colors.setXYZ(
      i,
      baked.getX(i) * (light - 0.36 * foot + warmth),
      baked.getY(i) * (light - 0.31 * foot),
      baked.getZ(i) * (light - 0.23 * foot - warmth)
    );
  }
  return result.setAttribute('color', colors);
}

// Several Draco branch rings end in coincident vertices. They shade no
// pixels, yet every tree submits the triangles to both colour and depth.
// Keep even hairline faces, ordering, seams, source bounds and loader ownership.
export function compactBranchIndex(source: THREE.BufferGeometry) {
  const ix = source.index,
    p = source.attributes.position;
  if (
    !ix ||
    !p ||
    ix.count % 3 ||
    source.groups.length ||
    source.drawRange.start !== 0 ||
    source.drawRange.count !== Infinity
  )
    return ix;
  const same = (a: number, b: number) =>
    p.getX(a) === p.getX(b) && p.getY(a) === p.getY(b) && p.getZ(a) === p.getZ(b);
  let keep: number[] | undefined;
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i),
      b = ix.getX(i + 1),
      c = ix.getX(i + 2);
    if (same(a, b) || same(a, c) || same(b, c)) keep ??= Array.from(ix.array.subarray(0, i));
    else keep?.push(a, b, c);
  }
  if (!keep?.length) return ix;
  return ix.array instanceof Uint32Array
    ? new THREE.Uint32BufferAttribute(keep, 1)
    : new THREE.Uint16BufferAttribute(keep, 1);
}
const branches = visualTerm('journeyBranches');
const subscribeBranches = (fn: () => void) => onVisualTerm('journeyBranches', fn);
const readBranches = () => branches.value > 0;

function collectGlbPrimitives(scene: THREE.Object3D): MeshPrimitiveEntry[] {
  const entries: MeshPrimitiveEntry[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const material = materials[0];
    if (!material || !node.geometry) return;
    const isFoliage =
      material instanceof THREE.MeshStandardMaterial
        ? material.alphaTest > 0 ||
          material.side === THREE.DoubleSide ||
          /_leaf_/i.test(material.name)
        : false;
    entries.push({
      key: `${node.name || 'part'}-${entries.length}`,
      geometry: node.geometry,
      material,
      isFoliage,
    });
  });
  return entries;
}

/** Culling a valley-wide sphere submits the far bank, orchards and village
 * on every pass. Split only heavy primitives, at setup, leaving the source
 * order and per-tree colour intact. The shadow and reflection cameras use
 * their own frusta against the same conservative transformed bounds. */
export function floraPockets(placements: readonly ProcFloraPlacement[], triangles: number) {
  const cells: (readonly ProcFloraPlacement[])[] = [];
  const split = (items: readonly ProcFloraPlacement[], depth: number) => {
    if (depth >= 3 || items.length < 2 || triangles * items.length < 24000) {
      cells.push(items);
      return;
    }
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (const {
      position: [x, , z],
    } of items) {
      x0 = Math.min(x, x0);
      x1 = Math.max(x, x1);
      z0 = Math.min(z, z0);
      z1 = Math.max(z, z1);
    }
    if (Math.max(x1 - x0, z1 - z0) <= 76) {
      cells.push(items);
      return;
    }
    const axis = x1 - x0 > z1 - z0 ? 0 : 2;
    const mid = axis === 0 ? (x0 + x1) * 0.5 : (z0 + z1) * 0.5;
    split(
      items.filter((p) => p.position[axis] < mid),
      depth + 1
    );
    split(
      items.filter((p) => p.position[axis] >= mid),
      depth + 1
    );
  };
  if (placements.length) split(placements, 0);
  return cells;
}

interface FloraDraw {
  readonly entry: MeshPrimitiveEntry;
  readonly placements: readonly ProcFloraPlacement[];
  readonly name: string;
  readonly castShadow: boolean;
}

const InstancedGlbPart: React.FC<FloraDraw & { readonly height: number }> = React.memo(
  ({ entry, height, placements, name, castShadow }) => {
    const reference = useGraphicsStore((state) => state.graphics.perfDebug.disableValleyLight);
    const compact = React.useSyncExternalStore(subscribeBranches, readBranches, readBranches);
    const shaded = useMemo(() => {
      const g = shadeFloraPart(entry.geometry, height, entry.isFoliage);
      if (compact && !entry.isFoliage && g !== entry.geometry)
        g.setIndex(compactBranchIndex(entry.geometry));
      return g;
    }, [entry, height, compact]);
    React.useEffect(
      () => () => {
        if (shaded !== entry.geometry) shaded.dispose();
      },
      [shaded, entry]
    );
    const geometry = reference ? entry.geometry : shaded;
    // Partition on the original count so culling bounds stay identical.

    const cells = useMemo(
      () =>
        floraPockets(
          placements,
          (entry.geometry.index?.count ?? entry.geometry.getAttribute('position').count) / 3
        ),
      [placements, entry]
    );
    return (
      <>
        {cells.map((group, i) => (
          <FloraPocket
            key={i}
            geometry={geometry}
            entry={entry}
            placements={group}
            name={i === 0 ? name : `${name}-p${i}`}
            castShadow={castShadow}
          />
        ))}
      </>
    );
  }
);
InstancedGlbPart.displayName = 'InstancedGlbPart';

const FloraPocket: React.FC<FloraDraw & { readonly geometry: THREE.BufferGeometry }> = React.memo(
  ({ entry, geometry, placements, name, castShadow }) => {
    const ref = useRef<THREE.InstancedMesh>(null);
    useLayoutEffect(() => {
      const mesh = ref.current;
      if (!mesh || placements.length === 0) return;
      const matrix = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      const tmpColor = new THREE.Color();
      const tintWeight = entry.isFoliage ? 1 : 0.6;
      for (let i = 0; i < placements.length; i++) {
        const item = placements[i];
        pos.set(item.position[0], item.position[1], item.position[2]);
        quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, item.yaw);
        scl.set(item.scale[0], item.scale[1], item.scale[2]);
        matrix.compose(pos, quat, scl);
        mesh.setMatrixAt(i, matrix);
        tmpColor.setRGB(
          1 + (item.tint[0] - 1) * tintWeight,
          1 + (item.tint[1] - 1) * tintWeight,
          1 + (item.tint[2] - 1) * tintWeight
        );
        mesh.setColorAt(i, tmpColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
    }, [entry.isFoliage, placements, geometry]);

    if (placements.length === 0) return null;

    return (
      <instancedMesh
        name={name}
        ref={ref}
        args={[geometry, entry.material, placements.length]}
        castShadow={castShadow}
        receiveShadow
      />
    );
  }
);
FloraPocket.displayName = 'FloraPocket';

const ProcFloraAssetGroup: React.FC<{
  readonly asset: MillOSProcFloraAssetId;
  readonly placements: readonly ProcFloraPlacement[];
  readonly castShadow: boolean;
}> = React.memo(({ asset, placements, castShadow }) => {
  const { scene } = useDracoGLTF(GENERATED_ASSET_PATHS[asset]);
  const parts = useMemo(
    () =>
      collectGlbPrimitives(scene).map((part) => ({
        ...part,
        material: dressFlora(part.material, asset),
      })),
    [scene, asset]
  );
  const height = useMemo(() => new THREE.Box3().setFromObject(scene).max.y, [scene]);

  if (placements.length === 0 || parts.length === 0) return null;

  return (
    <>
      {parts.map((entry) => (
        <InstancedGlbPart
          key={`${asset}-${entry.key}-${placements.length}`}
          entry={entry}
          height={height}
          placements={placements}
          name={`proc-flora-${asset}-${entry.key}`}
          castShadow={castShadow}
        />
      ))}
    </>
  );
});
ProcFloraAssetGroup.displayName = 'ProcFloraAssetGroup';

const FLORA_ASSETS: readonly {
  readonly id: MillOSProcFloraAssetId;
  readonly castShadow: boolean;
}[] = [
  { id: 'ptgEnglishOak', castShadow: true },
  { id: 'ptgEnglishOakOld', castShadow: true },
  { id: 'ptgSilverBirch', castShadow: true },
  { id: 'ptgSilverBirchTall', castShadow: true },
  { id: 'ptgWeepingWillow', castShadow: true },
  { id: 'ptgAppleTree', castShadow: true },
  { id: 'ptgEuropeanBeech', castShadow: true },
  { id: 'ptgEuropeanRowan', castShadow: true },
  { id: 'ptgCommonHazel', castShadow: true },
  { id: 'ptgDogRose', castShadow: true },
  { id: 'ptgBlackthorn', castShadow: true },
  { id: 'ptgLadyFern', castShadow: false },
  { id: 'ptgAutumnFern', castShadow: false },
  { id: 'ptgFallenOakLog', castShadow: true },
  { id: 'ptgMossyFallenTimber', castShadow: true },
  { id: 'ptgFlyAgaric', castShadow: false },
  { id: 'ptgYellowFlagIris', castShadow: false },
  { id: 'ptgMarshMarigold', castShadow: false },
  { id: 'ptgOxeyeDaisy', castShadow: false },
  { id: 'ptgEnglishBluebell', castShadow: false },
  { id: 'ptgCommonPoppy', castShadow: false },
  { id: 'ptgWildDaffodil', castShadow: false },
  { id: 'ptgCornflower', castShadow: false },
  { id: 'ptgCommonYarrow', castShadow: false },
  { id: 'ptgGraniteBoulder', castShadow: true },
  { id: 'ptgRiverBasalt', castShadow: true },
];

/** Cards that E15 grows as real plants or lays as stones. ART E15: their rows go when E15 is on for good. */
const GROWN_WILD: readonly MillOSProcFloraAssetId[] = [
  'ptgLadyFern',
  'ptgAutumnFern',
  'ptgYellowFlagIris',
  'ptgMarshMarigold',
  'ptgEnglishBluebell',
  'ptgWildDaffodil',
  'ptgRiverBasalt',
];
/** The same places as the cards had. What flowers in spring gives its place to what flowers in August. */
export function wildLayoutOf(
  layout: MillOSProcFloraLayout,
  withStrips: MillOSProcFloraLayout,
  segments: number
): WildLayout {
  const clear: Clear = (x, z, radius) =>
    procFloraUplandClear(x, z, radius) || procFloraRiparianClear(x, z, radius, segments);
  const every = (id: MillOSProcFloraAssetId, n: number, from = 0) =>
    layout[id].filter((_, i) => i % n === from);
  return {
    fern: [
      ...growDrifts('fern', [...layout.ptgLadyFern, ...layout.ptgAutumnFern], segments, clear),
      // The yard's beds are planted fern by fern.
      ...setOut(withStrips.ptgLadyFern.slice(layout.ptgLadyFern.length)),
    ],
    iris: growDrifts('iris', layout.ptgYellowFlagIris, segments, clear),
    loosestrife: growDrifts('loosestrife', every('ptgMarshMarigold', 2), segments, clear),
    fleabane: growDrifts('fleabane', every('ptgMarshMarigold', 2, 1), segments, clear),
    harebell: growDrifts(
      'harebell',
      [...layout.ptgEnglishBluebell, ...every('ptgWildDaffodil', 2)],
      segments,
      clear
    ),
    stone: layStones(layout.ptgRiverBasalt, segments, clear),
  };
}

const BAKED_KINDS = Object.entries(TREE_KINDS).flatMap(([kind, { baked }]) =>
  baked ? [[kind as TreeKind, baked] as const] : []
);

export const ProcFloraDressing: React.FC = React.memo(() => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const density = useVegetationDensity();
  const placed = useMemo(
    () => buildMillOSProcFloraPlacements(getTerrainGridSegments(quality), density),
    [quality, density]
  );
  const layout = useMemo(() => withYardStrips(placed, density), [placed, density]);
  const growing = useArtSwitch('E15');
  const wild = useMemo(
    () => (growing ? wildLayoutOf(placed, layout, getTerrainGridSegments(quality)) : null),
    [growing, placed, layout, quality]
  );
  const branching = useArtSwitch('E2');
  // The same trees in the same places, drawn with every other tree of the valley.
  const stand = useMemo(
    () =>
      BAKED_KINDS.flatMap(([kind, id]) =>
        layout[id].map(({ position, scale, yaw }) => ({ kind, position, scale, yaw }))
      ),
    [layout]
  );

  return (
    <group name="proc-flora-dressing">
      {branching && <TreeStand trees={stand} />}
      {wild && <WildFlora layout={wild} />}
      {FLORA_ASSETS.map(({ id, castShadow }) => {
        const placements = layout[id];
        // ART E2: the tree rows of FLORA_ASSETS go when E2 is on for good.
        if (placements.length === 0 || (branching && PROC_FLORA_TREE_IDS.includes(id))) return null;
        if (wild && GROWN_WILD.includes(id)) return null;
        return (
          <GeneratedBoundary key={id} fallback={null}>
            <Suspense fallback={null}>
              <ProcFloraAssetGroup asset={id} placements={placements} castShadow={castShadow} />
            </Suspense>
          </GeneratedBoundary>
        );
      })}
    </group>
  );
});
ProcFloraDressing.displayName = 'ProcFloraDressing';
