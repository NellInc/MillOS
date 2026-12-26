/**
 * The pace of the drawn visit (`lorryVisitPlan.ts`), in metres and seconds. Only
 * the picture's: the plant's own timetable is the truck controller's.
 */
export const LORRY_PACE = {
  /** Stops at the arm and on the weighbridge. */
  shipping: {
    /** Out of the tunnel at the pace the road is driven at, and how long it brakes. */
    road: 12.4,
    brake: 8,
    /** Top speeds on to the scale, round the yard and backing in. */
    scale: 4.2,
    turn: 4.2,
    back: 1.5,
    /** Seconds standing while the driver changes into reverse. */
    change: 1.4,
    /** How much of the time to spare is spent at the arm; the rest is on the scale. */
    armShare: 0.46,
  },
  /** Stops at the arm; there is no scale on this side. */
  receiving: { road: 10, brake: 8, scale: 0, turn: 3.7, back: 1.4, change: 1.6, armShare: 1 },
  /** No stop at all: A23's shorter path by itself. The road's pace is worked out. */
  'straight-in': { road: 0, brake: 6, scale: 0, turn: 3.6, back: 1.35, change: 1.6, armShare: 1 },
} as const;
/** Receiving's way out: round the bend, for so many metres, then up to the road's pace. */
export const LORRY_WAY_OUT = { bend: 4.6, metres: 38, road: 12.4 } as const;
