/**
 * When the school rings its own bell (ART F8): at the start and the end of the
 * school day painted on its board, 9am to 3:30pm, by the game's clock.
 *
 * Pure state. The hour comes from the plant's clock, so a paused plant starts no
 * ringing; the strokes run on the frame's own time, as the swing does. A clock
 * that jumps (a save loaded, an hour chosen by hand) rings nothing: only a clock
 * seen running over the hour.
 */
export const SCHOOL_DAY_BELLS = [9, 15.5] as const;
/** Pulls on the rope at each, one to a swing of the bell (its period is 1.4 s). */
export const SCHOOL_BELL_PULLS = 6;
const PULL_EVERY_S = 1.43;
/** A longer step than this between two frames is a jump, game hours. */
const JUMP_HOURS = 0.25;

export interface SchoolDay {
  /** The hour of the last frame, or null before the first. */
  hour: number | null;
  pullsLeft: number;
  /** Seconds until the next pull. */
  wait: number;
}

export const createSchoolDay = (): SchoolDay => ({ hour: null, pullsLeft: 0, wait: 0 });

/** Advance to `hour` (0 to 24) after `delta` seconds. True when the rope is pulled now. */
export function stepSchoolDay(day: SchoolDay, hour: number, delta: number): boolean {
  const before = day.hour;
  day.hour = hour;
  if (before !== null) {
    const passed = (hour - before + 24) % 24;
    if (passed > 0 && passed < JUMP_HOURS)
      for (const bell of SCHOOL_DAY_BELLS)
        if (before < bell && hour >= bell) {
          day.pullsLeft = SCHOOL_BELL_PULLS;
          day.wait = 0;
        }
  }
  if (day.pullsLeft === 0) return false;
  day.wait -= delta;
  if (day.wait > 0) return false;
  day.wait = PULL_EVERY_S;
  day.pullsLeft -= 1;
  return true;
}
