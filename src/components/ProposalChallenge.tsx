import React from 'react';
import { formatFixed, formatGrouped, useLocale, useT } from '../i18n';
import type { PartnerProposal, ProposalKind } from '../simulation/partnerProposals';
import type { LastRecord } from '../simulation/partnerMemory';
import { supposedTrouble, whatWouldChange, whyMarked } from '../simulation/partnerQuestions';
import { describeProposalRecord } from '../simulation/shiftReview';
import {
  formatProposalPrice,
  optionName,
  proposalDuration,
} from '../simulation/partnerProposalText';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { challengeMessages } from './ProposalChallenge.messages';
import { instructionMessages } from './PartnerAgreements.messages';
import { plantClock } from './ProposalMissingFact';

type Offer = { [K in ProposalKind]: PartnerProposal<K> }[ProposalKind];

/** The readings the card was priced on, as they stood when it was raised. */
function useReadings(offer: Offer): string {
  const t = useT(challengeMessages);
  const { kind, facts: f } = offer;
  const kg = (value: number) => formatGrouped(Math.round(value));
  switch (kind) {
    case 'commitment':
    case 'size':
      if (!f.dock) return t('noDock');
      return [
        t('dock', {
          next: formatFixed(f.dock.nextTruckInMinutes),
          kg: kg(f.dock.capacityKg),
          cycle: formatFixed(f.dock.cycleMinutes),
        }),
        (!f.dock.stock || (f.dock.lineKgPerMinute ?? 0) <= 0) && t('noStock'),
      ]
        .filter(Boolean)
        .join(' ');
    case 'intake':
      return [
        t('intake', { protein: formatFixed(f.proteinPct, 1), base: formatFixed(f.base, 1) }),
        f.openMinimums.length
          ? t('minimum', { value: formatFixed(Math.max(...f.openMinimums), 1) })
          : t('none'),
      ].join(' ');
    case 'service':
      return t('wear', {
        wear: formatFixed(f.wear, 1),
        // An unsettled mill's unit fails somewhere in a range.
        limit: (f.failsBetween ?? [f.breakdownWear]).map((at) => formatFixed(at, 1)).join('–'),
      });
    case 'programme':
      return t('programme', {
        kg: kg(f.stockReadyKg),
        time: proposalDuration(f.firstDueMinutes),
      });
    case 'forfeit':
      return t('forfeit', { kg: kg(f.lackingKg), time: proposalDuration(f.minutesToBound) });
    case 'dispatch':
      return t('dispatch', {
        value: formatFixed(f.qualityNow, 1),
        minimum: formatFixed(f.minimumQuality, 1),
        time: proposalDuration(f.nextTruckMinutes),
      });
    case 'incident':
      return t('incident', {
        time: proposalDuration(f.minutes),
        rate: formatFixed(f.energyCostPerHour, 2),
      });
    case 'temper':
      return t('temper', {
        value: formatFixed(f.moisturePct, 1),
        energy: formatFixed(f.dryingKwh, 1),
      });
    case 'capacity':
      return t('capacity');
  }
}

const money = (value: number) => formatGrouped(value, { maximumFractionDigits: 2 });

function WhyMarked({ offer }: { offer: Offer }) {
  const t = useT(challengeMessages);
  const instructionName = useT(instructionMessages);
  const readings = useReadings(offer);
  const why = whyMarked(offer);
  const { kind } = offer;
  const marked = optionName(kind, offer.defaultOptionId);
  const reason = (): string | string[] => {
    switch (why.by) {
      case 'instruction':
        return t('instructed', { instruction: instructionName(why.instruction) });
      case 'agreed':
        return why.own === offer.defaultOptionId
          ? t('agreedBoth', { marked })
          : t('agreedOn', { marked, own: optionName(kind, why.own) });
      case 'noDock':
        // The readings below say it.
        return [];
      case 'unknown':
        return t('ruleGone');
      case 'fixed':
        return t('alwaysMarked', { marked, rival: optionName(kind, why.rival) });
      case 'price':
        return why.reasons.map(({ term, rival, amount }) =>
          t('price', {
            term,
            marked,
            rival: optionName(kind, rival),
            count: amount,
            amount:
              term === 'minutes' || term === 'waitMinutes'
                ? proposalDuration(amount)
                : term === 'money' || term === 'net'
                  ? money(amount)
                  : formatGrouped(Math.round(amount)),
          })
        );
    }
  };
  return (
    <>
      {[reason()].flat().map((said) => (
        <p key={said} className="font-semibold">
          {said}
        </p>
      ))}
      {offer.options.some((o) => o.id === offer.defaultOptionId && o.price.held) && (
        <p>{t('held')}</p>
      )}
      <p>
        {t('snapshot', { time: plantClock(offer.raisedAtMinute) })}: {readings}
      </p>
      {kind === 'intake' &&
        offer.options.map((o) => (
          <p key={o.id}>
            {optionName(kind, o.id)}:{' '}
            {o.price.quality !== null && t('stamp', { value: formatFixed(o.price.quality, 1) })}
          </p>
        ))}
    </>
  );
}

/** Said before any other answer is argued for, so the player's own instruction is never overruled in silence. */
function InstructedBy({ offer }: { offer: Offer }) {
  const t = useT(challengeMessages);
  const instructionName = useT(instructionMessages);
  return offer.instruction ? (
    <p>{t('instructed', { instruction: instructionName(offer.instruction) })}</p>
  ) : null;
}

function WhatWouldChange({ offer }: { offer: Offer }) {
  const t = useT(challengeMessages);
  const instructionName = useT(instructionMessages);
  const change = whatWouldChange(offer);
  const marked = optionName(offer.kind, offer.defaultOptionId);
  switch (change.by) {
    case 'flip': {
      const { lever } = change;
      const reading = (value: number) =>
        lever === 'stamp'
          ? formatFixed(value, 1)
          : lever === 'truck'
            ? formatFixed(value, 0)
            : lever === 'lineRate' || lever === 'workKg' || lever === 'workKwh'
              ? formatGrouped(Math.round(value))
              : money(value);
      return (
        <>
          <InstructedBy offer={offer} />
          <p>
            {t('flip', {
              lever,
              now: reading(change.now),
              value: reading(change.value),
              to: optionName(offer.kind, change.to),
            })}
          </p>
        </>
      );
    }
    case 'agreed':
      return <p>{t('unmovedAgreed', { marked })}</p>;
    case 'instruction':
      return <p>{t('unmovedInstructed', { instruction: instructionName(change.instruction) })}</p>;
    case 'fixed':
      return <p>{t('unmovedAlways', { marked })}</p>;
    case 'unknown':
      return <p>{t('ruleGone')}</p>;
    case 'none':
      return <p>{t('unmoved')}</p>;
  }
}

/**
 * How the last card of this kind turned out: the partner's own record, or, for
 * a kind whose record states costs only and for one compared before a record
 * was kept, the card itself. Neither on a kind's first card.
 */
function useLastTime(kind: ProposalKind) {
  const last = usePartnerProposalStore((s) => s.memory?.kinds[kind]?.last);
  const card = usePartnerProposalStore((s) =>
    [...s.proposals].reverse().find((p) => p.kind === kind && p.comparison && p.resolution)
  );
  return { last, card };
}

function LastTime({ offer }: { offer: Offer }) {
  const t = useT(challengeMessages);
  const locale = useLocale();
  const { kind } = offer;
  const { last, card } = useLastTime(kind);
  const judged = ({ marked, chosen, best, ahead, instructed }: LastRecord): string => {
    const amount = ahead >= 0.01 ? money(ahead) : '';
    return [
      t(instructed ? 'lastInstructed' : 'lastMarked', { marked: optionName(kind, marked) }),
      chosen !== marked && t('lastRan', { chosen: optionName(kind, chosen) }),
      best === null
        ? t('lastRight')
        : t(instructed ? 'lastBetter' : 'lastWrong', { best: optionName(kind, best), amount }),
    ]
      .filter(Boolean)
      .join(' ');
  };
  if (last) return <p>{judged(last)}</p>;
  return <p>{(card && describeProposalRecord(card, locale)) ?? t('lastNone')}</p>;
}

function Supposed({
  offer,
  trouble,
}: {
  offer: Offer;
  trouble: NonNullable<ReturnType<typeof supposedTrouble>>;
}) {
  const t = useT(challengeMessages);
  return (
    <>
      {trouble.options.map((o) => (
        <p key={o.id}>
          {optionName(offer.kind, o.id)}:{' '}
          {[
            o.price.quality !== null && t('stamp', { value: formatFixed(o.price.quality, 1) }),
            formatProposalPrice(o.price),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ))}
      {trouble.marked && trouble.marked !== offer.defaultOptionId && <InstructedBy offer={offer} />}
      {trouble.marked && (
        <p className="text-cyan-200">
          {t(trouble.marked === offer.defaultOptionId ? 'stand' : 'switch', {
            option: optionName(offer.kind, trouble.marked),
          })}
        </p>
      )}
    </>
  );
}

type Question = 'why' | 'change' | 'last' | 'miss' | 'lower';

/**
 * What the player can ask about an open card: one row, one answer at a time,
 * all from the card's own prices (simulation/partnerQuestions.ts). Asking
 * never answers the card, and its clock runs on.
 */
export function ProposalChallenge({ proposal }: { proposal: PartnerProposal }) {
  const t = useT(challengeMessages);
  const answerId = React.useId();
  const [asked, setAsked] = React.useState<Question | null>(null);
  const offer = proposal as Offer;
  const trouble = supposedTrouble(offer);
  const { last, card } = useLastTime(offer.kind);
  const questions: Question[] = [
    'why',
    'change',
    ...(last || card ? (['last'] as const) : []),
    ...(trouble ? [trouble.id] : []),
  ];
  // The answer opens under the questions, which can stand at the panel's foot.
  const answer = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (asked) answer.current?.scrollIntoView?.({ block: 'nearest' });
  }, [asked]);
  return (
    <div role="group" aria-label={t('ask')} data-testid="partner-questions" className="mt-1">
      <div className="flex flex-wrap gap-x-4">
        {questions.map((question) => (
          <button
            key={question}
            type="button"
            aria-expanded={asked === question}
            aria-controls={answerId}
            onClick={() => setAsked(asked === question ? null : question)}
            className={`min-h-11 rounded text-left text-xs font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              asked === question ? 'text-white' : 'text-cyan-200'
            }`}
          >
            {t(question)}
          </button>
        ))}
      </div>
      <div id={answerId} aria-live="polite">
        {asked && (
          <div
            ref={answer}
            className="millos-well space-y-1 rounded-lg p-2 text-xs leading-relaxed text-slate-200"
          >
            {asked === 'why' ? (
              <WhyMarked offer={offer} />
            ) : asked === 'change' ? (
              <WhatWouldChange offer={offer} />
            ) : asked === 'last' ? (
              <LastTime offer={offer} />
            ) : (
              trouble && <Supposed offer={offer} trouble={trouble} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
