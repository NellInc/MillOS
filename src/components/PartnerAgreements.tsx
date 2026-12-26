import React from 'react';
import { MessageCircleQuestion, Scale } from 'lucide-react';
import { EVENT_DECK } from '../chronicle/eventDeck';
import { levelOffer } from '../chronicle/levelOffer';
import { formatFixed, formatGrouped, useT } from '../i18n';
import { tallyRows, type PartnerMemory } from '../simulation/partnerMemory';
import { offeredMandates, type Mandate } from '../simulation/millTerms';
import type { ProposalKind } from '../simulation/partnerProposals';
import { optionName, proposalKindLabel } from '../simulation/partnerProposalText';
import { useChronicleStore } from '../stores/chronicleStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { canTrade, setMandate } from '../systems/millBook';
import { agreementMessages, instructionMessages } from './PartnerAgreements.messages';

const RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors motion-reduce:transition-none';
const BUTTON = `millos-well min-h-11 rounded-lg px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-200/30 hover:text-white ${RING}`;
const STRONG = `min-h-11 rounded-lg border border-cyan-300/50 bg-cyan-400/15 px-2.5 py-1 text-xs font-semibold text-cyan-100 hover:border-cyan-300/70 hover:bg-cyan-400/25 ${RING}`;

/**
 * The one matter the partner raised at the last shift's end, with its two
 * answers: about a kind of card (partnerMemory.ts), else about its level in the
 * Chronicle (levelOffer.ts). It has no window, stops no clock and is counted
 * nowhere: unanswered, it goes at the next shift's end and changes nothing.
 */
export function PartnerMatter() {
  const t = useT(agreementMessages);
  const cards = usePartnerProposalStore((s) => s.memory?.matter);
  const answerMatter = usePartnerProposalStore((s) => s.answerMatter);
  const chronicle = useChronicleStore((s) => s.chronicle);
  const answerLevelOffer = useChronicleStore((s) => s.answerLevelOffer);
  const offer = React.useMemo(() => levelOffer(chronicle, EVENT_DECK), [chronicle]);
  const offerKey = offer && `${chronicle.shift}:${offer.because}`;
  const [answered, setAnswered] = React.useState<'agreed' | 'unchanged' | null>(null);
  const box = React.useRef<HTMLElement>(null);
  // A later matter is a new question: the last answer's line goes.
  React.useEffect(() => {
    if (cards) setAnswered(null);
  }, [cards]);
  React.useEffect(() => {
    if (offerKey) setAnswered(null);
  }, [offerKey]);
  // One at a time: with both open, the second waits until this is opened again.
  const level = cards || answered ? null : offer;
  // An offer about the level takes the two answers of the matter it is like.
  const matter = cards?.matter ?? (level && (level.because === 'agreed' ? 'together' : 'mistaken'));
  if (!matter && !answered) return null;
  const answer = (yes: boolean) => {
    if (cards) answerMatter(yes);
    else answerLevelOffer(yes);
    setAnswered(yes ? 'agreed' : 'unchanged');
    // The buttons go with the matter; focus stays where they were.
    box.current?.focus();
  };
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label={t('matterLabel')}
      data-testid="partner-matter"
      className={`millos-card my-2 rounded-xl border-amber-300/30 p-3 text-sm text-white focus:outline-none ${RING}`}
    >
      {matter ? (
        <>
          <p className="flex items-start gap-2">
            <MessageCircleQuestion
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-200"
              aria-hidden="true"
            />
            {cards
              ? t('matter', {
                  matter: cards.matter,
                  kind: cards.kind,
                  label: proposalKindLabel(cards.kind),
                  count: cards.count,
                  answer: cards.option ? optionName(cards.kind, cards.option) : '',
                })
              : level && t('levelMatter', { because: level.because, count: level.count })}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            <button type="button" className={STRONG} onClick={() => answer(true)}>
              {t('yes', { matter })}
            </button>
            <button type="button" className={BUTTON} onClick={() => answer(false)}>
              {t('no', { matter })}
            </button>
          </div>
        </>
      ) : (
        <p role="status">{t(answered ?? 'unchanged')}</p>
      )}
    </section>
  );
}

/** What was agreed on a kind, beside its setting; the setting's own buttons change the rest. */
export function AgreementLine({ kind }: { kind: ProposalKind }) {
  const t = useT(agreementMessages);
  const agreement = usePartnerProposalStore((s) => s.memory?.agreements[kind]);
  const dropAgreement = usePartnerProposalStore((s) => s.dropAgreement);
  if (!agreement) return null;
  const { setting, answer } = agreement;
  return (
    <div className="flex basis-full flex-wrap items-center gap-x-2" data-testid={`agreed-${kind}`}>
      <p className="text-slate-200">
        {t('agreement', {
          setting,
          answer: answer === undefined ? undefined : optionName(kind, answer),
        })}
      </p>
      {answer !== undefined && (
        <button
          type="button"
          className={`min-h-11 rounded text-left font-semibold text-cyan-200 underline underline-offset-4 ${RING}`}
          onClick={() => dropAgreement(kind)}
        >
          {t('drop')}
        </button>
      )}
    </div>
  );
}

/** Grain is only bought by the lot under a charter, so these two then have nothing to decide. */
const GRAIN: readonly Mandate[] = ['quality', 'growers'];

/** The standing instruction new offers are marked by. */
export function InstructionSelect() {
  const t = useT(instructionMessages);
  const chosen = useOperationsCampaignStore((s) => s.shiftMetrics.book?.mandate ?? 'balanced');
  // canTrade reads the challenge; subscribing to it here redraws the control when one starts or ends.
  useOperationsCampaignStore((s) => s.activeChallenge);
  const charter = useChronicleStore((s) => s.chronicle.status === 'active');
  return (
    <label className="block text-xs font-medium text-slate-200">
      {t('policy')}
      <select
        className={`millos-well mt-1 block min-h-11 w-full rounded-lg bg-slate-900 px-2 text-sm text-white disabled:opacity-60 ${RING}`}
        disabled={!canTrade()}
        value={chosen}
        onChange={(event) => setMandate(event.target.value as Mandate)}
      >
        {offeredMandates
          .filter((mandate) => charter || mandate === chosen || !GRAIN.includes(mandate))
          .map((mandate) => (
            <option key={mandate} value={mandate}>
              {t(mandate)}
            </option>
          ))}
      </select>
    </label>
  );
}

const pounds = (pence: number) => {
  const amount = `£${formatGrouped(Math.abs(pence) / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return pence > 0 ? `+${amount}` : pence < 0 ? `−${amount}` : amount;
};

/**
 * How the judged cards came out, by kind, over every shift since the record
 * began, whatever the list of cards below still holds.
 */
export function PartnerRecord({
  memory,
  onWiped,
}: {
  memory: PartnerMemory;
  /** Takes the focus the wiped record held. */
  onWiped: () => void;
}) {
  const t = useT(agreementMessages);
  const wipeMemory = usePartnerProposalStore((s) => s.wipeMemory);
  const [asking, setAsking] = React.useState(false);
  const keep = React.useRef<HTMLButtonElement>(null);
  const wipe = React.useRef<HTMLButtonElement>(null);
  const wasAsking = React.useRef(false);
  React.useEffect(() => {
    if (asking) keep.current?.focus();
    else if (wasAsking.current) wipe.current?.focus();
    wasAsking.current = asking;
  }, [asking]);
  const { rows, pence } = tallyRows(memory);
  const shift = (key: string) => {
    const [, day, name] = key.split('-');
    return t('shift', { day: formatFixed(Number(day) + 1), shift: name });
  };
  const cell = 'py-1 pl-2 text-right tabular-nums';
  return (
    <section
      aria-label={t('record')}
      data-testid="partner-record"
      className="millos-card space-y-2 rounded-xl p-3 text-xs text-slate-200"
    >
      <h4 className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider">
        <Scale className="h-3 w-3 text-cyan-300" aria-hidden="true" />
        {t('record')}
      </h4>
      <table className="w-full">
        <caption className="pb-1 text-left text-slate-300">
          {t('covers', { from: shift(memory.from), to: shift(memory.to) })}
        </caption>
        <thead className="text-slate-300">
          <tr>
            <th scope="col" className="py-1 text-left font-medium">
              {t('cards')}
            </th>
            {(['settled', 'better', 'worse', 'money'] as const).map((key) => (
              <th key={key} scope="col" className="py-1 pl-2 text-right font-medium">
                {t(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ kind, record }) => (
            <tr key={kind} className="border-t border-white/10">
              <th scope="row" className="py-1 text-left font-medium text-white">
                {proposalKindLabel(kind)}
              </th>
              <td className={cell}>{formatFixed(record.settled)}</td>
              <td className={cell}>{formatFixed(record.better)}</td>
              <td className={cell}>{formatFixed(record.worse)}</td>
              <td className={cell}>{pounds(record.pence)}</td>
            </tr>
          ))}
        </tbody>
        {rows.length > 1 && (
          <tfoot>
            <tr className="border-t border-white/20 font-semibold text-white">
              <th scope="row" className="py-1 text-left">
                {t('total')}
              </th>
              {(['settled', 'better', 'worse'] as const).map((key) => (
                <td key={key} className={cell}>
                  {formatFixed(rows.reduce((sum, { record }) => sum + record[key], 0))}
                </td>
              ))}
              <td className={cell}>{pounds(pence)}</td>
            </tr>
          </tfoot>
        )}
      </table>
      {asking ? (
        <div role="group" aria-label={t('wipeAsk')} className="flex flex-wrap items-center gap-1">
          <p className="basis-full text-white">{t('wipeAsk')}</p>
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              wipeMemory();
              onWiped();
            }}
          >
            {t('wipeYes')}
          </button>
          <button ref={keep} type="button" className={BUTTON} onClick={() => setAsking(false)}>
            {t('wipeNo')}
          </button>
        </div>
      ) : (
        <button ref={wipe} type="button" className={BUTTON} onClick={() => setAsking(true)}>
          {t('wipe')}
        </button>
      )}
    </section>
  );
}
