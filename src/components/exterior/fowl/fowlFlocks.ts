/**
 * Who lives on which water of the valley, and the way each flock goes (art entry G5).
 * World metres. The places were fitted to a plan of everything that stands in, floats
 * on or edges the five waters; `fowlCourse.test.ts` walks every bird through its day
 * and holds it clear of those things and of the others.
 */
import { LAKE_BASIN } from '../../terrain/lakeBasin';
import { sampleWalkingGroundHeight } from '../../../utils/stepFreeNavigation';
import { layCourse, type FowlBird, type FowlCourse, type FowlPoint } from './fowlCourse';
import type { FeastPlace } from './fowlFeast';
import { FOWL_PLANS, type FowlKind } from './fowlShape';

export type FowlWater = 'canal' | 'lake' | 'west' | 'east' | 'village';

export interface FowlFlockPlan {
  readonly water: FowlWater;
  readonly birds: readonly FowlBird[];
  /** Level of the water they swim on. */
  readonly level: number;
}

const CANAL = 0.15,
  POND = 0.15,
  VILLAGE = 0.35;

/** The planks the village's ducks climb out on: centre, half length and width, top, turn. */
export const LOAFING_RAFT = {
  x: -168.55,
  z: 25.95,
  long: 0.72,
  wide: 0.36,
  // Its two logs lie more than half under.
  top: VILLAGE + 0.055,
  yaw: 2.84,
} as const;

/** The raft under a duck's feet: planks, and a cleated board into the water at each end. */
function raftHeight(x: number, z: number): number {
  const { x: cx, z: cz, long, wide, top, yaw } = LOAFING_RAFT;
  const along = Math.abs((x - cx) * Math.sin(yaw) + (z - cz) * Math.cos(yaw)),
    beside = Math.abs((x - cx) * Math.cos(yaw) - (z - cz) * Math.sin(yaw));
  return top - Math.max(0, along - long) * 0.62 - Math.max(0, beside - wide) * 1.5;
}

/** Clear water by the feeding platform of the village's pond, reached from the raft. */
export const FEAST_PLACE: FeastPlace = { x: -167.2, z: 26.15, gate: [-168.55, 25.95] };

type Who = readonly [kind: FowlKind, ahead: number, side: number, lag?: number, stray?: number];
let number = 0;
const flock = (course: FowlCourse, who: readonly Who[]): FowlBird[] =>
  who.map(([kind, ahead, side, lag = 0, stray = 0], rank) => ({
    kind,
    course,
    who: ++number,
    rank,
    lag,
    ahead,
    side,
    stray,
    stand: FOWL_PLANS[kind].stand,
  }));

/** The same round begun at another of its places: a second party half a round away. */
const from = (points: readonly FowlPoint[], i: number) => [
  ...points.slice(i),
  ...points.slice(0, i),
];

const VILLAGE_ROUND: readonly FowlPoint[] = [
  { x: -168.55, z: 25.95, stop: 22, acts: ['preen', 'rest'] },
  { x: -168.42, z: 24.9 },
  { x: -168.33, z: 23.9 },
  { x: -167.75, z: 23.1 },
  { x: -168.3, z: 22.35, stop: 9, acts: ['dip', 'rest'] },
  { x: -170.2, z: 21.85, stop: 15, acts: ['upend', 'dip'] },
  { x: -171.1, z: 22.6 },
  { x: -171.25, z: 23.6 },
  { x: -172.1, z: 24.3 },
  { x: -173.3, z: 24.7, stop: 20, acts: ['rest', 'preen'] },
  { x: -173.25, z: 25.7 },
  { x: -172.2, z: 26.2 },
  { x: -170.5, z: 26.7, stop: 8, acts: ['dip', 'watch'] },
  { x: -169.4, z: 27.05 },
  { x: -168.95, z: 26.95 },
];

/** A ring of `n` places round a pond, with what is done at some of them. */
const ring = (
  [cx, cz]: readonly [number, number],
  r: number,
  n: number,
  begin: number,
  stops: Readonly<Record<number, Omit<FowlPoint, 'x' | 'z'>>>
): FowlPoint[] =>
  Array.from({ length: n }, (_, i) => {
    const a = begin + (i / n) * Math.PI * 2;
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, ...stops[i] };
  });

const lakeGround = (x: number, z: number) => sampleWalkingGroundHeight(x, z, 128);

function plan(): FowlFlockPlan[] {
  number = 0;
  const canal = { level: CANAL, rise: 5.1, bed: 20.9 },
    lake = { level: LAKE_BASIN.waterLevel, rise: 4.95, bed: 20.85 },
    pond = { level: POND, rise: 5.3, bed: 20.6 },
    village = { level: VILLAGE, rise: 5.4, bed: 20.7, ground: raftHeight, pace: 0.23 };
  const west = [-125, 105] as const;
  return [
    {
      water: 'canal',
      level: CANAL,
      birds: [
        // Up along the towpath and back by the wharf: their own quiet water (E8).
        ...flock(
          layCourse({
            ...canal,
            pace: 0.38,
            points: [
              { x: -142.5, z: -14, stop: 9, acts: ['preen', 'watch'] },
              { x: -141.9, z: -22 },
              { x: -141.9, z: -30 },
              { x: -143.2, z: -34.6 },
              { x: -145.2, z: -35.9 },
              { x: -147.2, z: -34.6 },
              { x: -148.4, z: -30, stop: 11, acts: ['dip', 'upend'] },
              { x: -148.3, z: -20 },
              { x: -148.3, z: -10 },
              { x: -147.2, z: -5 },
              { x: -145.2, z: -3.6 },
              { x: -143.2, z: -5 },
            ],
          }),
          [
            ['swan', 0, 0, 0, 0.12],
            // Two lengths behind and to the outside: any closer, they read as one bird from the path.
            ['swan', -3.1, -0.7, 2.4, 0.2],
          ]
        ),
        // Three mallards about the footbridge, on its lock side.
        ...flock(
          layCourse({
            ...canal,
            pace: 0.27,
            points: [
              { x: -142.4, z: -44.4, stop: 14, acts: ['rest', 'preen', 'dip'] },
              { x: -142.7, z: -41.9 },
              { x: -144.6, z: -40.6, stop: 22, acts: ['upend', 'dip', 'upend'] },
              { x: -147, z: -41 },
              { x: -148.3, z: -43 },
              { x: -148, z: -45.6, stop: 9, acts: ['dip', 'upend', 'rest'] },
              { x: -146.2, z: -47 },
              { x: -143.9, z: -46.6 },
            ],
          }),
          [
            ['drake', 0, 0, 0, 0.08],
            ['hen', -0.85, 0.3, 0.9, 0.1],
            ['hen', -1.6, -0.25, 1.7, 0.1],
          ]
        ),
      ],
    },
    {
      water: 'lake',
      level: LAKE_BASIN.waterLevel,
      birds: [
        ...flock(
          layCourse({
            ...lake,
            rounds: 9,
            pace: 0.37,
            points: [
              { x: 131.6, z: 120.4, stop: 9, acts: ['preen', 'watch'] },
              { x: 131.4, z: 115.6 },
              { x: 127.6, z: 111.4 },
              { x: 121.4, z: 109.7 },
              { x: 115.6, z: 111.7 },
              { x: 113.2, z: 116.2 },
              { x: 108.4, z: 118.8 },
              { x: 104.6, z: 122.4, stop: 10, acts: ['dip', 'upend'] },
              { x: 107.4, z: 126.4 },
              { x: 112.6, z: 128.9 },
              { x: 119.8, z: 126.9 },
              { x: 126.4, z: 124.2 },
            ],
          }),
          [
            ['swan', 0, 0, 0, 0.14],
            ['swan', -3.2, 0.95, 2.6, 0.22],
          ]
        ),
        ...flock(
          layCourse({
            ...lake,
            // Half an hour behind the swans: so the two never meet where their ways cross.
            rise: lake.rise + 0.56,
            bed: lake.bed + 0.56,
            rounds: 9,
            pace: 0.27,
            ground: lakeGround,
            points: [
              { x: 135.3, z: 121.55, stop: 12, acts: ['rest', 'dip', 'preen'] },
              // Out through the gap in the reeds before the bench, and in again beside it.
              { x: 136.7, z: 121.95 },
              { x: 138.05, z: 122.2, stop: 22, acts: ['preen', 'watch', 'rest'] },
              { x: 137.95, z: 122.72 },
              { x: 136.8, z: 122.85 },
              { x: 135.9, z: 124.25 },
              { x: 133.9, z: 124.45 },
              { x: 132.6, z: 123.2 },
              { x: 132.9, z: 119.6 },
              { x: 133.6, z: 116.4, stop: 21, acts: ['upend', 'dip', 'upend'] },
              { x: 130.6, z: 113.4 },
              { x: 127.2, z: 113.2 },
              { x: 124.6, z: 115.4, stop: 9, acts: ['dip', 'upend', 'dip'] },
              { x: 124.8, z: 119 },
              { x: 127.4, z: 121.4 },
              { x: 131, z: 121.7 },
            ],
          }),
          [
            ['drake', 0, 0, 0, 0.06],
            ['hen', -0.75, 0.25, 0.8, 0.06],
            ['drake', -1.45, -0.2, 1.6, 0.06],
          ]
        ),
        // The white geese graze the lawn the path from the mill comes down to.
        ...flock(
          layCourse({
            ...lake,
            rise: 5.6,
            bed: 20.3,
            pace: 0.33,
            ground: lakeGround,
            points: [
              // Between the loosestrife (x 114) and the feather grass (121, 102.7).
              { x: 117.2, z: 104, stop: 16, acts: ['preen', 'watch', 'graze', 'rest'] },
              { x: 119.8, z: 104.1, stop: 24, acts: ['graze', 'graze', 'watch', 'graze'] },
              { x: 123.6, z: 104.2, stop: 26, acts: ['graze', 'watch', 'graze', 'graze'] },
              { x: 125.9, z: 104.8 },
              { x: 124.8, z: 105.7 },
              { x: 121.6, z: 105.6, stop: 25, acts: ['watch', 'graze', 'graze', 'preen'] },
              { x: 118.4, z: 105.6, stop: 12, acts: ['graze', 'graze', 'preen', 'watch'] },
              { x: 116.2, z: 105.5 },
              { x: 115.5, z: 104.8 },
              { x: 116, z: 104.2 },
            ],
          }),
          [
            ['goose', 0, 0, 0, 0.1],
            ['goose', -1.05, 0.2, 0.7, 0.1],
            ['goose', -2.0, -0.2, 1.2, 0.1],
            ['goose', -3.05, 0.12, 2, 0.1],
          ]
        ),
      ],
    },
    {
      water: 'west',
      level: POND,
      birds: [
        ...flock(
          layCourse({
            ...pond,
            pace: 0.28,
            points: ring(west, 5.9, 9, 0.9, {
              0: { stop: 10, acts: ['rest', 'preen'] },
              3: { stop: 12, acts: ['upend', 'dip'] },
              6: { stop: 14, acts: ['dip', 'upend'] },
            }),
          }),
          [
            ['drake', 0, 0, 0, 0.06],
            ['hen', -0.8, 0.15, 0.7, 0.06],
          ]
        ),
      ],
    },
    {
      water: 'east',
      level: POND,
      birds: flock(
        layCourse({
          ...pond,
          pace: 0.25,
          points: [
            { x: 118.6, z: -80.4 },
            { x: 118.15, z: -82.2 },
            { x: 116.5, z: -83.55, stop: 20, acts: ['upend', 'dip'] },
            { x: 114.2, z: -83.75 },
            { x: 112.8, z: -82.75 },
            { x: 111.05, z: -81.4, stop: 9, acts: ['dip', 'preen'] },
            { x: 110.95, z: -79.8 },
            { x: 111.6, z: -78 },
            { x: 113, z: -76.9, stop: 12, acts: ['preen', 'rest'] },
            { x: 115, z: -76.5 },
            { x: 117.2, z: -76.9 },
            { x: 118.4, z: -78.4 },
          ],
        }),
        [
          ['drake', 0, 0, 0, 0.03],
          ['hen', -0.85, 0.1, 0.8, 0.03],
        ]
      ),
    },
    {
      water: 'village',
      level: VILLAGE,
      birds: [
        ...flock(layCourse({ ...village, points: VILLAGE_ROUND }), [
          ['white', 0.38, 0.06],
          ['white', -0.4, -0.06, 0.3],
        ]),
        ...flock(layCourse({ ...village, points: from(VILLAGE_ROUND, 9) }), [
          ['white', 0.38, 0.05],
          ['white', -0.42, -0.08, 0.3],
        ]),
      ],
    },
  ];
}

let plans: FowlFlockPlan[] | undefined;
/** Laid out once, when somebody first asks. */
export const fowlFlocks = (): readonly FowlFlockPlan[] => (plans ??= plan());
export const flockOf = (water: FowlWater): FowlFlockPlan =>
  fowlFlocks().find((flock) => flock.water === water)!;
