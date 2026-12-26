import { YARD_BEDS } from '../../components/truckbay/yardGroundLayout';
import { getServiceAssetBounds, SITE_LAYOUT } from '../../constants/siteLayout';
import { BRAN_HOPPER } from '../../constants/branLayout';
import { FEED_BAY_RECT } from '../../constants/feedTankerLayout';
import {
  FLAT_TRAILER_RECT,
  PALLET_STORE_RECT,
  YARD_CAR_RECTS,
  type PlanPoint,
  type PlanRect,
} from '../../constants/yardLifeLayout';
import { artOn } from '../../runtime/artSwitches';

/**
 * The way home across the front yard, round what stands in it. A forklift left
 * there makes for a corner of its ring round the hall. The flat trailer (D7)
 * stands across that line from anywhere west of the dock, and the telemetry
 * hub across it from beside the gate: it pushed against them until it was
 * fetched. So it aims for the nearest point along a short chain, corner first,
 * that it has a clear line to: west, behind the crew's cars; east, past the hub.
 */
const STANDING: readonly PlanRect[] = [
  getServiceAssetBounds(SITE_LAYOUT.serviceYard.fleetTelemetryHub),
  ...(artOn('D7') ? [FLAT_TRAILER_RECT, PALLET_STORE_RECT, ...YARD_CAR_RECTS] : []),
  ...(artOn('D19') ? [FEED_BAY_RECT] : []),
  ...(artOn('D20') ? YARD_BEDS.filter(({ minZ }) => minZ > SITE_LAYOUT.factory.bounds.maxZ) : []),
];
/** From each corner outward; every point has a clear line to the one before it. */
const WAYS: Readonly<Record<'west' | 'east' | 'pallets', readonly PlanPoint[]>> = {
  west: [
    [-45.5, 76.6],
    [-27.4, 76.6],
  ],
  east: [
    // Round the beds before the front door.
    ...(artOn('B23') ? [[45.5, 64] as const] : []),
    [34.4, 66],
    [34.4, 83],
  ],
  // Round either end of the pallet store, from the aisle beside it or along the hall's front.
  pallets: [
    [-45.5, 52.5],
    [-45.5, 62.8],
    [-36.3, 62.8],
  ],
};
/** Its body's half-width and a margin. */
const CLEARANCE = 1;

const misses = (rect: PlanRect, ax: number, az: number, bx: number, bz: number): boolean => {
  // Already nearer than the margin, it only has to come no nearer.
  const apart = Math.max(rect.minX - ax, ax - rect.maxX, rect.minZ - az, az - rect.maxZ);
  const by = Math.min(CLEARANCE, apart - 0.01);
  if (by <= 0) return true;
  let from = 0;
  let to = 1;
  for (let axis = 0; axis < 2; axis += 1) {
    const start = axis ? az : ax;
    const run = (axis ? bz : bx) - start;
    const low = (axis ? rect.minZ : rect.minX) - by - start;
    const high = (axis ? rect.maxZ : rect.maxX) + by - start;
    if (Math.abs(run) < 1e-6) {
      if (low > 0 || high < 0) return true;
      continue;
    }
    from = Math.max(from, Math.min(low / run, high / run));
    to = Math.min(to, Math.max(low / run, high / run));
    if (from > to) return true;
  }
  return false;
};

/** Whether a straight line across the front yard keeps clear of everything standing there. */
export const frontYardLineClear = (ax: number, az: number, bx: number, bz: number): boolean => {
  for (const rect of STANDING) if (!misses(rect, ax, az, bx, bz)) return false;
  return true;
};

/**
 * Where to aim from (x, z) for the ring's corner at (cornerX, cornerZ). Sets
 * `out` and returns the distance on from there to the corner, 0 for the corner.
 */
export function aimAcrossFrontYard(
  x: number,
  z: number,
  cornerX: number,
  cornerZ: number,
  out: { x: number; z: number }
): number {
  out.x = cornerX;
  out.z = cornerZ;
  if (frontYardLineClear(x, z, cornerX, cornerZ)) return 0;
  let onward = 0;
  const { minX, minZ } = FLAT_TRAILER_RECT;
  const inPalletYard = z < minZ || (x < minX && z < 65);
  for (const [wayX, wayZ] of cornerX > 0 ? WAYS.east : inPalletYard ? WAYS.pallets : WAYS.west) {
    onward += Math.hypot(wayX - out.x, wayZ - out.z);
    out.x = wayX;
    out.z = wayZ;
    if (frontYardLineClear(x, z, wayX, wayZ)) break;
  }
  return onward;
}

/**
 * Down the hall's east side the bran hopper (B24) stands on four legs beside the
 * lane, and the pipe bridge has two on its other side. A forklift that cut the
 * ring's corner came down too near the hall and stood against the hopper until it
 * was fetched. So it takes the middle of the gap: before the hopper, then past both.
 */
const HOPPER: PlanRect | null = artOn('B24')
  ? {
      minX: BRAN_HOPPER.x - BRAN_HOPPER.postX - 0.13,
      maxX: BRAN_HOPPER.x + BRAN_HOPPER.postX + 0.13,
      minZ: BRAN_HOPPER.z - BRAN_HOPPER.postZ - 0.13,
      maxZ: BRAN_HOPPER.z + BRAN_HOPPER.postZ + 0.13,
    }
  : null;
const GAP_X = 45;
const PAST_HOPPER: readonly PlanPoint[] = [
  [GAP_X, 24],
  [GAP_X, 34.4],
];

/**
 * `out` is the service door, where a forklift beside the hall makes for. If the
 * hopper is on that line, sets `out` to the point to go to first and returns the
 * distance on from there.
 */
export function aimPastBranHopper(x: number, z: number, out: { x: number; z: number }): number {
  if (!HOPPER || misses(HOPPER, x, z, out.x, out.z)) return 0;
  let onward = 0;
  for (const [wayX, wayZ] of PAST_HOPPER) {
    onward += Math.hypot(wayX - out.x, wayZ - out.z);
    out.x = wayX;
    out.z = wayZ;
    if (misses(HOPPER, x, z, wayX, wayZ)) break;
  }
  return onward;
}
