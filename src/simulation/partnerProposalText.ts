/**
 * The partner's proposals in words: an option's label, its price as it reads
 * on its button, a proposal's one-line reason and what it is about. Shared by
 * the AI panel's cards, the bell and the record (shiftReview.ts).
 */
import { createTranslator, formatFixed, formatGrouped, getLocale, type Locale } from '../i18n';
import { breakdownStoreMessages } from '../stores/breakdownStore.messages';
import { minutesToFailureRange } from './unsettledProposal';
import { unsettledMessages } from './unsettled.messages';
import { partnerProposalMessages as msg } from './partnerProposals.messages';
import {
  minutesToFailure,
  proposalReason,
  type OptionPrice,
  type PricedOption,
  type PartName,
  type PartnerProposal,
  type ProposalDecider,
  type ProposalKind,
} from './partnerProposals';
import { customerDisplayName } from '../stores/customerNames';
import { operationsCampaignMessages as campaign } from '../stores/operationsCampaignStore.messages';
import { floorProposalMessages as floor, FLOOR_OPTION_IDS } from './floorProposals.messages';
import { incidentDescription, incidentTitle } from '../stores/incidentText';
import {
  temperProposalMessages as temper,
  TEMPER_OPTION_LABEL_IDS,
} from './temperProposal.messages';
import {
  buyerName,
  CAPACITY_OPTION_LABEL_IDS,
  capacityProposalMessages as capacity,
} from './capacityProposal.messages';
import { capacityReason } from './capacityProposalText';
import { sizeProposalMessages as size, SIZE_OPTION_LABEL_IDS } from './sizeProposal.messages';
import { sizeKg } from './sizeProposal';

const OPTION_KEYS = {
  accept: 'optionAccept',
  hold: 'optionHold',
  service: 'optionService',
  quiet: 'optionQuiet',
  'run-on': 'optionRunOn',
  send: 'optionSend',
  take: 'optionTake',
  wait: 'optionWait',
  forfeit: 'optionForfeit',
  keep: 'optionKeep',
} as const;

const PART_KEYS: Record<PartName, keyof (typeof breakdownStoreMessages)['en']> = {
  bearings: 'partBearings',
  belts: 'partBelts',
  filters: 'partFilters',
  motors: 'partMotors',
  sensors: 'partSensors',
};

export function proposalOptionLabel(optionId: string, locale: Locale = getLocale()): string {
  const key = Object.prototype.hasOwnProperty.call(OPTION_KEYS, optionId)
    ? (OPTION_KEYS as Record<string, (typeof OPTION_KEYS)[keyof typeof OPTION_KEYS]>)[optionId]
    : undefined;
  if (key) return createTranslator(msg, locale)(key);
  // Temper answers (plan item 7.7).
  if ((TEMPER_OPTION_LABEL_IDS as readonly string[]).includes(optionId))
    return createTranslator(temper, locale)(optionId as (typeof TEMPER_OPTION_LABEL_IDS)[number]);
  // Capacity contracts (FE1).
  if ((CAPACITY_OPTION_LABEL_IDS as readonly string[]).includes(optionId))
    return createTranslator(
      capacity,
      locale
    )(optionId as (typeof CAPACITY_OPTION_LABEL_IDS)[number]);
  // The programme's size (GW1).
  if ((SIZE_OPTION_LABEL_IDS as readonly string[]).includes(optionId))
    return createTranslator(size, locale)(optionId as (typeof SIZE_OPTION_LABEL_IDS)[number]);
  // Intake and incident answers (plan items 3.1, 3.5).
  return (FLOOR_OPTION_IDS as readonly string[]).includes(optionId)
    ? createTranslator(floor, locale)(optionId as (typeof FLOOR_OPTION_IDS)[number])
    : optionId;
}

/** An answer as its card names it: the grain intake's own "accept" is not the programme's. */
export const optionName = (
  kind: ProposalKind,
  optionId: string,
  locale: Locale = getLocale()
): string =>
  kind === 'intake' && optionId === 'accept'
    ? createTranslator(floor, locale)('accept')
    : proposalOptionLabel(optionId, locale);

export function proposalKindLabel(kind: ProposalKind, locale: Locale = getLocale()): string {
  if (kind === 'intake') return createTranslator(floor, locale)('kindIntake');
  if (kind === 'incident') return createTranslator(floor, locale)('kindIncident');
  if (kind === 'temper') return createTranslator(temper, locale)('kindTemper');
  if (kind === 'capacity') return createTranslator(capacity, locale)('kindCapacity');
  if (kind === 'size') return createTranslator(size, locale)('kindSize');
  return createTranslator(
    msg,
    locale
  )(
    kind === 'programme'
      ? 'kindProgramme'
      : kind === 'dispatch'
        ? 'kindDispatch'
        : kind === 'commitment'
          ? 'kindCommitment'
          : kind === 'forfeit'
            ? 'kindForfeit'
            : 'kindService'
  );
}

/** A game-minute span as it reads: minutes under two hours, else hours. */
export function proposalDuration(minutes: number, locale: Locale = getLocale()): string {
  const t = createTranslator(msg, locale);
  const value = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  return value < 120
    ? t('minutes', { minutes: formatFixed(Math.round(value), 0, locale) })
    : t('hours', { hours: formatFixed(value / 60, 1, locale) });
}

/** An option's price as its button shows it: money, parts, kilograms, minutes, a grade risk. */
export function formatProposalPrice(
  price: OptionPrice,
  locale: Locale = getLocale(),
  exactCosts = false
): string {
  const pieces = pricePieces(price, locale, exactCosts);
  return pieces.length > 0 ? pieces.join(' · ') : createTranslator(msg, locale)('nothing');
}

/**
 * What an answer's button says. On the grain intake that is first the grade
 * the flour would have and the strictest minimum an open order asks for, so
 * the three answers compare at a glance; then the price as anywhere else.
 */
export function proposalAnswerText(
  proposal: PartnerProposal,
  option: PricedOption,
  locale: Locale = getLocale()
): string {
  const { price } = option;
  if (proposal.kind !== 'intake' || price.quality === null || !Number.isFinite(price.quality))
    return formatProposalPrice(price, locale);
  const t = createTranslator(msg, locale);
  const { openMinimums } = (proposal as PartnerProposal<'intake'>).facts;
  const strictest = openMinimums.length > 0 ? Math.max(...openMinimums) : null;
  const meets = strictest === null || price.quality >= strictest - 1e-6;
  const lead = [t('grade', { grade: formatFixed(price.quality, 1, locale) })];
  if (!meets) return [...lead, ...pricePieces(price, locale)].join(' · ');
  if (strictest !== null)
    lead.push(t('gradeMinimum', { minimum: formatFixed(strictest, 0, locale) }));
  // Refused with too little wheat left, the price counts every minimum missed
  // though the grade meets them: the cause is the wheat, so it says the wheat.
  if (price.gradeRisk) lead.push(t('shortOfWheat'));
  const rest = pricePieces({ ...price, gradeRisk: false, belowMinimums: undefined }, locale);
  return [...lead, ...rest].join(' · ');
}

const RECIPE_KEYS: Record<
  string,
  'recipeStrongWhite' | 'recipeFineSemolina' | 'recipeCommunityFlour'
> = {
  strong_white: 'recipeStrongWhite',
  fine_semolina: 'recipeFineSemolina',
  community_flour: 'recipeCommunityFlour',
};

/**
 * The early programme's rush order in one line: who it is for, what it is and
 * when it falls due, which is what taking the programme early commits the dock
 * to first. Null for any other card, and for one saved before the order's
 * customer was kept.
 */
export function proposalRushText(
  proposal: PartnerProposal,
  locale: Locale = getLocale()
): string | null {
  if (proposal.kind !== 'commitment') return null;
  const rush = (proposal as PartnerProposal<'commitment'>).facts.orders.find(
    (order) => order.priority === 'critical'
  );
  const recipe =
    rush?.recipeId && Object.prototype.hasOwnProperty.call(RECIPE_KEYS, rush.recipeId)
      ? RECIPE_KEYS[rush.recipeId]
      : null;
  if (!rush?.customer || !recipe) return null;
  return createTranslator(msg, locale)('commitmentRush', {
    customer: customerDisplayName(rush.customer),
    product: createTranslator(campaign, locale)(recipe),
    time: proposalDuration(rush.dueInMinutes, locale),
  });
}

/** What the partner is asking about, on one line: the card's heading, and the unit or buyer it names. */
export function proposalHeadline(proposal: PartnerProposal, locale: Locale = getLocale()): string {
  if (proposal.kind === 'incident') return proposalSubject(proposal, locale);
  const kind = proposalKindLabel(proposal.kind, locale);
  if (proposal.kind === 'service')
    return `${kind}: ${(proposal as PartnerProposal<'service'>).facts.machineName}`;
  if (proposal.kind === 'forfeit' || proposal.kind === 'dispatch')
    return `${kind}: ${customerDisplayName((proposal as PartnerProposal<'forfeit' | 'dispatch'>).facts.customer)}`;
  if (proposal.kind === 'capacity')
    return `${kind}: ${buyerName((proposal as PartnerProposal<'capacity'>).facts.buyer, locale)}`;
  return kind;
}

function pricePieces(price: OptionPrice, locale: Locale, exactCosts = false): string[] {
  const t = createTranslator(msg, locale);
  const part = createTranslator(breakdownStoreMessages, locale);
  const pieces: string[] = [];
  const duration = (minutes: number) =>
    exactCosts
      ? t('minutes', { minutes: formatGrouped(minutes, { maximumFractionDigits: 2 }, locale) })
      : proposalDuration(minutes, locale);
  // A priced net (the early programme) carries its charges: shown once, as net.
  const netted = price.net !== undefined && Number.isFinite(price.net);
  if (Number.isFinite(price.currency) && price.currency > 0 && !netted)
    pieces.push(
      t('money', {
        amount: formatGrouped(
          price.currency,
          { maximumFractionDigits: exactCosts ? 2 : 0 },
          locale
        ),
      })
    );
  // An answer that cannot run as things stand says why, first.
  if (price.held === 'no-part') pieces.push(t('heldNoPart'));
  for (const name of Object.keys(PART_KEYS) as PartName[]) {
    const count = price.parts[name];
    if (typeof count === 'number' && Number.isFinite(count) && count > 0)
      pieces.push(t('part', { count: formatFixed(count, 0, locale), part: part(PART_KEYS[name]) }));
  }
  if (Number.isFinite(price.kg) && price.kg > 0)
    pieces.push(t('kg', { kg: formatGrouped(Math.round(price.kg), undefined, locale) }));
  if (price.lateOrders !== undefined && Number.isFinite(price.lateOrders)) {
    // Orders inside the forecast's margin leave on time: they read as at risk,
    // apart from the ones that leave late.
    const lateMinutes =
      price.minutes !== null && Number.isFinite(price.minutes) ? price.minutes : 0;
    const late = lateMinutes >= 0.5 ? Math.max(0, price.leavingLate ?? price.lateOrders) : 0;
    const risk = Math.max(0, price.lateOrders - late);
    const count = (orders: number) => formatFixed(orders, 0, locale);
    const time = proposalDuration(lateMinutes, locale);
    if (late > 0)
      pieces.push(
        late === 1 ? t('lateOne', { time }) : t('lateMany', { count: count(late), time })
      );
    if (risk > 0) pieces.push(risk === 1 ? t('riskOne') : t('riskMany', { count: count(risk) }));
    // An answer that adds none can still leave deliveries late: the grade below says so.
    if (late === 0 && risk === 0 && !((price.lateDeliveries ?? 0) > 0)) pieces.push(t('noneLate'));
  } else if (price.minutes !== null && Number.isFinite(price.minutes) && price.minutes > 0)
    pieces.push(duration(price.minutes));
  if (
    price.offlineMinutes !== undefined &&
    Number.isFinite(price.offlineMinutes) &&
    price.offlineMinutes > 0
  )
    pieces.push(t('offline', { time: duration(price.offlineMinutes) }));
  if (
    price.waitMinutes !== undefined &&
    Number.isFinite(price.waitMinutes) &&
    price.waitMinutes > 0
  )
    pieces.push(t('waitFor', { time: proposalDuration(price.waitMinutes, locale) }));
  if (
    price.truckDelay &&
    Number.isFinite(price.truckDelay.chance) &&
    Number.isFinite(price.truckDelay.minutes) &&
    price.truckDelay.chance > 0 &&
    price.truckDelay.minutes > 0
  )
    pieces.push(
      t('truckDelay', {
        chance: formatFixed(price.truckDelay.chance * 100, 0, locale),
        time: proposalDuration(price.truckDelay.minutes, locale),
      })
    );
  // The minimums it misses name the orders it would fail; an older price says "below spec".
  if (price.belowMinimums && price.belowMinimums.length > 0)
    pieces.push(
      t('belowMinimums', {
        minimums: price.belowMinimums.map((minimum) => formatFixed(minimum, 0, locale)).join(', '),
      })
    );
  else if (price.gradeRisk) pieces.push(t('belowSpec'));
  // A late delivery counts against the shift's grade: none for an A, one for a B, two for a C.
  if (
    price.lateDeliveries !== undefined &&
    Number.isFinite(price.lateDeliveries) &&
    price.lateDeliveries > 0
  )
    pieces.push(
      t('gradeAtBest', {
        grade: price.lateDeliveries === 1 ? 'B' : price.lateDeliveries === 2 ? 'C' : 'D',
      })
    );
  if (netted) {
    const value = Math.round(price.net ?? 0);
    const money = t('money', {
      amount: formatGrouped(Math.abs(value), { maximumFractionDigits: 0 }, locale),
    });
    pieces.push(t('net', { amount: value > 0 ? `+${money}` : value < 0 ? `−${money}` : money }));
  }
  return pieces;
}

/** What a proposal is about: the programme's number, or the unit's name. */
export function proposalSubject(proposal: PartnerProposal, locale: Locale = getLocale()): string {
  if (proposal.kind === 'intake') return createTranslator(floor, locale)('subjectIntake');
  if (proposal.kind === 'temper') return createTranslator(temper, locale)('subjectTemper');
  if (proposal.kind === 'capacity')
    return createTranslator(capacity, locale)('subjectCapacity', {
      buyer: buyerName((proposal as PartnerProposal<'capacity'>).facts.buyer, locale),
    });
  if (proposal.kind === 'size')
    return createTranslator(size, locale)('subjectSize', {
      number: formatFixed((proposal as PartnerProposal<'size'>).facts.programmeNumber, 0, locale),
    });
  if (proposal.kind === 'incident') {
    const facts = (proposal as PartnerProposal<'incident'>).facts;
    return incidentTitle({ kind: facts.incidentKind, title: facts.incidentKind }, locale);
  }
  if (proposal.kind === 'programme')
    return createTranslator(msg, locale)('subjectProgramme', {
      number: formatFixed(
        (proposal as PartnerProposal<'programme'>).facts.programmeNumber,
        0,
        locale
      ),
    });
  if (proposal.kind === 'forfeit')
    return createTranslator(msg, locale)('subjectForfeit', {
      customer: customerDisplayName((proposal as PartnerProposal<'forfeit'>).facts.customer),
    });
  if (proposal.kind === 'commitment')
    return createTranslator(msg, locale)('subjectCommitment', {
      number: formatFixed(
        (proposal as PartnerProposal<'commitment'>).facts.programmeNumber,
        0,
        locale
      ),
    });
  if (proposal.kind === 'dispatch')
    return createTranslator(msg, locale)('subjectDispatch', {
      customer: customerDisplayName((proposal as PartnerProposal<'dispatch'>).facts.customer),
    });
  return (proposal as PartnerProposal<'service'>).facts.machineName;
}

/** The partner's reason, one line. */
export function proposalReasonText(
  proposal: PartnerProposal,
  locale: Locale = getLocale()
): string {
  const t = createTranslator(msg, locale);
  if (proposal.kind === 'intake') {
    const facts = (proposal as PartnerProposal<'intake'>).facts;
    return createTranslator(floor, locale)('reasonIntake', {
      fallingNumber: formatFixed(facts.fallingNumberS, 0, locale),
      moisture: formatFixed(facts.moisturePct, 1, locale),
      protein: formatFixed(facts.proteinPct, 1, locale),
    });
  }
  if (proposal.kind === 'temper') {
    const facts = (proposal as PartnerProposal<'temper'>).facts;
    return createTranslator(temper, locale)('reasonTemper', {
      moisture: formatFixed(facts.moisturePct, 1, locale),
    });
  }
  if (proposal.kind === 'capacity')
    return capacityReason(proposal as PartnerProposal<'capacity'>, locale);
  if (proposal.kind === 'size') {
    const { facts } = proposal as PartnerProposal<'size'>;
    const { ordinary, larger } = sizeKg(facts);
    return createTranslator(size, locale)('reasonSize', {
      number: formatFixed(facts.programmeNumber, 0, locale),
      kg: formatGrouped(Math.round(ordinary), undefined, locale),
      larger: formatGrouped(Math.round(larger), undefined, locale),
    });
  }
  if (proposal.kind === 'incident') {
    const facts = (proposal as PartnerProposal<'incident'>).facts;
    return incidentDescription(
      { kind: facts.incidentKind, description: '', affectedMachineId: facts.machineId },
      locale
    );
  }
  if (proposal.kind === 'programme') {
    const facts = (proposal as PartnerProposal<'programme'>).facts;
    const reason = proposalReason('programme', facts);
    return t(reason.key as 'reasonProgramme', {
      number: formatFixed(facts.programmeNumber, 0, locale),
      kg: formatGrouped(Math.round(facts.committedKg), undefined, locale),
    });
  }
  if (proposal.kind === 'forfeit') {
    const facts = (proposal as PartnerProposal<'forfeit'>).facts;
    return t('reasonForfeit', {
      customer: customerDisplayName(facts.customer),
      minimum: formatFixed(facts.minimum, 0, locale),
      best: formatFixed(facts.best, 1, locale),
    });
  }
  if (proposal.kind === 'commitment') {
    const facts = (proposal as PartnerProposal<'commitment'>).facts;
    return t('reasonCommitment', {
      number: formatFixed(facts.programmeNumber, 0, locale),
      kg: formatGrouped(Math.round(facts.committedKg), undefined, locale),
    });
  }
  if (proposal.kind === 'dispatch') {
    const facts = (proposal as PartnerProposal<'dispatch'>).facts;
    return t('reasonDispatch', {
      kg: formatGrouped(Math.round(facts.heldKg), undefined, locale),
      customer: customerDisplayName(facts.customer),
      minimum: formatFixed(facts.minimumQuality, 0, locale),
    });
  }
  const facts = (proposal as PartnerProposal<'service'>).facts;
  const toFailure = minutesToFailure(facts);
  const reason = t(proposalReason('service', facts).key as 'reasonService', {
    machine: facts.machineName,
    time: proposalDuration(toFailure ?? 0, locale),
  });
  // An unsettled mill's unit fails somewhere in a range; a settled one's reason is as it was.
  const range = minutesToFailureRange(facts);
  return range
    ? `${reason} ${createTranslator(unsettledMessages, locale)(
        facts.failsRead ? 'failsRead' : 'failsBetween',
        { from: proposalDuration(range[0], locale), to: proposalDuration(range[1], locale) }
      )}`
    : reason;
}

const DECIDER_KEYS = {
  operator: 'deciderOperator',
  agent: 'deciderAgent',
  partner: 'deciderPartner',
  nobody: 'deciderNobody',
} as const satisfies Record<ProposalDecider, string>;

export function proposalDeciderText(decider: ProposalDecider, locale: Locale = getLocale()) {
  return createTranslator(msg, locale)(DECIDER_KEYS[decider] ?? DECIDER_KEYS.operator);
}
