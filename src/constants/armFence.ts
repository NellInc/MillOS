/**
 * The fence round the arm at the end of the shipping belt (`finFloor`, part 10),
 * in world metres. Drawn by `components/conveyors/armFenceCraft.ts`, solid in
 * `hallWalkingSolids.ts`. The side the forklift works from stays open between two
 * light-curtain posts: the marked walk and FLT01's lane both run along z 42.
 */
import { SACK_ARM_FOOT, SACK_LIFT, SACK_TABLE } from './sackLineLayout';

export const ARM_FENCE = {
  /** West of the arm's post, clear of the vacuum cart that stands at (-19.6, 36.7). */
  westX: -19.12,
  /** Beside the table, on the walk's side of the belt. */
  southZ: 37.2,
  /** Across the walk beside the belt, a step in from the lift's front corner. */
  eastX: -14.9,
  /** Where it ends for the forklift. FLT01's driver walks to it along z 41, just outside. */
  northZ: 40.5,
  height: 1.9,
  half: 0.04,
  /** The gate in the east side, hinged on the light curtain's post. */
  gate: { fromZ: 39.4, toZ: 40.43 },
} as const;

/** The straight runs, each from corner to corner. */
export const ARM_FENCE_RUNS = [
  {
    id: 'west',
    from: [ARM_FENCE.westX, ARM_FENCE.southZ],
    to: [ARM_FENCE.westX, ARM_FENCE.northZ],
  },
  {
    id: 'south',
    from: [ARM_FENCE.westX, ARM_FENCE.southZ],
    to: [SACK_LIFT.minX, ARM_FENCE.southZ],
  },
  { id: 'east', from: [ARM_FENCE.eastX, SACK_LIFT.maxZ], to: [ARM_FENCE.eastX, ARM_FENCE.northZ] },
] as const;

/** The corner between the fence, the table and the arm's post, too tight to turn round in. */
const CORNER = {
  id: 'arm-fence-corner',
  minX: ARM_FENCE.westX - ARM_FENCE.half,
  maxX: SACK_TABLE.minX,
  minZ: ARM_FENCE.southZ - ARM_FENCE.half,
  maxZ: SACK_ARM_FOOT.z - SACK_ARM_FOOT.half + 0.1,
} as const;

export const armFenceSolids = () => [
  CORNER,
  ...ARM_FENCE_RUNS.map(({ id, from, to }) => ({
    id: `arm-fence-${id}`,
    minX: from[0] - ARM_FENCE.half,
    maxX: to[0] + ARM_FENCE.half,
    minZ: from[1] - ARM_FENCE.half,
    maxZ: to[1] + ARM_FENCE.half,
  })),
];
