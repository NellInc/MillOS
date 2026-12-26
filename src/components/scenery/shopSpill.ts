import { windowMiddle } from '../../constants/meadowBakery';
import { BAKERY, MEADOW_ROW } from '../../constants/meadowWay';

type Patch = readonly [number, number, number, number, number, string, number, number];
/** The walk's paving over the ground the lamps' pools lie on, m. */
const LIFT = 0.018;

/**
 * What the lit windows of the Meadow row throw on the walk (endSquare): one patch from each of a
 * window's three lights, with the dark of the bars between them, a wide faint one round all
 * three, and the open door's. They join the pools of the street lamps in one draw.
 */
export function shopSpill(): Patch[] {
  const front = MEADOW_ROW.front;
  const patches: Patch[] = [];
  for (let i = 0; i < MEADOW_ROW.count; i++) {
    const z = windowMiddle(i);
    const warm = i === 3 ? '#ffe2bd' : '#ffd6a3';
    patches.push([front + 2.1, z, 3.1, 3.4, 0.12, warm, 0, LIFT]);
    for (const k of [-1, 0, 1])
      patches.push([front + 1.65, z + k * 1.27, 1.7, 0.9, 0.105, warm, 0, LIFT]);
  }
  const door = (BAKERY.left + BAKERY.right) / 2;
  patches.push([front + 1.15, door, 2.5, 0.95, 0.2, '#ffdcae', 0, LIFT]);
  return patches;
}
