import { landmarkLocalToWorld, SITE_LAYOUT } from '../../constants/siteLayout';
import type { TreeInstance } from '../scenery/InstancedFoliage';

/**
 * Shared tree coordinates for landmark sub-scenes (`FarmArea` and `VillageArea`)
 * plus standalone lake trees in `FactoryExterior`, kept in a lightweight data
 * module so `ProcFloraDressing` and unit tests can enforce minimum tree-to-tree
 * clearance without pulling heavy Three.js scene modules into the exterior graph.
 */

/** Five conifers in farm-local coordinates (group at [75, 0, 120], rotated PI about Y). */
export const FARM_TREES: readonly TreeInstance[] = [
  { position: [-32, 0, -20], scale: 1.2, type: 'pine' },
  { position: [28, 0, -12], scale: 1.2, type: 'pine' },
  { position: [-35, 0, 25], scale: 1.2, type: 'pine' },
  { position: [32, 0, 22], scale: 1.2, type: 'pine' },
  { position: [-28, 0, -25], scale: 1.2, type: 'pine' },
];

/** Seven trees in village-local coordinates (group at [-190, 0, 0]). */
export const VILLAGE_TREES: readonly TreeInstance[] = [
  { position: [-30, 0, -55], scale: 1.2, type: 'oak' },
  // At z -60 it stood in the lane to the towpath (village-local z -59).
  { position: [27, 0, -63], scale: 1.0, type: 'birch' },
  { position: [-30, 0, 55], scale: 1.3, type: 'oak' },
  { position: [30, 0, 65], scale: 1.1, type: 'oak' },
  { position: [-30, 0, 0], scale: 0.9, type: 'birch' },
  { position: [30, 0, 20], scale: 1.2, type: 'oak' },
  { position: [-30, 0, 25], scale: 1.0, type: 'birch' },
];

/** World-space [x, z] positions of all Farm, Village, and Lake standalone trees. */
export function getLandmarkTreeWorldXZ(): readonly (readonly [number, number])[] {
  const { farm, village } = SITE_LAYOUT.landmarks;
  const { lake } = SITE_LAYOUT.exteriorFeatures;
  const [lakeX, , lakeZ] = lake.position;
  const [lakeW, lakeH] = lake.size;

  const points: [number, number][] = [];
  for (const tree of FARM_TREES) {
    const [wx, , wz] = landmarkLocalToWorld(farm, tree.position);
    points.push([wx, wz]);
  }
  for (const tree of VILLAGE_TREES) {
    const [wx, , wz] = landmarkLocalToWorld(village, tree.position);
    points.push([wx, wz]);
  }
  // Standalone SimpleTree willows flanking the lake in FactoryExterior.tsx.
  points.push([lakeX - lakeW / 2 - 5, lakeZ + 6]);
  points.push([lakeX + lakeW / 3, lakeZ + lakeH / 2 + 6]);
  return points;
}
