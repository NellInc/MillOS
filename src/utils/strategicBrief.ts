/**
 * What a connected cloud model is told beside the plant readings: the open
 * orders, the running programme and the partner's cards still waiting for the
 * player, so its advice can speak about the decisions the player is being asked
 * to make (review LS2).
 *
 * Cloud models only. The on-device prompt stays as it was measured (D-028) and
 * fits a 4,096-token window with little to spare. Names are the ones on the
 * player's screen, because the model's words land on it.
 *
 * Every value sits inside one JSON line per heading: the page that says what
 * leaves the visitor's computer is checked against those headings
 * (config/yourDataPage.test.ts).
 */
import { translate } from '../i18n';
import { closesAtMinute, minutesLeft, type PartnerProposal } from '../simulation/partnerProposals';
import { optionName, proposalHeadline } from '../simulation/partnerProposalText';
import { customerDisplayName } from '../stores/customerNames';
import type { CustomerOrder } from '../stores/operationsCampaignStore';
import { operationsCampaignMessages } from '../stores/operationsCampaignStore.messages';
import { openQuestions } from '../stores/partnerProposalStore';
import { openProgramme } from '../stores/programmeCommitment';

/** Soonest due first; a programme holds a handful, so these bounds rarely bite. */
export const MAX_BRIEF_ORDERS = 8;
export const MAX_BRIEF_CARDS = 5;

export interface StrategicBriefInput {
  orders: readonly CustomerOrder[];
  proposals: readonly PartnerProposal[];
  /** The campaign's clock, which due times and card windows are written on. */
  minute: number;
}

const whole = (value: number) => (Number.isFinite(value) ? Math.round(value) : 0);

function productName(order: CustomerOrder): string {
  const names: Record<string, () => string> = {
    strong_white: () => translate(operationsCampaignMessages, 'recipeStrongWhite'),
    fine_semolina: () => translate(operationsCampaignMessages, 'recipeFineSemolina'),
    community_flour: () => translate(operationsCampaignMessages, 'recipeCommunityFlour'),
  };
  return Object.prototype.hasOwnProperty.call(names, order.recipe.id)
    ? names[order.recipe.id]()
    : order.recipe.label;
}

export const isOpenOrder = (order: Pick<CustomerOrder, 'status'>): boolean =>
  order.status !== 'fulfilled' && order.status !== 'cancelled';

/** The prompt's lines about orders, programme and cards; empty when there is nothing to say. */
export function strategicBrief({ orders, proposals, minute }: StrategicBriefInput): string[] {
  const open = orders
    .filter(isOpenOrder)
    .sort((a, b) => a.dueAtMinute - b.dueAtMinute)
    .slice(0, MAX_BRIEF_ORDERS)
    .map((order) => ({
      customer: customerDisplayName(order.customer),
      product: productName(order),
      kgLeft: whole(Math.max(0, order.requiredKg - order.shippedKg)),
      // Below zero once it is late.
      dueInMinutes: whole(order.dueAtMinute - minute),
      priority: order.priority,
    }));
  const programme = openProgramme(orders);
  const cards = openQuestions(proposals)
    .filter((proposal) => closesAtMinute(proposal) > minute)
    .slice(0, MAX_BRIEF_CARDS)
    .map((proposal) => ({
      question: proposalHeadline(proposal),
      options: proposal.options.map(({ id }) => ({
        id,
        label: optionName(proposal.kind, id),
      })),
      partnerChoice: proposal.defaultOptionId,
      closesInMinutes: whole(minutesLeft(proposal, minute)),
    }));
  if (!open.length && !cards.length) return [];
  return [
    'When a priority concerns an order, name its customer. When it concerns an open card, use the label of one of its options. Name no customer, order or option that is not listed.',
    ...(open.length ? [`Open orders: ${JSON.stringify(open)}.`] : []),
    ...(programme
      ? [
          `Running programme: ${JSON.stringify({
            tonnesShipped: programme.shippedT,
            tonnesCommitted: programme.committedT,
            late: programme.late,
          })}.`,
        ]
      : []),
    ...(cards.length ? [`Open decision cards: ${JSON.stringify(cards)}.`] : []),
  ];
}
