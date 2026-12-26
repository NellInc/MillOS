import { artOn } from '../runtime/artSwitches';

/**
 * The finishing round of what stands, lies and moves on the hall's floor
 * (`finFloor`). Its parts were judged one by one, so each can be left out by
 * itself: a number in `LEFT_OUT` puts that part back as it was.
 *
 *  1 dark where things touch the floor    7 floor drains
 *  4 the sack belts                       8 extinguishers, benches, the hand sign
 *  5 sacks, pallets and their bays       10 the two robots
 *                                        11 window bars, dust, deck plate
 */
export type FloorPart = 1 | 4 | 5 | 7 | 8 | 10 | 11;

const LEFT_OUT: readonly FloorPart[] = [];

/** Whether a part of the round is on, for layout and geometry. Read as the page loads. */
export const floorOn = (part: FloorPart): boolean => artOn('finFloor') && !LEFT_OUT.includes(part);
