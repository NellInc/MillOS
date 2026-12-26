/** The last load can defer forfeiture only until this truck leaves (D-110). */
import type { DispatchLoadSnapshot } from '../stores/operationsCampaignStore';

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
