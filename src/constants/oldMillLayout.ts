/**
 * Where the old mill's iron stands (art report B20): the spiral stair at the
 * west end of the sifter gallery, and the stones, line shaft and engine
 * flywheel kept in the bay at its foot. World metres, no three.js. The
 * drawings, the walker, the walls and the tests all read these numbers.
 *
 * The stair is at the end away from the lift on purpose. The gallery is 43 m
 * long and the lift at x 16 was the only way off it; the lift stays the
 * step-free way, and the way for anyone on wheels (D-058).
 */
import { artOn } from '../runtime/artSwitches';
import { GALLERY_DECK_TOP } from './galleryLayout';

type Point = readonly [number, number, number];

export interface PlanBox {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minY: number;
  readonly maxY: number;
}

/** The deck slab's west edge (buildGalleryDeck: 43 m about x 0). */
const DECK_WEST = -21.5;

const RISERS = 45;
const TREADS = RISERS - 1;
/**
 * Angles run from +x towards +z, and rise with the climb. Three whole turns:
 * the first step is taken walking east out of the aisle, and the last one
 * leaves the walker heading east on to the deck.
 */
export const STAIR = {
  x: -22.68,
  z: 20.6,
  risers: RISERS,
  treads: TREADS,
  rise: GALLERY_DECK_TOP / RISERS,
  /** Angle of one tread. */
  step: (3 * 2 * Math.PI) / TREADS,
  /** Front edge of the first tread, and of the landing three turns above it. */
  start: -Math.PI / 2,
  columnRadius: 0.085,
  treadRadius: 1.1,
  railRadius: 1.06,
  /** Handrail above the line of the nosings. */
  railHeight: 0.95,
  top: GALLERY_DECK_TOP,
} as const;

/** The square landing beside the column, and the gap it makes in the west rail. */
export const STAIR_LANDING = {
  minX: STAIR.x,
  maxX: DECK_WEST,
  minZ: STAIR.z - STAIR.treadRadius,
  maxZ: STAIR.z,
} as const;

/** Engine flywheel on its own shaft, axis along z, face to the south. */
export const FLYWHEEL = {
  x: -25.55,
  y: 1.95,
  z: 16.75,
  radius: 1.7,
  /** Its two bearings. */
  bearings: [17.45, 14.95],
  shaft: [17.72, 14.72],
  pulley: { z: 15.5, radius: 0.62, width: 0.17 },
  /** Radians a second at the plant's standard pace: a turn in about eleven seconds. */
  speed: 0.58,
} as const;

/** The line shaft overhead, also along z, hung from two iron columns and a beam. */
export const LINE_SHAFT = {
  x: -23.62,
  y: 4.25,
  shaft: [11.8, 17.25],
  columnX: -23.2,
  columns: [12.3, 16.75],
  beam: { y: 4.99, height: 0.3, width: 0.28, from: 11.7, to: 17.4 },
  /** Takes the motor's belt. */
  driven: { z: 13.9, radius: 0.48, width: 0.15 },
  /** Carries the belt down to the flywheel's pulley. */
  driving: { z: 15.5, radius: 0.34, width: 0.17 },
} as const;

/** The small motor that keeps it all turning, on a brick plinth. */
export const OLD_MOTOR = { x: -22.05, y: 0.66, z: 13.9, pulleyRadius: 0.09 } as const;

/** A pair of French burr stones, the runner swung off its bedstone on the stone crane. */
export const MILLSTONES = {
  x: -26.5,
  z: 13.05,
  radius: 0.61,
  thickness: 0.28,
  bedTop: 0.9,
  /** Centre of the hanging runner. */
  hung: 1.74,
  /** The way its dressed face looks: south-west and a little up, at the aisle. */
  facing: [-0.66, 0.24, 0.71] as Point,
  crane: { x: -25.3, z: 12.35, jib: 3.02 },
} as const;

/** The engine that drove the wheel: its bed, cylinder, rod and governor. Read once, as a page loads. */
export const OLD_ENGINE_ON: boolean = artOn('B25');

/** The post and rail round the flywheel, corners in plan. */
// ART B25: the nearer rail, 18.1, goes when B25 is on for good
export const FLYWHEEL_RAIL = {
  minX: -27.42,
  maxX: -22.88,
  minZ: 14.55,
  maxZ: OLD_ENGINE_ON ? 18.5 : 18.1,
} as const;

const { x, z, treadRadius: r } = STAIR;
/** What a walker on the hall floor cannot pass. The quarter towards the aisle is the way in. */
export const OLD_MILL_SOLIDS: readonly PlanBox[] = [
  {
    id: 'gallery-stair-east',
    minX: x + 0.12,
    maxX: x + r + 0.04,
    minZ: z - r,
    maxZ: z + r,
    minY: 0,
    maxY: GALLERY_DECK_TOP + 1.2,
  },
  {
    id: 'gallery-stair-south',
    minX: x - r,
    maxX: x + 0.12,
    minZ: z + 0.05,
    maxZ: z + r,
    minY: 0,
    maxY: GALLERY_DECK_TOP + 1.2,
  },
  { id: 'old-mill-flywheel', ...FLYWHEEL_RAIL, minY: 0, maxY: 3.7 },
  {
    id: 'old-mill-column',
    minX: LINE_SHAFT.columnX - 0.24,
    maxX: LINE_SHAFT.columnX + 0.24,
    minZ: LINE_SHAFT.columns[0] - 0.24,
    maxZ: LINE_SHAFT.columns[0] + 0.24,
    minY: 0,
    maxY: 4.84,
  },
  {
    id: 'old-mill-motor',
    minX: OLD_MOTOR.x - 0.55,
    maxX: OLD_MOTOR.x + 0.42,
    minZ: OLD_MOTOR.z - 0.62,
    maxZ: OLD_MOTOR.z + 0.4,
    minY: 0,
    maxY: 2.2,
  },
  {
    id: 'old-mill-bedstone',
    minX: MILLSTONES.x - 0.68,
    maxX: MILLSTONES.x + 0.68,
    minZ: MILLSTONES.z - 0.68,
    maxZ: MILLSTONES.z + 0.68,
    minY: 0,
    maxY: 2.6,
  },
  {
    id: 'old-mill-crane',
    minX: MILLSTONES.crane.x - 0.28,
    maxX: MILLSTONES.crane.x + 0.28,
    minZ: MILLSTONES.crane.z - 0.28,
    maxZ: MILLSTONES.crane.z + 0.28,
    minY: 0,
    maxY: 3.6,
  },
];

/** The flags under the wheel lie this proud of the floor. */
export const FLAGS_TOP = 0.05;
/**
 * Where iron, oak and brick stand on a floor, for the hall's contact shadows:
 * x, height, z, width, depth, reach of the shade, round, strength.
 */
export const OLD_MILL_FEET: readonly (readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  boolean,
  number,
])[] = [
  [STAIR.x, 0, STAIR.z, 0.58, 0.58, 0.55, true, 0.9],
  [STAIR.x + 0.3, 0, STAIR.z - 0.45, 0.7, 0.9, 0.6, false, 0.5],
  [
    (FLYWHEEL_RAIL.minX + FLYWHEEL_RAIL.maxX) / 2,
    0,
    (FLYWHEEL_RAIL.minZ + FLYWHEEL_RAIL.maxZ) / 2,
    FLYWHEEL_RAIL.maxX - FLYWHEEL_RAIL.minX,
    FLYWHEEL_RAIL.maxZ - FLYWHEEL_RAIL.minZ,
    0.34,
    false,
    0.55,
  ],
  ...FLYWHEEL.bearings.map(
    (at) => [FLYWHEEL.x, FLAGS_TOP, at, 1.24, 0.38, 0.5, false, 0.95] as const
  ),
  [FLYWHEEL.x, FLAGS_TOP, FLYWHEEL.z, 1.9, 0.34, 0.6, false, 0.6],
  // The engine's bed: 1.86 m by 0.64 about its middle (`ENGINE.bed`).
  ...(OLD_ENGINE_ON
    ? [[FLYWHEEL.x + 1.54, FLAGS_TOP, 17.77, 1.86, 0.64, 0.45, false, 0.95] as const]
    : []),
  [LINE_SHAFT.columnX, 0, LINE_SHAFT.columns[0], 0.42, 0.42, 0.4, true, 0.85],
  [LINE_SHAFT.columnX, FLAGS_TOP, LINE_SHAFT.columns[1], 0.42, 0.42, 0.28, true, 0.85],
  [OLD_MOTOR.x, 0, OLD_MOTOR.z - 0.1, 0.66, 0.98, 0.5, false, 0.95],
  [MILLSTONES.x, 0, MILLSTONES.z, 1.15, 1.05, 0.55, false, 0.7],
  [MILLSTONES.crane.x, 0, MILLSTONES.crane.z, 0.66, 0.66, 0.35, true, 0.75],
];

/** Everything overhead that nobody meets on foot, for the tests that keep pipes and steel apart. */
export const OLD_MILL_OVERHEAD: PlanBox = {
  id: 'old-mill-line-shaft',
  minX: LINE_SHAFT.x - LINE_SHAFT.driven.radius - 0.02,
  maxX: LINE_SHAFT.columnX + 0.24,
  minZ: LINE_SHAFT.beam.from,
  maxZ: LINE_SHAFT.beam.to,
  minY: 3.7,
  maxY: LINE_SHAFT.beam.y + LINE_SHAFT.beam.height / 2,
};
