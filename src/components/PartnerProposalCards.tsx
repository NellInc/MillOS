import React from 'react';
import { ProposalChallenge } from './ProposalChallenge';
import { ProposalMissingFact, RoadRange } from './ProposalMissingFact';
import { expectationText } from '../simulation/unsettledText';
import {
  AgreementLine,
  InstructionSelect,
  PartnerMatter,
  PartnerRecord,
} from './PartnerAgreements';
import { agreementMessages } from './PartnerAgreements.messages';
import { CasePractice } from './knowledge/CasePractice';
import { Bot, CheckCircle2, Clock3, Scale } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { answerPartnerProposal } from '../systems/partnerProposalRuntime';
import {
  choiceAtClose,
  closesAtMinute,
  recordNamesBest,
  PROPOSAL_KIND_IDS,
  type PartnerProposal,
} from '../simulation/partnerProposals';
import {
  formatProposalPrice,
  optionName,
  proposalAnswerText,
  proposalDeciderText,
  proposalKindLabel,
  proposalReasonText,
  proposalRushText,
  proposalSubject,
} from '../simulation/partnerProposalText';
import { partnerProposalMessages } from '../simulation/partnerProposals.messages';
import { formatFixed, useLocale, useT } from '../i18n';
import { keepSigns } from '../utils/keepSigns';
import {
  pendingProposalFocus,
  subscribeProposalFocus,
  takeProposalFocus,
} from './proposalCardFocus';
import { watchQuestionOnScreen } from './ui-new/hud/questionOnScreen';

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
  const agreed = useT(agreementMessages);
  const locale = useLocale();
  const { proposals, memory, delegation, setDelegation } = usePartnerProposalStore(
    useShallow((state) => ({
      proposals: state.proposals,
      memory: state.memory,
      delegation: state.delegation,
      setDelegation: state.setDelegation,
    }))
  );
  const open = proposals.filter((proposal) => proposal.status === 'open');
  // Subscribe only to the integer countdown values actually rendered on open
  // cards (empty string when no cards are open or in delegation-only view), so
  // ticks between visible changes trigger zero re-renders.
  const openClosesKey =
    show === 'delegation' ? '' : open.map((proposal) => closesAtMinute(proposal)).join('|');
  const speed = useGameSimulationStore((state) => (openClosesKey ? state.gameSpeed : 0));
  const openCountdownKey = useOperationsCampaignStore((state) => {
    if (!openClosesKey) return '';
    return openClosesKey
      .split('|')
      .map((closeStr) => {
        const left = Number(closeStr) - state.elapsedMinutes;
        const remaining = Number.isFinite(left) ? Math.max(0, left) : 0;
        return [Math.ceil(remaining), speed > 0 ? Math.ceil((remaining * 60) / speed) : 0].join(
          ','
        );
      })
      .join('|');
  });
  const openCountdown = openCountdownKey
    ? openCountdownKey.split('|').map((entry) => entry.split(',').map(Number))
    : [];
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
  // The HUD's question line stands down for a card the player can see here.
  React.useEffect(() => {
    if (show === 'delegation' || !openIds) return;
    const stops = Array.from(
      sectionRef.current?.querySelectorAll<HTMLElement>('article[data-proposal-id]') ?? []
    ).map((card) => watchQuestionOnScreen(card.dataset.proposalId ?? '', card));
    return () => stops.forEach((stop) => stop());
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
      {show !== 'cards' && <PartnerMatter />}
      {(show === 'delegation' ? [] : open).map((proposal: PartnerProposal, openIndex: number) => {
        const rush = proposalRushText(proposal, locale);
        return (
          <article
            key={proposal.id}
            tabIndex={-1}
            data-proposal-id={proposal.id}
            aria-label={proposalKindLabel(proposal.kind, locale)}
            data-testid={`partner-proposal-${proposal.id}`}
            className="millos-card rounded-xl border-cyan-300/30 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-[0.06em] text-cyan-200">
                {proposalKindLabel(proposal.kind, locale)}
              </span>
              <span
                className="millos-well ml-auto inline-flex items-center gap-1 rounded-full border-amber-300/25 px-2 py-0.5 text-xs tabular-nums text-amber-200"
                data-testid="partner-proposal-time-left"
              >
                <Clock3 className="h-3 w-3" aria-hidden="true" />
                {t(proposal.kind === 'intake' ? 'intakeSlot' : 'timeLeft', {
                  minutes: formatFixed(openCountdown[openIndex]?.[0] ?? 0, 0),
                })}
              </span>
            </div>
            <p className="text-sm text-white">{proposalReasonText(proposal, locale)}</p>
            {rush && <p className="mt-1 text-sm text-white">{rush}</p>}
            <ProposalMissingFact proposal={proposal} />
            <p className="mt-1 text-xs text-cyan-200">
              {t(proposal.bookedIntake ? 'booked' : 'onExpiry', {
                option: optionName(proposal.kind, choiceAtClose(proposal), locale),
              })}
              {' · '}
              {speed > 0
                ? t('atPace', { seconds: formatFixed(openCountdown[openIndex]?.[1] ?? 0, 0) })
                : t('clockPaused')}
            </p>
            {proposal.agreed !== undefined && (
              <p className="mt-1 text-xs text-cyan-200">
                {agreed('markedAsAgreed', {
                  option: optionName(proposal.kind, proposal.defaultOptionId, locale),
                })}
              </p>
            )}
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
                    className={`inline-flex min-h-11 max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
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
                    <span className="font-semibold">
                      {optionName(proposal.kind, option.id, locale)}
                    </span>
                    <span className="tabular-nums text-slate-300">
                      {keepSigns(proposalAnswerText(proposal, option, locale))}
                      <RoadRange proposal={proposal} option={option.id} />
                    </span>
                  </button>
                );
              })}
            </div>
            <ProposalChallenge proposal={proposal} />
          </article>
        );
      })}
      <div className="space-y-1" data-testid="partner-delegation">
        {show !== 'cards' && <InstructionSelect />}
        {(show === 'cards' ? [] : PROPOSAL_KIND_IDS).map((kind) => {
          const currentMode = Object.prototype.hasOwnProperty.call(delegation, kind)
            ? delegation[kind]
            : 'ask';
          return (
            <div
              key={kind}
              role="group"
              aria-label={proposalKindLabel(kind, locale)}
              className="flex flex-wrap items-center gap-1 text-xs"
            >
              <span className="basis-full font-medium pt-1 text-slate-200">
                {proposalKindLabel(kind, locale)}
              </span>
              {(kind === 'intake'
                ? (['ask', 'grade', 'decide'] as const)
                : (['ask', 'decide'] as const)
              ).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={currentMode === value}
                  onClick={() => setDelegation(kind, value)}
                  className={`min-h-11 grow rounded-lg px-2.5 py-1 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    currentMode === value
                      ? 'border border-cyan-300/35 bg-cyan-400/18 text-cyan-100'
                      : 'millos-well text-slate-300 hover:border-cyan-200/25 hover:text-white'
                  }`}
                >
                  {t(
                    value === 'ask'
                      ? 'delegationAsk'
                      : value === 'grade'
                        ? 'delegationGrade'
                        : 'delegationDecide'
                  )}
                </button>
              ))}
              <AgreementLine kind={kind} />
            </div>
          );
        })}
      </div>
      {show !== 'cards' && memory && Object.keys(memory.kinds).length > 0 && (
        <PartnerRecord memory={memory} onWiped={() => sectionRef.current?.focus()} />
      )}
      {compared.length > 0 && (
        <section
          aria-label={t('hindsightHeading')}
          data-testid="partner-hindsight-ledger"
          className="millos-card space-y-2 rounded-xl p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
              <Scale className="h-3 w-3 text-cyan-300" aria-hidden="true" />
              {t('hindsightHeading')}
            </h4>
          </div>
          <p className="text-xs text-slate-300">{t('hindsightEstimates')}</p>
          <ol className="space-y-1.5">
            {compared.slice(0, 4).map((proposal) => {
              const comparison = proposal.comparison!;
              const resolution = proposal.resolution!;
              const decider = proposalDeciderText(resolution.decidedBy, locale);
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
              const unranked = comparison.bestOptionId === null && !recordNamesBest(proposal);
              const tied = comparison.bestOptionId === null && !unranked;
              const expectation = expectationText(proposal, locale);
              return (
                <li
                  key={proposal.id}
                  data-hindsight-id={proposal.id}
                  className="millos-well rounded-lg px-2.5 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-100">
                      {proposalKindLabel(proposal.kind, locale)} ·{' '}
                      {proposalSubject(proposal, locale)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium ${
                        matched
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : tied || unranked
                            ? 'bg-slate-700/80 text-slate-300'
                            : 'bg-amber-500/15 text-amber-200'
                      }`}
                    >
                      {matched && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                      {matched
                        ? t('hindsightMatched')
                        : unranked
                          ? t('hindsightCosts')
                          : tied
                            ? t('hindsightTied')
                            : t('hindsightBetter', {
                                option: optionName(proposal.kind, comparison.bestOptionId!, locale),
                                cost: bestPrice
                                  ? keepSigns(formatProposalPrice(bestPrice.price, locale))
                                  : t('nothing'),
                              })}
                    </span>
                  </div>
                  <p className="mt-0.5 tabular-nums text-slate-300">
                    {t('hindsightChose', {
                      decider,
                      option: optionName(proposal.kind, comparison.chosenOptionId, locale),
                      cost: chosenPrice
                        ? keepSigns(formatProposalPrice(chosenPrice.price, locale, unranked))
                        : t('nothing'),
                    })}
                  </p>
                  {unranked &&
                    comparison.prices
                      .filter((entry) => entry.id !== comparison.chosenOptionId)
                      .map((entry) => (
                        <p key={entry.id} className="mt-0.5 tabular-nums text-slate-300">
                          {optionName(proposal.kind, entry.id, locale)} ·{' '}
                          {keepSigns(formatProposalPrice(entry.price, locale, true))}
                        </p>
                      ))}
                  {expectation && <p className="mt-0.5 text-slate-200">{expectation}</p>}
                  {/* About checking the partner: not where the player did, and it was right. */}
                  {comparison.bestOptionId !== null &&
                    !matched &&
                    comparison.chosenOptionId === proposal.defaultOptionId && (
                      <CasePractice place="record" row={proposal.id} />
                    )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </section>
  );
};
