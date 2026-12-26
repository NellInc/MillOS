/**
 * The taco truck as a walker meets it (art entry D17), in world metres: its
 * body from bumper to bumper and mirror to shelf. The shelf is chest high, so
 * the queue stops at it.
 */
import { RAILWAY_STATION } from './railwayLayout';

const [x, , z] = RAILWAY_STATION.foodTruck.position;

export const TACO_TRUCK_SOLIDS = [
  { id: 'taco-truck', minX: x - 1.36, maxX: x + 1.36, minZ: z - 3.6, maxZ: z + 4.4 },
  { id: 'taco-truck-shelf', minX: x - 1.88, maxX: x - 1.36, minZ: z - 1.85, maxZ: z + 0.85 },
] as const;
