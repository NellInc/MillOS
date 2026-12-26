/**
 * THE SHEEP FIELD (art entry G4): the green behind the barn, fenced with post and
 * rail, with a fold of hurdles in the corner by the barn's path. World metres.
 *
 * Pure numbers, read by the flock (`simulation/sheepFlock.ts`) and by what is
 * built there (`components/flock/`). The wheat begins 3 m south of it, the valley
 * walk passes along its north side and up the farm track on its west.
 */
type XZ = readonly [x: number, z: number];

/** The fence's own line. */
export const SHEEP_FENCE = { minX: 72.2, maxX: 96, minZ: 131.3, maxZ: 147.1 } as const;

/** Where a body's middle may be: a rail's reach inside the fence. */
export const SHEEP_FIELD = { minX: 72.9, maxX: 95.3, minZ: 132, maxZ: 146.4 } as const;

/** The fold: the fence on two sides, hurdles on the other two, its mouth to the east. */
export const FOLD = {
  minX: SHEEP_FENCE.minX,
  maxX: 77.6,
  minZ: SHEEP_FENCE.minZ,
  maxZ: 136.3,
  /** The gap in its east side. */
  mouth: { minZ: 132.9, maxZ: 135.1 },
} as const;

/** The gate hurdle stands open, hung at the mouth's south end, as a wing that turns the flock in. */
export const FOLD_WING = { from: [FOLD.maxX, FOLD.mouth.maxZ], to: [79.2, 136.55] } as const;

/** Everything a body cannot walk through, besides the fence: hurdles, end to end. */
export const HURDLE_LINES: readonly (readonly [XZ, XZ])[] = [
  [
    [FOLD.maxX, FOLD.minZ],
    [FOLD.maxX, FOLD.mouth.minZ],
  ],
  [
    [FOLD.maxX, FOLD.mouth.maxZ],
    [FOLD.maxX, FOLD.maxZ],
  ],
  [
    [FOLD.minX, FOLD.maxZ],
    [FOLD.maxX, FOLD.maxZ],
  ],
  [FOLD_WING.from, FOLD_WING.to],
];

const MOUTH_Z = (FOLD.mouth.minZ + FOLD.mouth.maxZ) / 2;
/** Before the mouth, and just inside it. */
export const FOLD_APPROACH: XZ = [79.9, MOUTH_Z - 0.35];
export const FOLD_INSIDE: XZ = [76.7, MOUTH_Z];

/** Where the dog lies: by the gate all day, and across the gap at night. */
export const DOG_POST = { x: 80.6, z: 132.6, yaw: 0.86 } as const;
export const DOG_NIGHT = { x: FOLD.maxX + 0.25, z: MOUTH_Z - 0.12, yaw: 0 } as const;

/** The lantern on the post at the mouth's north side: post foot, and height of the flame. */
export const FOLD_LANTERN = { x: FOLD.maxX, z: FOLD.mouth.minZ, y: 1.62 } as const;

/** The twelve beds in the fold: x, z and which way each lies. */
export const FOLD_BEDS: readonly (readonly [number, number, number])[] = [
  [73.35, 132.25, 0.5],
  [74.6, 132.15, 1.9],
  [75.85, 132.3, -1.2],
  [73.2, 133.65, 2.6],
  [74.5, 133.5, -0.4],
  [75.75, 133.75, 1.35],
  [73.4, 134.95, -1.75],
  [74.7, 134.8, 0.85],
  [75.9, 135.15, 2.2],
  [73.15, 136.02 - 0.4, 0.95],
  [76.75, 132.45, 0.2],
  [76.85, 135.45, -1.4],
];

/**
 * Fresh grass, in the order of the day, a third of an hour to each: the flock drifts
 * from one to the next, and at the dog's two turns goes right across the field.
 */
export const GRAZING: readonly XZ[] = [
  [84.6, 138.8],
  [89.4, 140.6],
  [83.2, 141.8],
  [90, 136.8],
  [87.6, 138.2],
  [84.6, 140.2],
  [88.4, 142],
  [87.2, 139.4],
];

/**
 * The way in from the barn's path, between its two posts. The five-barred gate
 * stands open, folded back along the rails inside: the dog lies beside the gap.
 */
export const FIELD_GATE = {
  minX: 82.4,
  maxX: 85.6,
  leaf: { minX: 85.76, maxX: 88.64, z: SHEEP_FENCE.minZ + 0.17 },
} as const;
/** The stone trough stands against the north rails, clear of where anybody walks. */
export const FIELD_TROUGH = { x: 90.9, z: 131.66, halfX: 0.8, halfZ: 0.24 } as const;

/** Grass the flock keeps short: long tufts are left only along the foot of the rails. */
export const grazedShort = (x: number, z: number, rail = 0.75) =>
  x > SHEEP_FENCE.minX + rail &&
  x < SHEEP_FENCE.maxX - rail &&
  z > SHEEP_FENCE.minZ + rail &&
  z < SHEEP_FENCE.maxZ - rail;

const HALF_RAIL = 0.07;
const wall = (id: string, minX: number, minZ: number, maxX: number, maxZ: number) => ({
  id: `sheep-field-${id}`,
  minX: minX - HALF_RAIL,
  maxX: maxX + HALF_RAIL,
  minZ: minZ - HALF_RAIL,
  maxZ: maxZ + HALF_RAIL,
});
/** What stops somebody on foot: rails, hurdles, the trough. The gate and the fold's mouth are open. */
export const SHEEP_FIELD_SOLIDS = (() => {
  const { minX, maxX, minZ, maxZ } = SHEEP_FENCE;
  const { leaf } = FIELD_GATE;
  const { x, z, halfX, halfZ } = FIELD_TROUGH;
  const [from, to] = [FOLD_WING.from, FOLD_WING.to];
  return [
    wall('north-west', minX, minZ, FIELD_GATE.minX, minZ),
    wall('north-east', FIELD_GATE.maxX, minZ, maxX, minZ),
    wall('east', maxX, minZ, maxX, maxZ),
    wall('south', minX, maxZ, maxX, maxZ),
    wall('west', minX, minZ, minX, maxZ),
    wall('gate', leaf.minX, leaf.z, leaf.maxX, leaf.z),
    wall('trough', x - halfX + HALF_RAIL, z - halfZ, x + halfX - HALF_RAIL, z + halfZ - HALF_RAIL),
    wall('fold-0', FOLD.maxX, FOLD.minZ, FOLD.maxX, FOLD.mouth.minZ),
    wall('fold-1', FOLD.maxX, FOLD.mouth.maxZ, FOLD.maxX, FOLD.maxZ),
    wall('fold-2', FOLD.minX, FOLD.maxZ, FOLD.maxX, FOLD.maxZ),
    // The open wing goes across the grid: four short lengths of it.
    ...[0, 1, 2, 3].map((k) => {
      const at = (t: number, axis: 0 | 1) => from[axis] + ((to[axis] - from[axis]) * t) / 4;
      return wall(`wing-${k}`, at(k, 0), at(k, 1), at(k + 1, 0), at(k + 1, 1));
    }),
  ];
})();
