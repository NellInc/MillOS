/**
 * A forklift stands in the way of somebody on foot (art entry endCars). The hall's
 * furniture stops a player since A24; the forklifts did not, and a walk that crossed
 * a lane went through the truck and its driver.
 *
 * Its body and forks are a capsule along its heading. Only a step that goes further in
 * is refused, so a forklift that drives up to somebody never holds them.
 */
import { artOn } from '../../runtime/artSwitches';
import { positionRegistry } from '../../utils/positionRegistry';

/** Metres: behind and ahead of its middle, half its width, and the walker's own half width. */
const BODY = { behind: 0.8, ahead: 1.05, half: 0.46, walker: 0.3 } as const;

const depth = (
  x: number,
  z: number,
  lift: { readonly x: number; readonly z: number; readonly dirX?: number; readonly dirZ?: number }
): number => {
  const { dirX = 0, dirZ = 1 } = lift;
  const along = Math.max(
    -BODY.behind,
    Math.min(BODY.ahead, (x - lift.x) * dirX + (z - lift.z) * dirZ)
  );
  return BODY.half + BODY.walker - Math.hypot(x - lift.x - dirX * along, z - lift.z - dirZ * along);
};

/** Whether a step from (fromX, fromZ) to (x, z) walks into a forklift. */
export function walksIntoForklift(x: number, z: number, fromX: number, fromZ: number): boolean {
  if (!artOn('endCars')) return false;
  for (const lift of positionRegistry.getAllEntities()) {
    if (lift.kind === 'truck') continue;
    const inside = depth(x, z, lift);
    if (inside > 0 && inside > depth(fromX, fromZ, lift)) return true;
  }
  return false;
}
