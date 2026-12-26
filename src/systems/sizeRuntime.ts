/**
 * The programme's size on the live plant (finding GW1): what the card is raised
 * on, what taking the larger programme does, and the bell. The proposal itself
 * is pure (simulation/sizeProposal.ts); the runtime (partnerProposalRuntime.ts)
 * raises it and runs these.
 */
import { translate } from '../i18n';
import { registerAlertCatalog } from '../i18n/alertCopy';
import {
  buildProgramme,
  largerOrderKg,
  orderUntouched,
  programmeShift,
  type OrderGrowth,
} from '../simulation/programmes';
import { SIZE_FACTOR, sizeKg, type SizeProposal, type SizeWorld } from '../simulation/sizeProposal';
import { sizeProposalMessages as msg } from '../simulation/sizeProposal.messages';
import {
  programmeOfOrder,
  useOperationsCampaignStore,
  type CampaignActor,
} from '../stores/operationsCampaignStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkplaceStore, workplaceHoldsNow } from '../stores/workplaceStore';

const ALERT_CATALOG = 'sizeProposals';
registerAlertCatalog(ALERT_CATALOG, msg);

/** The orders a season or a trial is measuring: their size is part of what it agreed. */
function measuredOrders(): Set<string> {
  const { campaign, improvement } = useWorkplaceStore.getState().workplace;
  return new Set(
    [campaign?.mission, campaign?.followOn, campaign?.sequenced, improvement?.mission].flatMap(
      (mission) => (mission ? [mission.orderId] : [])
    )
  );
}

/**
 * The programme taken last, while every order of it can still change size:
 * accepted by the player or the partner (the guided first one is neither), with
 * nothing of it loaded, and nothing else measuring it.
 */
export function sizeWorld(): SizeWorld | null {
  const campaign = useOperationsCampaignStore.getState();
  const open = campaign.orders.filter(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
  const last = open.at(-1);
  if (!last || campaign.activeChallenge || workplaceHoldsNow().programme !== null) return null;
  const programme = programmeOfOrder(last.id);
  if (programme === 'guided') return null;
  const measured = measuredOrders();
  const orders = campaign.orders.filter((order) => programmeOfOrder(order.id) === programme);
  if (
    !orders.every(
      (order) => orderUntouched(order, campaign.execution.dispatchLoad) && !measured.has(order.id)
    )
  )
    return null;
  // The number this programme was accepted under, and the one that follows it.
  const programmeNumber = campaign.programmeCount + 1;
  const next = buildProgramme(
    useOperationsCampaignStore.getInitialState().orders,
    programmeNumber + 1,
    programmeShift(campaign.currentShiftKey),
    0,
    'offer'
  );
  return {
    programmeNumber,
    programme,
    orders: orders
      .map((order) => ({
        orderId: order.id,
        fromKg: order.requiredKg,
        toKg: largerOrderKg(order.requiredKg, SIZE_FACTOR),
        at: open.indexOf(order),
        due: order.dueAtMinute,
      }))
      .sort((a, b) => a.due - b.due)
      .map(({ due: _due, ...order }) => order),
    next: next.map((order) => ({
      kg: order.requiredKg,
      dueInMinutes: order.dueAtMinute,
      priority: order.priority,
      product: order.recipe.finishedMaterial,
      latePerKgHour: order.latePenaltyPerKgHour,
    })),
  };
}

/** Takes the larger programme; false when an order of it can no longer change. */
export function growProgramme(
  effect: { programmeNumber: number; orders: OrderGrowth[] },
  actor: CampaignActor
): boolean {
  const programme = sizeWorld();
  if (!programme || !effect.orders.every(({ orderId }) => has(programme, orderId))) return false;
  return useOperationsCampaignStore
    .getState()
    .growProgrammeOrders(effect.orders, effect.programmeNumber, actor);
}
const has = (programme: SizeWorld, orderId: string) =>
  programme.orders.some((order) => order.orderId === orderId);

function bell(
  id: string,
  key: 'bellSizeProposed' | 'bellSizeGrown' | 'bellSizeRefused',
  params: Record<string, string | number>,
  announce: boolean
): void {
  useUIStore.getState().addAlert({
    id,
    type: key === 'bellSizeRefused' ? 'warning' : 'info',
    title: translate(msg, 'kindSize'),
    message: (translate as (c: unknown, k: string, p: unknown) => string)(msg, key, params),
    timestamp: new Date(),
    acknowledged: !announce,
    ...(announce ? { announce: 'polite' as const } : {}),
    copy: { catalog: ALERT_CATALOG, title: 'kindSize', message: key, params },
  });
}

const terms = ({ facts }: SizeProposal) => {
  const { ordinary, larger } = sizeKg(facts);
  return { number: facts.programmeNumber, kg: ordinary, larger };
};

export function ringSize(proposal: SizeProposal): void {
  bell(
    `partner-proposal-${proposal.id}`,
    'bellSizeProposed',
    {
      ...terms(proposal),
      take: proposal.defaultOptionId === 'larger-programme' ? 1 : 0,
      window: proposal.windowMinutes,
    },
    true
  );
}

export function ringSizeDecision(proposal: SizeProposal, ran: boolean): void {
  bell(
    `partner-decided-${proposal.id}`,
    ran ? 'bellSizeGrown' : 'bellSizeRefused',
    terms(proposal),
    !ran
  );
}
