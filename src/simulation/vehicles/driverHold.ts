/**
 * Why a driven forklift is not moving when its driver asks it to: someone on
 * foot has the way, or the way is blocked, and by what. The safety stop and the
 * drill have their own banner and are never named here.
 *
 * Working if the reason stands while the throttle is held against it, does not
 * flicker as the forklift noses up to an obstacle, and goes when the throttle
 * does or the way clears (driverHold.test.ts).
 */
import type { DriverHold } from '../../stores/forkliftDriveStore';
import {
  forkliftFootprintBlocked,
  type ManualFootprintBlocked,
  type ManualForkliftState,
} from './forkliftManualDrive';
import { manualStaticBlocked, type ManualWorldFrame } from './forkliftManualWorld';

/** Someone stepping on and off the stop distance does not flicker the words. */
const YIELD_LINGER_SECONDS = 0.4;
/**
 * A blocked forklift closes the last centimetres in small moves, free one frame
 * and stopped the next: it is on its way again once it is this far from there.
 */
const MOVED_ON_METRES = 0.15;
/** How far on the throttle would take it, to see what it is against. */
const NUDGE_METRES = 0.06;

/** The reason shown, updated in place. */
export interface DriverHoldState {
  hold: DriverHold | null;
  direction: number;
  clearSeconds: number;
  x: number;
  z: number;
}
export const createDriverHoldState = (): DriverHoldState => ({
  hold: null,
  direction: 0,
  clearSeconds: 0,
  x: 0,
  z: 0,
});

/** The world without its vehicles, on the frame the forklift's own test reads. */
export const createStaticObstruction =
  (frame: ManualWorldFrame): ManualFootprintBlocked =>
  (x, z, radius) =>
    manualStaticBlocked(x, z, radius, frame.originGround, frame.segments) ||
    !!frame.door?.(x, z, radius);

/** Another vehicle only when the world without vehicles would let it on. */
const blockedBy = (
  at: ManualForkliftState,
  direction: number,
  loaded: boolean,
  everything: ManualFootprintBlocked,
  world: ManualFootprintBlocked
): DriverHold => {
  const x = at.x + Math.sin(at.heading) * NUDGE_METRES * direction;
  const z = at.z + Math.cos(at.heading) * NUDGE_METRES * direction;
  return forkliftFootprintBlocked(x, z, at.heading, loaded, everything) &&
    !forkliftFootprintBlocked(x, z, at.heading, loaded, world)
    ? 'vehicle'
    : 'obstacle';
};

export function stepDriverHold(
  state: DriverHoldState,
  vehicle: ManualForkliftState,
  throttle: number,
  yielding: boolean,
  loaded: boolean,
  deltaSeconds: number,
  everything: ManualFootprintBlocked,
  world: ManualFootprintBlocked
): DriverHold | null {
  const direction = Math.sign(throttle) || 0;
  if (direction !== 0 && (yielding || vehicle.blocked)) {
    state.hold = yielding ? 'pedestrian' : blockedBy(vehicle, direction, loaded, everything, world);
    state.direction = direction;
    state.clearSeconds = 0;
    state.x = vehicle.x;
    state.z = vehicle.z;
  } else if (state.hold !== null) {
    state.clearSeconds += Math.max(0, deltaSeconds);
    const movedOn =
      state.hold === 'pedestrian'
        ? state.clearSeconds >= YIELD_LINGER_SECONDS
        : Math.hypot(vehicle.x - state.x, vehicle.z - state.z) > MOVED_ON_METRES;
    if (direction !== state.direction || movedOn) state.hold = null;
  }
  return state.hold;
}
