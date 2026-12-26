/**
 * WHERE THE WHEAT GOES INTO THE GRAIN ELEVATOR (art entry B12), in world metres:
 * plain data for the walking map and for what is drawn. No three.js.
 */
import { SITE_LAYOUT } from './siteLayout';

const [x, , z] = SITE_LAYOUT.bulkStorage.elevator.position;

/** The hopper on the boot's -x side: its middle, and the height of its rim. */
export const ELEVATOR_HOPPER = { x: x - 3.85, z: z - 0.45, rim: 2.5 } as const;
/** Where the trough from the receiving grate leaves the ground and climbs to the hopper. */
export const TROUGH_CLIMB = { x: x - 9.6, half: 0.4 } as const;

/** What a walker comes up against: the concrete the tower stands on, the climbing trough, and the end of the other. */
export const GRAIN_ELEVATOR_SOLIDS = [
  { id: 'grain-elevator-plinth', minX: x - 5.5, maxX: x + 5.5, minZ: z - 4.5, maxZ: z + 4.5 },
  {
    id: 'grain-elevator-climb',
    minX: TROUGH_CLIMB.x - 0.5,
    maxX: x - 5.5,
    minZ: ELEVATOR_HOPPER.z - TROUGH_CLIMB.half,
    maxZ: ELEVATOR_HOPPER.z + TROUGH_CLIMB.half,
  },
  // The low steel box where the trough from the yard's own grate meets the plinth.
  { id: 'grain-elevator-yard-end', minX: x + 5.5, maxX: x + 6.5, minZ: z - 0.48, maxZ: z + 0.48 },
] as const;
