/**
 * The dock's outlook for the goal tracker (finding GP7): whether an open order
 * is forecast to leave after its due time, before it does.
 *
 * The forecast is the partner's (projectDock), read more closely than its
 * prices read it, because a warning that is wrong is worse than none:
 * - the truck in the yard is timed from when it drove in, not from its phase
 *   alone (truckLeavesInMinutes);
 * - a truck already loaded takes its load when it goes;
 * - a truck leaves short when nothing more of its product is coming.
 * And it is the due time itself that counts, not the partner's 30 minute safety
 * margin. Measured on the plant harness (`--suite=size`, plantMeasure). Reads
 * no store and no clock.
 */
import {
  getDeterministicNextArrivalMinutes,
  type DockSchedule,
} from '../stores/truckScheduleStore';
import type { CustomerOrder, DispatchLoadSnapshot } from '../stores/operationsCampaignStore';
import {
  DOCK_PROJECTION,
  nextDepartureInMinutes,
  projectDock,
  type DockState,
} from './partnerProposals';

/** An open order that the dock is forecast to send late. */
export interface DockRisk {
  orderId: string;
  /** The customer as stored; shown through customerDisplayName. */
  customer: string;
  /** Whole game minutes past due, rounded up. */
  lateMinutes: number;
}

/**
 * Game minutes a truck still has in the yard by phase, least and most: it
 * leaves 62 after driving in, at the bay's door from 22 before and pulling away
 * from 12 before (240 trucks of the size suite; a truck waiting for stock takes
 * longer, and the projection adds that itself).
 */
const LEFT_IN_YARD = {
  approaching: [22, DOCK_PROJECTION.arrivalToDepartureMinutes],
  docked: [12, 22],
  servicing: [12, 22],
  departing: [0, 12],
} as const;

/**
 * Game minutes until the shipping truck leaves. `now` is on the plant's clock
 * (toSimulationMinutes), as the schedule's last departure is. Before the first
 * departure the hour the truck drove in is not known, and its phase stands in.
 */
export function truckLeavesInMinutes(
  shipping: Pick<
    DockSchedule,
    | 'truckActive'
    | 'lifecyclePhase'
    | 'nextArrivalMinutes'
    | 'lastDepartureSimulationMinutes'
    | 'departureCount'
  >,
  now: number
): number {
  const phase = shipping.lifecyclePhase;
  const last = shipping.lastDepartureSimulationMinutes;
  if (!shipping.truckActive || phase === 'scheduled' || last === null || !Number.isFinite(now))
    return nextDepartureInMinutes(shipping);
  const droveIn = last + getDeterministicNextArrivalMinutes('shipping', shipping.departureCount);
  const [least, most] = LEFT_IN_YARD[phase];
  const left = droveIn + DOCK_PROJECTION.arrivalToDepartureMinutes - now;
  return Math.min(most, Math.max(least, left));
}

/** What the truck in the yard has aboard, once it is loaded and only has to leave. */
type LoadedTruck = Pick<DispatchLoadSnapshot, 'status' | 'loadedKg' | 'materialType'>;

/**
 * Minutes late before the outlook says anything: under this the forecast's own
 * error decides, and an order that is a minute out is not worth a warning. Once
 * shown it stays until the order is forecast on time, so it does not flicker.
 */
export const RISK_FROM_MINUTES = 5;

/**
 * The first order forecast to leave late, or null. Every open order counts, one
 * taken early beside the running programme too: its rush is often the first due.
 * `open` is the campaign's open orders, the ones `dock.orders` was read from and
 * in the same order; `shown` is the order the tracker names now. An order
 * already past due is not a forecast: the tracker reads it as behind.
 */
export function programmeRisk(
  open: readonly Pick<CustomerOrder, 'id' | 'customer' | 'status' | 'dueAtMinute'>[],
  dock: DockState,
  minute: number,
  load: LoadedTruck | null = null,
  shown: string | null = null
): DockRisk | null {
  if (open.length === 0 || open.length !== dock.orders.length) return null;
  const reading: DockState =
    load?.status === 'ready' && load.loadedKg > 0
      ? { ...dock, load: { ...load, status: 'ready', docked: false } }
      : dock;
  const { completesAt } = projectDock(dock.orders, reading, minute, true);
  let first: DockRisk | null = null;
  let firstDue = Infinity;
  open.forEach((order, i) => {
    const leaves = completesAt[i];
    if (leaves === null || order.status === 'late') return;
    if (!Number.isFinite(order.dueAtMinute) || order.dueAtMinute >= firstDue) return;
    const lateMinutes = Math.ceil(leaves - order.dueAtMinute - 1e-6);
    if (lateMinutes < (order.id === shown ? 1 : RISK_FROM_MINUTES)) return;
    firstDue = order.dueAtMinute;
    first = { orderId: order.id, customer: order.customer, lateMinutes };
  });
  return first;
}
