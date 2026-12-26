import { useOperationsCampaignStore as campaign } from '../stores/operationsCampaignStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { isWorkplaceReplayActive } from '../simulation/workplaceReplayRuntime';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import {
  buyers,
  offeredMandates,
  emptyBook,
  offer,
  requiresPlan,
  raiseOffer,
  result,
  type Buyer,
  type Mandate,
} from '../simulation/millTerms';

export function canTrade() {
  const s = campaign.getState();
  return !isBenchmarkRuntime() && !isWorkplaceReplayActive() && !s.activeChallenge;
}

export function setMandate(mandate: Mandate) {
  if (!canTrade() || !offeredMandates.includes(mandate)) return false;
  const { shiftMetrics } = campaign.getState();
  campaign.setState({
    shiftMetrics: { ...shiftMetrics, book: { ...(shiftMetrics.book ?? emptyBook()), mandate } },
  });
  return true;
}

export function unlocked(
  buyer: Buyer,
  chronicle: ReturnType<typeof useChronicleStore.getState>['chronicle']
) {
  const plan = requiresPlan[buyer];
  return (
    !plan ||
    (chronicle.status === 'active' &&
      chronicle.improvements.some((p) => p.id === plan && p.phase === 'installed'))
  );
}

export function raiseCapacity() {
  const { shiftMetrics, elapsedMinutes } = campaign.getState();
  const book = shiftMetrics.book;
  if (!canTrade() || !book?.active) return false;
  const active = raiseOffer(book.active, elapsedMinutes);
  if (!active) return false;
  campaign.setState({ shiftMetrics: { ...shiftMetrics, book: { ...book, active } } });
  return true;
}
// The first new signature spends the opening. A job already running at
// handover belongs to the previous shift, even when its receipt lands here.
export function opening(s: ReturnType<typeof campaign.getState>) {
  const report = s.reports.at(-1);
  const book = s.shiftMetrics.book;
  if (
    !report ||
    !book ||
    book.active ||
    report.endedAtMinute !== s.shiftStartedAtMinute ||
    book.closed.some((b) => b.start >= report.endedAtMinute)
  )
    return;
  return book.closed.at(-1) ?? report.metrics.book?.closed.at(-1);
}

export function trialFor(last: ReturnType<typeof opening>, buyer: Buyer) {
  return !!last && (result(last) > 0 ? last.buyer !== buyer : last.buyer === buyer);
}

export function signCapacity(buyer: Buyer, call = false, trialReportId?: string) {
  const { shiftMetrics, elapsedMinutes, orders } = campaign.getState();
  const book = shiftMetrics.book ?? emptyBook();
  if (
    !canTrade() ||
    !buyers.includes(buyer) ||
    book.active ||
    (call && !book.invitations.includes(buyer)) ||
    !unlocked(buyer, useChronicleStore.getState().chronicle) ||
    !orders.some((o) => o.status !== 'fulfilled' && o.status !== 'cancelled')
  )
    return false;
  const repeat = book.invitations.includes(buyer);
  const active = offer(buyer, elapsedMinutes, repeat);
  if (trialReportId !== undefined) {
    const state = campaign.getState();
    if (
      call ||
      repeat ||
      state.reports.at(-1)?.id !== trialReportId ||
      !trialFor(opening(state), buyer)
    )
      return false;
    active.variant = 'trial';
  }
  if (call) active.variant = 'call';
  campaign.setState({
    shiftMetrics: {
      ...shiftMetrics,
      book: { ...book, active },
    },
  });
  return true;
}

/**
 * An offer turned down is measured over the time it would have run, by the
 * meters a signed one reads, so the partner's record can say what signing
 * would have paid. It moves no money (millTerms `watched`).
 */
export function watchCapacity(buyer: Buyer, call = false) {
  const { shiftMetrics, elapsedMinutes } = campaign.getState();
  if (!canTrade() || !buyers.includes(buyer)) return false;
  const book = shiftMetrics.book ?? emptyBook();
  const unsigned = offer(buyer, elapsedMinutes, book.invitations.includes(buyer));
  if (call && unsigned.repeat) unsigned.variant = 'call';
  campaign.setState({
    shiftMetrics: {
      ...shiftMetrics,
      book: { ...book, watched: [...(book.watched ?? []), unsigned] },
    },
  });
  return true;
}
