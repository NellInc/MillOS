/**
 * What the dock ends stop a walker with (art entries B14, A15dock and D6).
 *
 * Under the rolling door the hall floor ends 0.3 m short of the raised plate, so
 * there is nowhere to stand past the doorway whether the door is up or down. The
 * walker stops in front of it, where a door coming down is never over them. A
 * driven forklift works over the plate and does not ask here.
 */
import { artOn } from '../../runtime/artSwitches';
import { DOCK_MIRROR } from './dockIronwork';

/** The doorway: half its width, and world z (either end of the hall) from sill to the bay's own block. */
export const DOCK_EDGE = { half: 2, from: 48, to: 49.2 } as const;
/** The store's side, and how far out its closed end stands (`GOODS_STORE.front` at the dock). */
const STORE_HALF = 1.33;
const STORE_OUT = 55.32;
const POST_RADIUS = 0.09;
const POST_Z = 50 + DOCK_MIRROR.u;

/** Whether a body of `radius` at a world point would stand in a truck doorway or a mirror's post. */
export function dockEdgeBlocks(x: number, z: number, radius: number): boolean {
  const across = Math.abs(x);
  const out = Math.abs(z);
  if (across > 8 || out < DOCK_EDGE.from - radius || out > 57) return false;
  const wall = artOn('B14');
  if (wall && across < DOCK_EDGE.half + radius && out < DOCK_EDGE.to + radius) return true;
  // ART D6: the store of sacks and film stands at the receiving door.
  if (z < 0 && artOn('D6') && across < STORE_HALF + radius && out < STORE_OUT + radius) return true;
  return (
    (wall || artOn('A15dock')) &&
    Math.hypot(across - DOCK_MIRROR.postX, out - POST_Z) < POST_RADIUS + radius
  );
}
