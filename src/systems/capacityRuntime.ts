/**
 * Capacity contracts on the live plant (findings FE1 and FE2): the plant as
 * the forecast reads it (simulation/contractForecast.ts), the offers a card is
 * raised on, what an answer does, and the bell. The proposal itself is pure
 * (simulation/capacityProposal.ts); the runtime (partnerProposalRuntime.ts)
 * raises it and runs these. The contracts panel (MillBook) reads the same
 * plant through `contractPlant`, so it and the card show one figure.
 */
import { translate } from '../i18n';
import { registerAlertCatalog } from '../i18n/alertCopy';
import {
  capacityBooking,
  capacityOffer,
  type CapacityOffer,
  type CapacityWorld,
} from '../simulation/capacityProposal';
import { capacityProposalMessages as msg } from '../simulation/capacityProposal.messages';
import { forecastContract, type ContractPlant } from '../simulation/contractForecast';
import { bookingEnd, buyers, offer, type Booking } from '../simulation/millTerms';
import type { DockState, PartnerProposal, PlantWorld } from '../simulation/partnerProposals';
import {
  allocateStock,
  compareDispatchOrder,
  meetsMinimum,
  shipmentOrdersFrom,
} from '../simulation/shipmentPlan';
import { useChronicleStore } from '../stores/chronicleStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useMaterialFlowStore, type MaterialFlowState } from '../stores/materialFlowStore';
import { FIRST_ORDER_ID, useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useProductionStore } from '../stores/productionStore';
import { getDispatchQualityStatus, useQCLabStore } from '../stores/qcLabStore';
import { useUIStore } from '../stores/uiStore';
import { MachineType, type MachineData } from '../types';
import { getFacilityBaseLoad, getMachineEnergy } from '../utils/energyCalculations';
import { canTrade, signCapacity, unlocked, watchCapacity } from './millBook';

const ALERT_CATALOG = 'capacityProposals';
registerAlertCatalog(ALERT_CATALOG, msg);

type Product = 'flour' | 'semolina';
type ByProduct = Record<Product, number>;
const PRODUCTS: readonly Product[] = ['flour', 'semolina'];
/** Flour counts for the premium buyer at this stamp (materialFlowStore onPacked). */
const PREMIUM_GRADE = 95;

/** Kilograms the open orders still need packed, by product: what they owe less the packed stock that meets them. */
export function unpackedKg(
  campaign: Pick<
    ReturnType<typeof useOperationsCampaignStore.getState>,
    'orders' | 'activeOrderId'
  >,
  batches: MaterialFlowState['productionBatches']
): ByProduct {
  const open = shipmentOrdersFrom(campaign.orders).sort((a, b) =>
    a.id === campaign.activeOrderId
      ? -1
      : b.id === campaign.activeOrderId
        ? 1
        : compareDispatchOrder(a, b)
  );
  const kg: ByProduct = { flour: 0, semolina: 0 };
  for (const product of PRODUCTS) {
    const { coveredKg } = allocateStock(
      open,
      batches,
      product,
      (batch) => batch.disposition !== 'recalled' && batch.disposition !== 'shipped'
    );
    for (const order of open)
      if (order.product === product)
        kg[product] += Math.max(0, order.remainingKg - (coveredKg.get(order.id) ?? 0));
  }
  return kg;
}

/** Work in the line as packed kilograms: past the mills, and past the sifters. */
function inTheLine(flow: MaterialFlowState): { pastMillsKg: ByProduct; pastSiftersKg: ByProduct } {
  const pastMillsKg: ByProduct = { flour: 0, semolina: 0 };
  const pastSiftersKg: ByProduct = { flour: 0, semolina: 0 };
  const add = (type: string, kg: number, sifted: boolean) => {
    if ((type !== 'flour' && type !== 'semolina') || !Number.isFinite(kg) || kg <= 0) return;
    pastMillsKg[type] += sifted ? kg : kg * 0.95;
    if (sifted) pastSiftersKg[type] += kg;
  };
  for (const buffer of flow.machineBuffers.values()) {
    if (buffer.machineType === 'silo') continue;
    for (const { type, amount } of buffer.inputBuffer)
      add(type, amount, buffer.machineType === 'packer');
    for (const { type, amount } of buffer.outputBuffer)
      if (buffer.machineType !== 'packer') add(type, amount, buffer.machineType === 'plansifter');
  }
  for (const segment of flow.network.segments) {
    const to = flow.machineBuffers.get(segment.toMachineId)?.machineType;
    for (const { type, amount } of segment.inTransit) add(type, amount, to === 'packer');
  }
  return { pastMillsKg, pastSiftersKg };
}

/** What the units of one type draw beyond idle while they work (kW). */
function workingKw(machines: readonly MachineData[], types: readonly string[], rate: number) {
  const load = Math.min(100, 50 + rate * 30);
  let kw = 0;
  for (const machine of machines) {
    if (!types.includes(machine.type)) continue;
    if (machine.status !== 'running' && machine.status !== 'warning') continue;
    const at = (level: number) =>
      getMachineEnergy({ ...machine, metrics: { ...machine.metrics, load: level } }, rate);
    kw += Math.max(0, at(load) - at(0));
  }
  return kw;
}

/** The plant as a contract's forecast reads it, on the dock given. */
export function contractPlant(dock: DockState): ContractPlant {
  const campaign = useOperationsCampaignStore.getState();
  const flow = useMaterialFlowStore.getState();
  const { machines, metrics, productionSpeed } = useProductionStore.getState();
  const { gameTime } = useGameSimulationStore.getState();
  const load = campaign.execution.dispatchLoad;
  const rate = Number.isFinite(productionSpeed) ? Math.max(0, productionSpeed) : 0;
  // The meter bills the site times the Chronicle's and the open incidents' multipliers (tickCampaign).
  const multiplier =
    useChronicleStore.getState().getEffect(dock.lineProduct === 'flour').energyMultiplier *
    campaign.getIncidentEffect().energyMultiplier;
  const scale = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  const idleUnits = machines.reduce(
    (sum, machine) =>
      sum + getMachineEnergy({ ...machine, metrics: { ...machine.metrics, load: 0 } }, rate),
    0
  );
  return {
    minute: campaign.elapsedMinutes,
    dock,
    loading:
      load.status !== 'away' && load.status !== 'departed' && load.loadedKg > 1e-6
        ? load.materialType
        : null,
    // As the tick decides it (UnifiedGameTick, qualityBlockCodeFor). Read here and not
    // off the load: with no truck at the dock the load is 'away', and a hold that
    // stops the next one went unseen until it came.
    held:
      campaign.getIncidentEffect().dispatchBlocked ||
      !getDispatchQualityStatus(useQCLabStore.getState().qcLab, flow.productionBatches).released,
    unpackedKg: unpackedKg(campaign, flow.productionBatches),
    ...inTheLine(flow),
    premiumGrade: meetsMinimum(metrics.quality, PREMIUM_GRADE),
    // Lighting and heating follow the hour: read every quarter of an hour of the run.
    idleKwh: (minutes) => {
      let kwh = 0;
      for (let from = 0; from < minutes; from += 15) {
        const spell = Math.min(15, minutes - from);
        const facility = getFacilityBaseLoad(gameTime + (from + spell / 2) / 60).total;
        kwh += ((idleUnits + facility) * scale * spell) / 60;
      }
      return kwh;
    },
    workingKw: {
      mills: workingKw(machines, [MachineType.ROLLER_MILL, MachineType.SILO], rate) * scale,
      sifters: workingKw(machines, [MachineType.PLANSIFTER], rate) * scale,
      packers: workingKw(machines, [MachineType.PACKER], rate) * scale,
    },
  };
}

/** An unsigned offer with its forecast, as the card and the book both price it. */
const forecastOffer = (booking: Booking, plant: ContractPlant): CapacityOffer =>
  capacityOffer(booking, forecastContract(booking, plant));

/**
 * The offers a card could carry now: each buyer that would sign, at the size
 * the book quotes it, and as a one-hour call where one is on offer. One-hour
 * trials belong to the shift's opening and stay in the book.
 */
export function capacityOffers(dock: DockState): CapacityOffer[] {
  const { shiftMetrics, elapsedMinutes } = useOperationsCampaignStore.getState();
  const { chronicle } = useChronicleStore.getState();
  const invited = shiftMetrics.book?.invitations ?? [];
  const plant = contractPlant(dock);
  return buyers
    .filter((buyer) => unlocked(buyer, chronicle))
    .flatMap((buyer) => {
      const booking = offer(buyer, elapsedMinutes, invited.includes(buyer));
      const offers = [forecastOffer(booking, plant)];
      if (booking.repeat) offers.push(forecastOffer({ ...booking, variant: 'call' }, plant));
      return offers;
    });
}

/**
 * The best stamp the line can make on each grain, as the tick last gave it.
 * The contracts panel reads the dock with it, so an order the line cannot make
 * is left out there as it is on the card.
 */
type Reachable = Partial<Record<'wheat_grain' | 'corn_grain', number>> | undefined;
let reachable: Reachable;
export const reachableNow = (): Reachable => reachable;

/** What the card is raised on; null while nothing can be signed. */
export function capacityWorld(
  proposals: readonly PartnerProposal[],
  dock: DockState,
  bestReachable?: Reachable
): CapacityWorld | null {
  reachable = bestReachable;
  const campaign = useOperationsCampaignStore.getState();
  const open = campaign.orders.filter(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
  // The guided first delivery is the player's own: the book opens there by hand.
  if (!canTrade() || open.length === 0 || open.some((order) => order.id === FIRST_ORDER_ID))
    return null;
  const book = campaign.shiftMetrics.book;
  const shiftStart = campaign.shiftStartedAtMinute;
  const settledAt = (book?.closed ?? []).reduce<number | null>(
    (last, booking) => Math.max(last ?? 0, bookingEnd(booking)),
    null
  );
  const asked = proposals.filter(
    (proposal) =>
      proposal.kind === 'capacity' &&
      (proposal as PartnerProposal<'capacity'>).facts.shiftStart === shiftStart
  );
  // The forecast is read only when a card could be raised on it (capacityKind
  // raise), or while one is open and follows it (repriceOnForecast).
  const forecasts =
    !book?.active &&
    !useGameSimulationStore.getState().emergencyActive &&
    (proposals.some((proposal) => proposal.kind === 'capacity' && proposal.status === 'open') ||
      asked.length === 0 ||
      (asked.length === 1 && settledAt !== null && settledAt > asked[0].raisedAtMinute));
  return {
    shiftStart,
    offers: forecasts ? capacityOffers(dock) : [],
    settledAt,
    active: book?.active ? { buyer: book.active.buyer, start: book.active.start } : null,
  };
}

/** Every contract settled, and every unsigned offer whose time is up: what the records read. */
export function capacitySettled(): NonNullable<PlantWorld['capacitySettled']> {
  const { shiftMetrics, reports, elapsedMinutes } = useOperationsCampaignStore.getState();
  return {
    signed: [
      ...reports.flatMap((report) => report.metrics.book?.closed ?? []),
      ...(shiftMetrics.book?.closed ?? []),
    ],
    unsigned: (shiftMetrics.book?.watched ?? []).filter(
      (booking) => elapsedMinutes + 1e-6 >= bookingEnd(booking)
    ),
  };
}

/** Whether a card's contract, signed or not, is still being measured. */
export function capacityRunning(proposal: PartnerProposal<'capacity'>): boolean {
  const { shiftMetrics, elapsedMinutes } = useOperationsCampaignStore.getState();
  const book = shiftMetrics.book;
  // Looked for among all of them, ended ones first: the next shift's card can
  // measure the same buyer before this one's record is written.
  const booking = capacityBooking(
    proposal,
    proposal.resolution?.optionId === 'sign-contract'
      ? [...capacitySettled().signed, ...(book?.active ? [book.active] : [])]
      : (book?.watched ?? [])
  );
  return booking !== null && elapsedMinutes + 1e-6 < bookingEnd(booking);
}

/** Carries out a capacity answer: sign, or measure what signing would have paid. */
export const runCapacityAnswer = (effect: {
  type: 'sign-capacity' | 'watch-capacity';
  buyer: Booking['buyer'];
  call: boolean;
}): boolean =>
  effect.type === 'sign-capacity'
    ? signCapacity(effect.buyer, effect.call)
    : watchCapacity(effect.buyer, effect.call);

function bell(
  id: string,
  key: 'bellCapacityProposed' | 'bellCapacitySigned' | 'bellCapacityRefused',
  params: Record<string, string | number>,
  announce: boolean
): void {
  useUIStore.getState().addAlert({
    id,
    type: key === 'bellCapacityRefused' ? 'warning' : 'info',
    title: translate(msg, 'kindCapacity'),
    message: (translate as (c: unknown, k: string, p: unknown) => string)(msg, key, params),
    timestamp: new Date(),
    acknowledged: !announce,
    ...(announce ? { announce: 'polite' as const } : {}),
    copy: { catalog: ALERT_CATALOG, title: 'kindCapacity', message: key, params },
  });
}

const bellTerms = ({ facts }: PartnerProposal<'capacity'>) => ({
  buyer: facts.buyer,
  metric: facts.metric,
  kg: facts.targetKg,
  minutes: facts.minutes,
  fee: facts.fee,
  penalty: facts.penalty,
});

export function ringCapacity(
  proposal: PartnerProposal<'capacity'>,
  window = proposal.windowMinutes
): void {
  bell(
    `partner-proposal-${proposal.id}`,
    'bellCapacityProposed',
    {
      ...bellTerms(proposal),
      sign: proposal.defaultOptionId === 'sign-contract' ? 1 : 0,
      window,
    },
    true
  );
}

export function ringCapacityDecision(proposal: PartnerProposal<'capacity'>, ran: boolean): void {
  bell(
    `partner-decided-${proposal.id}`,
    ran ? 'bellCapacitySigned' : 'bellCapacityRefused',
    bellTerms(proposal),
    !ran
  );
}
