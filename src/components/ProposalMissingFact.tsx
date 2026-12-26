import React from 'react';
import { Phone } from 'lucide-react';
import { formatFixed, useLocale, useT } from '../i18n';
import type { PartnerProposal } from '../simulation/partnerProposals';
import { cardRoad, roadRanges, type PriceRange } from '../simulation/unsettledProposal';
import { changedMarkLine, rangeText, roadLine } from '../simulation/unsettledText';
import { unsettledMessages } from '../simulation/unsettled.messages';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { canRingHaulier, haulierRingsIn, ringHaulier } from '../systems/unsettledRuntime';
import { clockReading } from '../utils/aiAccommodation';

/** A campaign minute as the plant's clock reads it. */
export const plantClock = (campaignMinute: number): string => {
  const ahead = campaignMinute - useOperationsCampaignStore.getState().elapsedMinutes;
  return clockReading(useGameSimulationStore.getState().gameTime + ahead / 60);
};

const NO_RANGES: Record<string, PriceRange> = {};

/** An answer's spread over the roads nobody has ruled out, on its button; nothing in a settled mill. */
export function RoadRange({ proposal, option }: { proposal: PartnerProposal; option: string }) {
  const locale = useLocale();
  const ranges = React.useMemo(
    () => (cardRoad(proposal) ? roadRanges(proposal) : NO_RANGES),
    [proposal]
  );
  const text = ranges[option] && rangeText(ranges[option], locale);
  return text ? <span data-testid="road-range"> · {text}</span> : null;
}

function RingHaulier({ proposal }: { proposal: PartnerProposal }) {
  const t = useT(unsettledMessages);
  const ringAt = useChronicleStore((state) => state.chronicle.unsettled?.ringAt);
  const ringsIn = useOperationsCampaignStore((state) => {
    const left = haulierRingsIn(ringAt, state.elapsedMinutes);
    return left === null ? null : Math.ceil(left);
  });
  const canRing = useOperationsCampaignStore((state) =>
    canRingHaulier(proposal, state.elapsedMinutes)
  );
  const line = React.useRef<HTMLParagraphElement>(null);
  const rang = React.useRef(false);
  // The button leaves with the press; focus stays on the line that took its place.
  React.useEffect(() => {
    if (rang.current && ringsIn !== null) line.current?.focus();
    rang.current = false;
  }, [ringsIn]);
  if (ringsIn !== null)
    return (
      <p
        ref={line}
        tabIndex={-1}
        className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-xs tabular-nums text-cyan-200 focus:outline-none"
      >
        <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {t('ringing', { minutes: formatFixed(ringsIn, 0) })}
      </p>
    );
  if (!canRing) return null;
  return (
    <button
      type="button"
      onClick={() => {
        rang.current = true;
        ringHaulier();
      }}
      className="millos-well mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-100 transition-colors motion-reduce:transition-none hover:border-cyan-200/30 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
    >
      <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {t('ring')}
    </button>
  );
}

/**
 * The one fact an unsettled mill's card lacks (simulation/unsettled.ts), and
 * the way to find it out; then what was found, and the partner's new mark if
 * it changed. Nothing at all on a settled mill's card.
 */
export function ProposalMissingFact({ proposal }: { proposal: PartnerProposal }) {
  const locale = useLocale();
  const road = roadLine(proposal, plantClock, locale);
  if (!road) return null;
  const changed = changedMarkLine(proposal, locale);
  return (
    <div data-testid="proposal-missing-fact">
      <div role="status">
        <p className="mt-1 text-sm text-white">{road}</p>
        {changed && <p className="mt-1 text-sm font-semibold text-amber-200">{changed}</p>}
      </div>
      <RingHaulier proposal={proposal} />
    </div>
  );
}
