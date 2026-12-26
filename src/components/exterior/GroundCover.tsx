import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MEADOW_CELL_PAD, MEADOW_CELLS } from '../../textures/foliage';
import { lightBothSides } from '../scenery/bothSides';
import { applyWindShader } from '../scenery/WindDriver';
import { applyFoliageShading, FOLIAGE_SHADING_VERSION } from '../scenery/foliageShading';
import {
  GROUND_COVER_FADE,
  GROUND_COVER_REACH,
  groundCoverMaterial,
  withReachFade,
} from '../scenery/groundCoverMaterial';
import { encodeFoliageDepth } from '../scenery/leafCloud';
import { useVegetationDensity } from '../scenery/InstancedFoliage';
import { composeWorldSurface } from '../../utils/worldSurface';
import { onVisualTerm } from '../../runtime/visualTerms';
import {
  GAS_STATION_SITE,
  getLandmarkBounds,
  SITE_LAYOUT,
  STATION_LAYBY,
} from '../../constants/siteLayout';
import { inMeadowRow } from '../../constants/meadowWay';
import {
  FRONT_POND_APPROACH,
  onAnyPath,
  onRealmWalk,
  type RealmPath,
} from '../../constants/publicRealmLayout';
import { canalBankFooting, canalBankHeight } from '../../constants/canalBanks';
import { DOORS_OPEN } from '../../simulation/doorways';
import {
  clearOfRegions,
  getDistanceToRiver,
  MILLOS_RIVER_CONFIG,
  sampleTerrainGroundHeight,
} from '../terrain/splatMapGenerator';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  FRONT_PARKLAND_TREES,
  MAIN_EXTERIOR_TREES,
  PARKLAND_TREES,
  treeSiteClear,
} from './ExteriorVegetation';
import { clearOfFarm } from './floraPlanting';
import { canalBankTufts } from './canalBankTufts';
import { kerbTufts } from './kerbTufts';
import { canalEastBankSections, canalFootingRects } from './canalOutletGeometry';
import { LAKE_SUNK, lakeShorelineFactor } from './organicLakeGeometry';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { GRASS_PALETTE, groundCharacterAt } from '../terrain/groundCharacter';
import { meadowAlbedoAt, meadowClumpTint } from '../terrain/meadowColour';
import { artOn } from '../../runtime/artSwitches';
import { inFarmPlot, inWideWheat } from '../wheat/wideFields';
import { onCornGround } from '../../constants/farmFields';
import { PERIMETER_KERB_CROSSINGS } from './perimeterKerbLayout';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { walkDrifts } from '../scenery/valleyWalk/walkDrifts';
import { RAIL_RIDGE_ON, railRidgeAt } from '../../constants/railRidge';
import { leanOnRidge, ridgeGrass, ridgeTufts } from './railRidge';
import { roadRidgeAt } from '../../constants/roadRidge';
import { roadRidgeTufts } from './roadRidge';
import { byLakeTable, hemTufts, lawnTufts, onHem } from './lawnTufts';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';

/** The meadow grass's linear albedo, which the atlas's grass is authored to. */
const MEADOW_LINEAR = new THREE.Color(GRASS_PALETTE.meadow);
/** Floats per placed clump: x, y, z, width, height, yaw, tint r, g, b. */
const STRIDE = 9;

/**
 * Ground cover for the open valley: drifts of long grass, wildflower swards
 * inside them, ferns in the shade round the trees and reeds round the ponds.
 * The rest stays mown, so the drifts read as a meadow left long against a
 * kept lawn rather than a uniform fuzz.
 *
 * Four instanced draws (one per plant), no shadow casting. The site holds
 * tens of thousands of clumps but only those near the camera are drawn: the
 * field is re-selected round a point ahead of the camera whenever it moves a
 * few metres (`GROUND_COVER_REACH`), and each clump shrinks to nothing between
 * `GROUND_COVER_FADE` metres and the reach, so the edge of the drawn disc
 * never shows.
 */

export const GROUND_COVER_KINDS = ['longGrass', 'wildflowers', 'reeds', 'fern'] as const;
export type GroundCoverKind = (typeof GROUND_COVER_KINDS)[number];

/** Card width and height ranges per plant, metres. */
const SIZE: Record<GroundCoverKind, readonly [number, number, number, number]> = {
  // Wide and low, overlapping, so a drift closes into one sward instead of
  // reading as plugs set out on a lawn (the first pass, at 0.7 clumps a m2).
  longGrass: [1.1, 1.7, 0.38, 0.72],
  wildflowers: [1.0, 1.5, 0.4, 0.66],
  // Blade clumps (createReedClump): width spreads the roots, height is the tallest
  // blade, so stands run from knee to shoulder height instead of one 1.3 m wall.
  reeds: [0.7, 1.15, 0.62, 1.3],
  fern: [0.9, 1.35, 0.55, 0.85],
};

export { GROUND_COVER_FADE, GROUND_COVER_REACH };
/** How far ahead of the camera, along its view, the drawn disc is centred. */
export const LOOK_AHEAD = 32;

/**
 * Three crossed cards, rooted at y 0, on one cell of the meadow atlas: the
 * cell less its padding, which is exactly where the plant is painted.
 */
export function createGroundCoverClump(cell: number): THREE.BufferGeometry {
  const inset = MEADOW_CELL_PAD / 512;
  const u0 = (cell % 2) * 0.5 + inset;
  const v0 = (cell >> 1) * 0.5 + inset;
  const u1 = u0 + 0.5 - 2 * inset;
  const v1 = v0 + 0.5 - 2 * inset;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < 3; i++) {
    const yaw = (i / 3) * Math.PI + 0.3;
    const cx = Math.cos(yaw) * 0.5;
    const cz = Math.sin(yaw) * 0.5;
    const base = position.length / 3;
    position.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 1, -cz);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  // Lit like the turf it grows from: normals straight up.
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      position.flatMap((_, k) => (k % 3 === 1 ? [1] : [0])),
      3
    )
  );
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  // Shade at the root, open at the tips (foliageShading.ts reads it).
  encodeFoliageDepth(geometry, (_x, y) => 0.45 * Math.max(0, 1 - y * 1.3));
  geometry.computeBoundingSphere();
  return geometry;
}

const REED_GREENS = ['#55663a', '#6b7a42', '#41593a', '#5f6e3c'].map((hex) => new THREE.Color(hex));
const REED_DRY_TIP = new THREE.Color('#9a8f5c');
const REED_HEAD = new THREE.Color('#5a4631');
/** ART finWater: reeds grow out of a tuft of mud and old roots at the water's face. */
const ROOTED = artOn('finWater');
const REED_MUD = new THREE.Color('#1f1b12');
/** The ponds' water stands at this height (`Pond`). */
const POND_LEVEL = 0.15;

/**
 * A reed and rush clump as real blades: fourteen tapering, arching strips of
 * three segments rooted in a 0.16 radius (unit space, scaled per instance),
 * from 0.45 to 1.0 tall, plus two cattail stems with a seed head. Vertex
 * colours run dark at the root to a paler tip, a third of the blades dry at
 * the tip. Unlike the atlas cards it replaces (three crossed 1 m quads, which
 * read as solid slabs from the site cameras), the silhouette is open, varied
 * in height and lean, and has no cut-out edge to alias.
 */
export function createReedClump(): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const blade = (
    rootX: number,
    rootZ: number,
    yaw: number,
    height: number,
    bend: number,
    width: number,
    base: THREE.Color,
    dry: number
  ) => {
    const first = position.length / 3;
    // Three rows (8 triangles a blade, 148 a clump): four cost 212 a clump,
    // and the lake's beds doubled in round 3.
    const rows = 3;
    for (let row = 0; row < rows; row++) {
      const t = row / (rows - 1);
      const half = row === rows - 1 ? 0.0015 : width * (ROOTED && row === 0 ? 0.42 : 1 - t * 0.8);
      // Close together at the root, and apart from there up.
      const gather = ROOTED ? 0.45 + 0.55 * t : 1;
      const x = rootX * gather + Math.sin(yaw) * bend * t * t;
      const z = rootZ * gather + Math.cos(yaw) * bend * t * t;
      const y = height * (t - 0.12 * t * t);
      c.copy(base).multiplyScalar(0.72 + 0.4 * t);
      c.lerp(REED_DRY_TIP, dry * t * t);
      if (ROOTED && row === 0) c.lerp(REED_MUD, 0.8);
      for (const side of [-1, 0, 1]) {
        position.push(
          x + Math.cos(yaw) * half * side,
          y + (side === 0 ? half * 0.5 : 0),
          z - Math.sin(yaw) * half * side
        );
        color.push(c.r, c.g, c.b);
      }
      if (row < rows - 1) {
        const a = first + row * 3;
        index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
      }
    }
  };
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.39996 + 0.4;
    const reach = 0.16 * Math.sqrt(hash2(i * 1.7, 3.1));
    const rootX = Math.cos(angle) * reach;
    const rootZ = Math.sin(angle) * reach;
    // Arch away from the clump's centre, some outer blades well over.
    const yaw = Math.atan2(rootX, rootZ) + (hash2(i, 9.3) - 0.5) * 0.9;
    const height = 0.45 + 0.55 * hash2(i * 3.3, 1.9);
    const bend = 0.04 + 0.22 * hash2(i, 4.4) * (0.4 + reach / 0.16);
    blade(
      rootX,
      rootZ,
      yaw,
      height,
      bend,
      0.018 + 0.012 * hash2(i, 7.7),
      REED_GREENS[i % REED_GREENS.length],
      i % 3 === 0 ? 0.6 : 0.15
    );
  }
  // Two cattail stems: a thin upright blade with a brown head near the top.
  for (const [rx, rz, h] of [
    [0.03, -0.05, 0.92],
    [-0.06, 0.04, 0.8],
  ] as const) {
    blade(rx, rz, 0.6, h, 0.03, 0.005, REED_GREENS[0], 0);
    const head = new THREE.CylinderGeometry(0.018, 0.018, 0.13, 5, 1, true).translate(
      rx + Math.sin(0.6) * 0.03 * 0.8,
      h * 0.8,
      rz + Math.cos(0.6) * 0.03 * 0.8
    );
    const first = position.length / 3;
    const hp = head.getAttribute('position');
    for (let v = 0; v < hp.count; v++) {
      position.push(hp.getX(v), hp.getY(v), hp.getZ(v));
      color.push(REED_HEAD.r, REED_HEAD.g, REED_HEAD.b);
    }
    const hi = head.getIndex();
    if (hi) for (let k = 0; k < hi.count; k++) index.push(first + hi.getX(k));
    head.dispose();
  }
  if (ROOTED) {
    // The tuft itself: a low lump of mud that stands a hand clear of the water.
    const first = position.length / 3;
    const sides = 6;
    for (const [r, y] of [
      [0.27, -0.25],
      [0.13, 0.11],
    ])
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const out = r * (0.75 + 0.5 * hash2(k * 2.1, r * 9));
        position.push(Math.cos(a) * out, y + 0.03 * hash2(k, 6.6), Math.sin(a) * out);
        color.push(REED_MUD.r, REED_MUD.g, REED_MUD.b);
      }
    position.push(0, 0.17, 0);
    color.push(REED_MUD.r * 1.5, REED_MUD.g * 1.5, REED_MUD.b * 1.3);
    for (let k = 0; k < sides; k++) {
      const [a, b] = [first + k, first + ((k + 1) % sides)];
      index.push(a, a + sides, b, b, a + sides, b + sides, a + sides, first + 2 * sides, b + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Thin blades are lit half by the sky above them: lean each normal toward up.
  const normal = geometry.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let v = 0; v < normal.count; v++) {
    n.fromBufferAttribute(normal, v).multiplyScalar(0.65);
    n.y += 0.35;
    if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
    n.normalize();
    normal.setXYZ(v, n.x, n.y, n.z);
  }
  encodeFoliageDepth(geometry, (_x, y) => 0.5 * Math.max(0, 1 - y * 1.6));
  geometry.computeBoundingSphere();
  return geometry;
}

// --- placement -----------------------------------------------------------

const hash2 = (x: number, z: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const valueNoise = (x: number, z: number): number => {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
};
/** The drift field: broad 30 m swathes with a 9 m ragged edge. */
export const driftAt = (x: number, z: number): number =>
  valueNoise(x / 30 + 17.3, z / 30 - 4.1) * 0.7 + valueNoise(x / 9 - 2.2, z / 9 + 8.6) * 0.3;
const flowerAt = (x: number, z: number): number => valueNoise(x / 14 + 41.7, z / 14 + 3.3);

const PERIMETER = SITE_LAYOUT.perimeter;
const VILLAGE = getLandmarkBounds(SITE_LAYOUT.landmarks.village);
const TREES = [...MAIN_EXTERIOR_TREES, ...PARKLAND_TREES, ...FRONT_PARKLAND_TREES];

/**
 * The lake loop and the lake approach turn, as `FOOT_RINGS` in
 * terrain/groundCharacter.ts (land's file, not exported) carries them from
 * `LAKE_LOOP_PATH` in FactoryExterior.tsx: keep the three in step. Neither is a
 * realm walk, so `onRealmWalk` never kept cover off their verges.
 */
const LAKE_FOOT_RINGS = [
  { x: 120, z: 120, rx: 24.5, rz: 19.5, width: 2, from: 0, to: Math.PI * 2 },
  { x: 120, z: 100, rx: 8, rz: 8, width: 2.5, from: -Math.PI / 2, to: 0.11 },
] as const;
/** Metres of mown verge either side of those paths. */
// 2.5 left two lone tufts in the strip between the two paths (r3 close pose).
const LAKE_PATH_VERGE = 3.5;

/**
 * The lake's jetties and their moored boats, as built in FactoryExterior.tsx
 * (`createParklandLakePierCraftGeometry` and the SE angler's deck with its
 * skiff, 8a-8b): each is a local frame at `x, z` whose +z points at the lake's
 * centre, and a rectangle in it (metres, with a reed's half-width to spare).
 * Keep in step with those builders. Reeds stood through the SE deck (judge #8).
 */
const LAKE_MOORINGS = [
  { x: 133.9, z: 131.8, minX: -3.4, maxX: 2.1, minZ: -1.2, maxZ: 6.3 },
  { x: 104.2, z: 108.4, minX: -2.0, maxX: 4.2, minZ: -1.2, maxZ: 8.4 },
] as const;

function inLakeMooring(x: number, z: number): boolean {
  return LAKE_MOORINGS.some((m) => {
    const yaw = Math.atan2(120 - m.x, 120 - m.z);
    const dx = x - m.x;
    const dz = z - m.z;
    const localX = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const localZ = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return localX > m.minX && localX < m.maxX && localZ > m.minZ && localZ < m.maxZ;
  });
}

/** Whether (x, z) is within `margin` of either lake path's edge (first-order ellipse distance). */
function onLakeFootRing(x: number, z: number, margin: number): boolean {
  return LAKE_FOOT_RINGS.some((r) => {
    const dx = (x - r.x) / r.rx;
    const dz = (z - r.z) / r.rz;
    let a = Math.atan2(dz, dx);
    if (r.to - r.from < Math.PI * 2 - 1e-6) {
      while (a < r.from) a += Math.PI * 2;
      while (a > r.from + Math.PI * 2) a -= Math.PI * 2;
      if (a > r.to) return false;
    }
    const radial = Math.max(Math.hypot(dx, dz), 1e-6);
    const grad = Math.hypot(dx / r.rx, dz / r.rz) / radial;
    return Math.abs(radial - 1) / Math.max(grad, 1e-6) <= r.width / 2 + margin;
  });
}

const TUNNELS = Object.values(SITE_LAYOUT.roadTunnels);
/** Whether a 4 m cell centred here may carry ground cover at all. */
function cellOpen(x: number, z: number): boolean {
  if (Math.hypot(x, z) > SITE_LAYOUT.world.radius - 6) return false;
  // The mill site inside its fence is kept; so are the village and the farm.
  if (
    x > PERIMETER.minX - 4 &&
    x < PERIMETER.maxX + 4 &&
    z > PERIMETER.minZ - 4 &&
    z < PERIMETER.maxZ + 4
  )
    return false;
  if (x > VILLAGE.minX - 3 && x < VILLAGE.maxX + 3 && z > VILLAGE.minZ - 3 && z < VILLAGE.maxZ + 3)
    return false;
  if (!clearOfFarm(x, z, 3)) return false;
  // Nothing grows in a road tunnel: the regions round it end at z 230, the bore does not.
  if (
    artOn('A9') &&
    TUNNELS.some(
      ({ position: [tx, , tz] }) => Math.abs(x - tx) < 9.5 && (z - tz) * Math.sign(tz) > -12
    )
  )
    return false;
  // Read once, as the page loads: no long grass or flowers in the wheat.
  if (artOn('E7') && (inWideWheat(x, z, 2) || inFarmPlot(x, z))) return false;
  // Nor in the stubble round it (finFields).
  if (onCornGround(x, z)) return false;
  if (getDistanceToRiver(x, z, MILLOS_RIVER_CONFIG) < MILLOS_RIVER_CONFIG.width / 2 + 4)
    return false;
  return clearOfRegions(x, z, 3.5);
}

/**
 * On the parked cars' strip by the petrol station or the throat that joins it to the
 * access road (`createStationAccessSurface`), or near enough for a clump to reach over them.
 */
export const onStationLayby = (x: number, z: number): boolean =>
  (Math.abs(x - STATION_LAYBY.x) < STATION_LAYBY.width / 2 + 0.6 &&
    Math.abs(z - STATION_LAYBY.z) < STATION_LAYBY.depth / 2 + 0.6) ||
  (Math.abs(x + 63) < 2.5 + 0.6 && z > STATION_LAYBY.z && z < GAS_STATION_SITE.access.centreZ);

/** finFields: every clump is weighed where it stands, not by the middle of its 4 m square. */
const WEIGHED = artOn('finFields');
/** Every footway the planting keeps off: the realm's walks, and those `onRealmWalk` never heard of. */
const OTHER_WALKS: readonly RealmPath[] = [
  ...PERIMETER_KERB_CROSSINGS,
  ...FRONT_POND_APPROACH.map(
    ({ start, end, width }): RealmPath => ({
      start: [start[0], start[2]],
      end: [end[0], end[2]],
      width,
    })
  ),
];
export const onAnyWalk = (x: number, z: number, margin: number): boolean =>
  onRealmWalk(x, z, margin) || onAnyPath(x, z, OTHER_WALKS, margin);
/** How much of the long grass's own thickness stands here, 0 to 1: `driftAt`'s 0.5 to 0.66. */
const thickness = (x: number, z: number) =>
  THREE.MathUtils.clamp((driftAt(x, z) - 0.5) / 0.16, 0, 1);
/** Corners of a cell, from its middle, in half cells. */
const CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

/** Per clump, `STRIDE` floats: x, y, z, width, height, yaw, tint r, g, b. */
export type GroundCoverPlacements = Record<GroundCoverKind, Float32Array>;

/**
 * Where each clump stands, what it is, its size and tint: everything but its
 * height, which is the only part that depends on the terrain grid (`segments`,
 * set by quality). Built once per page, on first use, never at import.
 * `x` and `z` are kept at full precision so the heights sampled from them
 * are the ones a single pass would have sampled. `water` marks a margin
 * reed, whose foot is held at the water line.
 */
interface CoverBase {
  data: Float32Array;
  x: Float64Array;
  z: Float64Array;
  water: Uint8Array;
}
let coverBase: Record<GroundCoverKind, CoverBase> | null = null;
/** Whether `coverBase` was tinted to the A4 meadow: a switch places it again. */
let coverWarm = false;

const TRUNK_COLUMN = 8192;
/** Numeric key of an 8 m trunk bin (no string keys in the per-cell loop). */
const trunkBinKey = (bx: number, bz: number) => (bx + 4096) * TRUNK_COLUMN + (bz + 4096);

function groundCoverBase(): Record<GroundCoverKind, CoverBase> {
  const warm = artOn('A4');
  if (coverBase && coverWarm === warm) return coverBase;
  coverWarm = warm;
  const out: Record<GroundCoverKind, number[]> = {
    longGrass: [],
    wildflowers: [],
    reeds: [],
    fern: [],
  };
  const outX: Record<GroundCoverKind, number[]> = {
    longGrass: [],
    wildflowers: [],
    reeds: [],
    fern: [],
  };
  const outZ: Record<GroundCoverKind, number[]> = {
    longGrass: [],
    wildflowers: [],
    reeds: [],
    fern: [],
  };
  const outWater: Record<GroundCoverKind, number[]> = {
    longGrass: [],
    wildflowers: [],
    reeds: [],
    fern: [],
  };
  // Trunks binned on an 8 m grid for the shade test, as flat x, z runs.
  const bins = new Map<number, number[]>();
  for (const { position } of TREES) {
    const key = trunkBinKey(Math.floor(position[0] / 8), Math.floor(position[2] / 8));
    const bin = bins.get(key) ?? [];
    bin.push(position[0], position[2]);
    bins.set(key, bin);
  }
  const nearestTrunk = (x: number, z: number): number => {
    let best = Infinity;
    const middle = trunkBinKey(Math.floor(x / 8), Math.floor(z / 8));
    for (let i = -TRUNK_COLUMN; i <= TRUNK_COLUMN; i += TRUNK_COLUMN)
      for (let j = -1; j <= 1; j++) {
        const bin = bins.get(middle + i + j);
        if (!bin) continue;
        for (let t = 0; t < bin.length; t += 2)
          best = Math.min(best, Math.hypot(bin[t] - x, bin[t + 1] - z));
      }
    return best;
  };
  const albedo = new THREE.Color();
  const cellTurf = new THREE.Color();
  // The canal's towpath and mowing strips, world x/z, with a 0.2 m margin:
  // the trunk clearance keeps clumps 2.5 m off the wall, the towpath runs 3 m,
  // and 24 tufts stood on its outer edge and on the head's strip.
  const canal = SITE_LAYOUT.exteriorFeatures.canal;
  const footing = canalFootingRects(
    canal.width,
    canal.length,
    canalEastBankSections(canal.length, canal.position[2])[0][0]
  ).map(([x0, x1, z0, z1]) => [
    canal.position[0] + x0 - 0.2,
    canal.position[0] + x1 + 0.2,
    canal.position[2] + z0 - 0.2,
    canal.position[2] + z1 + 0.2,
  ]);
  const onFooting = (x: number, z: number) =>
    footing.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  const push = (
    kind: GroundCoverKind,
    x: number,
    z: number,
    r: number,
    water = false,
    heightScale = 1,
    turf?: THREE.Color
  ) => {
    // finWater: the banks cover the towpath's gravel, and grass stands on them.
    if (!water && onFooting(x, z) && canalBankHeight(x, z) === null) return;
    const [w0, w1, h0, h1] = SIZE[kind];
    // Tinted by the turf it stands in: the card's mean
    // matches the meadow palette, so the tint is the ground's departure from it.
    if (turf) albedo.copy(turf);
    else meadowAlbedoAt(x, z, albedo);
    // endHills: a bank turned from the sun is darker than the card upright on it, and some
    // of it bears nothing; nor does the ground at a picnic table. 1 while the switch is off.
    const bank = water ? 1 : byLakeTable(x, z) ? 0 : ridgeGrass(x, z);
    if (bank <= 0) return;
    if (bank < 1) albedo.multiplyScalar(bank);
    outX[kind].push(x);
    outZ[kind].push(z);
    outWater[kind].push(water ? 1 : 0);
    out[kind].push(
      x,
      0,
      z,
      (w0 + (w1 - w0) * hash2(r, x)) *
        (WEIGHED && !water ? 0.5 + 0.5 * Math.min(1, heightScale) : 1),
      (h0 + (h1 - h0) * hash2(z, r)) * heightScale,
      hash2(x + r, z) * Math.PI * 2,
      ...(warm
        ? meadowClumpTint(albedo)
        : // ART A4: goes when A4 is on for good
          [
            THREE.MathUtils.clamp(albedo.r / MEADOW_LINEAR.r, 0.75, 1.35),
            THREE.MathUtils.clamp(albedo.g / MEADOW_LINEAR.g, 0.75, 1.35),
            THREE.MathUtils.clamp(albedo.b / MEADOW_LINEAR.b, 0.75, 1.35),
          ])
    );
    // The tint above stops at 0.7: the rest of the bank's shade goes on behind it.
    if (bank < 1) {
      const row = out[kind];
      for (let k = row.length - 3; k < row.length; k++) row[k] *= bank;
    }
  };

  const CELL = 4;
  const R = SITE_LAYOUT.world.radius;
  // Four cells share a corner, so each is asked about once.
  const once = <T,>(ask: (x: number, z: number) => T) => {
    const known = new Map<number, T>();
    return (x: number, z: number): T => {
      const key = x * 4096 + z;
      let answer = known.get(key);
      if (answer === undefined) known.set(key, (answer = ask(x, z)));
      return answer;
    };
  };
  const cornerOpen = once(cellOpen);
  const cornerThickness = once(thickness);
  const layby = artOn('A15');
  for (let cx = -R; cx < R; cx += CELL)
    for (let cz = -R; cz < R; cz += CELL) {
      const mx = cx + CELL / 2;
      const mz = cz + CELL / 2;
      // Cheapest tests first: most cells fail the drift, before the site test.
      const trunk = nearestTrunk(mx, mz);
      const shade = trunk < 7.5;
      let density = shade ? 0.55 : THREE.MathUtils.clamp((driftAt(mx, mz) - 0.5) / 0.16, 0, 1);
      // Where the drift, or the ground that may carry it, ends inside this square.
      let border = false;
      if (WEIGHED && !shade) {
        for (const [i, j] of CORNERS)
          density = Math.max(density, cornerThickness(mx + (i * CELL) / 2, mz + (j * CELL) / 2));
        if (density <= 0) continue;
        let open = cellOpen(mx, mz) ? 1 : 0;
        for (const [i, j] of CORNERS)
          if (cornerOpen(mx + (i * CELL) / 2, mz + (j * CELL) / 2)) open++;
        if (!open) continue;
        border = open < 5;
      } else if (density <= 0 || !cellOpen(mx, mz)) continue;
      // The ground character, read once at the cell's centre: a cell well
      // inside mown lawn or worn earth is skipped whole, a cell well inside
      // meadow takes the centre's reading and turf for every clump, and only
      // cells near a threshold read per clump (the cost of placement).
      const centre = groundCharacterAt(mx, mz);
      if (centre.wear > 0.65 || centre.kept > 0.85) continue;
      const settled = centre.wear < 0.35 && centre.kept < 0.15;
      if (settled) meadowAlbedoAt(mx, mz, cellTurf);
      const turf = settled ? cellTurf : undefined;
      // Cells by a walk, water or hut are tested per clump.
      const careful =
        (WEIGHED ? onAnyWalk(mx, mz, 4.5) : onRealmWalk(mx, mz, 4)) || !treeSiteClear(mx, mz, 3.5);
      const nearLakePaths = onLakeFootRing(mx, mz, LAKE_PATH_VERGE + 3);
      const count = Math.round(density * 30);
      for (let k = 0; k < count; k++) {
        const x = cx + hash2(mx + k * 1.7, mz) * CELL;
        const z = cz + hash2(mz - k * 2.3, mx) * CELL;
        // It thins and sinks into the turf over its last strides, whatever ends it.
        const bole = shade ? nearestTrunk(x, z) : Infinity;
        let own = 1;
        if (WEIGHED) {
          own = thickness(x, z);
          if (shade) own = Math.max(own, 1 - THREE.MathUtils.smoothstep(bole, 4, 7.4));
          if (hash2(x + 3.3, z - 1.7) * (shade ? 1 : density) > own + 0.06) continue;
        }
        if (
          careful &&
          ((WEIGHED
            ? onAnyWalk(x, z, 0.8 + 0.9 * hash2(z + 9.1, x)) // no edge ruled along the path
            : onRealmWalk(x, z, 0.8)) ||
            !treeSiteClear(x, z, 0.8))
        )
          continue;
        // C15: nothing grows on the shop floors, now that a door there opens.
        if (DOORS_OPEN && inMeadowRow(x, z)) continue;
        // The lake loop and its approach turn keep a mown verge: tufts left in
        // the strip between them read as litter on the lawn (`water`, D-141).
        if (nearLakePaths && onLakeFootRing(x, z, LAKE_PATH_VERGE)) continue;
        // No cover on worn earth or mown lawn, a sparse fringe on the verges,
        // full meadow beyond; taller where lush, shorter where parched.
        const { kept, wear, lush } = settled ? centre : groundCharacterAt(x, z);
        if (wear > 0.5 || kept > 0.7) continue;
        if (kept > 0.3 && hash2(x * 0.7, z * 1.3) > ((0.7 - kept) / 0.4) * 0.45) continue;
        let heightScale = (lush > 0.6 ? 1.15 : lush < 0.35 ? 0.8 : 1) * (kept > 0.3 ? 0.7 : 1);
        if (WEIGHED) {
          if (border) {
            // Asked a random stride away, so the ground's own edge is a ragged one.
            const a = hash2(x, z) * Math.PI * 2,
              far = 2.4 * hash2(z, x + 4.4);
            if (!cellOpen(x + Math.cos(a) * far, z + Math.sin(a) * far)) continue;
            own *= 0.55;
          }
          heightScale *= 0.42 + 0.58 * THREE.MathUtils.smoothstep(own, 0.05, 0.75);
        }
        // A15: nothing grows through the tarmac the parked cars stand on, or leans over its edge.
        if (layby && onStationLayby(x, z)) continue;
        const r = k * 0.37 + 0.11;
        if (bole < 7.5) {
          // Under the crowns: ferns among shorter grass, none against the bole.
          if (bole < 1.1) continue;
          push(hash2(x, z + 5) < 0.55 ? 'fern' : 'longGrass', x, z, r, false, heightScale, turf);
          continue;
        }
        push(
          flowerAt(x, z) > 0.6 && hash2(z, x) < 0.7 ? 'wildflowers' : 'longGrass',
          x,
          z,
          r,
          false,
          heightScale,
          turf
        );
      }
    }

  // Reeds round the ponds, in stands with open water between them, standing
  // in the shallows so the wet margin and the bank behind stay in view.
  for (const { position, radius } of SITE_LAYOUT.exteriorFeatures.ponds) {
    const ring = Math.round(radius * 2 * Math.PI * 1.3);
    for (let k = 0; k < ring; k++) {
      if (valueNoise(k / 4, radius) < 0.5) continue;
      const angle = (k / ring) * Math.PI * 2 + hash2(k, radius) * 0.2;
      // ART finWater: the wider belt goes when finWater is on for good. It reached under the
      // coping (half a metre in from the rim) and stood out in open water.
      const reach = ROOTED
        ? radius - 1.3 + hash2(radius, k) * 0.55
        : radius - 1.6 + hash2(radius, k) * 1.2;
      const x = position[0] + Math.cos(angle) * reach;
      const z = position[2] + Math.sin(angle) * reach;
      if (onRealmWalk(x, z, 0.6)) continue;
      push('reeds', x, z, k * 0.13, true);
    }
  }

  // Marginal planting round the lake: reed beds standing in the shallows, a
  // stand's middle tall and reaching furthest out, its edges thinning to a
  // few short clumps, so each bed has a soft edge. The east shore carries the
  // most, the west the least. The arc facing the lakeside camera (-x, -z)
  // stays open water, and nothing grows in a jetty's or a moored boat's
  // footprint (LAKE_MOORINGS).
  {
    const { lake } = SITE_LAYOUT.exteriorFeatures;
    const [lx, , lz] = lake.position;
    // The water's own edge (Lake: half the size less a metre, times the
    // outline's wander; the geometry's angle is minus the world's).
    const rx = lake.size[0] / 2 - 1;
    const rz = lake.size[1] / 2 - 1;
    const ring = 300;
    for (let k = 0; k < ring; k++) {
      const angle = (k / ring) * Math.PI * 2;
      // Only the arc right under the lakeside camera stays open water; either
      // side of it, the gaps between stands keep a thin fringe of short reeds
      // (the far shore at `water` 17.25 read bare, an exposed mud ring).
      const facing = Math.cos(angle - (Math.PI * 5) / 4);
      if (facing > 0.8) continue;
      // Stands of three to eight metres; the east shore (angle near -0.5) the densest.
      const shore = 0.5 + 0.5 * Math.cos(angle + 0.5);
      const stand = Math.max(
        THREE.MathUtils.smoothstep(valueNoise(k / 6, 3.7), 0.38, 0.72) * (0.4 + 0.6 * shore),
        0.18 * THREE.MathUtils.smoothstep(facing, 0.8, 0.55)
      );
      const count = Math.floor(stand * 4.2 + hash2(k, 7.1));
      const edge = lakeShorelineFactor(-angle);
      for (let j = 0; j < count; j++) {
        const reach = edge * (0.975 - hash2(k, j) * (0.03 + 0.11 * stand));
        const a = angle + (hash2(j, k) - 0.5) * 0.03;
        const x = lx + Math.cos(a) * rx * reach;
        const z = lz + Math.sin(a) * rz * reach;
        if (onRealmWalk(x, z, 0.6) || inLakeMooring(x, z)) continue;
        push('reeds', x, z, k * 0.21 + j, true, 0.55 + 0.6 * stand * (0.6 + 0.4 * hash2(j, k + 3)));
      }
    }
  }

  // A bed of dry ornamental grass inside the lake approach turn, between it
  // and the loop: clumps in drifts, rooted 1.3 m clear of either path's edge
  // so a card (0.85 m at its widest) stays off it, and clear of the turn's
  // first stretch, where the paving runs on to the road (base3 had them,
  // some standing on the paving; lone tufts here read as litter, so they
  // come as a bed or not at all).
  {
    const [, approach] = LAKE_FOOT_RINGS;
    const inner = approach.rx - approach.width / 2 - 1.3;
    // Last year's growth: tan and dull, not yellow (1.35 on red read as gold).
    const straw = new THREE.Color(
      MEADOW_LINEAR.r * 1.15,
      MEADOW_LINEAR.g * 0.95,
      MEADOW_LINEAR.b * 0.8
    );
    for (let k = 0; k < 26; k++) {
      const a = approach.from + 0.35 + (k / 25) * (approach.to - approach.from - 0.45);
      if (valueNoise(k / 3, 5.3) < 0.3) continue;
      for (let j = 0; j < 3; j++) {
        const rr = inner - hash2(k, j + 11) * 1.5;
        const b = a + (hash2(j, k + 5) - 0.5) * 0.06;
        const x = approach.x + Math.cos(b) * rr;
        const z = approach.z + Math.sin(b) * rr;
        if (onLakeFootRing(x, z, 1.3) || onRealmWalk(x, z, 1.3) || !treeSiteClear(x, z, 0.8))
          continue;
        push('longGrass', x, z, k * 0.31 + j, false, 0.85 + 0.3 * hash2(j + 2, k), straw);
      }
    }
  }

  if (artOn('E9')) walkDrifts(push);
  if (artOn('finPaving')) kerbTufts(push);
  if (artOn('finWater')) canalBankTufts(push);
  if (artOn('endFarm'))
    roadRidgeTufts((kind, x, z, r, height, light) => {
      const row = out[kind];
      const from = row.length + 6;
      push(kind, x, z, r, false, height);
      for (let k = from; k < row.length; k++) row[k] *= light;
    });
  if (artOn('endHills')) {
    // Lit from above they stand paler than the turf, and by themselves they read as spots.
    const low = new THREE.Color();
    const sunk =
      (share: number): typeof push =>
      (kind, x, z, r, water, heightScale) => {
        meadowAlbedoAt(x, z, low);
        push(kind, x, z, r, water, heightScale, low.multiplyScalar(share));
      };
    ridgeTufts(sunk(0.46));
    hemTufts(sunk(0.66));
    lawnTufts(sunk(0.66), (x, z) => onAnyWalk(x, z, 0.7) || !treeSiteClear(x, z, 0.5));
  }

  coverBase = Object.fromEntries(
    GROUND_COVER_KINDS.map((kind) => [
      kind,
      {
        data: new Float32Array(out[kind]),
        x: new Float64Array(outX[kind]),
        z: new Float64Array(outZ[kind]),
        water: new Uint8Array(outWater[kind]),
      },
    ])
  ) as Record<GroundCoverKind, CoverBase>;
  return coverBase;
}

/**
 * Every clump on the site, per plant, at the heights of the `segments` grid.
 * The layout is built once (`groundCoverBase`); each call only samples the
 * heights. The component keeps the binned result per grid.
 */
export function groundCoverPlacements(segments: number): GroundCoverPlacements {
  const base = groundCoverBase();
  const pondLine = SITE_LAYOUT.datum.water - 0.25;
  // Reeds stand in no more than 0.32 m of the lake's water, wherever its level is.
  const lakeLine = LAKE_SUNK ? LAKE_BASIN.waterLevel - 0.32 : pondLine;
  const hills = artOn('endHills');
  return Object.fromEntries(
    GROUND_COVER_KINDS.map((kind) => {
      const { data, x, z, water } = base[kind];
      const placed = data.slice();
      for (let i = 0; i < x.length; i++) {
        const lawn = sampleTerrainGroundHeight(x[i], z[i], segments);
        // finWater: a clump by the canal stands on its bank (null while the switch is off).
        const bank = canalBankFooting(x[i], z[i]);
        // endHills: and one on the railway's hillside, on that (null while the switch is off).
        // endFarm: the same on the hillside the roads go into.
        const ridge = railRidgeAt(x[i], z[i]) ?? roadRidgeAt(x[i], z[i]);
        const hill =
          hills && onHem(x[i], z[i])
            ? sampleSceneryGroundHeight(x[i], z[i], segments) - SITE_LAYOUT.datum.terrain
            : lawn;
        const ground = Math.max(
          lawn,
          hill,
          bank === null ? lawn : bank - SITE_LAYOUT.datum.terrain,
          ridge === null ? lawn : ridge - SITE_LAYOUT.datum.terrain
        );
        const inLake = Math.hypot(x[i] - LAKE_BASIN.x, z[i] - LAKE_BASIN.z) < 25;
        const waterLine = inLake ? lakeLine : pondLine;
        placed[i * STRIDE + 1] = (water[i] ? Math.max(ground, waterLine) : ground) - 0.03;
        if (ROOTED && water[i] && ground < waterLine) {
          // Up to where its roots are seen: the tips stay as high as they were.
          const lift = (inLake ? LAKE_BASIN.waterLevel : POND_LEVEL) - 0.05 - (waterLine - 0.03);
          placed[i * STRIDE + 1] += lift;
          placed[i * STRIDE + 4] = Math.max(0.3, placed[i * STRIDE + 4] - lift);
        }
      }
      return [kind, placed];
    })
  ) as GroundCoverPlacements;
}

// --- material --------------------------------------------------------------

let reedMaterialOnce: THREE.MeshStandardMaterial | null = null;

/**
 * The reed blades' material: vertex-coloured, no map and no alpha test, so no
 * cut-out edge to alias and no discard ahead of any derivative. Double-sided
 * because each blade is one strip; the instance tint still multiplies in.
 */
function reedMaterial(): THREE.MeshStandardMaterial {
  if (reedMaterialOnce) return reedMaterialOnce;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  applyWindShader(material, {
    heightRef: 1,
    strengthScale: 1.2,
    cacheKey: 'millos_groundcover_reeds_v1',
  });
  applyFoliageShading(material, 'grass');
  withReachFade(material);
  if (artOn('E15')) lightBothSides(material);
  composeWorldSurface(material, 'vegetation', {
    cacheKey: `millos_groundcover_reeds_v1_${FOLIAGE_SHADING_VERSION}${artOn('E15') ? '_sides' : ''}`,
    worldRest: true,
    overrides: { weatherWet: artOn('A8') },
  });
  reedMaterialOnce = material;
  return material;
}

const CLUMPS: Record<GroundCoverKind, THREE.BufferGeometry> = {
  longGrass: createGroundCoverClump(MEADOW_CELLS.longGrass),
  wildflowers: createGroundCoverClump(MEADOW_CELLS.wildflowers),
  reeds: createGroundCoverClump(MEADOW_CELLS.reeds),
  fern: createGroundCoverClump(MEADOW_CELLS.fern),
};
/** The blade clump `folReedForm` puts in place of the reed card. */
const REED_CLUMP = createReedClump();
/** Largest lean of a reed clump off the vertical, radians. */
const REED_LEAN = 0.22;

/** Most clumps of one plant drawn at once, at full density. */
const CAPACITY: Record<GroundCoverKind, number> = {
  longGrass: 18000,
  wildflowers: 6000,
  reeds: 900,
  fern: 2500,
};

// --- selection -------------------------------------------------------------

/** Side of a selection bin, metres. */
const BIN = 16;

/**
 * One kind's clumps ready for per-frame selection: each clump's instance
 * matrix and tint computed once, clumps sorted by 16 m bin so a bin is one
 * contiguous range (`binStart[b]` to `binStart[b + 1]`).
 */
export interface GroundCoverField {
  count: number;
  matrices: Float32Array;
  colors: Float32Array;
  xz: Float32Array;
  /** Root height per clump, and the lowest and highest root per bin. */
  ys: Float32Array;
  binMinY: Float32Array;
  binMaxY: Float32Array;
  binStart: Int32Array;
  /** Per bin, views of its run of `matrices` and `colors` (made once, for a native copy). */
  matrixBins: Float32Array[];
  colorBins: Float32Array[];
  originX: number;
  originZ: number;
  cols: number;
  rows: number;
}

/**
 * `lean` (radians) tilts each clump off the vertical by up to that much, about
 * a horizontal axis set by a hash of its yaw: reed stands lean, card plants do not.
 */
export function binGroundCover(placements: Float32Array, lean = 0): GroundCoverField {
  const count = Math.floor(placements.length / STRIDE);
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    minX = Math.min(minX, placements[i * STRIDE]);
    maxX = Math.max(maxX, placements[i * STRIDE]);
    minZ = Math.min(minZ, placements[i * STRIDE + 2]);
    maxZ = Math.max(maxZ, placements[i * STRIDE + 2]);
  }
  if (count === 0) minX = minZ = maxX = maxZ = 0;
  const cols = Math.floor((maxX - minX) / BIN) + 1;
  const rows = Math.floor((maxZ - minZ) / BIN) + 1;
  const binOf = (i: number) =>
    Math.floor((placements[i * STRIDE + 2] - minZ) / BIN) * cols +
    Math.floor((placements[i * STRIDE] - minX) / BIN);
  const binStart = new Int32Array(cols * rows + 1);
  for (let i = 0; i < count; i++) binStart[binOf(i) + 1]++;
  for (let b = 0; b < cols * rows; b++) binStart[b + 1] += binStart[b];
  const fill = binStart.slice(0, cols * rows);
  const matrices = new Float32Array(count * 16);
  const colors = new Float32Array(count * 3);
  const xz = new Float32Array(count * 2);
  const ys = new Float32Array(count);
  const binMinY = new Float32Array(cols * rows).fill(Infinity);
  const binMaxY = new Float32Array(cols * rows).fill(-Infinity);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const across = new THREE.Vector3(1, 0, 0);
  const tilt = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const p = i * STRIDE;
    const bin = binOf(i);
    const slot = fill[bin]++;
    ys[slot] = placements[p + 1];
    binMinY[bin] = Math.min(binMinY[bin], placements[p + 1]);
    binMaxY[bin] = Math.max(binMaxY[bin], placements[p + 1]);
    position.set(placements[p], placements[p + 1], placements[p + 2]);
    quaternion.setFromAxisAngle(up, placements[p + 5]);
    if (lean > 0) {
      const h = Math.sin(placements[p + 5] * 91.7) * 43758.5453;
      quaternion.multiply(tilt.setFromAxisAngle(across, lean * (h - Math.floor(h))));
    }
    // endHills: on the railway's hillside a clump grows out of the slope, its root in it.
    if (RAIL_RIDGE_ON && leanOnRidge(placements[p], placements[p + 2], quaternion))
      position.y -= 0.1;
    scale.set(placements[p + 3], placements[p + 4], placements[p + 3]);
    matrix.compose(position, quaternion, scale).toArray(matrices, slot * 16);
    colors.set(placements.subarray(p + 6, p + 9), slot * 3);
    xz[slot * 2] = placements[p];
    xz[slot * 2 + 1] = placements[p + 2];
  }
  const bins = Array.from({ length: cols * rows }, (_, b) => b);
  return {
    count,
    matrices,
    colors,
    xz,
    ys,
    binMinY,
    binMaxY,
    binStart,
    matrixBins: bins.map((b) => matrices.subarray(binStart[b] * 16, binStart[b + 1] * 16)),
    colorBins: bins.map((b) => colors.subarray(binStart[b] * 3, binStart[b + 1] * 3)),
    originX: minX,
    originZ: minZ,
    cols,
    rows,
  };
}

/**
 * Fill `matrixOut` and `colorOut` with the clumps in the disc round the
 * look-ahead point (fx, fz) and within reach of the camera; returns how many.
 * Reach is measured in 3D from the camera to each clump's root, the distance
 * the vertex shader shrinks clumps by, so from a raised camera nothing is
 * selected that would be drawn at zero size. Visits only the bins that touch
 * the camera's reach. Pure; no allocation.
 */
export function selectGroundCover(
  field: GroundCoverField,
  fx: number,
  fz: number,
  camX: number,
  camY: number,
  camZ: number,
  matrixOut: Float32Array,
  colorOut: Float32Array,
  capacity: number
): number {
  const reach2 = GROUND_COVER_REACH * GROUND_COVER_REACH;
  const ahead2 = (GROUND_COVER_REACH + LOOK_AHEAD) ** 2;
  const { matrices, colors, xz, ys, binMinY, binMaxY, binStart, matrixBins, colorBins } = field;
  const { originX, originZ, cols, rows } = field;
  const c0 = Math.max(0, Math.floor((camX - GROUND_COVER_REACH - originX) / BIN));
  const c1 = Math.min(cols - 1, Math.floor((camX + GROUND_COVER_REACH - originX) / BIN));
  const r0 = Math.max(0, Math.floor((camZ - GROUND_COVER_REACH - originZ) / BIN));
  const r1 = Math.min(rows - 1, Math.floor((camZ + GROUND_COVER_REACH - originZ) / BIN));
  let count = 0;
  for (let r = r0; r <= r1; r++) {
    // Nearest z of this bin row to the camera, for the row's reach test.
    const z0 = originZ + r * BIN;
    const dzBin = Math.max(z0 - camZ, 0, camZ - z0 - BIN);
    for (let c = c0; c <= c1; c++) {
      const x0 = originX + c * BIN;
      const dxBin = Math.max(x0 - camX, 0, camX - x0 - BIN);
      const b = r * cols + c;
      const dyBin = Math.max(binMinY[b] - camY, 0, camY - binMaxY[b]);
      if (dxBin * dxBin + dzBin * dzBin + dyBin * dyBin > reach2) continue;
      // A bin wholly inside both reaches is copied as one contiguous run.
      const farX = Math.max(Math.abs(x0 - camX), Math.abs(x0 + BIN - camX));
      const farZ = Math.max(Math.abs(z0 - camZ), Math.abs(z0 + BIN - camZ));
      const farY = Math.max(Math.abs(binMinY[b] - camY), Math.abs(binMaxY[b] - camY));
      const aheadX = Math.max(Math.abs(x0 - fx), Math.abs(x0 + BIN - fx));
      const aheadZ = Math.max(Math.abs(z0 - fz), Math.abs(z0 + BIN - fz));
      const size = binStart[b + 1] - binStart[b];
      if (
        size <= capacity - count &&
        farX * farX + farZ * farZ + farY * farY <= reach2 &&
        aheadX * aheadX + aheadZ * aheadZ <= ahead2
      ) {
        matrixOut.set(matrixBins[b], count * 16);
        colorOut.set(colorBins[b], count * 3);
        count += size;
        continue;
      }
      for (let i = binStart[b]; i < binStart[b + 1] && count < capacity; i++) {
        const x = xz[i * 2];
        const z = xz[i * 2 + 1];
        if ((x - camX) ** 2 + (ys[i] - camY) ** 2 + (z - camZ) ** 2 > reach2) continue;
        if ((x - fx) ** 2 + (z - fz) ** 2 > ahead2) continue;
        const m = i * 16;
        const o = count * 16;
        // Written out: as a loop, this took 2.4 times as long under GitHub's line counting.
        matrixOut[o] = matrices[m];
        matrixOut[o + 1] = matrices[m + 1];
        matrixOut[o + 2] = matrices[m + 2];
        matrixOut[o + 3] = matrices[m + 3];
        matrixOut[o + 4] = matrices[m + 4];
        matrixOut[o + 5] = matrices[m + 5];
        matrixOut[o + 6] = matrices[m + 6];
        matrixOut[o + 7] = matrices[m + 7];
        matrixOut[o + 8] = matrices[m + 8];
        matrixOut[o + 9] = matrices[m + 9];
        matrixOut[o + 10] = matrices[m + 10];
        matrixOut[o + 11] = matrices[m + 11];
        matrixOut[o + 12] = matrices[m + 12];
        matrixOut[o + 13] = matrices[m + 13];
        matrixOut[o + 14] = matrices[m + 14];
        matrixOut[o + 15] = matrices[m + 15];
        colorOut[count * 3] = colors[i * 3];
        colorOut[count * 3 + 1] = colors[i * 3 + 1];
        colorOut[count * 3 + 2] = colors[i * 3 + 2];
        count++;
      }
    }
  }
  return count;
}

const fieldsBySegments = new Map<number, Record<GroundCoverKind, GroundCoverField>>();

/** Each plant's binned field at the heights of the `segments` grid, kept per grid. */
function groundCoverFields(segments: number): Record<GroundCoverKind, GroundCoverField> {
  // Negative while the clumps carry the A4 meadow's tint.
  const key = artOn('A4') ? -segments : segments;
  const cached = fieldsBySegments.get(key);
  if (cached) return cached;
  const placements = groundCoverPlacements(segments);
  const fields = Object.fromEntries(
    GROUND_COVER_KINDS.map((kind) => [
      kind,
      binGroundCover(placements[kind], kind === 'reeds' ? REED_LEAN : 0),
    ])
  ) as Record<GroundCoverKind, GroundCoverField>;
  fieldsBySegments.set(key, fields);
  return fields;
}

const _forward = new THREE.Vector3();

function GroundCoverKindMesh({
  kind,
  field,
  capacity,
  phase,
}: {
  kind: GroundCoverKind;
  field: GroundCoverField;
  capacity: number;
  /** Frame offset, so no two kinds reselect in the same frame. */
  phase: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const last = useRef({ x: Infinity, y: Infinity, z: Infinity, frame: phase });
  const sphere = useMemo(() => new THREE.Sphere(new THREE.Vector3(), GROUND_COVER_REACH + 2), []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    // A new buffer needs a new selection, even with the camera still.
    last.current.x = Infinity;
  }, [capacity]);
  // `folReedForm` (visual term): blade clumps at 1, the atlas reed card at 0.
  useLayoutEffect(() => {
    if (kind !== 'reeds') return;
    return onVisualTerm('folReedForm', (value) => {
      const mesh = ref.current;
      if (!mesh) return;
      const blades = value > 0.5;
      mesh.geometry = blades ? REED_CLUMP : CLUMPS.reeds;
      mesh.material = blades ? reedMaterial() : groundCoverMaterial();
    });
  }, [kind]);

  useFrame(({ camera }) => {
    const mesh = ref.current;
    const state = last.current;
    if (!mesh || !mesh.instanceColor || state.frame++ % 8 !== 0) return;
    camera.getWorldDirection(_forward);
    _forward.y = 0;
    if (_forward.lengthSq() < 1e-6) _forward.set(0, 0, -1);
    _forward.normalize();
    const fx = camera.position.x + _forward.x * LOOK_AHEAD;
    const fz = camera.position.z + _forward.z * LOOK_AHEAD;
    const camY = camera.position.y;
    if (Math.hypot(fx - state.x, camY - state.y, fz - state.z) < 3) return;
    state.x = fx;
    state.y = camY;
    state.z = fz;
    const camX = camera.position.x;
    const camZ = camera.position.z;
    const matrixAttr = mesh.instanceMatrix;
    const colorAttr = mesh.instanceColor;
    const count = selectGroundCover(
      field,
      fx,
      fz,
      camX,
      camY,
      camZ,
      matrixAttr.array as Float32Array,
      colorAttr.array as Float32Array,
      capacity
    );
    mesh.count = count;
    // Upload only the used range; three clears the ranges after the upload.
    if (count > 0) {
      matrixAttr.clearUpdateRanges();
      matrixAttr.addUpdateRange(0, count * 16);
      matrixAttr.needsUpdate = true;
      colorAttr.clearUpdateRanges();
      colorAttr.addUpdateRange(0, count * 3);
      colorAttr.needsUpdate = true;
    }
    // Every selected root is within the reach of the camera in 3D, and no card
    // stands 2 m tall, so this sphere holds every drawn clump.
    sphere.center.set(camX, camY, camZ);
    mesh.boundingSphere = sphere;
  });

  return (
    <instancedMesh
      name={`ground-cover-${kind}`}
      ref={ref}
      args={[CLUMPS[kind], groundCoverMaterial(), capacity]}
      count={0}
      frustumCulled
      receiveShadow
    />
  );
}

/** `folGroundCover` (visual term): the whole ground cover on or off. */
export function GroundCover() {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const density = useVegetationDensity();
  const drawn = density > 0;
  // Placed and binned only on a tier that draws ground cover, once per
  // terrain grid: tiers that share a grid share the fields.
  const segments = getTerrainGridSegments(quality);
  const warm = useArtSwitch('A4');
  const fields = useMemo(
    () => (drawn ? groundCoverFields(segments) : null),
    // `groundCoverFields` reads the switch itself; `warm` only asks again.
    [segments, drawn, warm]
  );
  const group = useRef<THREE.Group>(null);
  // Subscribed again once the group exists: the listener is called at once
  // with the term's current value, so a value set before placement is applied.
  useLayoutEffect(
    () =>
      onVisualTerm('folGroundCover', (value) => {
        if (group.current) group.current.visible = value > 0.5;
      }),
    [fields]
  );
  if (!fields) return null;
  return (
    <group name="flora-ground-cover" ref={group}>
      {GROUND_COVER_KINDS.map((kind, index) => (
        <GroundCoverKindMesh
          key={`${kind}-${density}${warm ? '-warm' : ''}`}
          kind={kind}
          field={fields[kind]}
          capacity={Math.max(1, Math.round(CAPACITY[kind] * density))}
          phase={index * 2}
        />
      ))}
    </group>
  );
}
