import { artOn } from '../runtime/artSwitches';

/**
 * The finishing round of the roller mills, the grain pipes and the hall's backs and
 * undersides (`finMills`). Its parts are judged one by one, so each can be left out
 * by itself: a number in `LEFT_OUT` puts that part back as it was.
 *
 *  2 the mills' paint, finish and windows, and the grain in the pipes' glasses
 *  3 the pipes from the mills to the sifters
 *  9 the switchboards' backs, the cable ladder, the holes in the gallery's deck
 */
export type MillPart = 2 | 3 | 9;

const LEFT_OUT: readonly MillPart[] = [];

/** Whether a part of the round is on, for layout and geometry. Read as the page loads. */
export const millOn = (part: MillPart): boolean => artOn('finMills') && !LEFT_OUT.includes(part);
