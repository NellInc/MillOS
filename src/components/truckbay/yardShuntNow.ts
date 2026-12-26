/**
 * Where the yard tractor and the drop yard's trailers are now (art entry D5),
 * for readers outside the scene: the walking body, a minimap, another lane.
 * Written in place by `YardShunt`; nothing allocates.
 */
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PARKED_TRAILER_HALF } from './dockYardDressingLayout';
import { createShuntPose, YARD_TRACTOR, type ShuntPose } from './yardShunt';

const [PAD_X, , PAD_Z] = SITE_LAYOUT.serviceYard.trailerDropYard.position;

export const yardShuntNow: { present: boolean; readonly pose: ShuntPose } = {
  /** The tractor is in the world: `D5` is on and the drop yard is mounted. */
  present: false,
  /** In the pad's own metres; the functions below take world ones. */
  pose: createShuntPose(),
};

/** How far a point is from a box that stands at (px, pz) facing `yaw`; 0 inside. */
function gap(
  dx: number,
  dz: number,
  yaw: number,
  front: number,
  back: number,
  half: number
): number {
  const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const over = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) - half;
  const beyond = Math.max(along - front, -back - along);
  return Math.hypot(Math.max(0, beyond), Math.max(0, over));
}

/** Metres from a world point to the tractor and to whichever trailer is on its plate. */
export function metresToMovingShunt(x: number, z: number, pose = yardShuntNow.pose): number {
  const px = x - PAD_X;
  const pz = z - PAD_Z;
  const { front, back, halfWidth } = YARD_TRACTOR;
  const own = gap(px - pose.x, pz - pose.z, pose.yaw, front, back, halfWidth);
  if (pose.coupled < 0) return own;
  const t = pose.trailers[pose.coupled];
  return Math.min(own, gap(px - t.x, pz - t.z, t.yaw, -0.1, 11.7, PARKED_TRAILER_HALF.width));
}

/** Whether a body of `radius` at a world point would stand in the tractor or a drop-yard trailer. */
export function yardShuntBlocks(x: number, z: number, radius: number): boolean {
  const { present, pose } = yardShuntNow;
  if (!present) return false;
  const px = x - PAD_X;
  const pz = z - PAD_Z;
  if (px < -14 || px > 36 || pz < -20 || pz > 50) return false;
  const { front, back, halfWidth } = YARD_TRACTOR;
  if (gap(px - pose.x, pz - pose.z, pose.yaw, front, back, halfWidth) < radius) return true;
  for (const t of pose.trailers)
    if (gap(px - t.x, pz - t.z, t.yaw, -0.1, 11.7, PARKED_TRAILER_HALF.width) < radius) return true;
  return false;
}
