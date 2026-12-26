/**
 * The `capacity` proposal (finding FE1): a buyer's capacity contract brought
 * to the player by the partner, instead of waiting in a closed section of the
 * Overview. One buyer to a card, the one that nets most by the forecast as the
 * plant stands (simulation/contractForecast.ts), and two answers: sign, or
 * sign nothing.
 *
 * - A card is raised once some buyer's forecast reaches a fair share of its
 *   target (FAIR_SHARE), so the partner sometimes shows a contract it advises
 *   against; never while a contract runs, never in the guided first order, and
 *   never when the plant cannot trade.
 * - At most one a shift unprompted, and one more once a contract has settled
 *   in that shift. A buyer turned down is not asked about again that shift.
 * - Signing commits the mill, so an unanswered card signs nothing.
 * - The record waits for the contract's own end and is exact: signing pays or
 *   charges what the plant's meters measured, whether or not it was signed
 *   (millTerms.ts `watched`), and signing nothing costs nothing.
 *
 * Contracts pay for work on the existing orders. They make no goods and no
 * orders (millTerms.ts). Pure; registered in partnerProposals.ts.
 */
import { buyers, duration, terms, type Booking, type Buyer, type Work } from './millTerms';
import type {
  OptionPrice,
  PartnerProposal,
  PlantWorld,
  PricedOption,
  ProposalKindDefinition,
  ProposalReason,
} from './partnerProposals';

/** It waits as long as a programme offer does: 24 game minutes. */
export const CAPACITY_WINDOW_MINUTES = 24;
/**
 * The least share of a target the forecast must reach for a contract to be
 * worth asking about. Played over the traced no-input plant, following the
 * advice netted the same at every share from 0.85 to 0.95, and less at 0.8 and
 * at 1: a lower bar spends the shift's one ask on a contract out of reach.
 */
export const FAIR_SHARE = 0.9;

export const CAPACITY_OPTION_IDS = ['sign-contract', 'no-contract'] as const;
export type CapacityOptionId = (typeof CAPACITY_OPTION_IDS)[number];

export interface CapacityFacts {
  /** The shift it was raised in, by the campaign minute the shift began: the card's limits are per shift. */
  shiftStart: number;
  buyer: Buyer;
  /** The offer's size, as the book quotes it (millTerms `offer`). */
  repeat: boolean;
  call: boolean;
  metric: keyof Work;
  targetKg: number;
  /** The grid's power limit over the run (kWh); null for every other buyer. */
  capKwh: number | null;
  fee: number;
  penalty: number;
  /** Game minutes the contract runs. */
  minutes: number;
  /** What its measure reaches by its end: the forecast on a card, the meters' reading on its record. */
  workKg: number;
  /** The energy the plant uses over the same time; null where no limit asks. */
  workKwh: number | null;
}

/** A buyer's offer with its forecast, and the shift and session it stands in. */
export type CapacityOffer = Omit<CapacityFacts, 'shiftStart'>;

/** The capacity contracts as the plant stands; null while none can be signed. */
export interface CapacityWorld {
  shiftStart: number;
  /** Every buyer that would sign now, each offer forecast; empty when none may be raised. */
  offers: CapacityOffer[];
  /** When a contract last settled in this shift; null when none has. */
  settledAt: number | null;
  /** The contract running now; null when none is. */
  active: Pick<Booking, 'buyer' | 'start'> | null;
}

const finite = (value: number, fallback = 0) => (Number.isFinite(value) ? value : fallback);

/** An offer's terms as a card carries them, with the work it is forecast to reach. */
export function capacityOffer(
  booking: Booking,
  forecast: { kg: number; kwh: number | null }
): CapacityOffer {
  const { metric, target, cap, fee, penalty } = terms(booking);
  return {
    buyer: booking.buyer,
    repeat: booking.repeat,
    call: booking.variant === 'call',
    metric,
    targetKg: target,
    capKwh: cap,
    fee,
    penalty,
    minutes: duration(booking),
    workKg: finite(forecast.kg),
    workKwh: cap === null ? null : finite(forecast.kwh ?? 0),
  };
}

type Terms = Pick<CapacityFacts, 'targetKg' | 'capKwh' | 'workKg' | 'workKwh' | 'fee' | 'penalty'>;

/** Whether the work reaches the target inside the power limit: the settlement's own test (millTerms `result`). */
export const meetsTerms = (offer: Terms): boolean =>
  offer.workKg + 1e-6 >= offer.targetKg &&
  (offer.capKwh === null || (offer.workKwh ?? 0) <= offer.capKwh + 1e-6);

/** What signing would book: the fee when the terms are met, the penalty when not. */
export const signingNets = (offer: Terms): number =>
  meetsTerms(offer) ? offer.fee : -offer.penalty;

const reach = (offer: Terms) => (offer.targetKg > 0 ? offer.workKg / offer.targetKg : 0);

/**
 * The one offer a card carries: of those within reach, the one that nets most
 * by the forecast, then the one nearest its target. Null when none is. The
 * shift debrief names the best of all of them (`leastShare` 0).
 */
export function bestOffer(
  offers: readonly CapacityOffer[],
  leastShare = FAIR_SHARE
): CapacityOffer | null {
  let best: CapacityOffer | null = null;
  for (const offer of offers) {
    if (reach(offer) < leastShare) continue;
    if (
      !best ||
      signingNets(offer) > signingNets(best) ||
      (signingNets(offer) === signingNets(best) && reach(offer) > reach(best))
    )
      best = offer;
  }
  return best;
}

const subjectPrefix = (shiftStart: number) => `capacity-${Math.round(shiftStart)}-`;

export const capacityKind: ProposalKindDefinition<'capacity'> = {
  kind: 'capacity',
  windowMinutes: CAPACITY_WINDOW_MINUTES,
  optionIds: CAPACITY_OPTION_IDS,
  defaultOptionId: 'no-contract',
  // A contract is a new liability: silence never signs one.
  unansweredOptionId: 'no-contract',
  raise(world: PlantWorld, history, settled) {
    const capacity = world.capacity;
    if (!capacity || capacity.active || capacity.offers.length === 0) return [];
    // One contract at a time, so one card: last shift's may still be open.
    if (history.some((proposal) => proposal.kind === 'capacity' && proposal.status === 'open'))
      return [];
    // Subjects are `capacity-<shift start>-<ask>-<buyer>`, so a card whose
    // record left the store's tail still counts against its shift.
    const prefix = subjectPrefix(capacity.shiftStart);
    const cards = history.filter(
      (proposal): proposal is PartnerProposal<'capacity'> =>
        proposal.kind === 'capacity' && proposal.subject.startsWith(prefix)
    );
    const subjects = new Set([
      ...cards.map((card) => card.subject),
      ...[...settled]
        .filter((key) => key.startsWith(`capacity:${prefix}`))
        .map((key) => key.slice('capacity:'.length)),
    ]);
    const lastRaised = cards.reduce((last, card) => Math.max(last, card.raisedAtMinute), -Infinity);
    if (
      subjects.size >= 2 ||
      (subjects.size === 1 && !(capacity.settledAt !== null && capacity.settledAt > lastRaised))
    )
      return [];
    const signed = new Set(
      cards
        .filter((card) => card.resolution?.optionId === 'sign-contract')
        .map((card) => card.facts.buyer)
    );
    const asked = new Set(
      [...subjects].map((subject) => subject.slice(prefix.length).replace(/^\d+-/, ''))
    );
    const offer = bestOffer(
      capacity.offers.filter(({ buyer }) => !asked.has(buyer) || signed.has(buyer))
    );
    if (!offer) return [];
    return [
      {
        subject: `${prefix}${subjects.size + 1}-${offer.buyer}`,
        facts: { ...offer, shiftStart: capacity.shiftStart },
      },
    ];
  },
  price(optionId, facts): OptionPrice {
    const nothing: OptionPrice = {
      currency: 0,
      parts: {},
      kg: 0,
      minutes: null,
      quality: null,
      gradeRisk: false,
    };
    if (optionId !== 'sign-contract') return { ...nothing, net: 0 };
    const net = signingNets(facts);
    return { ...nothing, currency: Math.max(0, -net), net };
  },
  effect(optionId, facts) {
    return {
      type: optionId === 'sign-contract' ? 'sign-capacity' : 'watch-capacity',
      buyer: facts.buyer,
      call: facts.call,
    };
  },
  settle(proposal, world) {
    const capacity = world.capacity;
    // Nothing can be signed any more: a challenge, or no order left to work on.
    if (!capacity) return { type: 'withdrawn' };
    const active = capacity.active;
    if (!active) return null;
    // Signed in the contracts book instead of on the card.
    return active.buyer === proposal.facts.buyer && active.start >= proposal.raisedAtMinute - 1e-6
      ? { type: 'answered', optionId: 'sign-contract', decidedBy: 'operator' }
      : { type: 'withdrawn' };
  },
  outcome(proposal, world) {
    // What the plant's meters measured over the contract's own time.
    const measured = capacityOutcome(proposal, world);
    return measured ? { ...proposal.facts, ...measured } : proposal.facts;
  },
  reason(facts): ProposalReason {
    return { key: 'reasonCapacity', params: { buyer: facts.buyer } };
  },
  /** One currency, the ledger's: what the answer netted. */
  rank(_optionId, price) {
    return [-(price.net ?? 0)];
  },
  /** The partner signs only what its own forecast meets. */
  chooseDefault(options: readonly PricedOption[]) {
    const sign = options.find((option) => option.id === 'sign-contract');
    return (sign?.price.net ?? 0) > 0 ? 'sign-contract' : 'no-contract';
  },
  comparesAfterMinutes: (proposal) => proposal.facts.minutes,
};

/** The booking a card's record reads: the one signed, or the unsigned offer measured in its place. */
export function capacityBooking(
  proposal: PartnerProposal<'capacity'>,
  bookings: readonly Booking[]
): Booking | null {
  if (!proposal.resolution) return null;
  const { buyer, minutes } = proposal.facts;
  // From the minute the card was raised: a contract signed in the book starts
  // a tick before the card reads it. A later contract with the buyer is another's.
  const from = proposal.raisedAtMinute - 1e-6;
  const until = proposal.resolution.atMinute + minutes;
  return bookings.find((b) => b.buyer === buyer && b.start >= from && b.start < until) ?? null;
}

/** The settled terms and work of a card's contract; null while it runs, or when it was never measured. */
export function capacityOutcome(
  proposal: PartnerProposal<'capacity'>,
  world: Pick<PlantWorld, 'capacitySettled'>
): CapacityOffer | null {
  const settled = world.capacitySettled;
  if (!settled) return null;
  const booking = capacityBooking(
    proposal,
    proposal.resolution?.optionId === 'sign-contract' ? settled.signed : settled.unsigned
  );
  return booking
    ? capacityOffer(booking, {
        kg: booking.work[terms(booking).metric],
        kwh: booking.work.power,
      })
    : null;
}

/** Saved facts, re-read field by field; null when this build cannot read them. */
export function sanitizeCapacityFacts(value: Record<string, unknown>): CapacityFacts | null {
  const num = (key: string) => typeof value[key] === 'number' && Number.isFinite(value[key]);
  if (
    !(buyers as readonly unknown[]).includes(value.buyer) ||
    !['grain', 'packed', 'shipped', 'screened', 'premium'].includes(value.metric as string) ||
    typeof value.repeat !== 'boolean' ||
    typeof value.call !== 'boolean' ||
    !['shiftStart', 'targetKg', 'fee', 'penalty', 'minutes', 'workKg'].every(num)
  )
    return null;
  return {
    shiftStart: value.shiftStart as number,
    buyer: value.buyer as Buyer,
    repeat: value.repeat,
    call: value.call,
    metric: value.metric as CapacityFacts['metric'],
    targetKg: value.targetKg as number,
    capKwh: num('capKwh') ? (value.capKwh as number) : null,
    fee: value.fee as number,
    penalty: value.penalty as number,
    minutes: value.minutes as number,
    workKg: value.workKg as number,
    workKwh: num('workKwh') ? (value.workKwh as number) : null,
  };
}
