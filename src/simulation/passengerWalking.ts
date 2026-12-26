/**
 * THE TWO AT THE COACH STOP, IN STEPS (C2): off the lift and round to the bench,
 * up to the kerb when the coach comes, and aboard. Same places and same hours as
 * `samplePassenger` has them: they cross the door on the timetable's second and
 * rise when it says; the turns are taken from the wait at the kerb.
 */
import type { CommunityPose, CommunityStop } from './communityLife';
import { SEAT_STAND, WalkPlan, type Standing } from './footsteps';
import { STANDARD_GAME_SPEED } from './pace';
import { placeOnPlan } from './routeWalking';
import { walkStyleOf } from './walkStyles';

const HOURS_PER_SECOND = STANDARD_GAME_SPEED / 3600;
const SECONDS_PER_METRE = 1 / 1.25;
type Spot = CommunityStop['position'];

export interface PassengerPlaces {
  readonly id: string;
  readonly door: Spot;
  readonly seat: CommunityStop;
  readonly kerb: Spot;
  readonly round?: Spot;
  /** Hours from the kerb to the door. */
  readonly boarding: number;
  /** The bus phases at which they step off, are on their feet, and leave the kerb. */
  readonly off: number;
  readonly risen: number;
  readonly board: number;
  /** What is underfoot between the lift's sill and the shelter's floor. */
  readonly floor: (x: number, z: number) => number;
}
export interface PassengerTrip {
  readonly plan: WalkPlan;
  /** Bus phase at which it begins and ends. */
  readonly begins: number;
  readonly ends: number;
}

export function layPassengerTrips(places: PassengerPlaces) {
  const { id, door, seat, kerb, round, boarding, off, risen, board, floor } = places;
  const style = walkStyleOf(id);
  const facing = seat.rotation;
  const front: Spot = [
    seat.position[0] + Math.sin(facing) * SEAT_STAND,
    kerb[1],
    seat.position[2] + Math.cos(facing) * SEAT_STAND,
  ];
  const trip = (way: readonly Spot[], from: Standing, to: Standing, hours?: number) => {
    let metres = 0;
    const along = way.map(([x, , z], i) => {
      if (i > 0) metres += Math.hypot(x - way[i - 1][0], z - way[i - 1][2]);
      return metres;
    });
    const seconds = hours ? hours / HOURS_PER_SECOND : metres * SECONDS_PER_METRE;
    return new WalkPlan({
      points: way.map(([x, y, z], i) => ({ x, y, z, at: (along[i] / metres) * seconds })),
      from,
      to,
      style,
      ground: floor,
    });
  };
  const timed = (plan: WalkPlan, begins: number): PassengerTrip => ({
    plan,
    begins,
    ends: begins + plan.seconds * HOURS_PER_SECOND,
  });
  const aboard: Standing = { yaw: null, through: true };
  const alight = trip(round ? [door, round, front] : [door, front], aboard, {
    yaw: facing,
    seat: true,
  });
  const step = trip([front, kerb], { yaw: facing, seat: true }, { yaw: facing });
  const enter = trip([kerb, door], { yaw: facing }, aboard, boarding);
  return {
    alight: timed(alight, off),
    kerb: timed(step, risen),
    enter: timed(enter, board - enter.early * HOURS_PER_SECOND),
    front,
  };
}
export type PassengerTrips = ReturnType<typeof layPassengerTrips>;

/** Put them on a trip at a bus phase; before it and after it they stand at its ends. */
export function placePassenger(
  pose: CommunityPose,
  { plan, begins }: PassengerTrip,
  phase: number,
  floor: PassengerPlaces['floor']
) {
  placeOnPlan(pose, plan, (phase - begins) / HOURS_PER_SECOND);
  pose.position[1] = floor(pose.position[0], pose.position[2]);
}
