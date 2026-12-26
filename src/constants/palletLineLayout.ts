import { artOn } from '../runtime/artSwitches';
import { CONVEYOR_LAYOUT, SITE_LAYOUT } from './siteLayout';

/**
 * WHERE THE PALLET LINE STANDS (B1), in world metres. PACK LINE 1 fills its
 * sacks on a turning ring of spouts. They cross the main belt on a low bridge of
 * rollers, turn west along the roller line, and an arm stacks them on a pallet
 * that is wrapped on the turntable and goes down in the pallet lift. The other
 * two packers keep the main belt. Light: no three, no React.
 *
 * It needs the full roller bed (A13) and the sack line (B2) it grows out of.
 */
export const palletLineOn = (): boolean => artOn('B1') && artOn('A13') && artOn('B2');
export const PALLET_LINE = palletLineOn();

const RING_AT = SITE_LAYOUT.machines.packers[0].position;
const ROLLER_Z = CONVEYOR_LAYOUT.roller.position[2];

/** The packer that turns. Its place, name and count stay the plant's own. */
export const RING_PACKER_INDEX = 0;
export const RING_PACKER_ID = SITE_LAYOUT.machines.packers[RING_PACKER_INDEX].id;

export const RING = {
  x: RING_AT[0],
  z: RING_AT[2],
  spouts: 8,
  /** Middle of a hanging sack, out from the axis. */
  radius: 0.93,
  /** Top of a hanging sack. */
  mouthY: 1.71,
  /** Half the cabinet it stands in, across and deep. */
  halfX: 1.11,
  halfZ: 1.035,
} as const;

/** The bridge of rollers over the main belt. */
export const BRIDGE = {
  x: RING.x - 0.5,
  halfWidth: 0.29,
  fromZ: RING.z - 0.99,
  top: 0.98,
  turnRadius: 0.8,
} as const;

/** Rollers of the long bed, and the table that carries them on to the arm. */
export const LANE = { z: ROLLER_Z, top: 0.9, halfWidth: 0.46, stopX: -16.68 } as const;

/** The table past the end of the roller bed. */
export const PICK_TABLE = {
  minX: -16.78,
  maxX: CONVEYOR_LAYOUT.roller.position[0] - CONVEYOR_LAYOUT.roller.length / 2 - 0.02,
  minZ: ROLLER_Z - 0.62,
  maxZ: ROLLER_Z + 0.62,
} as const;

export const PALLET_ARM_FOOT = { x: -17.12, z: -20.78, half: 0.36, height: 1.72 } as const;

/** Tops of the low rollers a pallet runs on. */
export const PALLET_RUN_TOP = 0.16;
export const PALLET_STATION = { x: -18.35, z: -19.05 } as const;
export const PALLET_STORE = { x: -18.35, z: -21.55, stacked: 8 } as const;
export const TURNTABLE = { x: -21.7, z: -19.05, radius: 0.82 } as const;
export const WRAP_MAST = { x: -21.7, z: -20.42, height: 2.25 } as const;

/** The pallet lift: finished pallets go down to the dispatch store. */
export const PALLET_LIFT = {
  minX: -25.08,
  maxX: -23.55,
  minZ: -19.78,
  maxZ: -18.32,
  height: 2.05,
} as const;

export interface PalletLineSolid {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minY: number;
  readonly maxY: number;
}
const block = (
  id: string,
  [minX, maxX]: readonly [number, number],
  [minZ, maxZ]: readonly [number, number],
  maxY: number
): PalletLineSolid => ({ id, minX, maxX, minZ, maxZ, minY: 0, maxY });

/**
 * What it stands on the floor. It takes the place of the old cell's footprints
 * (`END_OF_LINE_FOOTPRINTS`): the blocks close every gap a player could step into
 * and not out of, and each edge has something drawn at it.
 */
export function palletLineSolids(on = palletLineOn()): PalletLineSolid[] {
  if (!on) return [];
  const table = PICK_TABLE;
  const arm = PALLET_ARM_FOOT;
  const store = PALLET_STORE;
  return [
    block(
      'sack-bridge',
      [BRIDGE.x - BRIDGE.halfWidth - 0.08, BRIDGE.x + BRIDGE.halfWidth + 0.08],
      [ROLLER_Z + 1.2, RING.z - RING.halfZ],
      1.2
    ),
    // The table and the gap the sacks are swung over, out to the yellow rail.
    block('pallet-table', [-17.9, table.maxX], [table.minZ - 0.08, ROLLER_Z + 1.2], 1.2),
    block(
      'pallet-arm',
      [arm.x - arm.half, arm.x + arm.half],
      [arm.z - arm.half, table.minZ - 0.08],
      arm.height
    ),
    block(
      'pallet-store',
      [store.x - 0.6, store.x + 0.6],
      [store.z - 0.52, PALLET_STATION.z - 0.52],
      1.4
    ),
    // The low rollers and the rail along them.
    block(
      'pallet-run',
      [PALLET_LIFT.maxX, PALLET_STATION.x + 0.9],
      [PALLET_STATION.z - 0.55, PALLET_STATION.z + 1.15],
      1.4
    ),
    block(
      'film-table',
      [TURNTABLE.x - 0.9, TURNTABLE.x + 0.9],
      [TURNTABLE.z - 0.92, TURNTABLE.z],
      1.4
    ),
    block(
      'film-mast',
      [WRAP_MAST.x - 0.45, WRAP_MAST.x + 0.58],
      [WRAP_MAST.z - 0.42, TURNTABLE.z - 0.5],
      WRAP_MAST.height
    ),
    { id: 'pallet-lift', ...PALLET_LIFT, minY: 0, maxY: PALLET_LIFT.height },
  ];
}
