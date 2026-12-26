/**
 * WHERE THE TRUCK WASH STANDS (art entry D8), in world metres.
 *
 * It left the flats' garden for the front yard: a drive-through frame beside
 * the staging bays, on its own drained pad. Every other number is in the wash's
 * own frame: origin on the ground at the frame's middle, the lane along z, the
 * way out (+z) towards the gate.
 *
 * The mill's lorry keeps to one straight line, so the wash needs no turning
 * circle and stays clear of the shipping lorry's sweep to the east (which
 * comes no nearer than x -7.6 here) and the staging bays to the west.
 */
export const TRUCK_WASH = {
  x: -12.4,
  z: 82.2,
  /** Outside of the columns' plinths, and the frame's two ends. */
  halfWidth: 2.8,
  halfLength: 4.2,
  /** Clear width between the wheel rails. */
  laneHalfWidth: 1.4,
  /** The drained concrete under it, with a drip apron at the way out. */
  pad: { minX: -2.9, maxX: 2.9, minZ: -5.8, maxZ: 6.8, top: 0.0 },
  /** Centre line of each row of columns, and where they stand along it. */
  columnX: 2.5,
  columnsZ: [-3.95, 0.15, 3.95],
  /** Underside and top of the frame's head beams. */
  beamY: 4.32,
  topY: 4.6,
  /** Things in the lane, in the order the lorry meets them. */
  preRinseZ: -3.2,
  sideBrushZ: -1.5,
  topBrushZ: 1.35,
  rinseZ: 3.2,
  /** Middle of the lorry: at rest by the gate end, and backed out to the south. */
  restZ: 9.7,
  startZ: -9.2,
} as const;

/** How far D8 moves the Ultra-only second weighbridge up the yard. */
export const WASH_SCALE_SHIFT_Z = 3;

export interface WashSolid {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** What a walker or a driven forklift bumps into, in the world. The lane is open. */
export const TRUCK_WASH_SOLIDS: readonly WashSolid[] = ([-1, 1] as const).map((side) => {
  const near = TRUCK_WASH.x + side * 1.95;
  const far = TRUCK_WASH.x + side * TRUCK_WASH.halfWidth;
  return {
    id: `truck-wash-${side < 0 ? 'west' : 'east'}`,
    minX: Math.min(near, far),
    maxX: Math.max(near, far),
    minZ: TRUCK_WASH.z - TRUCK_WASH.halfLength,
    maxZ: TRUCK_WASH.z + TRUCK_WASH.halfLength,
  };
});
