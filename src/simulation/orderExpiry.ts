/** Order eligibility and the last truck's limited extension of the deadline (D-110). */
import type { DispatchLoadSnapshot } from '../stores/operationsCampaignStore';

/** Status and quantity are separate. A still-open overfilled order must keep
 * its signed balance in the planner, but never be credited or queued again. */
export const isOpenOrder = (order: { status: string }): boolean =>
  order.status !== 'fulfilled' && order.status !== 'cancelled';

interface OrderAmounts {
  status: string;
  requiredKg: number;
  shippedKg: number;
}

/** A missing or invalid shipped weight is not evidence that nothing shipped. */
export function openOrderBalanceKg(order: OrderAmounts): number {
  if (
    !isOpenOrder(order) ||
    !Number.isFinite(order.requiredKg) ||
    order.requiredKg < 0 ||
    !Number.isFinite(order.shippedKg) ||
    order.shippedKg < 0
  )
    return 0;
  return order.requiredKg - order.shippedKg;
}

export const hasOrderBalance = (order: OrderAmounts): boolean => openOrderBalanceKg(order) > 0;

/** Shared fulfilment tolerance; cosmetic consequences must agree with credit. */
export const CAMPAIGN_MASS_EPSILON_KG = 1e-6;

/** Cancellation takes effect at the bound, including a truck due that minute. */
export function beforeForfeit(minute: number, bound: number): boolean {
  return minute < bound;
}

type Load = Pick<DispatchLoadSnapshot, 'status' | 'loadedKg' | 'materialType'>;

export function loadingGrace(
  product: Load['materialType'],
  load: Load | undefined,
  docked: boolean,
  otherTaker: boolean,
  minute: number,
  bound: number,
  cycleMinutes: number
): boolean {
  return (
    minute < bound + cycleMinutes &&
    !otherTaker &&
    !!load &&
    (load.status === 'ready' || (docked && load.status === 'loading')) &&
    load.loadedKg > CAMPAIGN_MASS_EPSILON_KG &&
    load.materialType === product
  );
}
