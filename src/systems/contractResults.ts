/**
 * A capacity contract settled, told once where a player looks (finding FE3): a
 * line on the HUD and a bell row, naming the buyer, what it paid or the limit
 * missed and by how much, and the larger offer a met contract opens. Before,
 * the settlement was a line inside the contracts book, gone in ten game
 * minutes, and a player elsewhere learned of a penalty from the shift review.
 */
import { registerAlertCatalog } from '../i18n/alertCopy';
import { buyers, offer, result, terms, type Booking, type Buyer } from '../simulation/millTerms';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { announceResult } from '../stores/resultNotice';
import { contractResultMessages } from './contractResults.messages';

export const CONTRACT_RESULTS_CATALOG = 'contractResults';
registerAlertCatalog(CONTRACT_RESULTS_CATALOG, contractResultMessages);

/** The contract running now, read before the campaign ticks. */
export const activeContract = (): Booking | undefined =>
  useOperationsCampaignStore.getState().shiftMetrics.book?.active;

/**
 * Tell the contract that ran before this tick, if the tick settled it. Compared
 * within the one tick, as celebrateCampaignResults does, so a restored save,
 * which sets the store before any tick, tells nothing.
 * Working if one settlement files one bell row and shows one line.
 */
export function announceSettledContract(before: Booking | undefined): void {
  if (!before) return;
  const { shiftMetrics, reports } = useOperationsCampaignStore.getState();
  const same = (booking: Booking) =>
    booking.buyer === before.buyer && booking.start === before.start;
  // One that settles as its shift closes is already in that shift's report.
  const settled =
    shiftMetrics.book?.closed.find(same) ?? reports.at(-1)?.metrics.book?.closed.find(same);
  if (!settled) return;
  const { metric, target, cap } = terms(settled);
  const amount = result(settled);
  const id = `contract-${settled.buyer}-${settled.start}`;
  if (amount > 0) {
    // A first contract met opens the larger run (millTerms stepBook).
    const next = settled.repeat ? null : terms(offer(settled.buyer, 0, true));
    announceResult({
      id,
      catalog: CONTRACT_RESULTS_CATALOG,
      line: 'paid',
      title: 'paidTitle',
      message: 'paid',
      params: {
        buyer: settled.buyer,
        amount,
        ...(next ? { nextFee: next.fee, nextKg: next.target } : {}),
      },
      win: true,
      open: 'overview',
    });
    return;
  }
  const shortKg = target - settled.work[metric];
  const overKwh = cap === null ? 0 : settled.work.power - cap;
  announceResult({
    id,
    catalog: CONTRACT_RESULTS_CATALOG,
    line: 'missed',
    title: 'missedTitle',
    message: 'missed',
    params: {
      buyer: settled.buyer,
      amount: -amount,
      ...(shortKg > 1e-6 ? { shortKg } : {}),
      ...(overKwh > 1e-6 ? { overKwh } : {}),
    },
    open: 'overview',
  });
}

/** The buyer a settled contract's line names, so a press on it opens the book there; null for any other line. */
export function settledContractBuyer(
  line: { catalog: string; params?: Record<string, string | number> } | undefined
): Buyer | null {
  if (line?.catalog !== CONTRACT_RESULTS_CATALOG) return null;
  const buyer = line.params?.buyer;
  return buyers.find((candidate) => candidate === buyer) ?? null;
}
