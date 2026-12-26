/**
 * The hour a picture shows, for scenery that moves on the plant's time (art
 * entry D7). The store's hour comes in half-second ticks and jumps; this is the
 * smooth one the valley's people walk by (`CommunityLife`), with the same holds:
 * a safety stop, a drill, a pause or a hidden tab stops it where it stands.
 */
import {
  advanceCommunityPeopleClock,
  advanceCommunityPresentationClock,
  STANDARD_HOURS_PER_REAL_SECOND,
} from './communityLife';
import { STANDARD_GAME_SPEED } from './pace';

export interface PresentedClock {
  /** The store's hour last seen, and the smooth one, both counted from day 0. */
  world: number;
  presentation: number;
  hour: number;
  /** Seconds of the standard pace that went by in this frame. */
  elapsed: number;
  moving: boolean;
  /** The hour jumped (a seek, a load): whatever moves should be placed afresh. */
  cut: boolean;
  /** How many times faster than the standard pace. */
  pace: number;
  emergency: boolean;
}

export const createPresentedClock = (worldHour: number): PresentedClock => ({
  world: worldHour,
  presentation: worldHour,
  hour: worldHour,
  elapsed: 0,
  moving: false,
  cut: true,
  pace: 1,
  emergency: false,
});

export interface PresentedNow {
  gameDay: number;
  gameTime: number;
  gameSpeed: number;
  emergencyActive: boolean;
  emergencyDrillMode: boolean;
  isTabVisible: boolean;
}

/** The most one tick moves the hour: half a second at the fastest pace. */
const ONE_TICK = 0.02;
/** A pause or the shift's end holds the clock in the very tick that moved the hour: no jump. */
export const stoppedInTick = (wasMoving: boolean, gameSpeed: number, observed: number): boolean =>
  wasMoving && gameSpeed <= 0 && observed > 0 && observed <= ONE_TICK;

export function stepPresentedClock(clock: PresentedClock, now: PresentedNow, delta: number): void {
  const worldHour = now.gameDay * 24 + now.gameTime;
  const observed = worldHour - clock.world;
  const emergency = now.emergencyActive || now.emergencyDrillMode;
  const held = emergency || !now.isTabVisible;
  const moving = !held && now.gameSpeed > 0;
  const before = clock.presentation;
  clock.presentation = advanceCommunityPresentationClock(
    before,
    worldHour,
    observed,
    delta,
    now.gameSpeed,
    now.isTabVisible,
    emergency
  );
  const presented = held ? 0 : clock.presentation - before;
  const stopped = stoppedInTick(clock.moving, now.gameSpeed, observed);
  clock.cut =
    !held && (observed < 0 || Math.abs(observed) > 0.5 || (!moving && observed !== 0 && !stopped));
  clock.hour = advanceCommunityPeopleClock(clock.hour, clock.presentation, presented, moving, held);
  if (clock.cut) clock.hour = worldHour;
  clock.world = worldHour;
  clock.elapsed = moving && !clock.cut ? presented / STANDARD_HOURS_PER_REAL_SECOND : 0;
  clock.moving = moving;
  clock.pace = moving ? now.gameSpeed / STANDARD_GAME_SPEED : 1;
  clock.emergency = emergency;
}

/** A smooth hour for the sky and for smoke, counted from day 0. */
export interface SmoothHour {
  hour: number;
  world: number;
  moving: boolean;
}

export const createSmoothHour = (): SmoothHour => ({
  hour: Number.NaN,
  world: Number.NaN,
  moving: false,
});

/**
 * Follows the store's hour without its half-second steps, never more than two
 * ticks behind. A drill or a safety stop does not hold it: clouds and smoke go on.
 */
export function stepSmoothHour(clock: SmoothHour, now: PresentedNow, delta: number): number {
  const world = now.gameDay * 24 + now.gameTime;
  const observed = Number.isNaN(clock.world) ? 0 : world - clock.world;
  if (!stoppedInTick(clock.moving, now.gameSpeed, observed))
    clock.hour = Math.max(
      world - 2 * ONE_TICK,
      advanceCommunityPresentationClock(
        clock.hour,
        world,
        observed,
        delta,
        now.gameSpeed,
        now.isTabVisible,
        false
      )
    );
  clock.world = world;
  clock.moving = now.gameSpeed > 0;
  return clock.hour;
}
