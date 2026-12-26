/**
 * THE GARAGE FROM INSIDE (art entry D12): where everything stands in it.
 *
 * Metres in the building's own frame, as `MaintenanceBay` mounts it: +z runs out
 * through the doors, +x is to the right of somebody looking in, y is from the
 * yard. The building is turned a quarter, so out of the doors is the world's -x
 * and the building's +x is the world's +z. Plain numbers, safe to import early:
 * the walking map reads them.
 */
import { SITE_LAYOUT } from './siteLayout';

export const GARAGE = {
  /** Inner faces of the walls, and the head of both doorways. */
  side: 5.94,
  back: -4.94,
  front: 4.95,
  head: 4.98,
  /** The slab, a finger over the yard. */
  floor: 0.03,
  /** Middles of the two doorways: the lorry's stands open, the crane's bay is shut. */
  open: 3,
  shut: -3,
  halfDoor: 2,
  /** The lorry on its stands, nose to the yard: the tractor's own origin, and how far up it is. */
  lorry: { x: 3.55, z: -2.15, lift: 0.35 },
  pit: { x: 3.55, half: 0.47, from: -2.55, to: 4.3, depth: 1.5 },
  /** Where the engine rests: a timber cradle in the shut bay, and the steel stand by the lorry. */
  cradle: { x: -2.55, z: -2.75, top: 0.42 },
  stand: { x: 0.85, z: -2.3, top: 0.62 },
  /** The two who work here; `yaw` as a figure's own turn. */
  fitter: { x: 1.83, z: 1.55, yaw: Math.PI / 2 },
  craneHand: { x: -1.05, z: -3.95, yaw: 0.06 },
  chest: { x: 1.66, z: 0.36, yaw: 0.12 },
  /** Wheels off the lorry: two flat ones behind the pier. */
  wheels: { x: -0.35, z: 4.1 },
} as const;

/** The ceiling at a place across the building: two slopes to the ridge. */
export const garageCeiling = (x: number): number => 6.375 - 0.1003 * Math.abs(x);

export interface GarageSolid {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const [originX, , originZ] = SITE_LAYOUT.serviceYard.maintenanceGarage.position;
/** A place in the building to the world's. */
export const garageToWorld = (x: number, z: number): readonly [x: number, z: number] => [
  originX - z,
  originZ + x,
];
const rect = (id: string, x0: number, x1: number, z0: number, z1: number): GarageSolid => ({
  id: `garage-${id}`,
  minX: originX - z1,
  maxX: originX - z0,
  minZ: originZ + x0,
  maxZ: originZ + x1,
});
const G = GARAGE;
const about = (id: string, x: number, z: number, halfX: number, halfZ: number) =>
  rect(id, x - halfX, x + halfX, z - halfZ, z + halfZ);

/** What stops somebody on foot. The left of the open doorway is the way in. */
export const GARAGE_SOLIDS: readonly GarageSolid[] = [
  rect('back', -6.05, 6.05, -5.05, -4.4),
  rect('left', -6.1, -5.85, -5.05, 5.55),
  rect('right', 5.25, 6.1, -5.05, 5.55),
  rect('left-pier', -6.1, -5, 4.95, 5.6),
  rect('shut-door', -5, -1, 4.95, 5.25),
  rect('pier', -1, 1, 4.95, 5.6),
  rect('leaves', 0.98, 1.24, 3.95, 5.1),
  rect('right-pier', 4.76, 6.1, 3.95, 5.6),
  about('left-column', -5.35, 6.08, 0.42, 0.42),
  about('right-column', 5.35, 6.08, 0.42, 0.42),
  // The lorry on its stands, and the open end of the pit before it.
  rect('lorry', G.lorry.x - 1.3, G.lorry.x + 1.3, G.lorry.z - 1.25, G.lorry.z + 5.05),
  rect('pit', G.pit.x - G.pit.half, G.pit.x + G.pit.half, 2.8, G.pit.to),
  about('engine-stand', G.stand.x, G.stand.z, 0.72, 0.42),
  about('engine-cradle', G.cradle.x, G.cradle.z, 0.75, 0.45),
  about('tool-chest', G.chest.x, G.chest.z, 0.38, 0.3),
  about('work-lamp', 1.08, 2.0, 0.16, 0.16),
  about('wheels', G.wheels.x, G.wheels.z, 0.56, 0.56),
  about('fitter', G.fitter.x, G.fitter.z, 0.22, 0.22),
  about('crane-hand', G.craneHand.x, G.craneHand.z, 0.22, 0.22),
];
