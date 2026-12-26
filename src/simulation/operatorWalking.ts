/**
 * AN OPERATOR ON FOOT BY THEIR FORKLIFT (C2): standing where the player left
 * them, and the few steps back to the cab when it comes home.
 */
import type { CommunityPose } from './communityLife';
import { WalkPlan } from './footsteps';
import type { ForkliftCrewHandover, ForkliftCrewState } from './forkliftCrew';
import { STANDARD_GAME_SPEED } from './pace';
import { placeOnPlan } from './routeWalking';
import { walkStyleOf, type WalkStyle } from './walkStyles';

const HOURS_PER_SECOND = STANDARD_GAME_SPEED / 3600;
type Spot = Pick<ForkliftCrewHandover, 'x' | 'z' | 'rotation'>;

function walkBetween(from: Spot, to: Spot, style: WalkStyle) {
  const at = Math.hypot(to.x - from.x, to.z - from.z) / 1.25;
  return new WalkPlan({
    points: [
      { x: from.x, y: 0, z: from.z, at: 0 },
      { x: to.x, y: 0, z: to.z, at },
    ],
    from: { yaw: from.rotation },
    to: { yaw: to.rotation },
    style,
    free: true,
  });
}

/** Game hours an operator needs from where they wait to the cab's side, turns included. */
export const boardingWalkHours = (operatorId: string, from: Spot, to: Spot) =>
  walkBetween(from, to, walkStyleOf(operatorId)).seconds * HOURS_PER_SECOND;

const plans = new WeakMap<object, WalkPlan>();
/**
 * Put them on their feet: on the walk back, or standing at `stand`. True while
 * they walk. At their own stand they keep the stance their round left them in.
 */
export function placeOperatorOnFoot(
  operatorId: string,
  { phase, walk, handover, timer }: ForkliftCrewState,
  stand: Spot,
  pose: CommunityPose
): boolean {
  if (!handover) return false;
  const back = phase === 'boarding' ? walk : undefined;
  const key = back ?? handover;
  let plan = plans.get(key);
  if (!plan) {
    const from = back
      ? { x: back.fromX, z: back.fromZ, rotation: back.fromRotation ?? handover.rotation }
      : stand;
    plan = walkBetween(from, stand, walkStyleOf(operatorId));
    plans.set(key, plan);
  }
  const second = back ? timer / HOURS_PER_SECOND : Infinity;
  placeOnPlan(pose, plan, second);
  return !!back && second < plan.seconds;
}
