import { FOWL_SECONDS_AN_HOUR } from './fowlCourse';

/** The birds' clock (fowlCourse.ts), set once a frame by `Fowl`; their water reads it as well. */
export const FOWL_CLOCK = { seconds: 12 * FOWL_SECONDS_AN_HOUR, still: false };
