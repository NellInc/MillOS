/**
 * THE PACKING FLOOR'S VACUUM (B4): where it stands, and where its user stands while
 * the packer from PACK LINE 1 goes over the floor between the first two packers. Plain
 * data in world metres: the round (`communityLife.ts`), the hands
 * (`workers/vacuumWork.ts`), the drawn machine (`work/PackingVacuum.tsx`) and what a
 * visitor on foot walks into (`hallWalkingSolids.ts`) all read these.
 */
import { artOn } from '../runtime/artSwitches';
import type { Vec3Tuple } from './siteLayout';

export const PACKING_VACUUM_ON = artOn('B4');
/** Whose round it is part of. */
export const VACUUM_USER = 'mill-packer';
export const VACUUM_TASK = 'Vacuuming the packing floor';
export const VACUUM_AWAY_TASK = 'Putting the vacuum away';

const PAD = 0.16;
/** The drum on its wheels, in the bay between the first table of sacks and PACK LINE 2. */
export const VACUUM_AT = { x: -2.86, y: PAD, z: -10.62, turn: 0.42, radius: 0.3 } as const;

/** Beside the drum, where the wand is taken up and hung back. */
export const VACUUM_START: Vec3Tuple = [-3.0, PAD, -9.62];
const EAST = Math.PI / 2;
/** Place, facing and game hours of each spell, a stride or more apart. They follow the clean strokes in the flour. */
export const VACUUM_SPELLS: readonly (readonly [Vec3Tuple, number, number])[] = [
  [VACUUM_START, EAST, 0.18],
  [[-2.2, PAD, -9.05], EAST + 0.08, 0.2],
  // The longest at the edge of the flour itself, short of the drain at the pad's foot.
  [[-1.25, PAD, -9.05], EAST - 0.05, 0.26],
];
/** Up on to the pad and down again in front of the drum, clear of the operator's mat. */
export const VACUUM_WAY: readonly Vec3Tuple[] = [
  [-3.4, 0, -7.15],
  [-3.4, PAD, -7.6],
  [-3.4, PAD, -8.7],
];
