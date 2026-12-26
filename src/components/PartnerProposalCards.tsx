import React from 'react';
import { ProposalChallenge } from './ProposalChallenge';
import { Bot, CheckCircle2, Clock3, Scale } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { answerPartnerProposal } from '../systems/partnerProposalRuntime';
import {
  closesAtMinute,
  PROPOSAL_KIND_IDS,
  type PartnerProposal,
} from '../simulation/partnerProposals';
import {
  formatProposalPrice,
  proposalKindLabel,
  proposalOptionLabel,
  proposalReasonText,
  proposalSubject,
} from '../simulation/partnerProposalText';
import { partnerProposalMessages } from '../simulation/partnerProposals.messages';
import { floorProposalMessages } from '../simulation/floorProposals.messages';
import { formatFixed, useLocale, useT } from '../i18n';
import {
  pendingProposalFocus,
  subscribeProposalFocus,
  takeProposalFocus,
} from './proposalCardFocus';

/**
 * The partner's open proposals, as the AI Command Center's cards (plan item
 * 3.0): the reason in one line, each answer as a button with its price on it,
 * the partner's choice marked, and the game minutes left before it runs. Then,
 * per kind, whether the partner asks or decides and tells. A host that leads
 * with the open cards (the phone sheet) shows the delegation rows elsewhere:
 * `show` picks one part, or both by default.
 */
export const PartnerProposalCards: React.FC<{ show?: 'all' | 'cards' | 'delegation' }> = ({
  show = 'all',
}) => {
  const t = useT(partnerProposalMessages);
  const floor = useT(floorProposalMessages);
  const locale = useLocale();
  const { proposals, delegation, setDelegation } = usePartnerProposalStore(
    useShallow((state) => ({
      proposals: state.proposals,
      delegation: state.delegation,
      setDelegation: state.setDelegation,
    }))
  );
  const open = proposals.filter((proposal) => proposal.status === 'open');
  // Subscribe only to the integer countdown values actually rendered on open
  // cards (empty string when no cards are open or in delegation-only view), so
  // sub-minute elapsedMinutes ticks trigger zero re-renders.
  const openClosesKey =
    show === 'delegation' ? '' : open.map((proposal) => closesAtMinute(proposal)).join('|');
  const openMinutesLeftKey = useOperationsCampaignStore((state) => {
    if (!openClosesKey) return '';
    return openClosesKey
      .split('|')
      .map((closeStr) => {
        const left = Number(closeStr) - state.elapsedMinutes;
        return Number.isFinite(left) ? Math.max(0, Math.ceil(left)) : 0;
      })
      .join('|');
  });
  const openMinutesLeft = openMinutesLeftKey ? openMinutesLeftKey.split('|').map(Number) : [];
  const compared =
    show === 'cards'
      ? []
      : proposals
          .filter(
            (proposal) =>
              proposal.status === 'resolved' &&
              Boolean(proposal.comparison) &&
              Boolean(proposal.resolution)
          )
          .reverse();
  const judged = compared.filter((proposal) => proposal.comparison!.bestOptionId !== null);
  const matchedCount = judged.filter(
    (proposal) => proposal.comparison!.chosenOptionId === proposal.comparison!.bestOptionId
  ).length;
  const operatorOverrideWins = judged.filter(
    (proposal) =>
      proposal.resolution?.decidedBy === 'operator' &&
      proposal.resolution.optionId !== proposal.defaultOptionId &&
      proposal.comparison!.chosenOptionId === proposal.comparison!.bestOptionId
  ).length;

  // A card leaves when it is answered or its window closes, and takes the
  // focused button with it. Focus then goes to the card that took its place
  // (or the one before it), else to this section, never to <body>; the bell's
  // route to a card lands on that card. Working if Tab continues from here.
  const sectionRef = React.useRef<HTMLElement>(null);
  const focusedCard = React.useRef<{ id: string; index: number } | null>(null);
  const openIds = open.map((proposal) => proposal.id).join('|');
  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section || show === 'delegation') return;
    const cards = () =>
      Array.from(section.querySelectorAll<HTMLElement>('article[data-proposal-id]'));
    const left = focusedCard.current;
    if (left && !openIds.split('|').includes(left.id)) {
      focusedCard.current = null;
      const active = document.activeElement;
      if (!active || active === document.body || !active.isConnected) {
        const list = cards();
        (list[Math.min(left.index, list.length - 1)] ?? section).focus();
      }
    }
    const land = () => {
      const id = pendingProposalFocus();
      if (!id) return;
      const target = cards().find((card) => card.dataset.proposalId === id);
      takeProposalFocus(id);
      (target ?? section).focus();
    };
    land();
    return subscribeProposalFocus(land);
  }, [openIds, show]);
  const noteFocus = (event: React.FocusEvent<HTMLElement>) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>('article[data-proposal-id]');
    const id = card?.dataset.proposalId;
    focusedCard.current = id ? { id, index: openIds.split('|').indexOf(id) } : null;
  };
  const forgetFocus = (event: React.FocusEvent<HTMLElement>) => {
    // Leaving the section for elsewhere; a removed card's blur has no target.
    const next = event.relatedTarget as Node | null;
    if (next && !sectionRef.current?.contains(next)) focusedCard.current = null;
  };

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={t('proposalsHeading')}
      data-testid={show === 'delegation' ? 'partner-delegation-section' : 'partner-proposals'}
      className="space-y-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      onFocus={noteFocus}
      onBlur={forgetFocus}
    >
      {(show === 'delegation' ? [] : open).map((proposal: PartnerProposal, openIndex: number) => (
        <article
          key={proposal.id}
          tabIndex={-1}
          data-proposal-id={proposal.id}
          aria-label={proposalKindLabel(proposal.kind, locale)}
          data-testid={`partner-proposal-${proposal.id}`}
          className="millos-card rounded-xl border-cyan-300/30 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <div className="mb-1.5 flex items-center gap-1.5">
            <Bot className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-cyan-200">
              {proposalKindLabel(proposal.kind, locale)}
            </span>
            <span
              className="millos-well ml-auto inline-flex items-center gap-1 rounded-full border-amber-300/25 px-2 py-0.5 text-[10px] tabular-nums text-amber-200"
              data-testid="partner-proposal-time-left"
            >
              <Clock3 className="h-3 w-3" aria-hidden="true" />
              {t(proposal.kind === 'intake' ? 'intakeSlot' : 'timeLeft', {
                minutes: formatFixed(openMinutesLeft[openIndex] ?? 0, 0),
              })}
            </span>
          </div>
          <p className="text-xs text-white">{proposalReasonText(proposal, locale)}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {proposal.options.map((option) => {
              const isDefault = option.id === proposal.defaultOptionId;
              const selected =
                proposal.kind === 'intake'
                  ? proposal.bookedIntake?.optionId === option.id
                  : undefined;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-option={option.id}
                  data-default={isDefault ? 'true' : undefined}
                  aria-pressed={selected}
                  onClick={() => answerPartnerProposal(proposal.id, option.id, 'operator')}
                  className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 py-1.5 text-left text-[10px] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    isDefault
                      ? 'border border-cyan-300/50 bg-cyan-400/15 text-cyan-100 hover:border-cyan-300/70 hover:bg-cyan-400/25'
                      : 'millos-well text-slate-200 hover:border-cyan-200/30 hover:bg-white/[0.06]'
                  }`}
                >
                  {selected && (
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-emerald-300"
                    />
                  )}
                  {isDefault && (
                    <>
                      <Bot className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="sr-only">{t('partnerChoice')}: </span>
                    </>
                  )}
                  {/* nowrap: beside a long price, "Take it now" broke over two
                      lines in a 384 px sidebar (seen in a capture). */}
                  <span className="shrink-0 whitespace-nowrap font-semibold">
                    {proposal.kind === 'intake' && option.id === 'accept'
                      ? floor('accept')
                      : proposalOptionLabel(option.id, locale)}
                  </span>
                  <span className="tabular-nums text-slate-300">
                    {formatProposalPrice(option.price, locale)}
                  </span>
                </button>
              );
            })}
          </div>
          <ProposalChallenge proposal={proposal} />
        </article>
      ))}
      <div className="space-y-1" data-testid="partner-delegation">
        {(show === 'cards' ? [] : PROPOSAL_KIND_IDS).map((kind) => {
          const currentMode = Object.prototype.hasOwnProperty.call(delegation, kind)
            ? delegation[kind]
            : 'ask';
          return (
            <div
              key={kind}
              role="group"
              aria-label={proposalKindLabel(kind, locale)}
              className="flex items-center gap-1 text-[10px]"
            >
              <span className="flex-1 text-slate-300">{proposalKindLabel(kind, locale)}</span>
              {(['ask', 'decide'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={currentMode === value}
                  onClick={() => setDelegation(kind, value)}
                  className={`min-h-11 rounded-lg px-2.5 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    currentMode === value
                      ? 'border border-cyan-300/35 bg-cyan-400/18 text-cyan-100'
                      : 'millos-well text-slate-300 hover:border-cyan-200/25 hover:text-white'
                  }`}
                >
                  {t(value === 'ask' ? 'delegationAsk' : 'delegationDecide')}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {compared.length > 0 && (
        <section
          aria-label={t('hindsightHeading')}
          data-testid="partner-hindsight-ledger"
          className="millos-card space-y-2 rounded-xl p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h4 className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-200">
              <Scale className="h-3 w-3 text-cyan-300" aria-hidden="true" />
              {t('hindsightHeading')}
            </h4>
            {judged.length > 0 && (
              <span className="text-[10px] font-mono tabular-nums text-cyan-200">
                {t('hindsightScore', {
                  matched: formatFixed(matchedCount, 0),
                  judged: formatFixed(judged.length, 0),
                })}
                {operatorOverrideWins > 0 &&
                  ` · ${t('hindsightOverrides', {
                    count: operatorOverrideWins,
                    countText: formatFixed(operatorOverrideWins, 0),
                  })}`}
              </span>
            )}
          </div>
          <ol className="space-y-1.5">
            {compared.slice(0, 4).map((proposal) => {
              const comparison = proposal.comparison!;
              const resolution = proposal.resolution!;
              const decider =
                resolution.decidedBy === 'operator'
                  ? t('deciderOperator')
                  : resolution.decidedBy === 'agent'
                    ? t('deciderAgent')
                    : t('deciderPartner');
              const chosenPrice = comparison.prices.find(
                (entry) => entry.id === comparison.chosenOptionId
              );
              const bestPrice =
                comparison.bestOptionId !== null
                  ? comparison.prices.find((entry) => entry.id === comparison.bestOptionId)
                  : undefined;
              const matched =
                comparison.bestOptionId !== null &&
                comparison.chosenOptionId === comparison.bestOptionId;
              const tied = comparison.bestOptionId === null;
              return (
                <li
                  key={proposal.id}
                  data-hindsight-id={proposal.id}
                  className="millos-well rounded-lg px-2.5 py-2 text-[10px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-100">
                      {proposalKindLabel(proposal.kind, locale)} ·{' '}
                      {proposalSubject(proposal, locale)}
                    </span>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium ${
                        matched
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : tied
                            ? 'bg-slate-700/80 text-slate-300'
                            : 'bg-amber-500/15 text-amber-200'
                      }`}
                    >
                      {matched && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                      {matched
                        ? t('hindsightMatched')
                        : tied
                          ? t('hindsightTied')
                          : t('hindsightBetter', {
                              option: proposalOptionLabel(comparison.bestOptionId!, locale),
                              cost: bestPrice
                                ? formatProposalPrice(bestPrice.price, locale)
                                : t('nothing'),
                            })}
                    </span>
                  </div>
                  <p className="mt-0.5 tabular-nums text-slate-300">
                    {t('hindsightChose', {
                      decider,
                      option: proposalOptionLabel(comparison.chosenOptionId, locale),
                      cost: chosenPrice
                        ? formatProposalPrice(chosenPrice.price, locale)
                        : t('nothing'),
                    })}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </section>
  );
};
