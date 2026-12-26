/**
 * What the workplace holds back from the player and the partner, and why: the
 * one answer for the shift card, the debrief, the capacity contracts and the
 * partner's proposals. Pure: reads no store.
 *
 * A cooperative season measures one thing: the flour shipped to the orders it
 * is bound to. Taking a programme, signing a contract or changing the
 * partner's policy changes none of that, so only one control is held: the
 * customer, while the order in hand is one the season is bound to.
 *
 * A handoff trial measures one shift's shipping against a forecast made from
 * the plant as it stood: the order in hand, the stock and the line rate. Until
 * that shift is measured, those stay as they are. A contract and the partner's
 * policy are book entries the forecast never reads, so they stay free, and the
 * trial's review holds nothing: its shift is already measured.
 *
 * A matched replay runs another plant for comparison, so it holds everything.
 */
import type { WorkplaceMission, WorkplaceState } from '../types/workplace';
import { seasonEnded, shiftResumable } from './workplaceCampaign';
import { workplaceMission } from './workplaceImprovement';

export type WorkplaceHold = 'season' | 'trial' | 'replay';

export interface WorkplaceHolds {
  /** Switching the order in hand. */
  customer: WorkplaceHold | null;
  /** Taking the next programme, at once or early. */
  programme: Exclude<WorkplaceHold, 'season'> | null;
  /** The line rate, where the capacity contracts set it. */
  lineRate: Exclude<WorkplaceHold, 'season'> | null;
}

/** What the holds read of the plant: the campaign store's own orders, and whether a replay runs. */
export interface HeldPlant {
  orders: readonly { id: string; status: string }[];
  activeOrderId: string | null;
  replaying?: boolean;
}

const NOTHING_HELD: WorkplaceHolds = { customer: null, programme: null, lineRate: null };

const orderOpen = (plant: HeldPlant, orderId: string | undefined) =>
  plant.orders.some(
    (order) => order.id === orderId && order.status !== 'fulfilled' && order.status !== 'cancelled'
  );

/**
 * The bound order a running season is measuring now: open, in hand, and still
 * earning. An order whose evidence went bad earns nothing more, and one the
 * line has moved off (its grain cannot make it) is not the player's to lose.
 */
export function seasonOrderInHand(
  state: WorkplaceState,
  plant: HeldPlant
): WorkplaceMission | null {
  const campaign = state.campaign;
  if (state.improvement || !campaign?.mission || seasonEnded(state)) return null;
  const bound = [
    campaign.mission,
    campaign.followOn,
    // The order a resequenced shift put first is the season's for that shift.
    state.phase === 'active' ? campaign.sequenced : undefined,
  ].find((link) => link?.orderId === plant.activeOrderId);
  return bound && bound.evidence === 'current' && orderOpen(plant, bound.orderId) ? bound : null;
}

/**
 * Whether a handoff trial's shift is still to be measured. A reload pauses one
 * at its first minute and it resumes from review, so that review still holds.
 */
function trialMeasuring(state: WorkplaceState, plant: HeldPlant): boolean {
  // A workshop's trial is talked through, not measured: the plant plays on.
  if (!state.improvement || state.mode !== 'game') return false;
  if (state.phase === 'review') return shiftResumable(state);
  // Its order is in, so nothing the player does now changes what it shipped.
  const measured = workplaceMission(state);
  if (state.phase === 'active' && measured) return orderOpen(plant, measured.orderId);
  return state.phase !== 'idle';
}

export function workplaceHolds(state: WorkplaceState, plant: HeldPlant): WorkplaceHolds {
  if (plant.replaying) return { customer: 'replay', programme: 'replay', lineRate: 'replay' };
  if (trialMeasuring(state, plant))
    return { customer: 'trial', programme: 'trial', lineRate: 'trial' };
  return seasonOrderInHand(state, plant) ? { ...NOTHING_HELD, customer: 'season' } : NOTHING_HELD;
}
