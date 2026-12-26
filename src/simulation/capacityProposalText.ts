/**
 * The capacity card and its record in words (finding FE1). Kept apart from
 * partnerProposalText.ts, which reads it: a contract is signed or not, so its
 * record says what was earned or lost, not what an answer cost.
 */
import { createTranslator, formatFixed, formatGrouped, type Locale } from '../i18n';
import {
  buyerName,
  capacityProposalMessages as msg,
  contractWork,
} from './capacityProposal.messages';
import type { PartnerProposal, PricedOption, ProposalDecider } from './partnerProposals';

const kg = (value: number, locale: Locale) =>
  formatGrouped(Math.max(0, Math.floor(value + 1e-6)), undefined, locale);

/** The card's one line: the work, the time, the power limit where one is set, and the forecast. */
export function capacityReason(
  { facts }: Pick<PartnerProposal<'capacity'>, 'facts'>,
  locale: Locale
): string {
  const t = createTranslator(msg, locale);
  const params = {
    work: contractWork(facts.metric, facts.targetKg, locale),
    minutes: formatFixed(facts.minutes, 0, locale),
    fee: formatGrouped(facts.fee, undefined, locale),
    penalty: formatGrouped(facts.penalty, undefined, locale),
    forecast: kg(facts.workKg, locale),
  };
  return facts.capKwh === null
    ? t('reasonCapacity', params)
    : t('reasonCapacityCap', {
        ...params,
        cap: formatGrouped(facts.capKwh, undefined, locale),
        // Rounded up, so a forecast a shade over the limit never reads as inside it.
        used: formatGrouped(Math.ceil((facts.workKwh ?? 0) - 1e-6), undefined, locale),
      });
}

/** What the answer earned or lost, measured; null without a readable price. */
export function capacityRecordLine(
  record: { buyer: string; decidedBy: ProposalDecider; optionId: string; decider: string },
  prices: readonly PricedOption[],
  locale: Locale
): string | null {
  const net = prices.find((priced) => priced.id === 'sign-contract')?.price.net;
  if (typeof net !== 'number' || !Number.isFinite(net)) return null;
  const answer =
    record.optionId === 'sign-contract'
      ? 'Signed'
      : record.decidedBy === 'nobody'
        ? 'Unanswered'
        : 'Declined';
  return createTranslator(msg, locale)(`record${answer}${net > 0 ? 'Paid' : 'Missed'}`, {
    decider: record.decider,
    buyer: buyerName(record.buyer, locale),
    amount: formatGrouped(Math.abs(Math.round(net)), undefined, locale),
  });
}
