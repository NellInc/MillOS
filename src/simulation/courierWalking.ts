/**
 * THE COURIER'S MORNING, IN STEPS (C2): down the street with the cart, round its
 * side to check it, back to the handle and away. Same places and same hours as
 * `sampleCommunityDelivery` has them; the turns are taken from the stand beside
 * the cart, and the cart starts and stops with the hands on it.
 */
import type { CommunityStop } from './communityLife';
import { WalkPlan, type Standing } from './footsteps';
import { STANDARD_GAME_SPEED } from './pace';
import { walkStyleOf } from './walkStyles';

type Spot = CommunityStop['position'];
export interface CourierPlaces {
  readonly start: number;
  readonly parked: number;
  readonly stepAround: number;
  readonly inspect: number;
  readonly returning: number;
  readonly turn: number;
  readonly pull: number;
  readonly gone: number;
  readonly entry: Spot;
  readonly handle: Spot;
  readonly side: Spot;
  readonly check: Spot;
}
export interface CourierTrip {
  readonly plan: WalkPlan;
  /** Game hours at which it begins. */
  readonly begins: number;
  /** It sets off from a stand, rather than from the end of the street. */
  readonly rested: boolean;
}

const HOURS_PER_SECOND = STANDARD_GAME_SPEED / 3600;

function lay(places: CourierPlaces): readonly CourierTrip[] {
  const { entry, handle, side, check } = places;
  const style = walkStyleOf('village-courier');
  const trip = (
    leaves: number,
    arrives: number,
    way: readonly Spot[],
    from: Standing,
    to: Standing
  ): CourierTrip => {
    let total = 0;
    const along = way.map(([x, , z], i) => {
      if (i > 0) total += Math.hypot(x - way[i - 1][0], z - way[i - 1][2]);
      return total;
    });
    const seconds = (arrives - leaves) / HOURS_PER_SECOND;
    const plan = new WalkPlan({
      points: way.map(([x, y, z], i) => ({ x, y, z, at: (along[i] / total) * seconds })),
      from,
      to,
      style,
    });
    return { plan, begins: leaves - plan.early * HOURS_PER_SECOND, rested: !from.through };
  };
  const { start, parked, stepAround, inspect, returning, turn, pull, gone } = places;
  const south = Math.PI;
  const cart = Math.PI / 2;
  return [
    trip(start, parked, [entry, handle], { yaw: south, through: true }, { yaw: south }),
    trip(stepAround, inspect, [handle, side, check], { yaw: south, spare: false }, { yaw: cart }),
    trip(returning, turn, [check, side, handle], { yaw: cart }, { yaw: 0, spare: false }),
    trip(pull, gone, [handle, entry], { yaw: 0, spare: false }, { yaw: 0, through: true }),
  ];
}

/** The trip the courier is on, or came to their stand by, at an hour of the day. */
export function createCourierWalk(places: CourierPlaces) {
  let trips: readonly CourierTrip[] | undefined;
  return (h: number): CourierTrip | null => {
    if (h < places.start || h >= places.gone) return null;
    trips ??= lay(places);
    let i = trips.length - 1;
    while (i > 0 && h < trips[i].begins) i -= 1;
    return trips[i];
  };
}
/** Seconds into a trip at an hour. */
export const courierSecond = (trip: CourierTrip, h: number) => (h - trip.begins) / HOURS_PER_SECOND;
