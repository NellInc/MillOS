/**
 * How the engine's rod, crosshead and governor follow its flywheel (art entry
 * B25). Everything is placed by the wheel's one angle. `u` is metres east of the
 * crankshaft along the cylinder's line, which runs through the shaft's middle.
 */
import { FLYWHEEL } from '../../../constants/oldMillLayout';
import { beltRun } from './turning';

export const ENGINE = {
  /** The crank pin's place on its disc (`buildFlywheel`), and half its length along z. */
  throw: 0.27,
  pin: { from: 17.704, to: 17.834 },
  /** The rod and the cylinder's middle line. */
  z: 17.77,
  /** Connecting rod, pin to pin. */
  rod: 1.05,
  /** The slide bars, clear between their brackets. */
  guides: { from: 0.69, to: 1.41 },
  crosshead: { half: 0.075, height: 0.17 },
  /** The gland the piston rod enters by, and the cylinder's own ends. */
  gland: 1.5,
  cylinder: { from: 1.62, to: 2.2, radius: 0.19 },
  bed: { from: 0.66, to: 2.42, half: 0.26, top: 1.52 },
} as const;

/** Two balls on their spindle, north of the rod and driven by a band from the shaft. */
export const GOVERNOR = {
  x: FLYWHEEL.x + 1.02,
  z: 17.17,
  pulley: { y: 1.74, radius: 0.075 },
  drive: { radius: 0.15 },
  /** Where the arms hang from. */
  head: 2.62,
} as const;
/** Turns of the spindle for one of the wheel: its bevels double what the band gives. */
export const GOVERNOR_TURNS = (GOVERNOR.drive.radius / GOVERNOR.pulley.radius) * 2;

export const GOVERNOR_BELT = beltRun(
  { x: FLYWHEEL.x, y: FLYWHEEL.y, radius: GOVERNOR.drive.radius + 0.007 },
  { x: GOVERNOR.x, y: GOVERNOR.pulley.y, radius: GOVERNOR.pulley.radius + 0.007 },
  0.02
);

export interface EnginePose {
  /** The crank pin, from the shaft's middle. */
  pinX: number;
  pinY: number;
  /** The connecting rod's slope about z. */
  slope: number;
  /** The crosshead's pin, along the cylinder's line. */
  crosshead: number;
}

/**
 * Where everything stands with the wheel turned `angle`. The wheel is drawn turned
 * by `-angle`, so the pin goes clockwise as seen from the south.
 */
export function enginePose(angle: number, out: EnginePose): EnginePose {
  out.pinX = ENGINE.throw * Math.cos(angle);
  out.pinY = -ENGINE.throw * Math.sin(angle);
  out.crosshead = out.pinX + Math.sqrt(ENGINE.rod ** 2 - out.pinY ** 2);
  out.slope = Math.atan2(-out.pinY, out.crosshead - out.pinX);
  return out;
}
