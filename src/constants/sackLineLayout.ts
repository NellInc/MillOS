import { artOn } from '../runtime/artSwitches';
import { floorOn } from './floorFinish';
import { palletLineOn, palletLineSolids, RING_PACKER_ID } from './palletLineLayout';
import { CONVEYOR_LAYOUT, SITE_LAYOUT } from './siteLayout';

/**
 * What the sack line (B2) stands on the hall floor, in world metres: a spur at
 * the back of each packer, and at the west end of the shipping belt the sack
 * lift, its table and the arm's post. All of it lies within the belt's own
 * width, so the walkway beside it stays as wide as it was.
 */
const { shipping, main } = CONVEYOR_LAYOUT;
const SHIPPING_Z = shipping.position[2];
/** West end of the shipping belt. */
const BELT_END_X = shipping.position[0] - shipping.length / 2;

/** The sack lift: the belt runs in on the east face, the table comes out of the west. */
export const SACK_LIFT = {
  minX: BELT_END_X - 1.7,
  maxX: BELT_END_X + 0.75,
  minZ: SHIPPING_Z - 1.17,
  maxZ: SHIPPING_Z + 1.17,
  height: 1.86,
} as const;

/** Where the arm's pairs come out and wait. */
export const SACK_TABLE = {
  minX: BELT_END_X - 3.36,
  maxX: SACK_LIFT.minX,
  minZ: SHIPPING_Z - 0.62,
  maxZ: SHIPPING_Z + 0.62,
  top: 0.78,
} as const;

/** Foot of the arm: in line with the belt, clear of the walkway's open half. */
export const SACK_ARM_FOOT = { x: -18.3, z: 38.7, half: 0.36, height: 1.72 } as const;

/**
 * Each spur leaves its packer half a metre west of the middle, which keeps it
 * clear of the main belt's rail brackets and the pull-cord posts.
 */
export const PACKER_SPUR = {
  offsetX: -0.5,
  halfWidth: 0.36,
  /** Back of the installed cabinets. */
  fromZ: SITE_LAYOUT.machines.packers[0].position[2] - 1.035,
  /** The main belt's frame, which stands close to the sacks when the belts are slim. */
  toZ: main.position[2] + (floorOn(4) ? 0.47 : 1.1),
  height: 1.5,
} as const;

export interface SackLineSolid {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minY: number;
  readonly maxY: number;
}

export function sackLineSolids(on = artOn('B2')): SackLineSolid[] {
  if (!on) return [];
  const ring = palletLineOn();
  const { x, z, half, height } = SACK_ARM_FOOT;
  return [
    { id: 'sack-lift', ...box(SACK_LIFT), minY: 0, maxY: SACK_LIFT.height },
    { id: 'sack-table', ...box(SACK_TABLE), minY: 0, maxY: 1 },
    {
      id: 'sack-arm',
      minX: x - half,
      maxX: x + half,
      minZ: z - half,
      maxZ: z + half,
      minY: 0,
      maxY: height,
    },
    ...palletLineSolids(ring),
    ...SITE_LAYOUT.machines.packers
      .filter(({ id }) => !(ring && id === RING_PACKER_ID))
      .map(({ id, position }) => ({
        id: `${id}-spur`,
        minX: position[0] + PACKER_SPUR.offsetX - PACKER_SPUR.halfWidth - 0.06,
        maxX: position[0] + PACKER_SPUR.offsetX + PACKER_SPUR.halfWidth + 0.06,
        minZ: PACKER_SPUR.toZ,
        maxZ: PACKER_SPUR.fromZ,
        minY: 0,
        maxY: PACKER_SPUR.height,
      })),
  ];
}

const box = ({ minX, maxX, minZ, maxZ }: Omit<SackLineSolid, 'id' | 'minY' | 'maxY'>) => ({
  minX,
  maxX,
  minZ,
  maxZ,
});
