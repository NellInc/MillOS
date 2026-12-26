/**
 * What the pigeons make of the yard at this moment (art entry G2): whether
 * something is driving or walking at the birds on the ground, and whether it is
 * quiet enough for them to come down. Read only: no vehicle, person or plant
 * figure hears about the birds.
 */
import { artOn } from '../../runtime/artSwitches';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { positionRegistry } from '../../utils/positionRegistry';
import { residentsNow } from '../shade/residentShade';
import { valleyTrafficNow, type SolidVehicle } from '../yardLife/valleyTrafficNow';
import type { FlockYard } from './pigeonFlock';
import type { FlockPlan } from './pigeonPlan';

/** Metres from the edge of the feeding flock. */
const LORRY = { startles: 7.5, worries: 13 };
const FORKLIFT = { startles: 5, worries: 9 };
/** Anything standing this near is in the way, moving or not. */
const CROWDS = 1.2;
const WALKER = { startles: 2.6, worries: 5 };
const RESIDENT = { startles: 0.9, worries: 2.4 };
/** A lorry's body reaches this far either side of the point the registry gives. */
const HALF_TRAILER = 5.5;

export type MutableYard = { -readonly [K in keyof FlockYard]: FlockYard[K] };
export const createYard = (): MutableYard => ({
  fair: true,
  startled: false,
  quiet: true,
  fromX: 0,
  fromZ: 0,
});

const MOVERS = ['shipping', 'receiving'].flatMap((dock) => [
  { id: `${dock}-truck-cab`, long: 1.6, minds: LORRY },
  { id: `${dock}-truck-trailer`, long: HALF_TRAILER, minds: LORRY },
]);
const FORKLIFTS = ['forklift-1', 'forklift-2'].map((id) => ({ id, long: 0.8, minds: FORKLIFT }));
const ALL = [...MOVERS, ...FORKLIFTS];

let nearest = Infinity;

function meets(
  plan: FlockPlan,
  yard: MutableYard,
  x: number,
  z: number,
  /** Half length along the way it faces, and that way. */
  long: number,
  sin: number,
  cos: number,
  moving: boolean,
  minds: { readonly startles: number; readonly worries: number }
): void {
  const { feed } = plan;
  const dx = feed.x - x,
    dz = feed.z - z;
  const along = Math.min(long, Math.max(-long, dx * sin + dz * cos));
  const px = x + sin * along,
    pz = z + cos * along;
  const ox = px - feed.x,
    oz = pz - feed.z;
  const from = Math.hypot(ox, oz);
  if (from > feed.rx + feed.rz + LORRY.worries) return;
  const edge = from > 1e-3 ? from / Math.hypot(ox / feed.rx, oz / feed.rz) : 0;
  const gap = from - edge;
  if (gap < CROWDS || (moving && gap < minds.worries)) yard.quiet = false;
  if ((gap < CROWDS || (moving && gap < minds.startles)) && gap < nearest) {
    nearest = gap;
    yard.startled = true;
    yard.fromX = px;
    yard.fromZ = pz;
  }
}

function meetsVehicle(plan: FlockPlan, yard: MutableYard, v: SolidVehicle | null) {
  if (!v?.present) return;
  const moving = Math.abs(v.speed) > 0.05;
  meets(plan, yard, v.x, v.z, v.halfLength, Math.sin(v.yaw), Math.cos(v.yaw), moving, LORRY);
}

/** Writes `startled`, `quiet` and where the fright comes from. */
export function readYard(plan: FlockPlan, yard: MutableYard): MutableYard {
  yard.startled = false;
  yard.quiet = true;
  yard.fromX = plan.feed.x - 6;
  yard.fromZ = plan.feed.z;
  nearest = Infinity;
  for (const mover of ALL) {
    const at = positionRegistry.get(mover.id);
    if (!at) continue;
    const moving = at.isStopped !== true;
    meets(plan, yard, at.x, at.z, mover.long, at.dirX ?? 0, at.dirZ ?? 1, moving, mover.minds);
  }
  for (const vehicle of valleyTrafficNow.vehicles) meetsVehicle(plan, yard, vehicle);
  meetsVehicle(plan, yard, valleyTrafficNow.tanker);
  if (firstPersonPose.active)
    meets(plan, yard, firstPersonPose.x, firstPersonPose.z, 0, 0, 1, true, WALKER);
  if (artOn('A25'))
    for (const root of residentsNow.roots)
      if (root?.visible)
        meets(plan, yard, root.position.x, root.position.z, 0, 0, 1, true, RESIDENT);
  return yard;
}
