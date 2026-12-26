/**
 * Which kind of tree stands where, and how big (art entry E2).
 *
 * The valley's planting lists give a place, a size and at most "oak" or
 * "birch". The kind follows from the place (willows by water, limes and rowans
 * among houses, oaks and beeches in the woods) and from the shape the list
 * allows: a tall narrow place takes a birch, a broad one an oak. Everything is
 * worked out from the position, so a tree is the same tree in every session.
 */

import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { getDistanceToRiver, MILLOS_RIVER_CONFIG } from '../../terrain/splatMapGenerator';
import { treeSeed } from '../treeForms';
import type { TreeKind } from './treeKinds';

/** One tree in a stand, in the stand's own frame. */
export interface StandTree {
  readonly position: readonly [number, number, number];
  /** Greatest reach of its crown and its height, metres. Read when `kind` is not given. */
  readonly reach?: number;
  readonly height?: number;
  /** What the planting list says it is. */
  readonly type?: 'oak' | 'birch';
  /** A tree somebody chose: this kind, at this scale and turn. */
  readonly kind?: TreeKind;
  readonly scale?: readonly [number, number, number];
  readonly yaw?: number;
}

export interface PlacedTree {
  readonly kind: TreeKind;
  readonly scale: readonly [number, number, number];
  readonly yaw: number;
}

/** Reach and height of each kind at full size, metres (`treeKinds.test.ts` holds them to the models). */
export const KIND_SIZE: Record<TreeKind, readonly [reach: number, height: number]> = {
  oak: [6.5, 9],
  oakOld: [8.7, 10.6],
  beech: [4.5, 10.9],
  birch: [2.5, 8.8],
  birchTall: [2.7, 9.5],
  willow: [5.3, 8.8],
  apple: [3.6, 4.6],
  rowan: [3.3, 7.1],
  lime: [3.9, 9.2],
  pollard: [2, 5.7],
};

export type Habitat = 'water' | 'village' | 'farm' | 'wood';

const LIKES: Record<Habitat, Partial<Record<TreeKind, number>>> = {
  water: { willow: 5, birch: 2, birchTall: 1.5, lime: 1, rowan: 1 },
  village: { lime: 4, beech: 2, rowan: 2.5, birch: 1.5, oak: 1.5 },
  farm: { oak: 3, apple: 2, lime: 1.5, rowan: 2, birch: 1 },
  wood: { oak: 5, oakOld: 1.5, beech: 3, birch: 2.2, birchTall: 1.8, lime: 1.4, rowan: 1.4 },
};
const BIRCHES: Partial<Record<TreeKind, number>> = { birch: 1, birchTall: 1 };

const flatDistance = (x: number, z: number, at: readonly number[], size: readonly number[]) =>
  Math.hypot(
    Math.max(0, Math.abs(x - at[0]) - size[0] / 2),
    Math.max(0, Math.abs(z - at[2]) - size[1] / 2)
  );

/** What grows at a place: by the river, lake or canal, among the houses, on the farm, or in the woods. */
export function habitatAt(x: number, z: number): Habitat {
  const { lake } = SITE_LAYOUT.exteriorFeatures;
  if (
    getDistanceToRiver(x, z, MILLOS_RIVER_CONFIG) < MILLOS_RIVER_CONFIG.width / 2 + 12 ||
    flatDistance(x, z, lake.position, lake.size) < 14 ||
    (Math.abs(x + 145) < 18 && Math.abs(z) < 98)
  )
    return 'water';
  const { village, farm } = SITE_LAYOUT.landmarks;
  if (Math.hypot(x - village.position[0], z - village.position[2]) < 72) return 'village';
  if (Math.hypot(x - farm.position[0], z - farm.position[2]) < 60) return 'farm';
  return 'wood';
}

/**
 * The kind for a place: its habitat's likings, each weighed by how well the
 * kind's own proportions fit the reach and height asked for.
 */
export function placeTree(tree: StandTree, x: number, z: number): PlacedTree {
  const at = [x, 0, z] as const;
  const yaw = tree.yaw ?? treeSeed(at, 21) * Math.PI * 2;
  if (tree.kind) return { kind: tree.kind, scale: tree.scale ?? [1, 1, 1], yaw };
  const reach = tree.reach ?? 3,
    height = tree.height ?? 8;
  const likes = tree.type === 'birch' ? BIRCHES : LIKES[habitatAt(x, z)];
  let total = 0;
  const odds = Object.entries(likes).map(([name, liking]) => {
    const kind = name as TreeKind;
    const [r, h] = KIND_SIZE[kind];
    const misfit = Math.log(height / reach / (h / r));
    // A kind that would have to shrink to a sapling loses most of its odds.
    const size = Math.min(1, scaleFor(kind, reach, height) / 0.62);
    // One that cannot be small enough for the place has none to speak of.
    const room = KIND_SIZE[kind][0] * SMALLEST > reach * 1.45 + 0.4 ? 1e-6 : 1;
    const share = liking * Math.exp(-2.2 * misfit * misfit) * size ** 4 * room;
    total += share;
    return [kind, share] as const;
  });
  let pick = treeSeed(at, 22) * total;
  let kind = odds[0][0];
  for (const [name, share] of odds) {
    kind = name;
    pick -= share;
    if (pick <= 0) break;
  }
  const size = scaleFor(kind, reach, height);
  // No two the same: a little taller or squatter, and a little out of round.
  const tall = size * (0.93 + treeSeed(at, 23) * 0.16);
  const wide = 0.95 + treeSeed(at, 24) * 0.1;
  return { kind, scale: [size * wide, tall, size * (2 - wide)], yaw };
}

/** No tree is drawn smaller than this share of its full size: its leaves would look wrong. */
const SMALLEST = 0.42;

/** Scale that comes nearest the reach and height asked for, never far past the reach. */
function scaleFor(kind: TreeKind, reach: number, height: number) {
  const [r, h] = KIND_SIZE[kind];
  const fair = Math.sqrt((reach / r) * (height / h));
  return Math.min(1.35, Math.max(SMALLEST, Math.min(fair, (reach * 1.2 + 0.4) / r)));
}
