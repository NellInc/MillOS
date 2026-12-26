/**
 * What an unsettled mill (unsettled.ts) does to a partner's card: the range
 * its answers could come out at while a fact is missing, the card priced again
 * once it is found out, and what the record keeps of what was expected. All of
 * it goes through the one pricing function the buttons and the record use
 * (partnerProposals.ts), and a settled mill's card comes back as it went in.
 *
 * The road is read off any kind whose facts carry a `dock` with one. Pure.
 */
import {
  markAgain,
  minutesToFailure,
  partnersMark,
  priceAll,
  type DockState,
  type PartnerProposal,
  type PlantUnitFacts,
  type PricedOption,
  type ServiceFacts,
} from './partnerProposals';
import { ROAD_PACES, roadUnknown, type DockRoad } from './unsettled';

type Facts = PartnerProposal['facts'];
const dockOf = (facts: Facts): DockState | undefined =>
  'dock' in facts ? (facts.dock as DockState | undefined) : undefined;

/** The road a card was priced on; undefined in a settled mill and for a kind no truck prices. */
export const cardRoad = (proposal: Pick<PartnerProposal, 'facts'>): DockRoad | undefined =>
  dockOf(proposal.facts)?.road;

const onRoad = (facts: Facts, road: DockRoad): Facts =>
  ({ ...facts, dock: { ...dockOf(facts), road } }) as Facts;

/** The least and most an answer's figures could come out at. */
export interface PriceRange {
  net: [number, number];
  lateOrders: [number, number];
}

/**
 * Per answer, the spread over every pace the unknown part of the road can
 * have, for the answers it moves. Empty once the road is known, or where no
 * pace changes a figure.
 */
export function roadRanges(
  proposal: Pick<PartnerProposal, 'kind' | 'facts'>
): Record<string, PriceRange> {
  const road = cardRoad(proposal);
  if (!road || !roadUnknown(road)) return {};
  const spread: Record<string, PriceRange> = {};
  for (const supposed of ROAD_PACES)
    for (const { id, price } of priceAll(
      proposal.kind,
      onRoad(proposal.facts, { ...road, supposed })
    )) {
      const net = price.net ?? 0;
      const late = price.lateOrders ?? 0;
      const range = (spread[id] ??= { net: [net, net], lateOrders: [late, late] });
      range.net = [Math.min(range.net[0], net), Math.max(range.net[1], net)];
      range.lateOrders = [Math.min(range.lateOrders[0], late), Math.max(range.lateOrders[1], late)];
    }
  return Object.fromEntries(
    Object.entries(spread).filter(
      ([, { net, lateOrders }]) => net[0] !== net[1] || lateOrders[0] !== lateOrders[1]
    )
  );
}

/**
 * An open card priced again on the road now known: the same dock and orders,
 * the same functions, one thing changed. The partner may mark another answer,
 * and the card keeps which it had marked (`was`). The same card when nothing
 * new is known.
 */
export function repriceOnRoad<P extends PartnerProposal>(proposal: P, known: DockRoad): P {
  const road = cardRoad(proposal);
  if (proposal.status !== 'open' || !road) return proposal;
  // What is known is known by the shift; a card raised in the last one keeps its own.
  if (Math.abs(road.until - known.until) > 1) return proposal;
  if (road.pace === known.pace && road.next === known.next) return proposal;
  const { was: _was, next: _next, ...before } = road;
  const now: DockRoad = {
    ...before,
    pace: known.pace,
    ...(known.next ? { next: known.next } : {}),
  };
  const facts = onRoad(proposal.facts, now);
  const options = priceAll(proposal.kind, facts);
  // A commitment's reason is worded from the lateness its price gives.
  if ('lateMinutes' in facts)
    facts.lateMinutes = options.find((option) => option.id === 'take')?.price.minutes ?? 0;
  const marked = markAgain(proposal, options, facts);
  const was = partnersMark(proposal);
  return was === undefined || was === partnersMark(marked)
    ? marked
    : { ...marked, facts: onRoad(facts, { ...now, was }) };
}

/** An open service card whose unit has since been read, priced on the narrower range. */
export function repriceOnReading<P extends PartnerProposal>(
  proposal: P,
  units: readonly PlantUnitFacts[]
): P {
  if (proposal.kind !== 'service' || proposal.status !== 'open') return proposal;
  const before = proposal.facts as ServiceFacts;
  if (!before.failsBetween || before.failsRead) return proposal;
  const unit = units.find((candidate) => candidate.machineId === before.machineId);
  if (!unit?.failsRead || !unit.failsBetween) return proposal;
  const facts: ServiceFacts = {
    // The card's own wear stays: its range counts from the minute it was raised.
    ...before,
    breakdownWear: unit.breakdownWear,
    failsBetween: unit.failsBetween,
    failsRead: true,
    qualityAtFailure: unit.qualityAtFailure,
  };
  return { ...proposal, facts, options: priceAll('service', facts) };
}

/** Game minutes a worn unit may still run, least and most; null in a settled mill or while it is not wearing. */
export function minutesToFailureRange(
  facts: Pick<ServiceFacts, 'wear' | 'wearPerMinute' | 'failsBetween'>
): [number, number] | null {
  if (!facts.failsBetween) return null;
  const [from, to] = facts.failsBetween.map((breakdownWear) =>
    minutesToFailure({ ...facts, breakdownWear })
  );
  return from === null || to === null ? null : [from, to];
}

/** The answer whose figures moved most from the card to the record; the one worth setting side by side. */
function mostMoved(before: readonly PricedOption[], after: readonly PricedOption[]) {
  let most: PricedOption | null = null;
  let by = 0;
  for (const option of before) {
    const now = after.find((candidate) => candidate.id === option.id)?.price;
    if (!now || option.price.net === undefined || now.net === undefined) continue;
    const moved =
      Math.abs(now.net - option.price.net) +
      1000 * Math.abs((now.lateOrders ?? 0) - (option.price.lateOrders ?? 0));
    if (moved > by || !most) {
      most = option;
      by = moved;
    }
  }
  return by > 0.5 ? most : null;
}

/**
 * The record with what the partner had expected beside what happened: for a
 * card a truck prices, once the road it met is known (`road`), and for a unit
 * run on, how long it lasted. The same proposal where neither applies.
 */
export function withExpectation<P extends PartnerProposal>(
  proposal: P,
  road: DockRoad | undefined
): P {
  const { comparison, resolution } = proposal;
  if (!comparison || !resolution) return proposal;
  if (cardRoad(proposal) && road?.pace) {
    const option = mostMoved(proposal.options, comparison.prices);
    if (!option) return proposal;
    const marked = partnersMark(proposal);
    return {
      ...proposal,
      comparison: {
        ...comparison,
        expected: {
          ...(marked === undefined ? {} : { marked }),
          pace: road.pace,
          option: option.id,
          net: Math.round(option.price.net ?? 0),
          late: option.price.lateOrders ?? 0,
          minutes: Math.round(option.price.minutes ?? 0),
        },
      },
    };
  }
  if (proposal.kind !== 'service' || resolution.optionId !== 'run-on') return proposal;
  const facts = proposal.facts as ServiceFacts;
  const range = minutesToFailureRange(facts);
  if (!range) return proposal;
  // The range counts from the wear on the card, the minute it was raised or read.
  const minutes = Math.max(0, Math.round(comparison.atMinute - proposal.raisedAtMinute));
  return {
    ...proposal,
    comparison: {
      ...comparison,
      lasted: { minutes, from: Math.round(range[0]), to: Math.round(range[1]) },
    },
  };
}
