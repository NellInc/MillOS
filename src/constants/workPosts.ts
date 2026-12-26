/**
 * WHERE PEOPLE WORK (art entry C1): each hall post stands within arm's reach of
 * one real thing.
 *
 * The stands used to be on the bare floor beside the raised machine pads, three
 * metres from the machine. Here the mill hands step up on to the pad and stand at
 * their machine, the packing crew stand at the scale, the sack table and the
 * reject table, the supervisor has a desk and the end of a barrier, and the
 * rounds have an instrument post at each stop. Plain data, in world metres: the
 * walking routes, the jobs (`workers/postJobs.ts`), the drawn posts
 * (`work/workPostGeometry.ts`) and the tests all read one set of numbers.
 *
 * Working if `hallRoutes` walks every way with C1 on, and `postJobs.test.ts`
 * finds every grip within reach of its stand.
 */
import { artOn } from '../runtime/artSwitches';
import { BAKER_STAND, LOAF_ON } from './loafPlaces';
import type { Vec3Tuple } from './siteLayout';

/** Read once, as a page loads: whether people stand at their work. */
export const WORK_POSTS_ON = artOn('C1');

const PAD = 0.16;
const PI = Math.PI;

export interface WorkPost {
  readonly stand: Vec3Tuple;
  readonly facing: number;
}

/** At a bank's front, 0.44 m from the setting wheel's rim, the plinth clear of the toes. */
const MILL_STAND_Z = 31.32;
export const WORK_POSTS = {
  /** Between the controls and the right-hand setting wheel of rm-101's middle machine. */
  millWest: { stand: [-23.4, PAD, MILL_STAND_Z], facing: PI },
  /** The other way about at rm-104: the wheel on the left, the controls on the right. */
  millEast: { stand: [17.4, PAD, MILL_STAND_Z], facing: PI },
  /** Before the controls of rm-102, which lean out over the middle machine: a hand's breadth
   * further off than the operators stand, or the cabinet is in her face. */
  engineer: { stand: [-10, PAD, MILL_STAND_Z + 0.15], facing: PI },
  /** At the reject table east of PACK LINE 3, with its sack across it. */
  quality: { stand: [11.3, PAD, -10.62], facing: PI },
  /** At the platform scale west of PACK LINE 1. */
  packing: { stand: [-11.65, PAD, -10.62], facing: PI },
  /** At the table of empty sacks between PACK LINES 2 and 3. */
  packingQuiet: { stand: [3.9, PAD, -10.83], facing: PI },
  /** At the shift desk, and at the end of the west barrier, looking over the mills, 0.6 m
   * clear of the way down the west side (x -31.1). */
  shiftDesk: { stand: [-33, 0, 8], facing: -PI / 2 },
  barrier: { stand: [-30.48, 0, 26.9], facing: PI / 2 },
  /** The baker, up at the counter in front of the bakery (village x 15.1). */
  // ART C13: the street side goes when C13 is on for good.
  counter: LOAF_ON ? BAKER_STAND : { stand: [-174.9, 0, 6.8], facing: PI / 2 },
} as const satisfies Record<string, WorkPost>;

const PAD_STANDS = Object.values(WORK_POSTS)
  .map(({ stand }) => stand)
  .filter(([, y]) => y === PAD);
/**
 * How surely somebody whose feet are at (x, y, z) stands on the pad of one of these machines:
 * 1 at the post, 0 from 0.6 m off, so that what hangs on it comes and goes softly.
 */
export function onWorkPad(x: number, y: number, z: number): number {
  if (Math.abs(y - PAD) > 0.01) return 0;
  let away = 0.6;
  for (const [px, , pz] of PAD_STANDS) away = Math.min(away, Math.hypot(x - px, z - pz));
  return Math.min(1, (0.6 - away) / 0.3);
}

/** The sack that stands on the platform scale: its foot, on the plate. */
export const SCALE_SACK = { x: -11.65, y: 0.325, z: -11.15 } as const;

/** The sack the tester samples, lying along the reject table: its middle, and its share of full size. */
export const SAMPLED_SACK = { x: 11.37, y: 1.1375, z: -11.36, scale: 0.78 } as const;
/** The two piles of empty sacks: the middle of each one's top. */
export const EMPTY_PILES = [
  [3.66, 1.471, -11.6],
  [4.14, 1.471, -11.6],
] as const;

/** The supervisor's desk: the middle of its foot. Its top slopes down towards the stand. */
export const SHIFT_DESK = { x: -33.66, z: 8, halfX: 0.24, halfZ: 0.4, top: 1.04 } as const;

/**
 * The rounds' instrument posts: eight, across from the eight stops on the two
 * walkways (`millCommute.ts`, x 35.95). The foot stands outside the green lane and
 * the head reaches in over it, so that a wheelchair rolls up with room for the feet.
 */
export const ROUND_LANE = 35.95;
export const ROUND_POST = { x: 35.02, half: 0.13, height: 1.42 } as const;
/** The two stops of a round's lap, near and far. The relief's near one was at z -24, on the
 * marked walk to the accessible WC, where a post would stand in the way. In the west the
 * receiving forklift turns the corner at (-35, -22), and the side door's way out ends at z -18. */
export const ROUND_STOPS = {
  round: [18, 30],
  relief: [WORK_POSTS_ON ? -22 : -24, -12],
  reliefWest: [WORK_POSTS_ON ? -16.5 : -24, -12],
} as const;
export const roundStops = (side: number, relief: boolean) =>
  ROUND_STOPS[!relief ? 'round' : side < 0 ? 'reliefWest' : 'relief'];
export const ROUND_POSTS = ([-1, 1] as const).flatMap((side) =>
  [...roundStops(side, false), ...roundStops(side, true)].map((z) => ({
    id: `round-post-${side < 0 ? 'west' : 'east'}-${z}`,
    side,
    z,
  }))
);

/** What the drawn posts take from the floor: whoever walks or drives there meets it. */
export const WORK_POST_SOLIDS: readonly {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}[] = WORK_POSTS_ON
  ? [
      {
        id: 'shift-desk',
        minX: SHIFT_DESK.x - SHIFT_DESK.halfX,
        maxX: SHIFT_DESK.x + SHIFT_DESK.halfX,
        minZ: SHIFT_DESK.z - SHIFT_DESK.halfZ,
        maxZ: SHIFT_DESK.z + SHIFT_DESK.halfZ,
        minY: 0,
        maxY: 1.2,
      },
      ...ROUND_POSTS.map(({ id, side, z }) => ({
        id,
        minX: side * ROUND_POST.x - ROUND_POST.half,
        maxX: side * ROUND_POST.x + ROUND_POST.half,
        minZ: z - ROUND_POST.half,
        maxZ: z + ROUND_POST.half,
        minY: 0,
        maxY: ROUND_POST.height,
      })),
    ]
  : [];

/** The front edges of the milling pad and the packing pad (`hallFloor.ts`). */
const PAD_EDGES = [33.5, -7.5] as const;
/** The two points at which a way to a stand climbs its pad's edge, the one on the pad first. */
export function padSteps([x, y, z]: Vec3Tuple): Vec3Tuple[] {
  if (y === 0) return [];
  const edge = PAD_EDGES[z > 0 ? 0 : 1];
  return [
    [x, PAD, edge - 0.1],
    [x, 0, edge + 0.35],
  ];
}
/** Round the crash hoop at the pad's corner, on the way to the scale. */
export const SCALE_WAY: readonly Vec3Tuple[] = [
  [-11.3, PAD, -8.9],
  [-11.3, PAD, -7.6],
  [-11.3, 0, -7.15],
];
