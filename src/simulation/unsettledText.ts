/**
 * The unsettled mill's lines on a card and in the record, in the reader's
 * language. Each is null or empty in a settled mill, so its cards and records
 * read exactly as they did.
 */
import { createTranslator, formatFixed, formatGrouped, getLocale, type Locale } from '../i18n';
import { unsettledMessages as msg } from './unsettled.messages';
import { cardRoad, type PriceRange } from './unsettledProposal';
import { formatProposalPrice, optionName, proposalDuration } from './partnerProposalText';
import { partnersMark, type PartnerProposal } from './partnerProposals';
import { isRoadPace, type DockRoad } from './unsettled';

type Clock = (campaignMinute: number) => string;

/** A road somebody has asked about; `clock` words a campaign minute as the plant's clock. */
export const knownRoadLine = (
  road: DockRoad,
  clock: Clock,
  locale: Locale = getLocale()
): string | null =>
  road.pace === null
    ? null
    : createTranslator(msg, locale)('roadKnown', {
        pace: road.pace,
        until: clock(road.until),
        next: road.next,
      });

/** What the card knows of the road, and the one fact it lacks. */
export function roadLine(
  proposal: PartnerProposal,
  clock: Clock,
  locale: Locale = getLocale()
): string | null {
  const road = cardRoad(proposal);
  if (!road) return null;
  return knownRoadLine(road, clock, locale) ?? createTranslator(msg, locale)('roadUnknown');
}

/** The partner's changed mark, once the road is known; null where it stands. */
export function changedMarkLine(
  proposal: PartnerProposal,
  locale: Locale = getLocale()
): string | null {
  const was = cardRoad(proposal)?.was;
  // The partner's own mark, not one agreed with the player.
  const now = partnersMark(proposal);
  if (!was || !now || was === now) return null;
  return createTranslator(msg, locale)('changedMark', {
    was: optionName(proposal.kind, was, locale),
    now: optionName(proposal.kind, now, locale),
  });
}

const signed = (value: number, locale: Locale): string => {
  const rounded = Math.round(value);
  const amount = `£${formatGrouped(Math.abs(rounded), { maximumFractionDigits: 0 }, locale)}`;
  return rounded > 0 ? `+${amount}` : rounded < 0 ? `−${amount}` : amount;
};

/** An answer's spread over the roads nobody has ruled out, as its button says it. */
export function rangeText({ net, lateOrders }: PriceRange, locale: Locale = getLocale()): string {
  const t = createTranslator(msg, locale);
  const pieces: string[] = [];
  if (Math.round(net[0]) !== Math.round(net[1]))
    pieces.push(t('range', { from: signed(net[0], locale), to: signed(net[1], locale) }));
  if (lateOrders[0] !== lateOrders[1])
    pieces.push(
      t('rangeLate', {
        from: formatFixed(lateOrders[0], 0, locale),
        to: formatFixed(lateOrders[1], 0, locale),
      })
    );
  return pieces.join(' · ');
}

/** What the partner expected beside what happened, and whether its mark was wrong; empty when neither was kept. */
export function expectationText(
  { kind, comparison }: Pick<PartnerProposal, 'kind' | 'comparison'>,
  locale: Locale = getLocale()
): string {
  if (!comparison) return '';
  const t = createTranslator(msg, locale);
  const { expected, lasted, prices, bestOptionId } = comparison;
  const lines: string[] = [];
  const came = expected && prices.find(({ id }) => id === expected.option)?.price;
  // A report's record is read as it was saved, so its fields are checked here.
  if (expected && came && isRoadPace(expected.pace)) {
    // Both in the figures the road moves, so they read side by side.
    const figures = (net: number, lateOrders: number, minutes: number) =>
      formatProposalPrice(
        {
          currency: 0,
          parts: {},
          kg: 0,
          quality: null,
          gradeRisk: false,
          net,
          lateOrders,
          minutes,
        },
        locale
      );
    lines.push(
      t('expected', {
        pace: expected.pace,
        option: optionName(kind, expected.option, locale),
        expected: figures(expected.net, expected.late, expected.minutes),
        came: figures(came.net ?? 0, came.lateOrders ?? 0, came.minutes ?? 0),
      })
    );
    const { marked } = expected;
    if (typeof marked === 'string' && bestOptionId !== null && bestOptionId !== marked)
      lines.push(t('wrong', { marked: optionName(kind, marked, locale) }));
  }
  if (lasted)
    lines.push(
      t('lasted', {
        time: proposalDuration(lasted.minutes, locale),
        from: proposalDuration(lasted.from, locale),
        to: proposalDuration(lasted.to, locale),
      })
    );
  return lines.join(' ');
}
