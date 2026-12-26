/**
 * What the player may ask about an open card, answered from the card's own
 * prices: why this answer is marked, and what would change it. Nothing here is
 * invented for the answer. The reason is the first figure, in the order the
 * mark weighs them, that tells the marked answer from each other one, and the
 * change is found by pricing nearby facts with the kind's own function
 * (`priceAll`) until the mark moves. Pure; the words are in
 * components/ProposalChallenge.messages.ts.
 */
import type { Mandate } from './millTerms';
import {
  mandatedChoice,
  priceAll,
  PROPOSAL_KINDS,
  type CommitmentFacts,
  type OptionPrice,
  type PartnerProposal,
  type PricedOption,
  type ProposalKind,
  type ProposalKindDefinition,
} from './partnerProposals';
import type { CapacityFacts } from './capacityProposal';
import type { IncidentFacts } from './incidentProposal';
import type { IntakeFacts } from './intakeProposal';
import type { TemperFacts } from './temperProposal';
import type { SizeFacts } from './sizeProposal';

/** A figure a kind ranks its answers on. */
export type RankTerm =
  | 'lateOrders'
  | 'lateDeliveries'
  | 'grade'
  | 'minimums'
  | 'money'
  | 'net'
  | 'parts'
  | 'minutes'
  | 'waitMinutes'
  | 'kg';

/**
 * What each place of a kind's rank stands for. partnerQuestions.test.ts moves
 * each price field and pins that its place, and no other, answers.
 */
const SHARED_TERMS: readonly RankTerm[] = ['grade', 'money', 'parts', 'minutes', 'waitMinutes'];
export const RANK_TERMS: Partial<Record<ProposalKind, readonly RankTerm[]>> = {
  commitment: ['lateOrders', 'net'],
  intake: ['grade', 'minimums', 'money', 'minutes', 'kg'],
  incident: ['grade', 'money', 'kg', 'minutes'],
  temper: ['grade', 'minimums', 'money', 'waitMinutes'],
  capacity: ['net'],
  size: ['lateDeliveries', 'net'],
};
export const rankTerms = (kind: ProposalKind) => RANK_TERMS[kind] ?? SHARED_TERMS;
/**
 * What the mark weighs. A programme's size is recorded on the orders that left
 * late and marked on the orders at risk, so its reason has to name the risk.
 */
const markTerms = (kind: ProposalKind) => rankTerms(kind === 'size' ? 'commitment' : kind);

const parts = (price: OptionPrice) =>
  Object.values(price.parts).reduce((sum, count) => sum + (count ?? 0), 0);
/** How much worse `rival` is than `marked` on one figure, in that figure's own unit. */
function gap(term: RankTerm, marked: OptionPrice, rival: OptionPrice): number {
  switch (term) {
    case 'lateOrders':
      // More work is marked only where it puts no order at risk, so any counts.
      return rival.lateOrders ?? 0;
    case 'lateDeliveries':
      return (rival.lateDeliveries ?? 0) - (marked.lateDeliveries ?? 0);
    case 'grade':
      return Number(rival.gradeRisk) - Number(marked.gradeRisk);
    case 'minimums':
      return (rival.belowMinimums?.length ?? 0) - (marked.belowMinimums?.length ?? 0);
    case 'money':
      return rival.currency - marked.currency;
    case 'net':
      return (marked.net ?? 0) - (rival.net ?? 0);
    case 'parts':
      return parts(rival) - parts(marked);
    case 'minutes':
      return (rival.minutes ?? 0) - (marked.minutes ?? 0);
    case 'waitMinutes':
      return (rival.waitMinutes ?? 0) - (marked.waitMinutes ?? 0);
    case 'kg':
      return rival.kg - marked.kg;
  }
}

type Card = Pick<
  PartnerProposal,
  'kind' | 'facts' | 'options' | 'defaultOptionId' | 'instruction' | 'agreed'
>;
type Facts = PartnerProposal['facts'];

const definitionOf = (kind: ProposalKind) =>
  PROPOSAL_KINDS[kind] as unknown as ProposalKindDefinition<ProposalKind>;

/** The answer this card would mark on other facts: by its instruction where one marked it, else the partner's own rule. */
function markOn(card: Card, facts: Facts): { options: PricedOption[]; marked: string } {
  const def = definitionOf(card.kind);
  const options = priceAll(card.kind, facts);
  const own = def.chooseDefault?.(options, facts) ?? def.defaultOptionId;
  return {
    options,
    // An energy instruction only ever marked a card at the peak tariff.
    marked: mandatedChoice(card.instruction, card.kind, options, own, true),
  };
}

/**
 * Whether the rule read here gives the answer the card marks. Not so for a card
 * whose instruction was saved without its name, and then no reason is claimed.
 */
const ruleHolds = (card: Card) =>
  markOn(card, card.facts).marked === (card.agreed ?? card.defaultOptionId);

/** What one other answer loses to the marked one: the first figure that parts them, or none (`tie`). */
export interface Reason {
  term: RankTerm | 'tie';
  rival: string;
  amount: number;
}

export type Why =
  | { by: 'instruction'; instruction: Mandate }
  /** Agreed with the player; `own` is what the partner would have marked. */
  | { by: 'agreed'; own: string }
  | { by: 'unknown' }
  /** An early programme saved without its dock: its gain cannot be checked. */
  | { by: 'noDock' }
  | { by: 'price'; reasons: Reason[] }
  /** A kind that marks one answer always, on prices that favour another. */
  | { by: 'fixed'; rival: string };

export function whyMarked(card: Card): Why {
  if (card.agreed !== undefined) return { by: 'agreed', own: card.agreed };
  if (card.instruction) return { by: 'instruction', instruction: card.instruction };
  if (card.kind === 'commitment' && !(card.facts as CommitmentFacts).dock) return { by: 'noDock' };
  const marked = card.options.find((option) => option.id === card.defaultOptionId);
  if (!marked || !ruleHolds(card)) return { by: 'unknown' };
  const rivals = card.options.filter((option) => option !== marked);
  const reasons = rivals.map((rival): Reason => {
    for (const term of markTerms(card.kind)) {
      const amount = gap(term, marked.price, rival.price);
      if (amount !== 0) return { term, rival: rival.id, amount };
    }
    return { term: 'tie', rival: rival.id, amount: 0 };
  });
  const better = reasons.find((reason) => reason.amount < 0);
  return better ? { by: 'fixed', rival: better.rival } : { by: 'price', reasons };
}

/** A fact the partner tries at other values. */
export type LeverId =
  | 'truck'
  | 'lineRate'
  | 'stamp'
  | 'refusalFee'
  | 'energyRate'
  | 'relief'
  | 'lateness'
  | 'filter'
  | 'recall'
  | 'workKg'
  | 'workKwh';

interface Lever {
  id: LeverId;
  now: number;
  step: number;
  /** As far from `now` as still counts as near; levers are compared by their share of it. */
  reach: number;
  at: (value: number) => Facts;
}

/** A price is tried from nothing to double. */
const cost = <F extends Facts>(facts: F, id: LeverId, key: keyof F): Lever => {
  const now = facts[key] as number;
  return { id, now, step: now / 20, reach: now, at: (value) => ({ ...facts, [key]: value }) };
};
/** A stamp is tried three points either way. */
const stamp = <F extends Facts>(facts: F, key: keyof F): Lever => ({
  id: 'stamp',
  now: facts[key] as number,
  step: 0.1,
  reach: 3,
  at: (value) => ({ ...facts, [key]: value }),
});

function levers(card: Card): Lever[] {
  switch (card.kind) {
    case 'commitment':
    case 'size': {
      const facts = card.facts as CommitmentFacts | SizeFacts;
      const { dock } = facts;
      if (!dock) return [];
      const rate = dock.lineKgPerMinute ?? 0;
      return [
        {
          id: 'truck',
          now: dock.nextTruckInMinutes,
          step: 5,
          reach: dock.cycleMinutes,
          at: (nextTruckInMinutes) => ({ ...facts, dock: { ...dock, nextTruckInMinutes } }),
        },
        // The forecast reads the line only where the card carries a stock to add to.
        ...(dock.stock && rate > 0
          ? [
              {
                id: 'lineRate' as const,
                now: 100,
                step: 5,
                reach: 50,
                at: (share: number) => ({
                  ...facts,
                  dock: { ...dock, lineKgPerMinute: (rate * share) / 100 },
                }),
              },
            ]
          : []),
      ];
    }
    case 'intake': {
      const facts = card.facts as IntakeFacts;
      return [stamp(facts, 'base'), cost(facts, 'refusalFee', 'refusalFee')];
    }
    case 'incident': {
      const facts = card.facts as IncidentFacts;
      return [
        stamp(facts, 'lineStamp'),
        cost(facts, 'energyRate', 'energyCostPerHour'),
        cost(facts, 'relief', 'reliefCost'),
        cost(facts, 'lateness', 'delayLateCost'),
        cost(facts, 'filter', 'servicePartPrice'),
        cost(facts, 'recall', 'recallCost'),
      ];
    }
    case 'temper':
      return [stamp(card.facts as TemperFacts, 'base')];
    case 'capacity': {
      const facts = card.facts as CapacityFacts;
      const work = (id: 'workKg' | 'workKwh', now: number, of: number): Lever => ({
        id,
        now,
        step: of / 50,
        reach: of / 2,
        at: (value) => ({ ...facts, [id]: value }),
      });
      return [
        work('workKg', facts.workKg, facts.targetKg),
        ...(facts.capKwh !== null ? [work('workKwh', facts.workKwh ?? 0, facts.capKwh)] : []),
      ];
    }
    default:
      return [];
  }
}

export type Change =
  | { by: 'flip'; lever: LeverId; now: number; value: number; to: string }
  | { by: 'agreed' }
  | { by: 'instruction'; instruction: Mandate }
  | { by: 'fixed' }
  | { by: 'unknown' }
  | { by: 'none' };

/** The nearest change that would move the mark, or why nothing near would. */
export function whatWouldChange(card: Card): Change {
  if (card.agreed !== undefined) return { by: 'agreed' };
  if (!ruleHolds(card)) return { by: 'unknown' };
  if (!definitionOf(card.kind).chooseDefault) return { by: 'fixed' };
  let nearest: (Change & { by: 'flip' }) | null = null;
  let distance = Infinity;
  for (const lever of levers(card)) {
    if (!(lever.step > 0) || !Number.isFinite(lever.now)) continue;
    for (let i = 1; i * lever.step <= lever.reach + 1e-9; i++) {
      const away = (i * lever.step) / lever.reach;
      if (away >= distance) break;
      const flipped = [lever.now - i * lever.step, lever.now + i * lever.step]
        .filter((value) => value >= -1e-9)
        .map((value) => ({ value, to: markOn(card, lever.at(Math.max(0, value))).marked }))
        .find(({ to }) => to !== card.defaultOptionId);
      if (!flipped) continue;
      nearest = { by: 'flip', lever: lever.id, now: lever.now, ...flipped };
      distance = away;
      break;
    }
  }
  if (nearest) return nearest;
  return card.instruction ? { by: 'instruction', instruction: card.instruction } : { by: 'none' };
}

/** One supposed trouble, priced: the next truck missed, or the line a point lower. Null for a kind with neither. */
export function supposedTrouble(
  card: Card
): { id: 'miss' | 'lower'; options: PricedOption[]; marked: string | null } | null {
  let id: 'miss' | 'lower';
  let facts: Facts;
  if (card.kind === 'commitment' || card.kind === 'size') {
    const before = card.facts as CommitmentFacts | SizeFacts;
    if (!before.dock) return null;
    const { dock } = before;
    id = 'miss';
    facts = {
      ...before,
      dock: { ...dock, nextTruckInMinutes: dock.nextTruckInMinutes + dock.cycleMinutes },
    };
  } else if (card.kind === 'intake') {
    const before = card.facts as IntakeFacts;
    id = 'lower';
    facts = { ...before, base: Math.max(0, before.base - 1) };
  } else return null;
  const { options, marked } = markOn(card, facts);
  // What was agreed stands whatever the prices do; an unknown rule claims nothing.
  return {
    id,
    options,
    marked: card.agreed !== undefined ? card.defaultOptionId : ruleHolds(card) ? marked : null,
  };
}
