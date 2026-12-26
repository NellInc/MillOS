import { BREAK_ROLL_DIFFERENTIAL } from '../../stores/millingSources';
import { clampFrameDelta, easeToward } from '../../simulation/lineFlow';

/**
 * HOW ONE MILL TURNS, frame by frame.
 *
 * The plant thinks twice a second, so anything turned by the plant's own time
 * jumps twice a second. This follows the render clock between those thoughts:
 * the rolls run at the line's rate (D-114) while the mill is working, run down
 * when it stops, and hold exactly where they are while the clock is held.
 */
export interface MillDrive {
  /** Plant seconds of turning at 100% of the line. */
  turned: number;
  /** The line's rate as the rolls have it now, 0 when they have run down. */
  rate: number;
  /** Front and tail of a charge along the whole path, from feed to meal, 0 to 1. */
  front: number;
  last: number;
  /** Metres the stock has fallen. */
  fallen: number;
}

export const createMillDrive = (): MillDrive => ({
  turned: 0,
  rate: Number.NaN,
  front: 0,
  last: 0,
  fallen: 0,
});

/** Radians a plant second at 100%, as `millRollerSpin` has them: the upper roll is the fast one. */
export const FAST_ROLL_RATE = 4.5;
export const fastRollAngle = (turned: number) => turned * FAST_ROLL_RATE;
export const slowRollAngle = (turned: number) =>
  (-turned * FAST_ROLL_RATE) / BREAK_ROLL_DIFFERENTIAL;

/** Flutes round a roll. A frame never turns it half a flute, or it would seem to run backwards. */
export const ROLL_FLUTES = 30;
const MOST_IN_A_FRAME = (0.42 * 2 * Math.PI) / ROLL_FLUTES / FAST_ROLL_RATE;

const RUN_DOWN_SECONDS = 0.55;
/** Both windows look into the same run. The wheat has to reach the rolls
 * before meal can come out, and the meal drains last when the feed shuts. */
export const MILL_FALLS = {
  wheat: { z: 0.472, from: 1.3, to: 0.982 },
  meal: { z: 0.392, from: 0.93, to: 0.45 },
} as const;
export const WHEAT_DROP = MILL_FALLS.wheat.from - MILL_FALLS.wheat.to;
export const TOTAL_DROP = WHEAT_DROP + MILL_FALLS.meal.from - MILL_FALLS.meal.to;
export const FALL_METRES_PER_SECOND = 1.05;

/**
 * One frame. `plantRate` is plant seconds to a real one (0 while the clock is
 * held), `lineRate` the line's setting while this mill works and 0 otherwise.
 */
export function stepMillDrive(
  drive: MillDrive,
  delta: number,
  plantRate: number,
  lineRate: number
): void {
  const working = lineRate > 0;
  if (Number.isNaN(drive.rate)) {
    // First seen: as it has long been, never starting up because somebody looked.
    drive.rate = lineRate;
    drive.front = working ? 1 : 0;
    drive.last = 0;
  }
  const seconds = clampFrameDelta(delta) * (plantRate > 0 ? plantRate : 0);
  if (seconds === 0) return;
  drive.rate = easeToward(drive.rate, lineRate, seconds, RUN_DOWN_SECONDS);
  if (drive.rate < 0.02 && !working) drive.rate = 0;
  drive.turned += Math.min(drive.rate * seconds, MOST_IN_A_FRAME);
  const drop = (seconds * FALL_METRES_PER_SECOND) / TOTAL_DROP;
  if (working) {
    if (drive.last > 0) drive.front = drive.last = 0;
    drive.front = Math.min(1, drive.front + drop);
  } else if (drive.front > 0) {
    // The gate is shut: what was in the air still lands.
    drive.front = Math.min(1, drive.front + drop);
    drive.last = Math.min(1, drive.last + drop);
    if (drive.last === 1) drive.front = drive.last = 0;
  }
  if (drive.front > drive.last) drive.fallen += FALL_METRES_PER_SECOND * Math.min(seconds, 0.05);
}
