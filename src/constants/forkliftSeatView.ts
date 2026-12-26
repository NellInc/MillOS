/**
 * What the player sits among when they drive a forklift (art entry D2), in
 * vehicle metres, forks toward +z, the driver's left at +x. The dash stands on
 * the toe board's lip, low enough to see the floor over it from 2.5 m ahead,
 * with the two levers at the driver's right hand.
 *
 * Working if `forkliftSeatView.test.ts` finds the wheel, both hands, the dials
 * and the levers in the picture for a driver looking a little down, and
 * nothing of the cab nearer than the view begins.
 */
export const FORKLIFT_SEAT_VIEW = {
  /** The eye, a little higher and further back than A20's, as a head against the rest is. */
  eye: [0, 1.6, -0.54],
  dash: {
    halfWidth: 0.15,
    /** Side profile, z then y: the front, over the hood, down the panel and back under. */
    profile: [
      [0.45, 0.85],
      [0.45, 0.955],
      [0.405, 1.07],
      [0.365, 1.104],
      [0.274, 1.11],
      [0.279, 1.092],
      [0.325, 1.085],
      [0.262, 0.965],
      [0.275, 0.945],
      [0.35, 0.85],
    ],
    /** The panel's middle and its lean back from upright. */
    panel: { y: 1.025, z: 0.2935, lean: Math.atan2(0.063, 0.12) },
    dials: { x: 0.058, radius: 0.043 },
  },
  /** The box the levers come out of, on the dash's right and back beside the driver's knee. */
  console: { minX: -0.315, maxX: -0.185, minZ: 0.055, maxZ: 0.31, bottom: 0.862, top: 1.0 },
  levers: {
    /** Lift, then tilt. */
    xs: [-0.222, -0.278],
    y: 0.995,
    z: 0.122,
    length: 0.228,
    /** Leaning back to the driver at rest, and how far a hand moves it either way. */
    lean: -0.36,
    throw: 0.17,
    knob: 0.021,
  },
  /** Front posts: narrow across the view, deep along it. */
  post: { across: 0.042, along: 0.078 },
} as const;

/**
 * Where the seat's own view begins, metres. The guard's rear posts pass 30 cm
 * from the driver's temples and the shoulders 20 cm under the eye, and the 20 cm
 * a walker has (`FOOT_SIGHT_NEAR`) cut both open at the picture's edges.
 */
export const SEAT_SIGHT_NEAR = 0.12;

/** The compact (low tier) cab sits this much higher and further back. */
export const FORKLIFT_COMPACT_LIFT = { y: 0.15, z: -0.02 } as const;
