/**
 * Where the mill's own lorry is now (art entry D8), for readers outside the
 * scene: the walking body, a driven forklift, another lane's vehicle. World
 * metres, written in place by `MillTruckWash`; nothing allocates.
 */
export const millLorryNow = {
  /** The lorry is in the world: `D8` is on and the yard is mounted. */
  present: false,
  moving: false,
  /** It stands at its rest by the gate, out of the way of whoever crosses its lane. */
  atRest: true,
  minX: 0,
  maxX: 0,
  minZ: 0,
  maxZ: 0,
};

/** Whether a body of `radius` at a world point would stand in the lorry. */
export function millLorryBlocks(x: number, z: number, radius: number): boolean {
  const now = millLorryNow;
  return (
    now.present &&
    x > now.minX - radius &&
    x < now.maxX + radius &&
    z > now.minZ - radius &&
    z < now.maxZ + radius
  );
}
