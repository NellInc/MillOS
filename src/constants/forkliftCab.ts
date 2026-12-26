/**
 * The forklift's cab with room in it for its driver (art entry D1), in vehicle
 * metres, forks toward +z. The body is forklift.glb's; what changes is what a
 * person has to fit: the overhead guard goes up 20 cm, the seat drops into its
 * box and slides back, the wheel is one two hands can hold, and there is a
 * floor with pedals on it in front of the seat.
 *
 * Working if `forkliftCabPose.test.ts` finds a hand's width between hat and roof
 * for both drivers, both palms on the rim at every lock, and their feet on
 * the floor plate.
 */
export type ForkliftCabTier = 'authored' | 'compact';

/** How far the authored guard's roof goes up. The compact one goes up 5 cm. */
export const FORKLIFT_CAB_ROOF = {
  /** Underside of the roof's rails, then the top of its slats. */
  authored: { bottom: 1.925, top: 1.985 },
  compact: { bottom: 2.08, top: 2.18 },
} as const;

/** The driver's root, a scaled body's, as `FORKLIFT_OPERATOR_SEAT` is. */
export const FORKLIFT_CAB_SEAT = {
  authored: [0, 0.5, -0.35],
  compact: [0, 0.65, -0.37],
} as const satisfies Record<ForkliftCabTier, readonly [number, number, number]>;
export const FORKLIFT_CAB_SCALE = { authored: 0.88, compact: 0.88 } as const;

/** The authored chair's move: back, up onto a plinth, and its height about the seat box's top. */
export const FORKLIFT_CAB_CHAIR = { back: 0.135, up: 0.05, squash: 0.94, base: 0.8535 } as const;

/**
 * The steering wheel: centre, the middle of its tube, and its lean. The lean
 * is the wheel plane's from upright, away from the driver at the top, so it is
 * negative in the drive cue (`WorkerDriveCue.tilt` leans back toward them).
 */
export const FORKLIFT_CAB_WHEEL = {
  authored: { y: 1.214, z: -0.062, radius: 0.128, tube: 0.0145, tilt: -0.94 },
  compact: { y: 1.368, z: -0.085, radius: 0.13, tube: 0.016, tilt: -0.94 },
} as const;

/** The floor plate's top, and the pedals' middles. */
export const FORKLIFT_CAB_FLOOR = {
  top: 0.676,
  minZ: -0.025,
  maxZ: 0.3,
  halfWidth: 0.27,
  toeTop: 0.86,
  pedals: [
    { x: -0.13, width: 0.075 },
    { x: 0.115, width: 0.06 },
  ],
} as const;
/** The driver's soles above their own root, before their scale, and how far ahead they reach. */
export const FORKLIFT_CAB_FEET = {
  authored: {
    floor: (FORKLIFT_CAB_FLOOR.top - FORKLIFT_CAB_SEAT.authored[1]) / FORKLIFT_CAB_SCALE.authored,
    ahead: 0.1,
  },
  compact: { floor: 0.2, ahead: 0 },
} as const;

/** The small amber lamp at the back of the roof: its foot stands on the slats. */
export const FORKLIFT_CAB_LAMP = {
  z: -0.5,
  base: { radius: 0.046, height: 0.02 },
  lens: { radius: 0.036, height: 0.056 },
  glow: 0.2,
  /** Flashes a second: a slow turn, well under three. */
  rate: 1.1,
} as const;
export const forkliftCabLampTop = (tier: ForkliftCabTier): number =>
  FORKLIFT_CAB_ROOF[tier].top + FORKLIFT_CAB_LAMP.base.height + FORKLIFT_CAB_LAMP.lens.height;
/** The fleet label clears the lamp and its glow. */
export const forkliftCabLabelHeight = (tier: ForkliftCabTier): number =>
  forkliftCabLampTop(tier) + 0.2;

/** The blue spot on the floor: ahead of the load, or behind when it backs. */
export const FORKLIFT_BLUE_SPOT = {
  ahead: 3.5,
  behind: 3.1,
  width: 0.62,
  length: 0.86,
} as const;
