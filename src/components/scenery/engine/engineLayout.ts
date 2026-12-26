/**
 * The branch engine WHEATEAR, No. 14 (D10): where everything on her is, in her
 * own metres. +z ahead, +x to the driver's left, y 0 at the top of the rail.
 *
 * A 0-6-2 side tank with outside cylinders. The cylinders drive the middle
 * axle; the coupling rods join all three, and the two sides are a quarter turn
 * apart, so one side always pulls while the other passes its dead centre.
 * No three.js here: the rods, the wheels and their test read the same numbers.
 */
import { STANDARD_GAME_SPEED } from '../../../simulation/pace';

export const ENGINE = {
  wheelRadius: 0.64,
  /** Axles ahead of the engine's centre, front to back. The middle one is driven. */
  drivers: [2.45, 0.95, -0.55],
  trailing: { z: -4.1, r: 0.46 },
  /** Half the piston's stroke: how far a crank pin stands from its axle. */
  crank: 0.29,
  rodLength: 1.95,
  /** Planes, out from the centre line: wheel face, coupling rod, connecting rod. */
  wheelFace: 0.9,
  couplingX: 0.97,
  drivingX: 1.11,
  cylinder: { z0: 3.52, z1: 4.32, radius: 0.235 },
  /** The guides the crosshead runs between. */
  guide: { z0: 2.36, z1: 3.52, half: 0.115 },
  floorY: 1.36,
  chimney: { x: 0, y: 3.88, z: 4.05 },
  valves: { x: 0, y: 3.28, z: -0.6 },
  cab: { back: -3.75, front: -0.8, half: 1.32, sill: 2.28, head: 3.22 },
  /** The firehole in the boiler's back plate. */
  fire: { x: 0, y: 1.98, z: -1.2 },
  /** The driver's perch, on the platform side. */
  perch: { x: 0.93, z: -1.85, top: 1.98 },
  stoker: { x: -0.42, z: -2.38 },
} as const;

/** How far the driving wheels have rolled, radians, with the leading buffer at `headS`. */
export const wheelTurn = (headS: number, direction: 1 | -1): number =>
  (headS * direction) / ENGINE.wheelRadius;

/**
 * How the coals glow and fade, `at` seconds of the train's clock. That clock runs
 * with the pace, and above twice the standard one they would flash more than three
 * times a second: they lie still then, and for whoever asked for less motion.
 */
export const fireBreath = (at: number, pace: number, still: boolean): number =>
  still || pace > 2 * STANDARD_GAME_SPEED
    ? 0
    : 0.08 * Math.sin(at * 5.1) + 0.06 * Math.sin(at * 8.3 + 1);

export interface RodPose {
  /** The crank pin, from its axle's centre. */
  pinY: number;
  pinZ: number;
  /** The crosshead ahead of the engine's centre, and the connecting rod's tilt about x. */
  crossheadZ: number;
  tilt: number;
}
export const createRodPose = (): RodPose => ({ pinY: 0, pinZ: 0, crossheadZ: 0, tilt: 0 });

/** One side's rods at a turn of the wheels. The right side runs a quarter ahead. */
export function sampleRods(turn: number, side: 1 | -1, out: RodPose = createRodPose()): RodPose {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  // At rest the left pin hangs below its axle and the right one stands ahead.
  out.pinY = ENGINE.crank * (side > 0 ? -c : -s);
  out.pinZ = ENGINE.crank * (side > 0 ? -s : c);
  const along = Math.sqrt(ENGINE.rodLength ** 2 - out.pinY ** 2);
  out.crossheadZ = ENGINE.drivers[1] + out.pinZ + along;
  out.tilt = Math.atan2(out.pinY, along);
  return out;
}
