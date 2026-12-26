/**
 * Where the valley's traffic is now (art entry D7), for the walking body.
 * Written in place by `ValleyTraffic`; nothing allocates, and nothing here
 * reaches the plant, the forklifts or the crew.
 */
export interface SolidVehicle {
  /** The middle of the body on the ground, and its heading. */
  x: number;
  z: number;
  yaw: number;
  halfLength: number;
  halfWidth: number;
  present: boolean;
  /** Metres a second along its yaw. */
  speed: number;
}
export const valleyTrafficNow: {
  vehicles: readonly SolidVehicle[];
  /** The feed merchant's tanker (art entry D19), which D7 does not drive. */
  tanker: SolidVehicle | null;
  /** The stacks of empties in the front yard and the pallet truck that moves them (`FrontYardWork`). */
  yard: readonly SolidVehicle[];
  /** The farm's tractor and the trailer of bran behind it (art entry B24), which D7 does not drive. */
  farm: readonly SolidVehicle[];
} = { vehicles: [], tanker: null, yard: [], farm: [] };

/** Whether a body of `radius` at a world point would stand in one of them. */
export function valleyTrafficBlocks(x: number, z: number, radius: number): boolean {
  for (const v of valleyTrafficNow.vehicles) if (v.present && stands(v, x, z, radius)) return true;
  for (const v of valleyTrafficNow.yard) if (v.present && stands(v, x, z, radius)) return true;
  for (const v of valleyTrafficNow.farm) if (v.present && stands(v, x, z, radius)) return true;
  const { tanker } = valleyTrafficNow;
  return !!tanker?.present && stands(tanker, x, z, radius);
}
/** The walking body's own radius (`FIRST_PERSON_RADIUS`). */
const WALKER = 0.4;
/**
 * The walking body tests only where it is going, so a stack put down on somebody
 * would hold them there: it is no solid again until they are clear of it.
 */
export function letOut(v: SolidVehicle, { x, z }: { readonly x: number; readonly z: number }) {
  v.present = !stands(v, x, z, WALKER);
}
function stands(v: SolidVehicle, x: number, z: number, radius: number): boolean {
  const dx = x - v.x;
  const dz = z - v.z;
  const sin = Math.sin(v.yaw);
  const cos = Math.cos(v.yaw);
  const along = Math.max(0, Math.abs(dx * sin + dz * cos) - v.halfLength);
  const over = Math.max(0, Math.abs(dx * cos - dz * sin) - v.halfWidth);
  return Math.hypot(along, over) < radius;
}
