import type {
  CustomerOrder,
  DispatchLoadSnapshot,
  OrderExecutionState,
} from '../../../stores/operationsCampaignStore';
import { CAMPAIGN_MASS_EPSILON_KG } from '../../../simulation/operationsPlay';
import { formatFixed, formatGrouped, translate } from '../../../i18n';
import { dispatchBlockText } from '../../../stores/dispatchBlockText';
import { deliveryJourneyMessages as m } from './deliveryJourney.messages';
import { customerDisplayName } from '../../../stores/customerNames';

type MillingEntryId =
  | 'milling-cleaning-tempering'
  | 'milling-break-reduction'
  | 'milling-purifiers'
  | 'milling-extraction-ash'
  | 'milling-baker-needs'
  | 'milling-dust-explosions';

interface DeliveryJourney {
  title: string;
  detail: string;
  workspace: 'overview' | 'scada' | null;
  entryId: string;
  /** The Datalinks entry on the milling this stage depends on (report 10 P3). */
  millingEntryId: MillingEntryId;
  view?: 'Milling' | 'Packing' | 'Shipping';
  loading?: Pick<DispatchLoadSnapshot, 'loadedKg' | 'capacityKg'>;
  /** Overview should land on this section when the guide opens it. */
  focus?: 'maintenance';
  /** The opening lesson: the card offers a keyboard route to inspect a machine. */
  inspect?: true;
  /** The quality-hold step: the only one whose Overview route is a QC review. */
  quality?: true;
}

/** The oldest open work order, as the guide reads it; read-only. */
export interface MachineFaultView {
  machineName: string;
  workOrderId: string;
}

/** Read-only customer deadline, in the same minutes as the campaign clock.
 * Working if replayed customers retain their own due time and finished orders
 * lose their countdown without changing order, stock or dispatch state.
 */
export function deriveDeliveryDeadline(order: CustomerOrder | null, elapsedMinutes: number) {
  if (
    !order ||
    order.status === 'fulfilled' ||
    order.status === 'cancelled' ||
    !Number.isFinite(order.dueAtMinute) ||
    !Number.isFinite(elapsedMinutes)
  )
    return null;
  const remaining = order.dueAtMinute - elapsedMinutes;
  if (remaining === 0) return { label: translate(m, 'dueNow'), overdue: false };
  const minutes = Math.ceil(Math.abs(remaining));
  const hours = Math.floor(minutes / 60);
  const duration = hours
    ? translate(m, 'durationHours', {
        hours: formatFixed(hours, 0),
        minutes: formatFixed(minutes % 60, 0),
      })
    : translate(m, 'durationMinutes', { minutes: formatFixed(minutes, 0) });
  return {
    label: translate(m, remaining < 0 ? 'overdueBy' : 'dueIn', { duration }),
    overdue: remaining < 0,
  };
}

/**
 * Whole kilograms shipped, as every guide and shift-card line shows them.
 * Credit is fractional, so an order can stay open a few tenths short; rounded,
 * it read as the full commitment beside a live due time. An open order reads
 * at most one kilogram short; a fulfilled one reads what it shipped.
 * Working if no surface shows "4,000 / 4,000" for an order still open.
 */
export function shownShippedKg(order: Pick<CustomerOrder, 'shippedKg' | 'requiredKg' | 'status'>) {
  const shipped = Number.isFinite(order.shippedKg) ? Math.max(0, Math.round(order.shippedKg)) : 0;
  if (order.status === 'fulfilled') return shipped;
  const required = Number.isFinite(order.requiredKg) ? Math.round(order.requiredKg) : 0;
  return Math.min(shipped, Math.max(0, required - 1));
}

/** The shipping dock as the guide reads it; read-only. */
export interface ShippingTruckView {
  active: boolean;
  docked: boolean;
  nextArrivalMinutes: number;
}

const loadCapacityKg = (load: OrderExecutionState['dispatchLoad']) =>
  Number.isFinite(load.capacityKg) && load.capacityKg > 0 ? load.capacityKg : 5000;

/** Minimum capacity-sized loads still needed, including any undeparted load.
 * Partial departures cannot establish a trip ordinal from shipped mass alone.
 * Working if remaining-load guidance follows the same tolerance as fulfillment.
 */
export function loadsStillNeeded(
  order: Pick<CustomerOrder, 'requiredKg' | 'shippedKg'>,
  load: OrderExecutionState['dispatchLoad']
): number {
  const leftKg = order.requiredKg - order.shippedKg;
  if (!Number.isFinite(leftKg) || leftKg <= CAMPAIGN_MASS_EPSILON_KG) return 0;
  return Math.ceil((leftKg - CAMPAIGN_MASS_EPSILON_KG) / loadCapacityKg(load));
}

function deriveTripStatus(
  order: CustomerOrder,
  load: OrderExecutionState['dispatchLoad'],
  truck: ShippingTruckView | undefined
): string {
  const loads = loadsStillNeeded(order, load);
  if (!loads) return '';
  const leftKg = order.requiredKg - order.shippedKg;
  const trip = translate(m, 'tripStatus', {
    loads,
    loadsText: formatFixed(loads, 0),
    capacity: formatGrouped(Math.round(loadCapacityKg(load))),
    // At least 1: the order is open, so something is still to ship.
    left: formatGrouped(Math.max(1, Math.round(leftKg))),
  });
  if (!truck || truck.docked) return trip;
  const nextArrival = Number.isFinite(truck.nextArrivalMinutes) ? truck.nextArrivalMinutes : 1;
  return (
    trip +
    (truck.active
      ? translate(m, 'nextTruckOnWay')
      : translate(m, 'nextTruckDue', {
          minutes: formatFixed(Math.max(1, Math.ceil(nextArrival)), 0),
        }))
  );
}

export function deriveDeliveryJourney(
  order: CustomerOrder | null,
  execution: OrderExecutionState,
  inspected: boolean,
  truck?: ShippingTruckView,
  fault?: MachineFaultView | null,
  /** The player's production speed (Settings), the one line rate (plan item 3.6). */
  productionSpeed = 1
): DeliveryJourney {
  if (!order)
    return {
      title: translate(m, 'chooseTitle'),
      detail: translate(m, 'chooseDetail'),
      workspace: 'overview' as const,
      entryId: 'community-commitments',
      millingEntryId: 'milling-baker-needs',
    };
  const product = order.recipe.label;
  const qualityTarget = translate(m, 'qualityTarget', {
    minimum: formatFixed(order.recipe.minimumQuality, 0),
  });
  // A real fulfilment is never hidden behind the inspection lesson. Working if
  // a fulfilled order reads 'Delivery fulfilled' with or without an inspection,
  // and an open order still starts at 'Inspect the line'.
  if (order.status === 'fulfilled')
    return {
      title: translate(m, 'fulfilledTitle'),
      detail: translate(m, 'fulfilledDetail', {
        kg: formatGrouped(Math.round(order.shippedKg)),
        product,
        customer: customerDisplayName(order.customer),
      }),
      workspace: 'overview' as const,
      entryId: 'community-commitments',
      millingEntryId: 'milling-baker-needs',
    };
  // A stopped machine stops its part of the line, so the guide turns to the
  // repair before any delivery step. Working if a breakdown during the first
  // delivery reads 'Repair <machine>' and opens Overview at Maintenance.
  if (fault)
    return {
      title: translate(m, 'repairTitle', { machine: fault.machineName }),
      detail: translate(m, 'repairDetail', {
        machine: fault.machineName,
        workOrderId: fault.workOrderId,
      }),
      workspace: 'overview' as const,
      focus: 'maintenance' as const,
      entryId: 'predictive-maintenance',
      // A failing machine's hot surface is an ignition source for flour dust.
      millingEntryId: 'milling-dust-explosions',
    };
  // Inspection is the opening lesson, never a gate on the delivery itself: once
  // stock is moving toward a truck the guide narrates that instead. Working if
  // an uninspected shift still reads loading, departure and the second trip.
  const preTruck = execution.stage === 'planning' || execution.stage === 'milling';
  if (!inspected && preTruck && order.shippedKg <= 0)
    return {
      title: translate(m, 'inspectTitle'),
      view: 'Milling',
      detail: translate(m, 'inspectDetail'),
      workspace: null,
      inspect: true,
      entryId: 'bottlenecks-and-buffers',
      millingEntryId: 'milling-break-reduction',
    };
  if (execution.orderId !== order.id)
    return {
      title: translate(m, 'returnTitle'),
      detail: translate(m, 'returnDetail'),
      workspace: 'overview' as const,
      entryId: 'community-commitments',
      millingEntryId: 'milling-baker-needs',
    };
  if (execution.stage === 'quality_hold')
    return {
      title: translate(m, 'checkTitle', { product }),
      view: 'Packing',
      detail: translate(m, 'qualityHoldDetail', {
        qualityTarget,
        reason: dispatchBlockText(execution.dispatchLoad) ?? translate(m, 'qualityHoldUnknown'),
      }),
      workspace: 'overview' as const,
      quality: true,
      entryId: 'batch-quality',
      millingEntryId: 'milling-extraction-ash',
    };
  const load = execution.dispatchLoad;
  // The feed budget stops the line once the rest of the order is packed, so the
  // header reads 0 bags/h. Working if that idle line is explained, not a freeze.
  const packedRest =
    execution.remainingKg > 0 && execution.finishedAvailableKg >= execution.remainingKg - 1
      ? execution.lineCustomer
        ? translate(m, 'packedRestNext', { customer: customerDisplayName(execution.lineCustomer) })
        : translate(m, 'packedRest')
      : '';
  const tripStatus = deriveTripStatus(order, load, truck);
  if (execution.stage === 'ready_to_load') {
    const waiting =
      dispatchBlockText(load) ??
      translate(m, 'releasedWaiting', {
        kg: formatGrouped(Math.round(execution.releasedFinishedKg)),
        product,
      });
    return {
      title: translate(m, 'readyToLoadTitle'),
      view: 'Shipping',
      detail: `${waiting} ${qualityTarget}${tripStatus}`,
      workspace: 'scada',
      entryId: 'autonomous-logistics',
      millingEntryId: 'milling-baker-needs',
    };
  }
  if (execution.stage === 'loading' || execution.stage === 'ready_to_dispatch') {
    const step =
      dispatchBlockText(load) ??
      translate(m, execution.stage === 'loading' ? 'loadingDetail' : 'readyToDepartDetail');
    return {
      title: translate(m, execution.stage === 'loading' ? 'loadingTitle' : 'readyToDepartTitle'),
      view: 'Shipping',
      detail: `${step} ${qualityTarget}${tripStatus}${packedRest}`,
      workspace: 'scada',
      entryId: 'autonomous-logistics',
      millingEntryId: 'milling-baker-needs',
      // Truck capacity is distinct from the customer's full commitment.
      // This projection never credits cargo, changes the load or dispatches it.
      loading: {
        loadedKg: Number.isFinite(load.loadedKg) ? Math.max(0, load.loadedKg) : 0,
        capacityKg: Number.isFinite(load.capacityKg) ? Math.max(0, load.capacityKg) : 0,
      },
    };
  }
  if (execution.stage === 'dispatched') {
    const receipt = translate(m, 'departedDetail', {
      lastKg: formatGrouped(
        Math.round(Number.isFinite(load.lastDispatchKg) ? Math.max(0, load.lastDispatchKg) : 0)
      ),
      // Only reached while the order is open: a few tenths short must not
      // read as the full commitment received.
      shippedKg: formatGrouped(shownShippedKg(order)),
      requiredKg: formatGrouped(
        Math.round(Number.isFinite(order.requiredKg) ? Math.max(0, order.requiredKg) : 0)
      ),
      customer: customerDisplayName(order.customer),
    });
    return {
      title: translate(m, 'departedTitle'),
      view: 'Shipping',
      detail: `${receipt}${tripStatus}${packedRest} ${qualityTarget}`,
      workspace: 'scada',
      entryId: 'autonomous-logistics',
      millingEntryId: 'milling-baker-needs',
    };
  }
  // Explain this customer's real preparation and flow; never equate the
  // production speed with measured output. Working if both recipes show their own grain,
  // target and released stock without advancing production or customer credit.
  const grain = translate(m, 'grain', { material: order.recipe.sourceMaterial });
  // This is the campaign recipe's quality score, never a physical assay or yield.
  // Working if each selected recipe names its own release threshold read-only.
  // The target is the readout; the rule restated after it was cut (D14).
  const quality = qualityTarget;
  // Customer switching retains the previous execution snapshot until a tick.
  // Working if paused preparation names the recipe without claiming stale stock.
  if (execution.stage === 'planning')
    return {
      title: translate(m, 'prepareTitle', { product: order.recipe.label }),
      view: 'Milling',
      detail: translate(m, 'planningDetail', { grain, quality }),
      workspace: 'scada' as const,
      entryId: 'autonomous-material-flow',
      millingEntryId: 'milling-cleaning-tempering',
    };
  return {
    title: translate(m, 'followTitle'),
    view: 'Milling',
    detail: translate(m, 'followDetail', {
      sourceKg: formatGrouped(
        Math.round(
          Number.isFinite(execution.sourceInventoryKg)
            ? Math.max(0, execution.sourceInventoryKg)
            : 0
        )
      ),
      grain,
      speed: formatFixed((Number.isFinite(productionSpeed) ? productionSpeed : 1) * 100, 0),
      product,
      releasedKg: formatGrouped(
        Math.round(
          Number.isFinite(execution.releasedFinishedKg)
            ? Math.max(0, execution.releasedFinishedKg)
            : 0
        )
      ),
      quality,
    }),
    workspace: 'scada' as const,
    entryId: 'autonomous-material-flow',
    millingEntryId: 'milling-purifiers',
  };
}
