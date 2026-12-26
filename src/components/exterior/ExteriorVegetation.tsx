import { GeneratedGeometrySurface } from '../models/GeneratedGeometrySurface';
/**
 * ExteriorVegetation.tsx - Instanced vegetation and scenery
 *
 * Converts SimpleTree and ParkBench from individual meshes to InstancedMesh
 * for significant draw call reduction (48 -> 7 draw calls, ~85% reduction)
 *
 * Pattern: Pre-translated geometries with module-level materials
 */

import React, { useMemo, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BENCH_MATERIALS } from '../../utils/sharedMaterials';
import { createJoinedFarCloud, createJoinedFarTrunk, OAK_BARK } from '../scenery/farTreeJoin';
import {
  createCanopyCage,
  createTreeCrownDetails,
  createFoliageMaterial,
  BROADLEAF_DEPTH,
  BROADLEAF_SHADOW_PROXY,
  useCrownFormTerm,
} from '../scenery/InstancedFoliage';
import { createCrownLevels, crownClumps, type CrownHabit } from '../scenery/leafCloud';
import { clearOfFarm, clearOfSightlines, FLORA_GROVES, HEDGEROW_TREES } from './floraPlanting';
import { WindDriver } from '../scenery/WindDriver';
import { createTreeMatrix, treeSeed } from '../scenery/treeForms';
import { artOn } from '../../runtime/artSwitches';
import { oldBench } from './waysideThings';
import { YARD_STRIP_TREES } from '../truckbay/yardGroundLayout';
import { GeneratedBoundary } from '../models/GeneratedModel';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { GENERATED_ASSET_PATHS } from '../../utils/modelLoader';
import {
  getDistanceToRiver,
  sampleTerrainGroundHeight,
  signedDistanceToShape,
  MILLOS_RIVER_CONFIG,
  MILLOS_TERRAIN_REGIONS,
  regionClearance,
} from '../terrain/splatMapGenerator';
import { getLandmarkBounds, SITE_LAYOUT } from '../../constants/siteLayout';
import { onRealmWalk } from '../../constants/publicRealmLayout';
import { inMeadowRow } from '../../constants/meadowWay';
import { roadRidgeAt } from '../../constants/roadRidge';
import { LANE_WEST } from '../../constants/villageStreets';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useInstanceDistanceLod } from '../performance/DistanceLod';
import { useGroveLod } from '../performance/groveLod';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { parkPlace } from '../scenery/valleyTrees/oldPlaces';
import { TreeStand } from '../scenery/valleyTrees/TreeStand';
import { TerrainChannel, getTerrainGridSegments } from '../terrain/terrainTypes';

// ============================================================
// GEOMETRIES (Module Level - Pre-translated with baked offsets)
// ============================================================

/**
 * Tree canopy: three alpha-cut card cages, one per variant.
 *
 * These used to be merged flat-shaded icosahedra - solid green blobs. The
 * exterior tree list sits physically BETWEEN the village and the farm
 * (MAIN_EXTERIOR_TREES below), so leaving it on the old system while those two
 * moved to card foliage would put two different species systems in the same
 * frame. FactoryExterior.tsx imports these three arrays for its individual
 * SimpleTree path, so the shape of the exports is unchanged: index by the
 * `variant` that `treeJitterFromPosition` returns.
 *
 * Sized to the previous canopies (blobs spanned y 4.4-6.6 at radius ~1.1-1.9),
 * so no exterior tree changes height or footprint.
 *
 * All three take the DOME crown layout (see `createCanopyCage`): three
 * overlapping masses weighted below the midline plus three off-axis lobes,
 * instead of the radially symmetric ball the cards used to form. The x/z
 * BOUNDING BOX is bit-identical (both layouts hand `CROWN_RIM` to a card at
 * yaw 0 and one at yaw PI/2). The VISIBLE crown is not: the inscribed leaf
 * blob's half-width goes 0.999 -> 1.082 radii, so a crown is ~8% wider at its
 * widest azimuth than it was, which is the point of the lumpier layout.
 *
 * The cage's BOUNDING BOX moves in y, at BOTH ends, and by an amount that
 * depends on the radius:height ratio - so it is a per-variant number, not one
 * number:
 *
 *   variant 0 (2.45 x 1.95): y 2.805..7.425 -> 3.292..7.250  (+486 / -175 mm)
 *   variant 1 (2.75 x 2.25): y 2.846..8.142 -> 3.383..7.950  (+537 / -192 mm)
 *   variant 2 (2.20 x 1.80): y 2.717..6.924 -> 3.146..6.800  (+429 / -123 mm)
 *
 * All six numbers are a SHRINK, and every one of them was a tilted card's
 * swung CORNER - transparent, since the leaf atlas cuts a disc out of each
 * cell - and not foliage anyone saw. At every azimuth the old crown's lowest
 * visible leaf sat slightly ABOVE where the new one sits, so the standing gap
 * down to the 3 m trunk top narrows rather than widening. Nothing reads the
 * extent: FactoryExterior draws these at the tree transform (both the
 * instanced path and the individual `SimpleTree`), the mulch decals are placed
 * from trunk positions, and no collider or layout number is derived from a
 * canopy. The bounding sphere only tightens, so culling cannot pop.
 */
export const TREE_FOLIAGE_VARIANTS = [
  createCanopyCage({ radius: 2.45, height: 1.95, centerY: 5.3, taper: 0 }),
  createCanopyCage({ radius: 2.75, height: 2.25, centerY: 5.7, taper: 0 }),
  createCanopyCage({ radius: 2.2, height: 1.8, centerY: 5.0, taper: 0.12 }),
];

/**
 * The parkland crowns as drawn: three leaf-cloud habits (leafCloud.ts), each a
 * NEAR and a FAR cloud of the same masses.
 *
 *   0  spreading (oak): ten masses pushed wide and low, a broad flat-bottomed
 *      dome, y 2.8-7.4 m.
 *   1  tall and full (beech, lime): ten masses stacked high, y 2.9-8.5 m.
 *   2  ovate and open (ash, field maple): eight smaller masses hung lower, so
 *      the sky shows between them.
 *
 * The crowns now start at 2.8-2.9 m, below the 3 m bole top, where the cages
 * hovered from 3.15-3.4 m: the lowest masses hang round the scaffold forks, the
 * underside stays open between them, and the limbs show there. Radii stay
 * inside the 3.1 m per unit scale that `treeSiteClear` and the woodland filter
 * already clear around every trunk.
 *
 * `TREE_FOLIAGE_VARIANTS` (the eight-card cages above) stays exported unchanged
 * for FactoryExterior's individual `SimpleTree`, whose generated surface must
 * match that topology, and as the `folCrownForm` before-state.
 */
export const PARK_CROWN_HABITS: readonly CrownHabit[] = [
  {
    radius: 2.9,
    height: 2.3,
    centerY: 5.1,
    squash: 0.8,
    seed: 3.7,
    clumps: crownClumps({
      count: 10,
      spread: 0.6,
      topR: 0.44,
      ringTop: 0.44,
      ringBottom: 0.38,
      lowest: -0.5,
      seed: 3.7,
    }),
  },
  {
    radius: 2.6,
    height: 2.8,
    centerY: 5.7,
    squash: 0.95,
    seed: 5.1,
    clumps: crownClumps({
      count: 10,
      spread: 0.52,
      topR: 0.46,
      ringTop: 0.46,
      ringBottom: 0.4,
      lowest: -0.55,
      seed: 5.1,
    }),
  },
  {
    radius: 2.3,
    height: 2.2,
    centerY: 5.1,
    squash: 0.88,
    seed: 6.3,
    clumps: crownClumps({
      count: 8,
      spread: 0.56,
      topR: 0.44,
      ringTop: 0.42,
      ringBottom: 0.36,
      lowest: -0.58,
      seed: 6.3,
    }),
  },
];

// ART A5: `createCrownLevels` alone again, with the joined far cloud in it, when A5 is on for good.
export const PARK_CROWN_LEVELS = PARK_CROWN_HABITS.map((habit) => {
  const levels = createCrownLevels(habit);
  return artOn('A5') ? { ...levels, far: createJoinedFarCloud(habit) } : levels;
});

/**
 * Crowns and their scaffold limbs switch level per tree. Past 70 m a tree
 * draws the far cloud (same masses, a third of the cards) and no limbs: the
 * limbs are inside the crown and under two pixels wide there, and dropping
 * them is what pays for the near cloud's cards.
 */
export const PARK_CROWN_LOD = { distance: 70, hysteresis: 0.1 } as const;

/** Peripheral leaf sprays preserve the generated crown's authored topology.
 * Working if individual and instanced parkland trees share these same variants.
 */
export const TREE_FOLIAGE_SPRAY_VARIANTS = [
  createTreeCrownDetails('oak', { radius: 2.45, height: 1.95, centerY: 5.3 }, 3),
  createTreeCrownDetails('oak', { radius: 2.75, height: 2.25, centerY: 5.7 }, 3),
  createTreeCrownDetails('birch', { radius: 2.2, height: 1.8, centerY: 5 }, 3),
].map(({ branches, sprays }) => {
  // Parkland already has its own substantial scaffold below. Keep that one
  // shared draw and discard the small-species scaffold, not the live GLB.
  branches.dispose();
  return sprays;
});

/**
 * Three shared leaf palettes, selected independently of crown shape. Individual
 * trees select a shared material; instanced crowns use its colour as instanceColor
 * over the white base material, retaining three geometry batches. All three
 * materials share one `customProgramCacheKey` and one compiled shader program.
 */
export const TREE_FOLIAGE_MATERIALS = [
  createFoliageMaterial('broadleaf', '#d4dfad'),
  createFoliageMaterial('broadleaf', '#f4f7e4'),
  createFoliageMaterial('broadleaf', '#b8ce92'),
];

/**
 * Radius over which a trunk's foot is seated. The widest bole on the site is
 * 1.14 m across at its flare (1.3 scale with a 1.1 jitter).
 */
export const TRUNK_FOOT_RADIUS = 0.55;

/**
 * Seat a tree on the LOWEST drawn ground under its root flare.
 *
 * Seated at the trunk's centre, a tree on a steep bank stood with its downhill
 * side in the air: on the 14 m meadow hill north of the river the probe found
 * fifteen trunks with up to 0.59 m of daylight under one edge. Taking the
 * minimum over the flare buries the uphill side instead, as a real root plate
 * does on a slope. On level ground the answer is unchanged.
 * Working if no point of the foot ring stands above the terrain beneath it.
 */
export function groundedTreePosition(
  position: [number, number, number],
  quality: string
): [number, number, number] {
  const segments = getTerrainGridSegments(quality);
  const [x, , z] = position;
  let ground = sampleTerrainGroundHeight(x, z, segments);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    ground = Math.min(
      ground,
      sampleTerrainGroundHeight(
        x + Math.cos(angle) * TRUNK_FOOT_RADIUS,
        z + Math.sin(angle) * TRUNK_FOOT_RADIUS,
        segments
      )
    );
  }
  // endFarm: a tree on the hillside the roads go into stands on that (null while the switch is off).
  const spur = roadRidgeAt(x, z);
  if (spur !== null) ground = Math.max(ground, spur - 0.35 - SITE_LAYOUT.datum.terrain);
  return [x, position[1] + ground, z];
}

/** Deterministic per-tree variant/rotation/scale jitter from position hash
 *  (identical to SimpleTree's, so a tree looks the same whether it is
 *  rendered individually or instanced). */
export const treeJitterFromPosition = (position: [number, number, number]) => {
  const h = Math.abs(Math.sin(position[0] * 12.9898 + position[2] * 78.233) * 43758.5453);
  const frac = h - Math.floor(h);
  return {
    variant: Math.floor(treeSeed(position, 10) * 3),
    colorVariant: Math.floor(treeSeed(position, 11) * 3),
    rotY: treeSeed(position, 12) * Math.PI * 2,
    // Keep the established size channel: the woodland site filter uses it.
    jitter: 0.9 + frac * 0.2,
  };
};

/**
 * Parkland trunk: a columnar bole standing on a flared foot.
 *
 * This was `CylinderGeometry(0.3, 0.4, 3, 12)` - a straight cone. On the
 * WIDEST trunk on the site (0.8 m at the base, up to 1.14 m once a 1.3 scale
 * and 1.1 jitter are applied, standing in parkland you walk into) a straight
 * cone reads as a lamp post. A mature park tree is the opposite shape: the
 * bole is very nearly a cylinder for its whole visible length and all the
 * spread is in the root flare, which is here concentrated into the bottom
 * 0.31 m as a concave swell 0.40 -> 0.316 with a knee where it meets the bole.
 * Previewed at 9.5 m in scripts/blender/machine_part_preview.py against
 * scripts/blender/specs/trees-canopy.json.
 *
 * Twelve radial segments is unchanged and is NOT the change here - the chord
 * argument for it still holds (2 x 0.4 x sin 15 deg = 0.207 m against 0.400 m
 * at 6 sides), as does the point that 6 segments put no vertex at theta 90/270
 * and so measured 0.693 m on X against 0.800 m on Z. (FactoryExterior's
 * individual `SimpleTree` path still holds a 6-segment cylinder copy of this;
 * that is a different file's edit.)
 *
 * ENVELOPE: opens at (0.4, -1.5), closes at (0.3, +1.5) and only ever dips
 * inside the straight line between - max radius and y range bit-identical to
 * the cylinder, verified at 0.00 mm by the preview harness. One shared
 * geometry through one InstancedMesh: 76 -> 143 vertices, once, for every
 * exterior tree at any count.
 */
const PARKLAND_TRUNK_PROFILE: readonly (readonly [number, number])[] = [
  [0.0, -1.5],
  [0.4, -1.5], // flare foot - envelope max radius
  [0.362, -1.428],
  [0.332, -1.33],
  [0.316, -1.19], // knee
  [0.31, -0.85],
  [0.307, -0.3],
  [0.305, 0.3],
  [0.302, 0.9],
  [0.3, 1.5], // envelope top radius / max y
  [0.0, 1.5],
];

const createTreeGeometries = () => {
  const trunk = new THREE.LatheGeometry(
    PARKLAND_TRUNK_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)),
    12
  );
  // LatheGeometry lays v out by profile INDEX, which would squeeze the bark map
  // into the flare; CylinderGeometry (what this replaces) lays it out linearly
  // in height, and OAK_BARK maps its bark ClampToEdge at repeat 1.
  // Re-deriving v from y keeps the bark density exactly where it was.
  const pos = trunk.getAttribute('position');
  const uv = trunk.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setY(i, (pos.getY(i) + 1.5) / 3);
  uv.needsUpdate = true;
  trunk.translate(0, 1.5, 0);

  // ART A5: the flat-topped far bole goes when A5 is on for good. Joined, it closes
  // to a point 4.9 m up, inside every habit's crown.
  return {
    trunk,
    trunkFar: artOn('A5')
      ? createJoinedFarTrunk(PARKLAND_TRUNK_PROFILE, 4, 4.9)
      : createParkTrunkFarGeometry(),
  };
};

/**
 * The distant park trunk: foot, knee and top of the same envelope on 8 sides
 * (8, not 6, keeps vertices at 90 and 270 degrees, so the base reads 0.8 m on
 * both axes). 64 triangles against the generated near trunk's 216; beyond
 * `PARK_TRUNK_LOD.distance` the 0.8 m bole is under 20 px at 720p and the flare
 * is a pixel or two.
 */
function createParkTrunkFarGeometry() {
  const profile = [
    0,
    1,
    4,
    PARKLAND_TRUNK_PROFILE.length - 2,
    PARKLAND_TRUNK_PROFILE.length - 1,
  ].map((i) => new THREE.Vector2(...PARKLAND_TRUNK_PROFILE[i]));
  const trunk = new THREE.LatheGeometry(profile, 8);
  const pos = trunk.getAttribute('position');
  const uv = trunk.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setY(i, (pos.getY(i) + 1.5) / 3);
  trunk.translate(0, 1.5, 0);
  return trunk;
}
/** Instances of the park trunk switch per tree; hysteresis as in `DistanceLod`. */
export const PARK_TRUNK_LOD = { distance: 45, hysteresis: 0.1 } as const;

// ParkBench geometry offsets (from original component):
// - Seat: position [0, 0.45, 0], box [1.8, 0.1, 0.5]
// - Backrest: position [0, 0.75, -0.2], rotation [0.2, 0, 0], box [1.8, 0.5, 0.08]
// - Left leg: position [-0.7, 0.22, 0], box [0.1, 0.45, 0.4]
// - Right leg: position [0.7, 0.22, 0], box [0.1, 0.45, 0.4]

const createBenchGeometries = () => {
  const seat = new THREE.BoxGeometry(1.8, 0.1, 0.5);
  seat.translate(0, 0.45, 0);

  const backrest = new THREE.BoxGeometry(1.8, 0.5, 0.08);
  backrest.rotateX(0.2);
  backrest.translate(0, 0.75, -0.2);

  const leftLeg = new THREE.BoxGeometry(0.1, 0.45, 0.4);
  leftLeg.translate(-0.7, 0.22, 0);

  const rightLeg = new THREE.BoxGeometry(0.1, 0.45, 0.4);
  rightLeg.translate(0.7, 0.22, 0);

  return { seat, backrest, leftLeg, rightLeg };
};

// Create geometries once at module load
const TREE_GEOMETRIES = createTreeGeometries();

/**
 * The designed parkland trunk, shared with `FactoryExterior`'s individual
 * `SimpleTree`.
 *
 * `SimpleTree` held its own inline `cylinderGeometry args={[0.3, 0.4, 3, 6]}` -
 * a straight 6-sided cone - and is live at six call sites, so six exterior
 * trees stood next to the 24 instanced ones wearing the shape this profile
 * replaced. Exporting the geometry rather than copying the numbers is what
 * stops the two paths drifting apart again. Already translated so its base sits
 * at y = 0.
 */
export const SHARED_TREE_TRUNK = TREE_GEOMETRIES.trunk;

/**
 * Five tapering scaffold branches connect the 3 m bole to its leaf crown.
 * The existing generated trunk and foliage retain their geometry and atlases.
 * Working if every crown has a woody connection, including in the low tier.
 */
function createTreeBranches(): THREE.BufferGeometry {
  // The leader starts 10 cm inside the bole's flat top (radius 0.3 at y 3.0)
  // on eight sides, so its section at 3.0 contains the bole's twelve-sided cap
  // to within 1.6 cm. Six sides at 2.6 / 0.29 left 13 cm of that cap showing
  // as a ledge at the fork; the octagon costs 12 triangles. The last limb's
  // foot sits on the leader's axis at 4.25 m, not 3.6 cm proud of its surface
  // (fx-ab1, forge).
  const forks = [
    [[0, 2.9, 0], [0.14, 5.2, -0.08], 0.33, 0.07, 8],
    [[0, 3.05, 0], [-1.45, 4.8, 0.3], 0.15, 0.03, 6],
    [[0.08, 3.45, 0], [1.45, 5.1, -0.35], 0.14, 0.025, 6],
    [[0.08, 3.6, 0], [0.15, 5.65, 1.3], 0.13, 0.025, 6],
    [[0.14, 4.25, -0.05], [-0.65, 5.6, -1.25], 0.11, 0.02, 6],
  ] as const;
  const up = new THREE.Vector3(0, 1, 0);
  const parts = forks.map(([from, to, base, tip, sides], index) => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    // A middle ring buys a gentle elbow instead of five ruler-straight rods.
    // Six radial sides (eight on the leader) keep the whole scaffold at 192
    // triangles, in the same single instanced draw and inside the retained crown.
    const length = direction.length();
    const geometry = new THREE.CylinderGeometry(tip, base, length, sides, 2);
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const t = (positions.getY(i) + length / 2) / length;
      const elbow = 4 * t * (1 - t);
      positions.setX(i, positions.getX(i) + elbow * (index % 2 === 0 ? 0.12 : -0.16));
      positions.setZ(i, positions.getZ(i) + elbow * 0.06);
    }
    geometry.computeVertexNormals();
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
    geometry.translate(...start.add(end).multiplyScalar(0.5).toArray());
    return geometry;
  });
  const result = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!result) throw new Error('Cannot assemble parkland scaffold branches');
  result.name = 'parkland-scaffold-branches';
  result.computeBoundingBox();
  return result;
}
export const TREE_BRANCH_GEOMETRY = createTreeBranches();
const BENCH_GEOMETRIES = createBenchGeometries();

// ============================================================
// HELPER HOOK - Updates instance matrices
// ============================================================

interface InstanceData {
  position: [number, number, number];
  rotation?: number;
  scale?: number;
  matrix?: THREE.Matrix4;
  color?: THREE.Color;
}

const useInstances = (_count: number, data: InstanceData[], localMatrix?: THREE.Matrix4) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tempObject = useMemo(() => new THREE.Object3D(), []);

  useLayoutEffect(() => {
    if (!meshRef.current || data.length === 0) return;

    data.forEach((item, i) => {
      if (item.matrix) {
        tempObject.matrix.copy(item.matrix);
      } else {
        tempObject.position.set(...item.position);
        tempObject.rotation.set(0, item.rotation ?? 0, 0);
        tempObject.scale.setScalar(item.scale ?? 1);
        tempObject.updateMatrix();
      }
      if (localMatrix) tempObject.matrix.multiply(localMatrix);
      meshRef.current!.setMatrixAt(i, tempObject.matrix);
      if (item.color) meshRef.current!.setColorAt(i, item.color);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
    // A quality change moves grounded heights; three never refreshes the
    // cached bounds of an InstancedMesh on its own.
    meshRef.current.computeBoundingBox();
    meshRef.current.computeBoundingSphere();
  }, [data, tempObject, localMatrix]);

  return meshRef;
};

// ============================================================
// INSTANCED TREE COMPONENT
// ============================================================

export interface TreeInstanceData {
  position: [number, number, number];
  scale?: number;
}

// ART E2: goes when E2 is on for good.
const RoundTreeInstances: React.FC<{
  trees: TreeInstanceData[];
}> = React.memo(({ trees }) => {
  const dense =
    useGraphicsStore((state) => state.graphics.enableDenseGroves) && trees === MAIN_EXTERIOR_TREES;
  // Per-tree deterministic variant/rotation/scale jitter, matching SimpleTree.
  // Trees are bucketed by canopy variant: one instancedMesh per variant plus
  // one for trunks, one for branches and three peripheral spray batches
  // (8 draws regardless of tree count).
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const { allTrees, byVariant } = useMemo(() => {
    const all: InstanceData[] = [];
    const buckets: InstanceData[][] = [[], [], []];
    (dense ? denseWoodland() : trees).forEach((t) => {
      const { variant, rotY, jitter } = treeJitterFromPosition(t.position);
      const item: InstanceData = {
        position: groundedTreePosition(t.position, quality),
        matrix: createTreeMatrix(
          groundedTreePosition(t.position, quality),
          (t.scale ?? 1) * jitter,
          rotY
        ),
      };
      all.push(item);
      // No instanceColor on crowns: distance LOD rewrites matrices only, so a
      // per-instance colour would land on the wrong tree after the first swap.
      // Each tree's tone comes from its root position in the crown shader
      // (foliageShading.ts) instead, identically at both levels.
      buckets[variant].push(item);
    });
    return { allTrees: all, byVariant: buckets };
  }, [trees, quality, dense]);

  const trunkRef = useInstances(allTrees.length, allTrees);
  const trunkFarRef = useRef<THREE.InstancedMesh>(null);
  const branchRef = useInstances(allTrees.length, allTrees);
  const trunkMatrices = useMemo(
    () => allTrees.map((tree) => tree.matrix ?? new THREE.Matrix4()),
    [allTrees]
  );
  const trunkNear = useMemo(() => [trunkRef], [trunkRef]);
  const grove = useGroveLod(trunkMatrices, dense);
  const trunkFar = useMemo(() => [trunkFarRef], []);
  useInstanceDistanceLod({
    near: trunkNear,
    mask: grove.mask,
    far: trunkFar,
    matrices: trunkMatrices,
    ...PARK_TRUNK_LOD,
  });
  // The limbs follow the crown's level and have no far form.
  const branchNear = useMemo(() => [branchRef], [branchRef]);
  const noFar = useMemo(() => [], []);
  useInstanceDistanceLod({
    near: branchNear,
    mask: grove.mask,
    far: noFar,
    matrices: trunkMatrices,
    ...PARK_CROWN_LOD,
  });
  const near0Ref = useInstances(byVariant[0].length, byVariant[0]);
  const near1Ref = useInstances(byVariant[1].length, byVariant[1]);
  const near2Ref = useInstances(byVariant[2].length, byVariant[2]);
  const far0Ref = useRef<THREE.InstancedMesh>(null);
  const far1Ref = useRef<THREE.InstancedMesh>(null);
  const far2Ref = useRef<THREE.InstancedMesh>(null);
  const nearRefs = useMemo(() => [near0Ref, near1Ref, near2Ref], [near0Ref, near1Ref, near2Ref]);
  const farRefs = useMemo(() => [far0Ref, far1Ref, far2Ref], []);
  const variantMatrices = useMemo(
    () => byVariant.map((bucket) => bucket.map((tree) => tree.matrix ?? new THREE.Matrix4())),
    [byVariant]
  );
  const near0 = useMemo(() => [near0Ref], [near0Ref]);
  const near1 = useMemo(() => [near1Ref], [near1Ref]);
  const near2 = useMemo(() => [near2Ref], [near2Ref]);
  const far0 = useMemo(() => [far0Ref], []);
  const far1 = useMemo(() => [far1Ref], []);
  const far2 = useMemo(() => [far2Ref], []);
  useInstanceDistanceLod({
    near: near0,
    mask: grove.mask,
    far: far0,
    matrices: variantMatrices[0],
    ...PARK_CROWN_LOD,
  });
  useInstanceDistanceLod({
    near: near1,
    mask: grove.mask,
    far: far1,
    matrices: variantMatrices[1],
    ...PARK_CROWN_LOD,
  });
  useInstanceDistanceLod({
    near: near2,
    mask: grove.mask,
    far: far2,
    matrices: variantMatrices[2],
    ...PARK_CROWN_LOD,
  });
  const crownForm = useMemo(
    () =>
      [0, 1, 2].flatMap((v) => [
        [nearRefs[v], PARK_CROWN_LEVELS[v].near, TREE_FOLIAGE_VARIANTS[v]] as const,
        [farRefs[v], PARK_CROWN_LEVELS[v].far, TREE_FOLIAGE_VARIANTS[v]] as const,
      ]),
    [nearRefs, farRefs]
  );
  useCrownFormTerm(crownForm);

  // Wind-synced shadows: three copies map/alphaTest onto the depth material by
  // itself, but not the vertex sway, so leaves would move under a rigid shadow.
  // Only the proxies cast: the eight-card cage per tree (32 triangles), drawn
  // invisibly in the main pass (BROADLEAF_SHADOW_PROXY). The leaf clouds are
  // drawn in the main pass only, so the shadow cascades no longer redraw
  // every crown's cards.
  const proxy0Ref = useInstances(byVariant[0].length, byVariant[0]);
  const proxy1Ref = useInstances(byVariant[1].length, byVariant[1]);
  const proxy2Ref = useInstances(byVariant[2].length, byVariant[2]);
  const proxyRefs = useMemo(
    () => [proxy0Ref, proxy1Ref, proxy2Ref],
    [proxy0Ref, proxy1Ref, proxy2Ref]
  );
  useLayoutEffect(() => {
    proxyRefs.forEach((ref) => {
      if (ref.current) ref.current.customDepthMaterial = BROADLEAF_DEPTH;
    });
  }, [proxyRefs, byVariant]);

  if (trees.length === 0) return null;

  return (
    <group>
      {grove.capacity > 0 && (
        <instancedMesh
          ref={grove.ref}
          args={[TREE_FOLIAGE_VARIANTS[1], TREE_FOLIAGE_MATERIALS[1], grove.capacity]}
          receiveShadow
        />
      )}
      {/* Idempotent per frame - the village and the farm mount one too, and
          only the first call of any given frame advances the clock. */}
      <WindDriver />
      <instancedMesh
        name="tree-trunks"
        ref={trunkRef}
        args={[TREE_GEOMETRIES.trunk, OAK_BARK, allTrees.length]}
        castShadow
        receiveShadow
      >
        <GeneratedBoundary fallback={null}>
          <GeneratedGeometrySurface
            asset={'parkTrunkUnit'}
            original={TREE_GEOMETRIES.trunk}
            meshRef={trunkRef}
          />
        </GeneratedBoundary>
      </instancedMesh>
      <instancedMesh
        name="tree-trunks-far"
        ref={trunkFarRef}
        args={[TREE_GEOMETRIES.trunkFar, OAK_BARK, allTrees.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        name="parkland-scaffold-branches"
        ref={branchRef}
        args={[TREE_BRANCH_GEOMETRY, OAK_BARK, allTrees.length]}
        castShadow
        receiveShadow
      />
      {/* Leaf-cloud crowns, near and far per habit. The peripheral sprays and
          the generated canopy surfaces are gone from this path: the sprays
          were sized to the cage's inscribed ellipse and sat inside the cloud,
          and the generated surface swaps in a geometry with the cage's
          topology. Both crowns RECEIVE shadow now, so a crown in a building's
          shadow, or a lower mass under an upper one, is no longer lit. */}
      {byVariant.map((bucket, variant) =>
        bucket.length > 0 ? (
          <React.Fragment key={variant}>
            <instancedMesh
              name="tree-canopies"
              ref={nearRefs[variant]}
              args={[PARK_CROWN_LEVELS[variant].near, TREE_FOLIAGE_MATERIALS[1], bucket.length]}
              receiveShadow
            />
            <instancedMesh
              name="tree-canopies-far"
              ref={farRefs[variant]}
              args={[PARK_CROWN_LEVELS[variant].far, TREE_FOLIAGE_MATERIALS[1], bucket.length]}
              receiveShadow
            />
            <instancedMesh
              name="tree-canopy-shadow-proxy"
              ref={proxyRefs[variant]}
              args={[TREE_FOLIAGE_VARIANTS[variant], BROADLEAF_SHADOW_PROXY, bucket.length]}
              castShadow
            />
          </React.Fragment>
        ) : null
      )}
    </group>
  );
});
RoundTreeInstances.displayName = 'RoundTreeInstances';

/** The same places with branching trees standing in them (art entry E2). */
export const BranchingTreeInstances: React.FC<{ trees: TreeInstanceData[] }> = React.memo(
  ({ trees }) => {
    const quality = useGraphicsStore((state) => state.graphics.quality);
    const dense =
      useGraphicsStore((state) => state.graphics.enableDenseGroves) &&
      trees === MAIN_EXTERIOR_TREES;
    const stand = useMemo(
      () =>
        (dense ? denseWoodland() : trees).map(({ position, scale = 1 }) =>
          parkPlace(
            position,
            groundedTreePosition(position, quality),
            scale * treeJitterFromPosition(position).jitter
          )
        ),
      [trees, quality, dense]
    );
    return <TreeStand trees={stand} />;
  }
);
BranchingTreeInstances.displayName = 'BranchingTreeInstances';

export const SimpleTreeInstances: React.FC<{ trees: TreeInstanceData[] }> = React.memo((props) =>
  useArtSwitch('E2') ? <BranchingTreeInstances {...props} /> : <RoundTreeInstances {...props} />
);
SimpleTreeInstances.displayName = 'SimpleTreeInstances';

// ============================================================
// INSTANCED BENCH COMPONENT
// ============================================================

export interface BenchInstanceData {
  position: [number, number, number];
  rotation?: number;
}

const PrimitiveParkBenchInstances: React.FC<{
  benches: BenchInstanceData[];
}> = React.memo(({ benches }) => {
  const count = benches.length;

  const data = useMemo(
    () => benches.map((b) => ({ position: b.position, rotation: b.rotation ?? 0 })),
    [benches]
  );

  const seatRef = useInstances(count, data);
  const backrestRef = useInstances(count, data);
  const leftLegRef = useInstances(count, data);
  const rightLegRef = useInstances(count, data);

  if (count === 0) return null;

  return (
    <group>
      <instancedMesh
        ref={seatRef}
        args={[BENCH_GEOMETRIES.seat, BENCH_MATERIALS.wood, count]}
        castShadow
      />
      <instancedMesh
        ref={backrestRef}
        args={[BENCH_GEOMETRIES.backrest, BENCH_MATERIALS.wood, count]}
        castShadow
      />
      <instancedMesh
        ref={leftLegRef}
        args={[BENCH_GEOMETRIES.leftLeg, BENCH_MATERIALS.metal, count]}
        castShadow
      />
      <instancedMesh
        ref={rightLegRef}
        args={[BENCH_GEOMETRIES.rightLeg, BENCH_MATERIALS.metal, count]}
        castShadow
      />
    </group>
  );
});
PrimitiveParkBenchInstances.displayName = 'PrimitiveParkBenchInstances';

// One material/mesh atlas, instanced across each parkland set. The normalized
// GLB hierarchy carries scale and centring; compose that matrix into every seat.
export function generatedBenchSource(scene: THREE.Object3D): THREE.Mesh {
  const meshes: THREE.Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
  });
  if (meshes.length !== 1 || Array.isArray(meshes[0].material))
    throw new Error('Park bench must contain one shared mesh and material');
  return meshes[0];
}

const GeneratedParkBenchInstances: React.FC<{ benches: BenchInstanceData[]; old?: boolean }> = ({
  benches,
  old = false,
}) => {
  const { scene } = useDracoGLTF(GENERATED_ASSET_PATHS.parkBench);
  const source = useMemo(() => generatedBenchSource(scene), [scene]);
  const geometry = useMemo(
    () => (old ? oldBench(source.geometry) : source.geometry),
    [source, old]
  );
  useLayoutEffect(() => () => void (old && geometry.dispose()), [geometry, old]);
  const ref = useInstances(benches.length, benches, source.matrixWorld);
  useLayoutEffect(() => {
    ref.current?.computeBoundingBox();
    ref.current?.computeBoundingSphere();
  }, [benches, ref]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, source.material, benches.length]}
      castShadow
      receiveShadow
    />
  );
};

export const ParkBenchInstances: React.FC<{ benches: BenchInstanceData[]; old?: boolean }> =
  React.memo(({ benches, old }) =>
    benches.length ? (
      <GeneratedBoundary fallback={<PrimitiveParkBenchInstances benches={benches} />}>
        <GeneratedParkBenchInstances benches={benches} old={old} />
      </GeneratedBoundary>
    ) : null
  );
ParkBenchInstances.displayName = 'ParkBenchInstances';

// ============================================================
// MAIN COMPONENT TREES (absolute positions in FactoryExterior main return)
// ============================================================

// Loose groves frame the village's outer grass verge and the mill approach.
// Kept outside the square, waterways and yard; all use the existing five
// instanced tree batches. Unequal spacing and canopy sizes leave sightlines.
const VALLEY_GROVES = [
  [-174, -98, 22, 11, 36],
  [-119, -93, 9, 8, 12],
  [-71, -198, 45, 18, 82],
  [68, -192, 57, 17, 110],
  [-212, 106, 17, 10, 18],
  [-120, 0, 5, 65, 26],
  [-70, -95, 22, 9, 20],
  [-165, 87, 29, 12, 26],
  [0, -209, 17, 10, 14],
  [-232, 0, 7, 57, 26],
  [-137, -324, 29, 57, 76],
  [94, -323, 31, 60, 84],
  [-20, -410, 86, 8, 72],
  [-88, -267, 33, 17, 40],
  [65, -254, 34, 22, 44],
] as const;

const VILLAGE_GROVE_EXCLUSION = getLandmarkBounds(SITE_LAYOUT.landmarks.village);
const CASTLE = SITE_LAYOUT.landmarks.castle;
// The castle stands at 45 degrees, so its corners reach the half-diagonal.
const CASTLE_CLEAR_RADIUS = (Math.SQRT2 / 2) * Math.max(...CASTLE.footprint) * CASTLE.scale + 2;
const outsideBounds = (
  x: number,
  z: number,
  margin: number,
  bounds: ReturnType<typeof getLandmarkBounds>
): boolean =>
  x < bounds.minX - margin ||
  x > bounds.maxX + margin ||
  z < bounds.minZ - margin ||
  z > bounds.maxZ + margin;

/** Signed distance from (x, z) to a footprint centred on `position`, `along` its local Z. */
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
  // Inverse of three's Y rotation, back into the footprint's own axes.
  const across = Math.abs(dx * Math.cos(rotation) - dz * Math.sin(rotation)) - halfAcross;
  const along = Math.abs(dx * Math.sin(rotation) + dz * Math.cos(rotation)) - halfAlong;
  return Math.hypot(Math.max(across, 0), Math.max(along, 0)) + Math.min(Math.max(across, along), 0);
}

/** Trunk clearance from open water and its walls: root flare plus a dry verge. */
const TRUNK_WATER_CLEARANCE = 2.5;

/**
 * Whether a tree at (x, z) stands clear of the canals, lake, ponds, huts and walks.
 *
 * The woodland filter below knew the river and the painted terrain regions
 * but not these, so a grove seeded across the canal kept five trunks in its
 * water and one stood through the Nissen hut. A crown may overhang water, as
 * a real bank tree does; the TRUNK must stand on the verge. Nothing may grow
 * through a hut, so the whole crown clears it.
 * Working if the live tree audit finds no trunk in water and no crown in a hut.
 */
export function treeSiteClear(x: number, z: number, crownRadius: number): boolean {
  const { canal, canalBranch, lake, ponds, nissenHuts } = SITE_LAYOUT.exteriorFeatures;
  // Each canal wall is 0.5 m of masonry outside the water width.
  for (const { position, length, width, rotation } of [canal, canalBranch])
    if (
      distanceToFootprint(x, z, position, rotation, length / 2, width / 2 + 0.5) <
      TRUNK_WATER_CLEARANCE
    )
      return false;
  // The lake's organic bank reaches 1.2 m beyond its nominal half-size.
  const lakeX = lake.size[0] / 2 + 1.2 + TRUNK_WATER_CLEARANCE;
  const lakeZ = lake.size[1] / 2 + 1.2 + TRUNK_WATER_CLEARANCE;
  if (((x - lake.position[0]) / lakeX) ** 2 + ((z - lake.position[2]) / lakeZ) ** 2 < 1)
    return false;
  for (const { position, radius } of ponds)
    if (Math.hypot(x - position[0], z - position[2]) < radius + 0.5 + TRUNK_WATER_CLEARANCE)
      return false;
  // Nissen huts are 2.5 m-radius half-cylinders along their local Z.
  for (const { position, length, rotation } of nissenHuts)
    if (distanceToFootprint(x, z, position, rotation, length / 2, 2.5) < crownRadius) return false;
  // Nor may a trunk stand in a paved walk: woodland seeds put three of them
  // in the towpath and the footbridge walk.
  if (onRealmWalk(x, z, TRUNK_FOOT_RADIUS)) return false;
  return true;
}

/** Least distance between two woodland trunk centres: their root flares
 * (about 0.55 m by scale) stay apart, so no two boles fuse into one. */
export const WOODLAND_TRUNK_SPACING = 2.2;

/** Keep each tree whose trunk stands clear of every one already kept. The
 * jittered spiral put fourteen pairs of trunks within 0.45-1.9 m. */
function spaceTrunks<T extends TreeInstanceData>(trees: readonly T[], spacing: number): T[] {
  const kept: T[] = [];
  for (const tree of trees)
    if (
      kept.every(
        ({ position }) =>
          Math.hypot(position[0] - tree.position[0], position[2] - tree.position[2]) >= spacing
      )
    )
      kept.push(tree);
  return kept;
}

const ALL_GROVES = [...VALLEY_GROVES, ...FLORA_GROVES];
const woodlandCandidates = (infill: boolean) =>
  ALL_GROVES.flatMap(([x, z, radiusX, radiusZ, count], grove) =>
    Array.from({ length: count }, (_, index) => {
      const seed: [number, number, number] = [
        x + index * 3.7,
        0,
        z + grove * 5.3 + (infill ? 101 : 0),
      ];
      // Break the spiral's regular spacing while retaining the grove envelope.
      const angle =
        index * 2.3999632297 +
        grove * 1.31 +
        (treeSeed(seed, 7) - 0.5) * 0.6 +
        (infill ? Math.PI : 0);
      const radius = Math.sqrt((index + 0.5) / count) * (0.78 + treeSeed(seed, 8) * 0.22);
      const age = treeSeed(seed, 9);
      return {
        position: [
          Math.round((x + Math.cos(angle) * radiusX * radius) * 10) / 10,
          0,
          Math.round((z + Math.sin(angle) * radiusZ * radius) * 10) / 10,
        ] as [number, number, number],
        // Saplings amongst mature trees, rather than one evenly aged plantation.
        scale: age < 0.2 ? 0.7 + age * 1.75 : 1.1 + ((age - 0.2) / 0.8) * 0.75,
        added: infill || grove >= VALLEY_GROVES.length,
      };
    })
  ).filter(({ position, scale, added }) => {
    const [x, , z] = position;
    const crownRadius = 3.1 * scale * treeJitterFromPosition(position).jitter;
    // The groves this pass added (floraPlanting.ts) also keep off the farm, a
    // wider verge off the walks (their hedges stand beside them), and out of
    // every camera's line to its subject. The original groves are unchanged.
    if (
      added &&
      !(
        clearOfFarm(x, z, crownRadius + 2) &&
        !onRealmWalk(x, z, 3.5) &&
        clearOfSightlines(
          x,
          z,
          sampleTerrainGroundHeight(x, z, 128) + 8.6 * scale * 1.1,
          crownRadius
        )
      )
    )
      return false;
    // Test the terrain's own river and road fields. A grove seed may fall on a
    // bank or road verge; rejecting that seed keeps the trunk on undisturbed land.
    const dry =
      getDistanceToRiver(x, z, MILLOS_RIVER_CONFIG) >
      MILLOS_RIVER_CONFIG.width / 2 + MILLOS_RIVER_CONFIG.bankWidth + 3.5;
    return (
      dry &&
      treeSiteClear(x, z, crownRadius) &&
      !inMeadowRow(x, z) &&
      Math.hypot(x, z) + crownRadius < SITE_LAYOUT.world.radius &&
      outsideBounds(x, z, crownRadius, VILLAGE_GROVE_EXCLUSION) &&
      Math.hypot(x - CASTLE.position[0], z - CASTLE.position[2]) >
        CASTLE_CLEAR_RADIUS + crownRadius &&
      MILLOS_TERRAIN_REGIONS.every(
        (region) =>
          region.channel === TerrainChannel.GRASS ||
          signedDistanceToShape(x, z, region.shape) > regionClearance(region) + 3
      )
    );
  });
const WOODLAND_SEEDS: TreeInstanceData[] = woodlandCandidates(false).map(({ position, scale }) => ({
  position,
  scale,
}));

/** Connected woodland opens into the village, castle, river banks and service approaches.
 * Working if the ground-map test keeps every trunk dry and outside the square,
 * and all of the additional crowns remain in the same five instance batches.
 */
export const VALLEY_WOODLAND_TREES: TreeInstanceData[] = spaceTrunks(
  WOODLAND_SEEDS,
  WOODLAND_TRUNK_SPACING
);

export const LANDSCAPE_GROVE_TREES: TreeInstanceData[] = [
  ...VALLEY_WOODLAND_TREES,
  // West belt behind the village, clear of its 70 m footprint at full crown.
  { position: [-235, 0, -48], scale: 1.65 },
  // endStreet: these two stand beside the lane out of the village, not in it.
  { position: LANE_WEST ? [-238.6, 0, -38.5] : [-242, 0, -37], scale: 1.35 },
  { position: LANE_WEST ? [-234, 0, -22] : [-234, 0, -28], scale: 1.8 },
  { position: [-241, 0, -17], scale: 1.2 },
  { position: [-235, 0, 26], scale: 1.55 },
  { position: [-243, 0, 38], scale: 1.8 },
  { position: [-233, 0, 48], scale: 1.3 },
  { position: [-236, 0, 60], scale: 1.6 },
  { position: [-203, 0, -83], scale: 1.5 },
  { position: [-192, 0, -89], scale: 1.85 },
  { position: [-180, 0, -81], scale: 1.3 },
  { position: [-207, 0, 82], scale: 1.75 },
  { position: [-194, 0, 87], scale: 1.35 },
  { position: [-182, 0, 80], scale: 1.65 },
  { position: [-118, 0, 63], scale: 1.55 },
  { position: [-116, 0, 49], scale: 1.25 },
  { position: [-110, 0, 75], scale: 1.6 },
];

// Trees directly in FactoryExterior main component (not inside sub-components)
export const MAIN_EXTERIOR_TREES: TreeInstanceData[] = [
  ...LANDSCAPE_GROVE_TREES,
  // Lines 6452-6458: Additional trees along boundaries
  { position: [-105, 0, 60], scale: 1.3 },
  { position: [-110, 0, 30], scale: 1.1 },
  { position: [-110, 0, 0], scale: 1.2 },
  { position: [-110, 0, -30], scale: 1.0 },
  // Off the visitor car park, whose tarmac starts at x 107.5.
  { position: [101, 0, 34], scale: 1.2 },
  { position: [110, 0, -20], scale: 1.1 },
  { position: [110, 0, -60], scale: 1.3 },
  // Lines 6916-6920: Trees along waterways
  { position: [-160, 0, 70], scale: 1.1 },
  { position: [-160, 0, 30], scale: 0.9 },
  { position: [-160, 0, -10], scale: 1.2 },
  // East of the village cottage at (-165, -50), clear of the canal wall.
  { position: [-158.8, 0, -44], scale: 1.0 },
  { position: [-160, 0, -90], scale: 1.1 },
  // Trees by river, on the dry ground above its 25 m canyon bank. At z -170
  // three stood over the channel itself: 3.6 m down to the bed at x 40, with
  // the -2 m water surface up their trunks. The x 40 tree moved west of the
  // castle rock rather than into it. A fourth, at (74, -189), stood 0.8 m
  // from a trunk of the east river grove, which now plants that bank.
  { position: [-80, 0, -170], scale: 1.3 },
  { position: [-44, 0, -187], scale: 1.0 },
  { position: [2, 0, -194], scale: 1.2 },
  // Lines 6929-6931: Trees by lake. The first two stood at (155, 110) and
  // (160, 135), on the railway's two tracks (constants/railwayLayout.ts); they
  // now grow out of the lineside hedge east of the line, as hedgerow oaks.
  { position: [169.4, 0, 110], scale: 1.0 },
  { position: [171, 0, 136], scale: 1.2 },
  { position: [100, 0, 145], scale: 0.9 },
  // Hedgerow oaks in the crop field's hedges (floraPlanting.ts), kept to the
  // same site rules as every other tree here.
  ...HEDGEROW_TREES.filter(
    ({ position: [x, , z], scale }) =>
      treeSiteClear(x, z, 3.1 * scale) &&
      clearOfSightlines(x, z, sampleTerrainGroundHeight(x, z, 128) + 8.6 * scale * 1.1, 3.1 * scale)
  ).map(({ position, scale }) => ({ position: [...position] as [number, number, number], scale })),
  // The mill yard's planted strips (ART D20).
  ...(artOn('D20') ? YARD_STRIP_TREES : []),
];

// Benches directly in FactoryExterior main component
let denseTrees: TreeInstanceData[] | undefined;
export function denseWoodland(): TreeInstanceData[] {
  if (denseTrees) return denseTrees;
  const original = [...MAIN_EXTERIOR_TREES, ...FRONT_PARKLAND_TREES, ...PARKLAND_TREES];
  const extras = woodlandCandidates(true).filter(({ position: [x, , z] }) =>
    original.every(
      ({ position }) => Math.hypot(x - position[0], z - position[2]) >= WOODLAND_TRUNK_SPACING
    )
  );
  denseTrees = [...MAIN_EXTERIOR_TREES, ...spaceTrunks(extras, WOODLAND_TRUNK_SPACING)];
  return denseTrees;
}

export const MAIN_EXTERIOR_BENCHES: BenchInstanceData[] = [
  // Lines 6906-6908: Benches along paths
  { position: [-157, 0, 20], rotation: Math.PI / 2 },
  // Beside the village lane's mouth, facing the lane. At (-157, -60) it sat
  // across the lane, its knees against the towpath's low wall.
  { position: [-158.5, 0, -62.6], rotation: 0 },
  // The old z=-140 placement floated in the river beneath the northern bridge.
  // At x 3 it then sat half under the footbridge deck's end (x +-3.19 to
  // z -110); x 5.5 seats it beside the bridge, facing the water.
  { position: [5.5, 0, -112], rotation: Math.PI },
];

// ============================================================
// PARKLAND GROUP (at [-85, 0, -110]) - computed absolute positions
// ============================================================

export const PARKLAND_TREES: TreeInstanceData[] = [
  // Group position [-85, 0, -95] - moved further from river bank
  { position: [-90, 0, -92], scale: 1.0 },
  { position: [-81, 0, -97], scale: 0.9 },
  { position: [-85, 0, -89], scale: 1.1 },
];

export const PARKLAND_BENCHES: BenchInstanceData[] = [
  // Moved further from riverbank (was z=-110). At z=-90 it stood against the
  // trunk at (-85, -89); here it sits among the three trees, clear of each.
  // A bench faces +z at rotation 0, so it looked into that trunk with its
  // back to the river; turned, it looks out over the water.
  { position: [-85, 0, -93.5], rotation: Math.PI },
];

// ============================================================
// FRONT-RIGHT PARKLAND (at [75, 0, 100]) - computed absolute positions
// ============================================================

export const FRONT_PARKLAND_TREES: TreeInstanceData[] = [
  // They stood at (67, 95) and (81, 92), where the railway road (D-047) now
  // runs (z 91.25-96.75). Moved south of it, either side of the paddock
  // (x 60-80, north rail z 99), still facing the two benches.
  { position: [55.5, 0, 100], scale: 1.2 },
  { position: [86.5, 0, 99.5], scale: 0.9 },
];

export const FRONT_PARKLAND_BENCHES: BenchInstanceData[] = artOn('endYard')
  ? // On the paving either side of the field gate, looking over the kerb at the paddock.
    [
      { position: [68.7, 0, 88.2], rotation: 0 },
      { position: [80.1, 0, 88.2], rotation: 0 },
    ]
  : // ART endYard: goes when endYard is on for good. Each had a foot through the kerb at z 90.3.
    [
      // Group position [75, 0, 100] + relative positions
      { position: [71, 0, 90], rotation: Math.PI / 6 }, // [-4, 0, -10] relative
      { position: [79, 0, 90], rotation: -Math.PI / 6 }, // [4, 0, -10] relative
    ];
