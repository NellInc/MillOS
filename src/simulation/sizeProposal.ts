/**
 * The `size` proposal (finding GW1, the demand half): how much work to take
 * on. A programme just accepted can be larger, with the same customers, due
 * times and rates and more weight on every order. The dock sets this
 * plant's tonnes, so a larger programme fills trucks that would have left
 * short, and it can run past its due times: money against the shift's record.
 *
 * - Two answers: the programme as it was accepted, or the larger one. The
 *   larger one changes orders nobody has started to load; it makes no goods and
 *   no new order.
 * - Raised once a programme, while all of it is untouched; never on the guided
 *   first one, in a challenge, while a trial is measured, or on an order a
 *   season is bound to.
 * - Both answers are priced on the dock's forecast that prices the early
 *   programme (projectDock), to one horizon: the larger schedule's last truck,
 *   with the next programme following the ordinary one in the meantime. That
 *   truck leaves short when no more of its product is coming, which a small
 *   order turns on (projectDock `leavesShort`).
 * - It commits the mill to something new, so an unanswered card leaves the
 *   programme as it is. The partner advises the larger one only where its
 *   forecast puts no order at risk and it nets more.
 *
 * Pure; registered in partnerProposals.ts, which hands it the forecast.
 */
import type {
  CommitmentOrder,
  DockOrder,
  DockProjection,
  DockState,
  OptionPrice,
  PartnerProposal,
  PlantWorld,
  PricedOption,
  ProposalKindDefinition,
  ProposalReason,
} from './partnerProposals';

/**
 * How many times the ordinary weight the larger programme asks for. Measured
 * over ten shifts (plantMeasure `--suite=size`): at 1.25 and 1.5 nearly every
 * programme could be the larger one, so there was little to decide; at 2 the
 * dock had room for one in seventeen. At 1.75, taking it every time ran eleven
 * orders late, and taking it only with the room ran none late and netted more.
 */
export const SIZE_FACTOR = 1.75;
/** It waits as long as the programme's own offer did: 24 game minutes, before the next truck loads. */
export const SIZE_WINDOW_MINUTES = 24;

export const SIZE_OPTION_IDS = ['ordinary-programme', 'larger-programme'] as const;
export type SizeOptionId = (typeof SIZE_OPTION_IDS)[number];

/** One order of the programme, at each size. */
export interface SizeOrder {
  orderId: string;
  fromKg: number;
  toKg: number;
  /** Its place in the facts' `dock.orders`. */
  at: number;
}

export interface SizeFacts {
  programmeNumber: number;
  /** The programme's id prefix (`programme-<n>`). */
  programme: string;
  /** In due order. */
  orders: SizeOrder[];
  /** The dock with the ordinary programme on it, and the minute it was read. */
  dock: DockState;
  atMinute: number;
  /** What each of `dock.orders` would still owe with the larger programme. */
  largerKg: number[];
  /** The programme that follows, due relative to taking it; empty once it is on the dock. */
  next: CommitmentOrder[];
}

/** The programme taken last, while its size can still change; null while none can. */
export type SizeWorld = Omit<SizeFacts, 'dock' | 'atMinute' | 'largerKg'>;

/** What this kind needs of the dock's forecast; partnerProposals.ts hands it over. */
export interface SizeForecast {
  projectDock: (
    orders: readonly (DockOrder & { availableFromMinute?: number })[],
    dock: DockState,
    minute: number,
    leavesShort: boolean
  ) => DockProjection;
  /** What a kilogram shipped is worth over its costs, measured (MEASURED_MARGIN_PER_KG). */
  marginPerKg: number;
}

const finite = (value: number, fallback = 0) => (Number.isFinite(value) ? value : fallback);
const round2 = (value: number) => Math.round(finite(value) * 100) / 100;
const total = (values: readonly number[]) => values.reduce((sum, value) => sum + finite(value), 0);

const shippedBy = (projection: DockProjection, at: number) =>
  total(
    projection.shipments.flatMap((list) =>
      list.filter((shipment) => shipment.at <= at + 1e-6).map((shipment) => shipment.kg)
    )
  );

/** Every order of `facts` at each size's weight, for the card's words. */
export const sizeKg = (facts: Pick<SizeFacts, 'orders'>) => ({
  ordinary: total(facts.orders.map((order) => order.fromKg)),
  larger: total(facts.orders.map((order) => order.toKg)),
});

/** Both schedules on one dock, and what the larger one nets over the ordinary. */
function impact(facts: SizeFacts, { projectDock, marginPerKg }: SizeForecast) {
  const { dock, atMinute } = facts;
  const ordinary = projectDock(dock.orders, dock, atMinute, true);
  const larger = projectDock(
    dock.orders.map((order, i) => ({
      ...order,
      remainingKg: facts.largerKg[i] ?? order.remainingKg,
    })),
    dock,
    atMinute,
    true
  );
  // After the ordinary programme's last truck the next one starts.
  const closesAt = Math.max(atMinute, ordinary.finishAt) + 1e-3;
  const followed = projectDock(
    [
      ...dock.orders,
      ...facts.next.map((order) => ({
        remainingKg: order.kg,
        dueAtMinute: closesAt + order.dueInMinutes,
        priority: order.priority,
        product: order.product,
        programme: 'next',
        reachable: true,
        active: false,
        ...(order.latePerKgHour !== undefined ? { latePerKgHour: order.latePerKgHour } : {}),
        availableFromMinute: closesAt,
      })),
    ],
    dock,
    atMinute,
    true
  );
  const horizon = larger.finishAt - 1e-3;
  const gainKg = Math.max(0, shippedBy(larger, horizon) - shippedBy(followed, horizon));
  const net = round2(marginPerKg * gainKg - (larger.lateCost - ordinary.lateCost));
  return { ordinary, larger, net };
}

/** The facts read again on the dock an hour on, for whichever size ran. */
function remeasured(
  facts: SizeFacts,
  grown: boolean,
  dock: DockState,
  openIds: readonly string[],
  minute: number
): SizeFacts {
  const owed = (orderId: string) => {
    const at = openIds.indexOf(orderId);
    return at < 0 ? 0 : finite(dock.orders[at].remainingKg);
  };
  const productOf = (order: SizeOrder) => facts.dock.orders[order.at].product;
  // What the trucks since have taken of the programme, by product. At the other
  // size they would have carried as much, the earliest due order first.
  const shipped = { flour: 0, semolina: 0 };
  for (const order of facts.orders)
    shipped[productOf(order)] += Math.max(
      0,
      (grown ? order.toKg : order.fromKg) - owed(order.orderId)
    );
  const left = (size: 'fromKg' | 'toKg') => {
    const rest = { ...shipped };
    return facts.orders.map((order) => {
      const gone = Math.min(order[size], rest[productOf(order)]);
      rest[productOf(order)] -= gone;
      return order[size] - gone;
    });
  };
  const ours = new Set(facts.orders.map((order) => order.orderId));
  const others = dock.orders.filter((_, i) => !ours.has(openIds[i]));
  const ordinary = left('fromKg');
  const orders = facts.orders.map((order, i): DockOrder => {
    const at = openIds.indexOf(order.orderId);
    const now = at < 0 ? { ...facts.dock.orders[order.at], active: false } : dock.orders[at];
    return { ...now, remainingKg: ordinary[i] };
  });
  return {
    ...facts,
    dock: { ...dock, orders: [...others, ...orders] },
    atMinute: minute,
    orders: facts.orders.map((order, i) => ({ ...order, at: others.length + i })),
    largerKg: [...others.map((order) => order.remainingKg), ...left('toKg')],
    next: dock.latestProgramme === facts.programme ? facts.next : [],
  };
}

export const createSizeKind = (forecast: SizeForecast): ProposalKindDefinition<'size'> => ({
  kind: 'size',
  windowMinutes: SIZE_WINDOW_MINUTES,
  optionIds: SIZE_OPTION_IDS,
  defaultOptionId: 'ordinary-programme',
  // More work is a new commitment: silence never takes it on.
  unansweredOptionId: 'ordinary-programme',
  raise(world: PlantWorld) {
    const size = world.size;
    const dock = world.commitment?.dock;
    if (!size || !dock) return [];
    const larger = new Map(size.orders.map((order) => [order.at, order]));
    return [
      {
        // Asked once a programme (raiseProposals drops a subject asked before).
        subject: `size-${size.programme}`,
        facts: {
          ...size,
          dock,
          atMinute: world.minute,
          largerKg: dock.orders.map((order, i) => larger.get(i)?.toKg ?? order.remainingKg),
        },
      },
    ];
  },
  price(optionId, facts): OptionPrice {
    const { ordinary, larger, net } = impact(facts, forecast);
    const schedule = optionId === 'larger-programme' ? larger : ordinary;
    const grown = optionId === 'larger-programme';
    const { ordinary: fromKg, larger: toKg } = sizeKg(facts);
    return {
      currency: schedule.lateCost,
      parts: {},
      kg: grown ? toKg - fromKg : 0,
      minutes: schedule.lateMinutes,
      quality: null,
      gradeRisk: false,
      lateOrders: schedule.lateOrders,
      leavingLate: schedule.lateDeliveries,
      lateDeliveries: schedule.lateDeliveries,
      net: grown ? net : 0,
    };
  },
  effect(optionId, facts) {
    return optionId === 'larger-programme'
      ? {
          type: 'grow-programme',
          programmeNumber: facts.programmeNumber,
          orders: facts.orders.map(({ orderId, toKg }) => ({ orderId, toKg })),
        }
      : { type: 'none' };
  },
  settle(proposal, world) {
    // A truck began loading for it, the next programme was taken, or a
    // challenge, a trial or a season now holds an order of it: its size stands.
    return world.size?.programme === proposal.facts.programme ? null : { type: 'withdrawn' };
  },
  outcome(proposal, world) {
    const dock = world.commitment?.dock;
    const openIds = world.openOrderIds;
    if (!proposal.resolution || !dock || openIds?.length !== dock.orders.length)
      return proposal.facts;
    const grown = proposal.resolution.optionId === 'larger-programme' && proposal.resolution.ran;
    return remeasured(proposal.facts, grown, dock, openIds, world.minute);
  },
  reason(facts): ProposalReason {
    const { ordinary, larger } = sizeKg(facts);
    return { key: 'reasonSize', params: { number: facts.programmeNumber, kg: ordinary, larger } };
  },
  /**
   * Nothing late first, then net. The record reads the orders forecast to
   * leave after their due time, not those inside the partner's margin: an hour
   * on, a programme that took the risk and is keeping its times did well.
   */
  rank(_optionId, price) {
    return [price.lateDeliveries ?? 0, -(price.net ?? 0)];
  },
  /** The larger one only where it puts no order at risk and nets more. */
  chooseDefault(options: readonly PricedOption[]) {
    const larger = options.find((option) => option.id === 'larger-programme')?.price;
    return larger && (larger.lateOrders ?? 1) === 0 && (larger.net ?? 0) > 0
      ? 'larger-programme'
      : 'ordinary-programme';
  },
});

/** Saved facts, re-read field by field; null when this build cannot read them. */
export function sanitizeSizeFacts(
  value: Record<string, unknown>,
  readDock: (dock: unknown) => DockState | null
): SizeFacts | null {
  const number = (entry: unknown): entry is number =>
    typeof entry === 'number' && Number.isFinite(entry);
  const dock = readDock(value.dock);
  if (
    !dock ||
    !number(value.programmeNumber) ||
    !number(value.atMinute) ||
    typeof value.programme !== 'string' ||
    !Array.isArray(value.orders) ||
    !Array.isArray(value.largerKg) ||
    value.largerKg.length !== dock.orders.length ||
    !value.largerKg.every(number) ||
    !Array.isArray(value.next)
  )
    return null;
  const orders: SizeOrder[] = [];
  for (const entry of value.orders as Partial<SizeOrder>[]) {
    if (
      typeof entry?.orderId !== 'string' ||
      !number(entry.fromKg) ||
      !number(entry.toKg) ||
      !number(entry.at) ||
      !dock.orders[entry.at]
    )
      return null;
    orders.push({
      orderId: entry.orderId,
      fromKg: entry.fromKg,
      toKg: entry.toKg,
      at: entry.at,
    });
  }
  const next: CommitmentOrder[] = [];
  for (const entry of value.next as Partial<CommitmentOrder>[]) {
    if (
      !number(entry?.kg) ||
      !number(entry.dueInMinutes) ||
      (entry.priority !== 'normal' && entry.priority !== 'high' && entry.priority !== 'critical') ||
      (entry.product !== 'flour' && entry.product !== 'semolina')
    )
      return null;
    next.push({
      kg: entry.kg,
      dueInMinutes: entry.dueInMinutes,
      priority: entry.priority,
      product: entry.product,
      ...(number(entry.latePerKgHour) ? { latePerKgHour: entry.latePerKgHour } : {}),
    });
  }
  return orders.length > 0
    ? {
        programmeNumber: value.programmeNumber,
        programme: value.programme,
        orders,
        dock,
        atMinute: value.atMinute,
        largerKg: value.largerKg as number[],
        next,
      }
    : null;
}

export type SizeProposal = PartnerProposal<'size'>;
