/**
 * Where the leaves lie in autumn (E17): a skirt under every tree that sheds, and
 * under one in five a heap that somebody raked together beside it. Nothing lies on
 * water: a skirt by the bank stops where the bank does.
 */
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { sampleLakeBankHeight, sampleLakeBasinHeight } from '../terrain/lakeBasin';
import {
  getDistanceToRiver,
  MILLOS_RIVER_CONFIG,
  sampleTerrainGroundHeight,
} from '../terrain/splatMapGenerator';
import { treeSeed } from '../scenery/treeForms';
import type { TreeKind } from '../scenery/valleyTrees/treeKinds';

export interface LitterPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Half extent of the skirt, metres. */
  readonly reach: number;
  /** Fall of the ground, metres a metre, along x and z. */
  readonly slope: readonly [number, number];
  readonly kind: TreeKind;
  /** A heap's height, metres; 0 for a skirt. */
  readonly heap: number;
  /** A long one against a wall: the way it runs, radians from x, and how far out it lies. */
  readonly drift?: { readonly angle: number; readonly out: number };
}

/** Open water, and the banks that drop to it. */
export function litterDry(x: number, z: number): boolean {
  const { canal, canalBranch, ponds } = SITE_LAYOUT.exteriorFeatures;
  for (const { position, length, width } of [canal, canalBranch])
    if (Math.abs(x - position[0]) < width / 2 + 0.7 && Math.abs(z - position[2]) < length / 2 + 0.7)
      return false;
  for (const { position, radius } of ponds)
    if (Math.hypot(x - position[0], z - position[2]) < radius + 0.6) return false;
  if (sampleLakeBasinHeight(x, z) !== undefined || sampleLakeBankHeight(x, z) !== undefined)
    return false;
  return getDistanceToRiver(x, z, MILLOS_RIVER_CONFIG) > MILLOS_RIVER_CONFIG.width / 2 + 5;
}

/** The hall's own floor and its docks are swept. */
function indoors(x: number, z: number, reach: number) {
  const { minX, maxX, minZ, maxZ } = SITE_LAYOUT.factory.bounds;
  return x > minX - reach && x < maxX + reach && z > minZ - reach && z < maxZ + reach;
}

const RING = 8;
/** The widest skirt about a place that touches no water, up to `most`. */
export function dryReach(x: number, z: number, most: number): number {
  if (!litterDry(x, z)) return 0;
  for (let share = 1; share > 0.1; share -= 0.08) {
    let dry = true;
    for (let k = 0; dry && k < RING; k++) {
      const a = (k / RING) * Math.PI * 2;
      for (let out = 0.5; dry && out <= 1; out += 0.25)
        dry = litterDry(
          x + Math.cos(a) * most * share * out * 1.1,
          z + Math.sin(a) * most * share * out * 1.1
        );
    }
    if (dry) return most * share;
  }
  return 0;
}

/** A tree's litter: its skirt, and its heap if it has one. `crown` is the crown's reach. */
export function litterUnder(
  tree: { x: number; y: number; z: number; kind: TreeKind; crown: number },
  segments: number
): LitterPlace[] {
  const { x, y, z, kind, crown } = tree;
  const reach = dryReach(x, z, crown * 1.35 + 0.8);
  if (reach < 0.8 || indoors(x, z, reach)) return [];
  const rise = (dx: number, dz: number) =>
    sampleTerrainGroundHeight(x + dx, z + dz, segments) -
    sampleTerrainGroundHeight(x - dx, z - dz, segments);
  const slope = [rise(1.5, 0) / 3, rise(0, 1.5) / 3] as const;
  // The railway's mound is not in the terrain: what stands on it stands on a slope unknown here.
  if (Math.abs(sampleTerrainGroundHeight(x, z, segments) - y) > 0.35) return [];
  // On a steep bank a flat skirt would hang in the air at one side.
  if (Math.hypot(...slope) > 0.35) return [];
  const places: LitterPlace[] = [{ x, y, z, reach, slope, kind, heap: 0 }];
  const at = [x, 0, z] as const;
  if (reach > 2 && treeSeed(at, 61) < 0.2) {
    const a = treeSeed(at, 62) * Math.PI * 2;
    const size = 0.75 + treeSeed(at, 63) * 0.5;
    // Clear of the bole: raked against it, it lay over the bark like a sheet.
    const off = 0.6 + size * 1.25;
    const hx = x + Math.cos(a) * off,
      hz = z + Math.sin(a) * off;
    if (litterDry(hx, hz))
      places.push({
        x: hx,
        y: y + slope[0] * (hx - x) + slope[1] * (hz - z),
        z: hz,
        reach: size,
        slope,
        kind,
        heap: size * (0.26 + treeSeed(at, 64) * 0.12),
      });
  }
  return places;
}
