/**
 * What closes the castle's court and ends its climb (art entry F5), in the
 * castle's own units (1.5 m each): the terrace right of the head of the steps,
 * the arcade across the north end, the fountain, the clipped trees and the
 * telescope. The drawing, the walking and the physics read the same numbers.
 * No three.js here: the walking code is in the first file a visitor loads.
 */
import { artOn } from '../runtime/artSwitches';

/** Read once, as the layout is: with F5 off none of it is built, walked on or in the way. */
export const CASTLE_COURT_BUILT = artOn('F5');

const FLOOR = 3.2;

/** The cheeks of the steps start here: before it, the head of the steps opens to the terrace and to the ramp. */
export const TERRACE_GATE_Z = 16.92;
/** Outer face of the terrace's walls: a square forecourt with a round bastion on its front. */
export const TERRACE = {
  floor: FLOOR,
  minX: 9.05,
  maxX: 15.7,
  /** The court's own slab ends here. */
  minZ: 15.925,
  maxZ: 18.5,
  bastion: { x: 12.5, z: 18.5, radius: 2 },
  /** Buried under the lowest ground beside it (`jobs/castle/ground.ts`: -0.1 at z 22). */
  foot: -1,
  /** Middle line of the balustrade, in from the walls' outer face, and its half width. */
  railIn: 0.17,
  railHalf: 0.13,
  railTop: FLOOR + 0.68,
} as const;

/**
 * Where the step-free way comes in, left of the steps: a stone landing level with the court, let in
 * through the left cheek as the terrace is through the right one. The timber deck ends at `maxZ`,
 * its middle line on `lane` (`stepFreePaths.ts`).
 */
export const RAMP_LANDING = {
  minX: 3.77,
  maxX: 5.35,
  minZ: 15.76,
  maxZ: 16.92,
  lane: 4.4,
} as const;
/** Its parapet over the hill, on the middle line. */
export const LANDING_RAIL: readonly (readonly [number, number])[] = [
  [RAMP_LANDING.minX + 0.06, 15.8],
  [RAMP_LANDING.minX + 0.06, RAMP_LANDING.maxZ],
];

/** The balustrade's middle line, from the pier at the steps round to the gatehouse wall. */
export const TERRACE_RAIL: readonly (readonly [number, number])[] = (() => {
  const { minX, maxX, minZ, maxZ, bastion, railIn } = TERRACE;
  const r = bastion.radius - railIn;
  const z = maxZ - railIn;
  // Where the round meets the straight front, on the middle line.
  const from = Math.asin(-railIn / r);
  const arc = Array.from({ length: 20 }, (_, i) => {
    const a = Math.PI - from + ((from * 2 - Math.PI) * i) / 19;
    return [bastion.x + r * Math.cos(a), bastion.z + r * Math.sin(a)] as const;
  });
  return [
    [minX + railIn, TERRACE_GATE_Z + 0.13],
    [minX + railIn, z],
    ...arc,
    [maxX - railIn, z],
    [maxX - railIn, minZ - 0.02],
  ];
})();

/** On the bastion's middle, aimed at the mill with the river before it. The lake and the station lie at 37 and 38 degrees, behind the wooded knoll. */
export const TELESCOPE = {
  x: 12.5,
  z: 19.1,
  /** From the castle's own +z toward +x: the mill's middle is at 12 degrees, the river from 8 round to -6. */
  bearing: (8 * Math.PI) / 180,
  /** Below level. */
  dip: (2.2 * Math.PI) / 180,
  foot: 0.24,
} as const;

/** Five bays from the palas to the square tower; piers on the lines between them. */
export const ARCADE = {
  /** First pier's middle, bay and arch. */
  x: 1.7,
  bay: 1.74,
  bays: 5,
  arch: 0.7,
  front: -10.3,
  thick: 0.36,
  back: -12.02,
  spring: FLOOR + 2.15,
  wall: FLOOR + 3.4,
  minX: 1.45,
  maxX: 10.47,
  /** Way out to the north terrace. */
  door: { x: 6.05, half: 0.56, spring: FLOOR + 1.62 },
} as const;
export const arcadePier = (i: number) => ARCADE.x + i * ARCADE.bay;

export const FOUNTAIN = { x: 6.05, z: -2.2, radius: 1.42, water: FLOOR + 0.42 } as const;

/** Clipped trees in square tubs: `cone` or a ball on a stem. */
export const COURT_TREES: readonly {
  readonly x: number;
  readonly z: number;
  readonly cone: boolean;
}[] = [
  // Round the fountain.
  { x: 3.95, z: -0.1, cone: true },
  { x: 8.15, z: -0.1, cone: true },
  { x: 3.95, z: -4.3, cone: true },
  { x: 8.15, z: -4.3, cone: true },
  // Either side of the arcade's middle arch.
  { x: 5.18, z: -9.55, cone: false },
  { x: 6.92, z: -9.55, cone: false },
  // Along the east wing.
  { x: 9.75, z: 8.3, cone: false },
  { x: 9.75, z: 4.1, cone: false },
];
export const TREE_TUB = 0.62;
/** A clipped hedge on the north terrace, behind the arcade's door: what the swan is seen against. */
export const HEDGE = { x: 6.0, z: -15.1, half: 1.02, deep: 0.24 } as const;

const inTerrace = (x: number, z: number, grow = 0) => {
  const { minX, maxX, minZ, maxZ, bastion } = TERRACE;
  if (x > minX - grow && x < maxX + grow && z >= minZ && z < maxZ + grow) return true;
  return z >= maxZ && Math.hypot(x - bastion.x, z - bastion.z) < bastion.radius + grow;
};
/** The terrace's floor, and the sill through the cheek of the steps that leads to it. */
export const onCastleTerrace = (x: number, z: number): boolean =>
  CASTLE_COURT_BUILT &&
  (inTerrace(x, z) ||
    (z >= 15.7 &&
      z < TERRACE_GATE_Z &&
      ((x > 8.8 && x <= TERRACE.minX) || (x > RAMP_LANDING.minX && x < 5.6))));

/** The same floor in boxes, for the physics: minX, maxX, minZ, maxZ. */
export function castleTerraceFloors(): readonly (readonly [number, number, number, number])[] {
  const { minX, maxX, minZ, maxZ, bastion } = TERRACE;
  const strips = 8;
  return [
    [minX, maxX, minZ, maxZ],
    [8.85, minX, 15.7, TERRACE_GATE_Z],
    [RAMP_LANDING.minX, 5.55, 15.7, TERRACE_GATE_Z],
    ...Array.from({ length: strips }, (_, i) => {
      const deep = bastion.radius / strips;
      const half = Math.sqrt(bastion.radius ** 2 - ((i + 0.5) * deep) ** 2);
      const z = maxZ + i * deep;
      return [bastion.x - half, bastion.x + half, z, z + deep] as const;
    }),
  ];
}

/** Whether the cheeks are open here, for a walker of radius `r`. */
export const throughCheek = (z: number, r: number): boolean =>
  CASTLE_COURT_BUILT && z < TERRACE_GATE_Z - r;

const nearSegment = (
  x: number,
  z: number,
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number]
) => {
  const dx = bx - ax,
    dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
};
const boxed = (
  x: number,
  z: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
) => x + r > minX && x - r < maxX && z + r > minZ && z - r < maxZ;

const HEDGE_BOX = [
  HEDGE.x - HEDGE.half,
  HEDGE.x + HEDGE.half,
  HEDGE.z - HEDGE.deep,
  HEDGE.z + HEDGE.deep,
] as const;

/** What of all this stops a walker of radius `r` whose feet are at `y`. */
export function castleCourtBlocks(x: number, z: number, y: number, r: number): boolean {
  if (!CASTLE_COURT_BUILT) return false;
  if (z > 15) {
    // The terrace's mass, from the hill below; its balustrade, from the top.
    const { minX, maxX, minZ, maxZ } = RAMP_LANDING;
    if (y < FLOOR - 0.15) return inTerrace(x, z, r) || boxed(x, z, r, minX, maxX, minZ, maxZ);
    if (y > TERRACE.railTop) return false;
    for (let i = 1; i < TERRACE_RAIL.length; i++)
      if (nearSegment(x, z, TERRACE_RAIL[i - 1], TERRACE_RAIL[i]) < TERRACE.railHalf + r)
        return true;
    // The ramp's landing: its parapet, and the pier between its deck and the steps.
    if (nearSegment(x, z, LANDING_RAIL[0], LANDING_RAIL[1]) < 0.08 + r) return true;
    if (boxed(x, z, r, 5.03, maxX, maxZ, maxZ + 0.34)) return true;
    return Math.hypot(x - TELESCOPE.x, z - TELESCOPE.z) < TELESCOPE.foot + r;
  }
  if (y < FLOOR - 0.15) return false;
  if (y < FLOOR + 1.5) {
    if (Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z) < FOUNTAIN.radius + r) return true;
    const half = TREE_TUB / 2;
    for (const tree of COURT_TREES)
      if (boxed(x, z, r, tree.x - half, tree.x + half, tree.z - half, tree.z + half)) return true;
  }
  if (y < FLOOR + 2 && boxed(x, z, r, ...HEDGE_BOX)) return true;
  const { front, back, thick, wall, minX, maxX, door, spring } = ARCADE;
  if (y > wall + 1.3 || !boxed(x, z, r, minX, maxX, back - 0.32, front + thick / 2)) return false;
  // Over the arches the wall and the roof are solid.
  if (y + 1.2 > spring + 0.6) return true;
  if (z - r < back) return Math.abs(x - door.x) > door.half - r;
  if (boxed(x, z, r, door.x - door.half - 0.1, door.x - door.half, back, back + 1.05)) return true;
  for (let i = 0; i <= ARCADE.bays; i++)
    if (Math.hypot(x - arcadePier(i), z - front) < 0.2 + r) return true;
  return false;
}
