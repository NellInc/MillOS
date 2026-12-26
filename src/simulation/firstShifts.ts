/**
 * What a new mill's first shifts are for: a delivery, a contract paid and a
 * second buyer, and then the Chronicle. Read from the reports of the closed
 * shifts and of the one under way, so nothing more is saved.
 * Working if a mill left to itself never gets there: an offer nobody answers is
 * not signed (D-158), so the last two aims take the player.
 */
import type { ShiftCampaignReport } from '../stores/operationsCampaignStore';
import { result } from './millTerms';
import { shiftMargin } from './shiftReview';

/** The list goes once this many shifts have closed, met or not. */
export const FIRST_SHIFTS = 7;
const SHIFT_MINUTES = 480;

export const FIRST_AIMS = ['delivery', 'contract', 'buyer'] as const;
export type FirstAim = (typeof FIRST_AIMS)[number];

export interface FirstShifts {
  /** In the order of FIRST_AIMS. */
  met: Record<FirstAim, boolean>;
  done: boolean;
  deliveries: number;
  buyers: number;
  net: number;
}

export function firstShifts(
  closed: readonly ShiftCampaignReport[],
  current: ShiftCampaignReport | null
): FirstShifts | null {
  // Counted by the clock too: a save holds the last few reports only (six, before
  // D-172), and an old mill read from one is not in its first shifts again.
  const shift = Math.max(
    closed.length,
    ...closed.map(({ endedAtMinute }) => Math.ceil((endedAtMinute ?? 0) / SHIFT_MINUTES))
  );
  if (closed.length === 0 || shift > FIRST_SHIFTS) return null;
  const reports = current ? [...closed, current] : closed;
  let deliveries = 0;
  let net = 0;
  const buyers = new Set<string>();
  for (const { completedOrderIds, metrics } of reports) {
    deliveries += completedOrderIds?.length ?? 0;
    if (!metrics) continue;
    net += shiftMargin(metrics);
    for (const booking of metrics.book?.closed ?? [])
      if (result(booking) > 0) buyers.add(booking.buyer);
  }
  const met = { delivery: deliveries > 0, contract: buyers.size > 0, buyer: buyers.size > 1 };
  return {
    met,
    done: FIRST_AIMS.every((aim) => met[aim]),
    deliveries,
    buyers: buyers.size,
    net,
  };
}
