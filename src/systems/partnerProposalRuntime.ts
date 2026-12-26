import { isPeakTariffMinute } from '../utils/energyCalculations';
import { onPlantRollback } from './plantStep';
/**
 * The partner's proposals on the live plant: reads the stores into plain facts
 * (simulation/partnerProposals.ts PlantWorld), raises, settles, expires and
 * compares proposals once a central tick, and carries out what an answer does.
 *
 * Everything runs on the campaign's game minutes, so P holds a window and pace
 * scales it. It keeps nothing to save of its own: the dedupe and the windows live in the
 * proposal store, which the physical session saves (captureUnifiedTickState
 * pins the tick's own saved fields, and this adds none).
 */
import {
  closesAtMinute,
  compareProposal,
  comparisonDue,
  isExpired,
  minutesLeft,
  minutesToFailure,
  priceAll,
  proposalEffect,
  raiseProposals,
  repriceOnForecast,
  resolveProposal,
  servicedSince,
  settleProposal,
  withdrawProposal,
  choiceAtClose,
  commitmentLateMinutes,
  decidedAtClose,
  nextDepartureInMinutes,
  DOCK_PROJECTION,
  type DockState,
  type PartName,
  type PartnerProposal,
  type PlantUnitFacts,
  type PlantWorld,
  type ProposalAnswerer,
  type ProposalDecider,
  type ProposalEffect,
} from '../simulation/partnerProposals';
import { partnerProposalMessages as msg } from '../simulation/partnerProposals.messages';
import { proposalDeciderText } from '../simulation/partnerProposalText';
import { describeProposalRecord, proposalRecordWording } from '../simulation/shiftReview';
import { buildProgramme, programmeShift } from '../simulation/programmes';
import { deriveOperationsPlay } from '../simulation/operationsPlay';
import { kindSettings, usePartnerProposalStore } from '../stores/partnerProposalStore';
import { agreedAnswers, fileComparison, reviewShift } from '../simulation/partnerMemory';
import { capacityOutcome } from '../simulation/capacityProposal';
import {
  FIRST_ORDER_ID,
  FORFEIT_FEE_HOURS,
  FORFEIT_LATENESS_MINUTES,
  MAINTENANCE_COST_PER_WORK_ORDER_HOUR,
  orderReachable,
  programmeOfOrder,
  recordOperatorAction,
  useOperationsCampaignStore,
  type CampaignActor,
} from '../stores/operationsCampaignStore';
import {
  PART_PRICE,
  partsPrice,
  quietServiceBooked,
  servicePart,
  useBreakdownStore,
  type BreakdownType,
} from '../stores/breakdownStore';
import {
  beginUnitService,
  bookUnitServiceForQuiet,
  minutesToQuiet,
  serviceAwaitingCrew,
  unitInService,
  unitServiceMinutes,
} from './unitService';
import {
  calculateEfficiency,
  getWearConfig,
  minimumServiceWear,
  useProductionStore,
} from '../stores/productionStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { BENCH_TEST_MINUTES } from '../stores/qcLabStore';
import {
  allocateStock,
  compareDispatchOrder,
  loadableStock,
  meetsMinimum,
  shipmentOrdersFrom,
} from '../simulation/shipmentPlan';
import { NEXT_TRUCK_MINUTES } from '../simulation/dispatchProposal';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useWorkplaceStore, workplaceHoldsNow } from '../stores/workplaceStore';
import { isWorkplaceReplayActive } from '../simulation/workplaceReplayRuntime';
import { useUIStore } from '../stores/uiStore';
import type { MachineData } from '../types';
import { getLocale, translate } from '../i18n';
import { registerAlertCatalog } from '../i18n/alertCopy';
import { customerDisplayName } from '../stores/customerNames';
import { intakeOutcome, receiveLot, refuseLot, type ArrivedLot } from './intakeRuntime';
import {
  ringTemper,
  ringTemperDecision,
  runTemper,
  stepTemper,
  temperWorld,
  type TemperGrain,
} from './temperRuntime';
import {
  incidentDefaultDelegation,
  incidentWorld,
  runIncidentResponse,
  ringIncident,
  ringIncidentDecision,
  ringIntake,
  ringIntakeDecision,
} from './incidentRuntime';
import {
  capacityRunning,
  capacitySettled,
  capacityWorld,
  ringCapacity,
  ringCapacityDecision,
  runCapacityAnswer,
} from './capacityRuntime';
import { growProgramme, ringSize, ringSizeDecision, sizeWorld } from './sizeRuntime';

import { dockAsMet, knownRoad, stepRoad, wearOutlook } from './unsettledRuntime';
import {
  minutesToFailureRange,
  repriceOnReading,
  withExpectation,
} from '../simulation/unsettledProposal';

const ALERT_CATALOG = 'partnerProposals';
registerAlertCatalog(ALERT_CATALOG, msg);

/**
 * The parts each failure's work order requires: breakdownStore's
 * PARTS_FOR_BREAKDOWN, which it does not export. partnerProposalRuntime.test.ts
 * triggers a breakdown of each type and pins this table against it.
 */
export const FAILURE_PARTS: Record<BreakdownType, PartName[]> = {
  mechanical: ['bearings', 'belts'],
  electrical: ['sensors', 'motors'],
  overheating: ['filters', 'sensors'],
  vibration_failure: ['bearings', 'belts'],
};

/**
 * Game minutes a failure's service unit works: breakdownStore triggerBreakdown
 * sets 30 + (sequence x 7 mod 30), every value 30-59 once in 30 sequences, so
 * a failure not yet raised expects their mean. Pinned by the runtime test.
 */
export const EXPECTED_REPAIR_MINUTES = 44.5;

/** What the tick hands in, so this module never imports the tick back. */
export interface PartnerTickInputs {
  /** The tick's productPathQuality. */
  qualityOf: (machines: readonly MachineData[]) => number;
  /** The tick's machineWearPace. */
  wearPace: (machineId: string) => number;
  /** The Chronicle's wear multiplier, as the tick applies it. */
  wearMultiplier: number;
  /** Incident and Chronicle quality penalties, as the tick subtracts them. */
  qualityPenalty: number;
  /** The best stamp the line can make on each grain (the tick's bestReachableQuality). */
  bestReachable?: Partial<Record<'wheat_grain' | 'corn_grain', number>>;
  /**
   * Under a charter, the best stamp on wheat once a "dry first" answer already
   * given reaches the rolls, and the minute it does (the tick's
   * wheatReachableOnceDried); null or absent when none waits in its rest.
   */
  wheatOnceDried?: { figure: number; fromMinute: number } | null;
  /** A wheat lot that docked this tick under a charter (plan item 3.1). */
  arrivedLot?: ArrivedLot;
  /** The product path's stamp less incident penalties, before the grain's term. */
  intakeBase?: number;
  /** Under a charter, the wheat the line will be fed and its stamp context (plan item 7.7). */
  temperGrain?: () => TemperGrain | null;
}

/** What the tick lends the answers that move its own truck delays (plan items 3.1, 3.5). */
export interface TickHooks {
  shippingDelayMinutes: number;
  cancelShippingDelay: (minutes?: number) => number;
  delayNextGrainTruck: (minutes: number) => void;
}
let tickHooks: TickHooks | null = null;
/** The tick registers its hooks once, at load. */
export function registerTickHooks(hooks: TickHooks): void {
  tickHooks = hooks;
}
export const getTickHooks = () => tickHooks;

/**
 * The buttons' own gate (simulation/workplaceHolds.ts): a handoff trial still
 * to be measured, or a matched replay, holds the next programme. A season
 * never does.
 */
const programmeHeld = (): boolean => workplaceHoldsNow().programme !== null;

/** Under whom the campaign log files a decision: neither the partner nor silence is a person's action. */
const deciderActor = (decidedBy: ProposalDecider): CampaignActor =>
  decidedBy === 'partner' || decidedBy === 'nobody' ? 'controller' : decidedBy;

const actorDecider = (actor: CampaignActor | undefined): ProposalDecider | null =>
  actor === 'operator' ? 'operator' : actor === 'agent' ? 'agent' : actor ? 'partner' : null;

function programmeFacts(): PlantWorld['programme'] {
  const campaign = useOperationsCampaignStore.getState();
  const accepted = [...campaign.logbook]
    .reverse()
    .find((entry) => entry.wording?.key === 'logProgrammeAccepted');
  const canAccept = deriveOperationsPlay(campaign).canAcceptNextProgramme && !programmeHeld();
  const base = {
    canAccept,
    programmeCount: campaign.programmeCount,
    lastAcceptedBy: accepted ? actorDecider(accepted.actor ?? 'controller') : null,
  };
  if (!canAccept) return { ...base, offer: null };
  // The programme acceptNextProgramme would build now, from the same templates.
  const number = campaign.programmeCount + 2;
  const orders = buildProgramme(
    useOperationsCampaignStore.getInitialState().orders,
    number,
    programmeShift(campaign.currentShiftKey),
    campaign.elapsedMinutes,
    'offer'
  );
  const committedKg = orders.reduce(
    (sum, order) => sum + (Number.isFinite(order.requiredKg) ? Math.max(0, order.requiredKg) : 0),
    0
  );
  const owed = { flour: 0, semolina: 0 };
  for (const order of orders) {
    owed[order.recipe.finishedMaterial] += Number.isFinite(order.requiredKg)
      ? Math.max(0, order.requiredKg)
      : 0;
  }
  const released = { flour: 0, semolina: 0 };
  for (const batch of useMaterialFlowStore.getState().productionBatches)
    if (
      batch.disposition === 'released' &&
      Number.isFinite(batch.availableKg) &&
      batch.availableKg > 0 &&
      (batch.materialType === 'flour' || batch.materialType === 'semolina')
    )
      released[batch.materialType] += batch.availableKg;
  return {
    ...base,
    offer: {
      programmeNumber: number,
      programmeCount: campaign.programmeCount,
      committedKg,
      revenue: orders.reduce((sum, order) => {
        const req = Number.isFinite(order.requiredKg) ? Math.max(0, order.requiredKg) : 0;
        const rate = Number.isFinite(order.revenuePerKg) ? Math.max(0, order.revenuePerKg) : 0;
        return sum + req * rate;
      }, 0),
      firstDueMinutes:
        orders.length > 0
          ? Math.min(...orders.map((order) => order.dueAtMinute)) - campaign.elapsedMinutes
          : 0,
      stockReadyKg:
        Math.min(owed.flour, released.flour) + Math.min(owed.semolina, released.semolina),
    },
  };
}

/**
 * The dock as it stands (plan item 3.7, wave 3d): every open order with what
 * it still lacks, its late rate and whether the line can make it (the tick's
 * best reachable stamp); when the next truck leaves and what a truck carries;
 * the packed stock by product, tested and on the bench; and the line's rate
 * and product. projectDock reads it as the plant runs it.
 */
export function dockState(bestReachable: PartnerTickInputs['bestReachable']): DockState {
  const campaign = useOperationsCampaignStore.getState();
  const open = campaign.orders.filter(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
  const stock = { flour: { tested: 0, bench: 0 }, semolina: { tested: 0, bench: 0 } };
  for (const batch of useMaterialFlowStore.getState().productionBatches)
    if (
      batch.disposition === 'released' &&
      Number.isFinite(batch.availableKg) &&
      batch.availableKg > 0 &&
      (batch.materialType === 'flour' || batch.materialType === 'semolina')
    )
      stock[batch.materialType][batch.awaitingTest ? 'bench' : 'tested'] += batch.availableKg;
  const speed = useProductionStore.getState().productionSpeed;
  const { capacityKg: capacity, status, loadedKg, materialType } = campaign.execution.dispatchLoad;
  const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
  return {
    orders: open.map((order) => {
      const req = Number.isFinite(order.requiredKg) ? order.requiredKg : 0;
      const ship = Number.isFinite(order.shippedKg) ? order.shippedKg : 0;
      const late = Number.isFinite(order.latePenaltyPerKgHour)
        ? Math.max(0, order.latePenaltyPerKgHour)
        : 0;
      return {
        remainingKg: Math.max(0, req - ship),
        dueAtMinute: order.dueAtMinute,
        priority: order.priority,
        product: order.recipe.finishedMaterial,
        programme: programmeOfOrder(order.id),
        reachable: orderReachable(order, bestReachable),
        active: order.id === campaign.activeOrderId,
        latePerKgHour: late,
      };
    }),
    nextTruckInMinutes: nextDepartureInMinutes(shipping),
    ...(shipping.truckActive &&
    shipping.lifecyclePhase !== 'approaching' &&
    (status === 'ready' || status === 'loading') &&
    loadedKg > 0
      ? { load: { status, loadedKg, materialType, docked: shipping.truckDocked } }
      : {}),
    cycleMinutes: DOCK_PROJECTION.cycleMinutes,
    capacityKg: Number.isFinite(capacity) && capacity > 0 ? capacity : 5000,
    latestProgramme: open.length > 0 ? programmeOfOrder(open[open.length - 1].id) : null,
    stock,
    lineKgPerMinute:
      DOCK_PROJECTION.lineKgPerMinuteAtFullRate *
      (Number.isFinite(speed) ? Math.max(0, speed) : 0) *
      campaign.getProductionMultiplier(),
    lineProduct: campaign.getActiveProductionPlan()?.finishedMaterial ?? null,
    forfeitAfterMinutes: FORFEIT_LATENESS_MINUTES,
    ...knownRoad(),
  };
}

/**
 * Taking the next programme early (plan item 3.7): offered while exactly one
 * programme is open, the guide's own offer is not (an order is still open),
 * no challenge holds the plant and no handoff trial is being measured. Priced in
 * the late order-minutes it adds on the dock and the kilograms it commits.
 */
function commitmentFacts(inputs: PartnerTickInputs): PlantWorld['commitment'] {
  const campaign = useOperationsCampaignStore.getState();
  const dock = dockState(inputs.bestReachable);
  const open = campaign.orders.filter(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
  // Not during the guided first delivery: the tour's order is the player's own.
  const firstClosed = !open.some((order) => order.id === FIRST_ORDER_ID);
  const canTakeEarly =
    open.length > 0 &&
    firstClosed &&
    !campaign.activeChallenge &&
    new Set(open.map((order) => programmeOfOrder(order.id))).size === 1 &&
    !programmeHeld();
  if (!canTakeEarly) return { canTakeEarly, offer: null, dock };
  const number = campaign.programmeCount + 2;
  const programme = buildProgramme(
    useOperationsCampaignStore.getInitialState().orders,
    number,
    programmeShift(campaign.currentShiftKey),
    campaign.elapsedMinutes,
    'offer'
  );
  const orders = programme.map((order) => ({
    kg: order.requiredKg,
    dueInMinutes: order.dueAtMinute - campaign.elapsedMinutes,
    priority: order.priority,
    product: order.recipe.finishedMaterial,
    latePerKgHour: order.latePenaltyPerKgHour,
    // The card names the rush order alone, and the save has little room.
    ...(order.priority === 'critical'
      ? { customer: order.customer, recipeId: order.recipe.id }
      : {}),
  }));
  return {
    canTakeEarly,
    dock,
    offer: {
      programmeNumber: number,
      programmeCount: campaign.programmeCount,
      committedKg: orders.reduce((sum, order) => sum + order.kg, 0),
      revenue: programme.reduce((sum, order) => sum + order.requiredKg * order.revenuePerKg, 0),
      orders,
      lateMinutes: commitmentLateMinutes(orders, dock, campaign.elapsedMinutes),
    },
  };
}

/** The tick's wear rate on a unit (updateMachineTruth), per game minute; 0 while it is not running. */
function unitWearPerMinute(
  machine: MachineData,
  inputs: Pick<PartnerTickInputs, 'wearPace' | 'wearMultiplier'>
): number {
  if (machine.status !== 'running' && machine.status !== 'warning') return 0;
  const load = Number.isFinite(machine.metrics.load) ? Math.max(0, machine.metrics.load) : 0;
  const pace = inputs.wearPace(machine.id);
  if (!Number.isFinite(pace) || pace <= 0) return 0;
  const multiplier =
    Number.isFinite(inputs.wearMultiplier) && inputs.wearMultiplier > 0 ? inputs.wearMultiplier : 1;
  return (
    getWearConfig(machine.type).wearRatePerSecond * pace * (0.5 + load / 100) * multiplier * 60
  );
}

/**
 * The line's stamp before the grain's term, `minutes` on (the temper card,
 * plan item 7.7): `base` less what the units' wear takes off by then, each
 * worn at the tick's rate up to its warning, where its wear prediction raises
 * the service the partner gives by default (a unit already past it stays
 * where it is). An answer covers flour milled until its shift's wheat is
 * gone, so pricing it on the stamp at the moment it is raised let the partner
 * keep the standard temper at 95.1 and pack the shift's later flour at 94.7
 * (the Chronicle probe, 13 November).
 */
export function projectedStampBase(
  inputs: Pick<PartnerTickInputs, 'qualityOf' | 'wearPace' | 'wearMultiplier'>,
  base: number,
  minutes: number
): number {
  const machines = useProductionStore.getState().machines;
  const worn = machines.map((machine) => {
    const rate = unitWearPerMinute(machine, inputs);
    const warning = getWearConfig(machine.type).warningThreshold;
    const wear = Number.isFinite(machine.metrics.wear) ? machine.metrics.wear : 0;
    if (!(rate > 0) || !(minutes > 0) || wear >= warning) return machine;
    const later = Math.min(warning, wear + rate * minutes);
    const lost = calculateEfficiency(wear, machine.type) - calculateEfficiency(later, machine.type);
    if (!(lost > 0)) return machine;
    const efficiency = Number.isFinite(machine.metrics.efficiency)
      ? machine.metrics.efficiency
      : 100;
    return {
      ...machine,
      metrics: { ...machine.metrics, wear: later, efficiency: efficiency - lost },
    };
  });
  const drop = inputs.qualityOf(machines) - inputs.qualityOf(worn);
  return base - (Number.isFinite(drop) ? Math.max(0, drop) : 0);
}

/** One unit's facts, with the stamp priced through the tick's own function. */
function unitFacts(
  machine: MachineData,
  machines: readonly MachineData[],
  inputs: PartnerTickInputs,
  strictestMinimum: number | null,
  openMinimums: number[],
  toQuiet: number | null
): PlantUnitFacts {
  const maintenance = useBreakdownStore.getState();
  const config = getWearConfig(machine.type);
  const wear = Number.isFinite(machine.metrics.wear) ? machine.metrics.wear : 0;
  const alert = maintenance.predictiveAlerts.find(
    (candidate) =>
      candidate.machineId === machine.id && !candidate.acknowledged && candidate.windowFromWear
  );
  const freePart = servicePart(maintenance.workOrders, maintenance.partsInventory);
  const predictedFailure = alert?.predictedFailureType ?? 'mechanical';
  const failureParts = Object.prototype.hasOwnProperty.call(FAILURE_PARTS, predictedFailure)
    ? FAILURE_PARTS[predictedFailure]
    : FAILURE_PARTS.mechanical;
  const stamp = (replacement: MachineData) =>
    Math.max(
      0,
      inputs.qualityOf(machines.map((m) => (m.id === machine.id ? replacement : m))) -
        inputs.qualityPenalty
    );
  const servicedWear = Math.max(0, wear - Math.min(wear, config.maintenanceReduction));
  // Unsettled, the wear it fails at is a range, priced at its middle.
  const outlook = wearOutlook(machine, wear);
  const breakdownWear = outlook?.expected ?? config.breakdownThreshold;
  const nearFailureWear = Math.max(wear, breakdownWear - 0.01);
  const asRunning = (unitWear: number): MachineData => ({
    ...machine,
    status: 'running',
    metrics: {
      ...machine.metrics,
      wear: unitWear,
      efficiency: calculateEfficiency(unitWear, machine.type),
    },
  });
  return {
    machineId: machine.id,
    machineName: machine.name,
    wear,
    breakdownWear,
    ...(outlook
      ? {
          failsBetween: [outlook.from, outlook.to] as [number, number],
          ...(outlook.read ? { failsRead: true } : {}),
        }
      : {}),
    wearPerMinute: unitWearPerMinute(machine, inputs),
    servicePart: freePart ?? null,
    failureParts: [...failureParts],
    repairMinutes: EXPECTED_REPAIR_MINUTES,
    workOrderRatePerHour: MAINTENANCE_COST_PER_WORK_ORDER_HOUR,
    qualityServiced: stamp(asRunning(servicedWear)),
    qualityAtFailure: stamp(asRunning(nearFailureWear)),
    strictestMinimum,
    openMinimums,
    servicePartPrice:
      freePart && Object.prototype.hasOwnProperty.call(PART_PRICE, freePart)
        ? PART_PRICE[freePart]
        : 0,
    failurePartsPrice: partsPrice(
      failureParts.reduce<Partial<Record<PartName, number>>>((counts, part) => {
        counts[part] = (counts[part] ?? 0) + 1;
        return counts;
      }, {})
    ),
    serviceMinutes: unitServiceMinutes(machine.type),
    minutesToQuiet: toQuiet,
    openWearAlertId: alert?.id ?? null,
    brokenDown: machine.status === 'critical' || !!maintenance.getBreakdownForMachine(machine.id),
    minimumServiceWear: minimumServiceWear(machine.type),
    serviceRefused: alert?.serviceRefused ? { ...alert.serviceRefused } : null,
    stopped: useGameSimulationStore.getState().emergencyActive,
    serviceBooked:
      quietServiceBooked(maintenance.maintenanceSchedule, machine.id) ||
      serviceAwaitingCrew(machine.id),
    inService: unitInService(machine.id),
  };
}

/**
 * The plant as plain facts. Units are built only where a proposal needs them:
 * an open wear prediction, or a service proposal still open or awaiting its
 * comparison.
 */
export function readPlantWorld(
  inputs: PartnerTickInputs,
  proposals: readonly PartnerProposal[]
): PlantWorld {
  const campaign = useOperationsCampaignStore.getState();
  const machines = useProductionStore.getState().machines;
  const wanted = new Set<string>();
  for (const alert of useBreakdownStore.getState().predictiveAlerts)
    if (!alert.acknowledged && alert.windowFromWear) wanted.add(alert.machineId);
  for (const proposal of proposals)
    if (
      proposal.kind === 'service' &&
      (proposal.status === 'open' || !proposal.comparison || proposal.resolution?.booked)
    )
      wanted.add((proposal as PartnerProposal<'service'>).facts.machineId);
  const open = campaign.orders.filter(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
  const strictestMinimum =
    open.length > 0 ? Math.max(...open.map((order) => order.recipe.minimumQuality)) : null;
  const openMinimums = [...new Set(open.map((order) => order.recipe.minimumQuality))].sort(
    (x, y) => y - x
  );
  const toQuiet = wanted.size > 0 ? minutesToQuiet() : null;
  const commitment = commitmentFacts(inputs);
  return {
    sessionId: useMaterialFlowStore.getState().sessionId,
    minute: campaign.elapsedMinutes,
    mandate: campaign.shiftMetrics.book?.mandate,
    agreements: agreedAnswers(usePartnerProposalStore.getState().memory),
    peakTariff: isPeakTariffMinute(useGameSimulationStore.getState().gameTime * 60),
    programme: programmeFacts(),
    units: machines
      .filter((machine) => wanted.has(machine.id))
      .map((machine) =>
        unitFacts(machine, machines, inputs, strictestMinimum, openMinimums, toQuiet)
      ),
    ...dispatchWorld(),
    commitment,
    capacity: commitment ? capacityWorld(proposals, commitment.dock, inputs.bestReachable) : null,
    capacitySettled: capacitySettled(),
    size: commitment ? sizeWorld() : null,
    ...forfeitWorld(inputs),
    intake: inputs.arrivedLot ?? null,
    intakeOutcome: typeof inputs.intakeBase === 'number' ? intakeOutcome(inputs.intakeBase) : null,
    ...incidentWorld(inputs, tickHooks),
    temper: temperWorld(inputs.temperGrain?.() ?? null, inputs.intakeBase, (base, minutes) =>
      projectedStampBase(inputs, base, minutes)
    ),
  };
}

/**
 * Orders past their due time that the line cannot make on their grain (the
 * tick's best reachable stamp under their minimum), each with what a forfeit
 * books now and what keeping it to its bound would (plan item 3.7). Not an
 * order that a "dry first" answer already given makes reachable once its
 * wheat reaches the rolls, before the order's bound: the stamp then is the
 * dried grain's (review 2, finding 3).
 */
function forfeitWorld(inputs: PartnerTickInputs): Pick<PlantWorld, 'forfeit' | 'openOrderIds'> {
  const campaign = useOperationsCampaignStore.getState();
  const open = campaign.orders.filter(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
  const dried = inputs.wheatOnceDried;
  const forfeit = open.flatMap((order) => {
    const best = inputs.bestReachable?.[order.recipe.sourceMaterial];
    if (best === undefined || campaign.elapsedMinutes < order.dueAtMinute) return [];
    if (orderReachable(order, inputs.bestReachable)) return [];
    if (
      dried &&
      order.recipe.sourceMaterial === 'wheat_grain' &&
      dried.fromMinute < order.dueAtMinute + FORFEIT_LATENESS_MINUTES &&
      meetsMinimum(dried.figure, order.recipe.minimumQuality)
    )
      return [];
    const lackingKg = Math.max(0, order.requiredKg - order.shippedKg);
    return [
      {
        orderId: order.id,
        customer: order.customer,
        minimum: order.recipe.minimumQuality,
        best,
        lackingKg,
        latePerKgHour: order.latePenaltyPerKgHour,
        minutesToBound: Math.max(
          0,
          order.dueAtMinute + FORFEIT_LATENESS_MINUTES - campaign.elapsedMinutes
        ),
        fee: Math.round(lackingKg * order.latePenaltyPerKgHour * FORFEIT_FEE_HOURS * 100) / 100,
      },
    ];
  });
  return { forfeit, openOrderIds: open.map((order) => order.id) };
}

// ---------------------------------------------------------------------------
// What an answer does
// ---------------------------------------------------------------------------

/**
 * Carries out an answer's effect with the same store calls its own button
 * makes. False when the plant refuses it (a stop, an open fault, no free part,
 * nothing left to accept), so the record says what actually ran.
 */
/** A service begun, or waiting to begin when the season's Maintenance is back (5.4). */
const serviceAsked = (result: ReturnType<typeof beginUnitService>) =>
  result.started || result.reason === 'awaiting-crew';

export function runProposalEffect(effect: ProposalEffect, decidedBy: ProposalDecider): boolean {
  const actor = deciderActor(decidedBy);
  switch (effect.type) {
    case 'none':
      return true;
    case 'receive-lot':
      return receiveLot(effect);
    case 'refuse-lot':
      return refuseLot(effect, tickHooks?.delayNextGrainTruck);
    case 'respond-incident':
      return runIncidentResponse(effect, actor, tickHooks);
    case 'temper':
      return runTemper(effect);
    case 'sign-capacity':
    case 'watch-capacity':
      return runCapacityAnswer(effect);
    case 'grow-programme':
      return growProgramme(effect, actor);
    case 'forfeit-order':
      return useOperationsCampaignStore
        .getState()
        .forfeitOrder(effect.orderId, actor, { wheat_grain: effect.best, corn_grain: effect.best });
    case 'accept-programme':
      if (programmeHeld()) return false;
      return useOperationsCampaignStore
        .getState()
        .acceptNextProgramme(actor, effect.early ? { early: true } : {});
    case 'service-unit':
    case 'service-unit-quiet': {
      // The Inspector's Maintain (unitService beginUnitService): the unit goes
      // offline for its service minutes and takes a part, refused during a
      // stop, with an open fault, or with no free part. The quiet answer books
      // it for the next quiet spell instead.
      if (useGameSimulationStore.getState().emergencyActive) return false;
      const machine = useProductionStore
        .getState()
        .machines.find((candidate) => candidate.id === effect.machineId);
      if (!machine) return false;
      const ran =
        effect.type === 'service-unit'
          ? serviceAsked(beginUnitService(effect.machineId))
          : bookUnitServiceForQuiet(effect.machineId);
      if (ran && actor !== 'controller')
        recordOperatorAction(
          {
            kind: effect.type === 'service-unit' ? 'maintenance' : 'maintenanceBooked',
            machine: machine.name,
          },
          actor
        );
      return ran;
    }
  }
}

/**
 * A service that could not start for a cause that clears (a stop or a drill,
 * no free part) says so, on the proposal and on the unit's prediction, so the
 * partner offers it again once the cause clears (the service kind's raise)
 * and a failure meanwhile is not read as a warning ignored. A service
 * answered "run on" clears the prediction's mark: that warning was ignored.
 */
function withRefusal<P extends PartnerProposal>(
  proposal: P,
  effect: ProposalEffect,
  ran: boolean
): P {
  if (!proposal.resolution || proposal.kind !== 'service') return proposal;
  const machineId = (proposal as PartnerProposal<'service'>).facts.machineId;
  if (proposal.resolution.optionId === 'run-on') {
    useBreakdownStore.getState().holdPredictedService(machineId, null);
    return proposal;
  }
  if (ran || effect.type !== 'service-unit') return proposal;
  const maintenance = useBreakdownStore.getState();
  const refusal = useGameSimulationStore.getState().emergencyActive
    ? 'stopped'
    : !servicePart(maintenance.workOrders, maintenance.partsInventory)
      ? 'no-part'
      : null;
  if (!refusal) return proposal;
  maintenance.holdPredictedService(machineId, refusal);
  return { ...proposal, resolution: { ...proposal.resolution, refusal } };
}

/**
 * A service asked for while the season's Maintenance was away runs when they
 * are back (unitService); if it then could not start (no part), its
 * prediction says so (`serviceRefused`) and stays open. Its proposal, which
 * resolved as having run, is corrected: it did not run.
 */
function refusedAfterWaiting(proposals: PartnerProposal[], world: PlantWorld): PartnerProposal[] {
  let changed = false;
  const next = proposals.map((proposal) => {
    if (proposal.kind !== 'service' || proposal.status !== 'resolved') return proposal;
    const resolution = proposal.resolution;
    if (!resolution?.ran || resolution.optionId !== 'service') return proposal;
    const facts = (proposal as PartnerProposal<'service'>).facts;
    const unit = world.units.find((candidate) => candidate.machineId === facts.machineId);
    if (!unit?.serviceRefused || unit.openWearAlertId !== facts.alertId) return proposal;
    if (unitInService(facts.machineId) || serviceAwaitingCrew(facts.machineId)) return proposal;
    changed = true;
    return {
      ...proposal,
      resolution: { ...resolution, ran: false, refusal: unit.serviceRefused.reason },
    };
  });
  return changed ? next : proposals;
}

const serviceUnitOf = (proposal: PartnerProposal, world: PlantWorld) =>
  proposal.kind === 'service'
    ? world.units.find(
        (unit) => unit.machineId === (proposal as PartnerProposal<'service'>).facts.machineId
      )
    : undefined;

const unitWearAsked = (proposal: PartnerProposal) =>
  (proposal as PartnerProposal<'service'>).facts.wear;

const serviceStillBooked = (proposal: PartnerProposal, world: PlantWorld): boolean => {
  const unit = serviceUnitOf(proposal, world);
  return !!unit?.serviceBooked && !unit.inService && !unit.brokenDown;
};

/**
 * What became of a booked service: it began, and the record can be written; or
 * the unit failed (or lost its booking) first, and the service did not run.
 */
function settleBookedServices(proposals: PartnerProposal[], world: PlantWorld): PartnerProposal[] {
  let changed = false;
  const next = proposals.map((proposal) => {
    if (!proposal.resolution?.booked) return proposal;
    if (serviceStillBooked(proposal, world)) return proposal;
    const { booked: _began, ...resolution } = proposal.resolution;
    const unit = serviceUnitOf(proposal, world);
    const wear = (proposal as PartnerProposal<'service'>).facts.wear;
    changed = true;
    return { ...proposal, resolution: { ...resolution, ran: !!unit && servicedSince(unit, wear) } };
  });
  return changed ? next : proposals;
}

// ---------------------------------------------------------------------------
// The bell and the record
// ---------------------------------------------------------------------------

/**
 * An asked card's bell: what is asked and how many game minutes there are to
 * answer, read once to a screen reader as it is raised (announce, the alert
 * path), since the partner's choice runs when the window closes. Keyed through
 * `bellAsked`, so it reads in the language active now.
 */
function fileAsked(
  proposal: PartnerProposal,
  key: string,
  params: Record<string, string | number>
): void {
  const asked = { ...params, asked: key, window: proposal.windowMinutes };
  useUIStore.getState().addAlert({
    id: `partner-proposal-${proposal.id}`,
    type: 'info',
    title: translate(msg, 'bellProposalTitle'),
    message: translate(msg, 'bellAsked', asked),
    timestamp: new Date(),
    acknowledged: false,
    announce: 'polite',
    copy: {
      catalog: ALERT_CATALOG,
      title: 'bellProposalTitle',
      message: 'bellAsked',
      params: asked,
    },
  });
}

/** A lot "ask me only when the grade is at risk" leaves to the partner: it opens without ringing. */
export function routineIntake(proposal: PartnerProposal): boolean {
  if (proposal.kind !== 'intake' || proposal.defaultOptionId !== 'accept') return false;
  const price = proposal.options.find((option) => option.id === 'accept')?.price;
  const grade = price?.quality;
  const { openMinimums } = (proposal as PartnerProposal<'intake'>).facts;
  return (
    price?.gradeRisk === false &&
    typeof grade === 'number' &&
    Number.isFinite(grade) &&
    openMinimums.every((minimum) => Number.isFinite(minimum) && grade >= minimum)
  );
}

/** The bell's range of minutes in an unsettled mill; nothing in a settled one. */
function failureRange(proposal: PartnerProposal<'service'>): Record<string, number> {
  const range = minutesToFailureRange(proposal.facts);
  return range ? { from: Math.round(range[0]), to: Math.round(range[1]) } : {};
}

function ringProposal(proposal: PartnerProposal, history: readonly PartnerProposal[]): void {
  if (proposal.kind === 'commitment') {
    const facts = (proposal as PartnerProposal<'commitment'>).facts;
    if (facts.ask > 1) {
      // Compare the advice as offered, never the player's answer or a later reprice.
      const previous = history.find((entry) => {
        if (entry.kind !== 'commitment' || entry.sessionId !== proposal.sessionId) return false;
        const last = (entry as PartnerProposal<'commitment'>).facts;
        return last.programmeCount === facts.programmeCount && last.ask === facts.ask - 1;
      });
      if (!previous || previous.defaultOptionId === proposal.defaultOptionId) return;
      const before = previous.options.find((option) => option.id === 'take')?.price;
      const now = proposal.options.find((option) => option.id === 'take')?.price;
      fileAsked(proposal, 'bellAdviceChanged', {
        number: facts.programmeNumber,
        take: proposal.defaultOptionId === 'take' ? 1 : 0,
        ...(before?.lateOrders !== undefined ? { before: before.lateOrders } : {}),
        ...(now?.lateOrders !== undefined ? { risk: now.lateOrders } : {}),
        ...(now?.net !== undefined ? { net: now.net } : {}),
      });
      return;
    }
  }
  if (proposal.kind === 'intake') return ringIntake(proposal as PartnerProposal<'intake'>);
  if (proposal.kind === 'incident') return ringIncident(proposal as PartnerProposal<'incident'>);
  if (proposal.kind === 'temper') return ringTemper(proposal as PartnerProposal<'temper'>);
  if (proposal.kind === 'capacity') return ringCapacity(proposal as PartnerProposal<'capacity'>);
  if (proposal.kind === 'size') return ringSize(proposal as PartnerProposal<'size'>);
  if (proposal.kind === 'forfeit') {
    const facts = (proposal as PartnerProposal<'forfeit'>).facts;
    const params = {
      customer: customerDisplayName(facts.customer),
      minimum: facts.minimum,
      best: facts.best,
    };
    fileAsked(proposal, 'bellForfeitProposed', params);
    return;
  }
  if (proposal.kind === 'dispatch') {
    const facts = (proposal as PartnerProposal<'dispatch'>).facts;
    const params = { customer: customerDisplayName(facts.customer), minimum: facts.minimumQuality };
    fileAsked(proposal, 'bellDispatchProposed', params);
    return;
  }
  const params: Record<string, string | number> =
    proposal.kind === 'programme'
      ? {
          number: (proposal as PartnerProposal<'programme'>).facts.programmeNumber,
          kg: (proposal as PartnerProposal<'programme'>).facts.committedKg,
        }
      : proposal.kind === 'commitment'
        ? {
            number: (proposal as PartnerProposal<'commitment'>).facts.programmeNumber,
            kg: (proposal as PartnerProposal<'commitment'>).facts.committedKg,
            late: (proposal as PartnerProposal<'commitment'>).facts.lateMinutes,
            // Orders inside the forecast's margin are at risk with no late minutes.
            risk: proposal.options.find((option) => option.id === 'take')?.price.lateOrders ?? 0,
            take: proposal.defaultOptionId === 'take' ? 1 : 0,
          }
        : {
            machine: (proposal as PartnerProposal<'service'>).facts.machineName,
            minutes: Math.round(
              minutesToFailure((proposal as PartnerProposal<'service'>).facts) ?? 0
            ),
            ...failureRange(proposal as PartnerProposal<'service'>),
          };
  const key =
    proposal.kind === 'programme'
      ? 'bellProgrammeProposed'
      : proposal.kind === 'commitment'
        ? 'bellCommitmentProposed'
        : !(proposal as PartnerProposal<'service'>).facts.reoffered
          ? 'bellServiceProposed'
          : (proposal as PartnerProposal<'service'>).facts.reofferedAfter === 'stopped'
            ? 'bellServiceProposedAfterStop'
            : 'bellServiceProposedAgain';
  // 'info', and no machineId: the rules layer answers machine alarms with a
  // card of its own (aiEngine initializeAlertReactions); this is not one.
  fileAsked(proposal, key, params);
}

/**
 * The bell when the partner decided (a window closed, or the kind is on
 * "decide and tell me"): what it did, and what the other answer would have
 * cost, priced as its button was (plan item 3.0, the delegation rule).
 */
function ringDecision(proposal: PartnerProposal, ran: boolean): void {
  if (proposal.kind === 'intake')
    return ringIntakeDecision(proposal as PartnerProposal<'intake'>, ran);
  if (proposal.kind === 'incident')
    return ringIncidentDecision(proposal as PartnerProposal<'incident'>, ran);
  if (proposal.kind === 'temper')
    return ringTemperDecision(proposal as PartnerProposal<'temper'>, ran);
  if (proposal.kind === 'capacity')
    return ringCapacityDecision(proposal as PartnerProposal<'capacity'>, ran);
  if (proposal.kind === 'size') return ringSizeDecision(proposal as PartnerProposal<'size'>, ran);
  const decided: { key: string; params: Record<string, string | number> } =
    proposal.kind === 'forfeit'
      ? {
          key: ran ? 'bellForfeitDecided' : 'bellForfeitRefused',
          params: {
            customer: customerDisplayName((proposal as PartnerProposal<'forfeit'>).facts.customer),
          },
        }
      : proposal.kind === 'dispatch'
        ? {
            key: proposal.defaultOptionId === 'hold' ? 'bellDispatchHeld' : 'bellDispatchDecided',
            params: {
              customer: customerDisplayName(
                (proposal as PartnerProposal<'dispatch'>).facts.customer
              ),
            },
          }
        : proposal.kind === 'programme'
          ? {
              key: ran ? 'bellProgrammeDecided' : 'bellProgrammeRefused',
              params: { number: (proposal as PartnerProposal<'programme'>).facts.programmeNumber },
            }
          : proposal.kind === 'commitment'
            ? {
                key: !ran
                  ? 'bellCommitmentRefused'
                  : proposal.defaultOptionId === 'take'
                    ? 'bellCommitmentTaken'
                    : 'bellCommitmentWaited',
                params: {
                  number: (proposal as PartnerProposal<'commitment'>).facts.programmeNumber,
                },
              }
            : {
                // Asked for while Maintenance is away, the unit runs on until they are back.
                key: !ran
                  ? 'bellServiceRefused'
                  : serviceAwaitingCrew((proposal as PartnerProposal<'service'>).facts.machineId)
                    ? 'bellServiceWaits'
                    : 'bellServiceDecided',
                params: { machine: (proposal as PartnerProposal<'service'>).facts.machineName },
              };
  const other = proposal.options.find((option) => option.id !== proposal.defaultOptionId);
  // Waiting on an early programme spends nothing, but gives up what taking it nets.
  const netOf = (id: string | undefined) =>
    proposal.options.find((option) => option.id === id)?.price.net ?? 0;
  const forgoneNet =
    proposal.kind === 'commitment' ? netOf(proposal.defaultOptionId) - netOf(other?.id) : 0;
  const params: Record<string, string | number> = other
    ? {
        ...decided.params,
        decided: decided.key,
        other: other.id,
        money: Number.isFinite(other.price.currency)
          ? Math.max(0, other.price.currency, forgoneNet)
          : 0,
        kg: Number.isFinite(other.price.kg) ? Math.max(0, other.price.kg) : 0,
        minutes:
          typeof other.price.minutes === 'number' && Number.isFinite(other.price.minutes)
            ? Math.max(0, other.price.minutes)
            : 0,
      }
    : decided.params;
  const key = other ? 'bellDecidedTold' : decided.key;
  useUIStore.getState().addAlert({
    id: `partner-decided-${proposal.id}`,
    type: ran ? 'info' : 'warning',
    title: translate(msg, 'bellDecidedTitle'),
    message: (translate as (c: unknown, k: string, p: unknown) => string)(msg, key, params),
    timestamp: new Date(),
    // Completed routine decisions stay readable in the bell list without
    // flooding the unread badge; a refusal that could not run stays unread.
    acknowledged: ran,
    // A decision that could not run is a problem, read once; one that ran stays quiet.
    ...(ran ? {} : { announce: 'polite' as const }),
    copy: { catalog: ALERT_CATALOG, title: 'bellDecidedTitle', message: key, params },
  });
}

/** The comparison's line in the campaign log, under the one who decided. */
function writeRecord(proposal: PartnerProposal): void {
  const line = describeProposalRecord(proposal, getLocale());
  if (!line || !proposal.resolution) return;
  const decidedBy = proposal.resolution.decidedBy;
  const actor = deciderActor(decidedBy);
  useOperationsCampaignStore.getState().addLogEntry(
    proposalDeciderText(decidedBy),
    proposal.kind === 'service'
      ? 'maintenance'
      : proposal.kind === 'intake' || proposal.kind === 'temper'
        ? 'quality'
        : 'operation',
    line,
    proposal.id,
    actor,
    // Keyed, so the shift report keeps every record and words it at read time.
    { wording: proposalRecordWording(proposal) }
  );
}

// ---------------------------------------------------------------------------
// Answering, and the tick's one call
// ---------------------------------------------------------------------------

/**
 * Intake books the route until the lot clears at the end of its window.
 * Other answers run now. The card's buttons call this as the operator; an
 * agent command as the agent. False when there is no such open proposal.
 */
export function answerPartnerProposal(
  proposalId: string,
  optionId: string,
  decidedBy: ProposalAnswerer = 'operator'
): boolean {
  const store = usePartnerProposalStore.getState();
  const proposal = store.proposals.find((candidate) => candidate.id === proposalId);
  if (
    !proposal ||
    proposal.status !== 'open' ||
    isExpired(proposal, useOperationsCampaignStore.getState().elapsedMinutes)
  )
    return false;
  if (!proposal.options.some((option) => option.id === optionId)) return false;
  if (proposal.kind === 'intake') {
    // A human may revise the route, including an agent's booking. Repeated
    // commands cannot claim it again or overwrite an operator's instruction.
    const booked = proposal.bookedIntake;
    if (
      booked &&
      (decidedBy === 'agent' || (booked.decidedBy === decidedBy && booked.optionId === optionId))
    )
      return false;
    store.setProposals(
      store.proposals.map((p) =>
        p === proposal ? { ...p, bookedIntake: { optionId, decidedBy } } : p
      )
    );
    useUIStore.getState().acknowledgeAlert(`partner-proposal-${proposalId}`);
    return true;
  }
  const effect = proposalEffect<PartnerProposal['kind']>(proposal.kind, optionId, proposal.facts);
  const ran = runProposalEffect(effect, decidedBy);
  const minute = useOperationsCampaignStore.getState().elapsedMinutes;
  // Re-read: the effect's own store writes do not touch this store.
  usePartnerProposalStore
    .getState()
    .setProposals(
      usePartnerProposalStore
        .getState()
        .proposals.map((candidate) =>
          candidate.id === proposalId
            ? withRefusal(resolveProposal(candidate, optionId, decidedBy, minute, ran), effect, ran)
            : candidate
        )
    );
  useUIStore.getState().acknowledgeAlert(`partner-proposal-${proposalId}`);
  return true;
}

/**
 * What the player and the partner remember (simulation/partnerMemory.ts): a
 * reset plant ends it, and a closed shift may raise one matter from it. Reads
 * the campaign's reports, so it waits for no clock and holds none.
 */
function reviewMemory(): void {
  const store = usePartnerProposalStore.getState();
  if (!store.memory) return;
  if (store.memory.session !== useMaterialFlowStore.getState().sessionId) return store.wipeMemory();
  const latest = useOperationsCampaignStore.getState().reports.at(-1)?.id ?? null;
  const reviewed = reviewShift(store.memory, latest, kindSettings(store));
  if (reviewed !== store.memory) store.setMemory(reviewed);
}

/**
 * Every open card the plant has answered by other means (the guide's Accept
 * button, the Inspector's Maintain, the contracts book, an agent command) or
 * overtaken (a failure, a trial, another card's answer), settled. The same
 * list when there is none.
 */
function settleOpen(
  proposals: PartnerProposal[],
  world: PlantWorld,
  minute: number
): PartnerProposal[] {
  let changed = false;
  const next = proposals.map((proposal) => {
    if (proposal.status !== 'open') return proposal;
    const settled = settleProposal(proposal, world);
    if (!settled) return proposal;
    changed = true;
    useUIStore.getState().acknowledgeAlert(`partner-proposal-${proposal.id}`);
    if (settled.type === 'withdrawn') return withdrawProposal(proposal);
    const resolved = resolveProposal(proposal, settled.optionId, settled.decidedBy, minute, true);
    return resolved.resolution && serviceStillBooked(resolved, world)
      ? { ...resolved, resolution: { ...resolved.resolution, booked: true } }
      : resolved;
  });
  return changed ? next : proposals;
}

/** The last step's inputs, to settle cards between steps; never saved. */
let lastInputs: PartnerTickInputs | null = null;

/** Settle the open cards between steps: nothing is raised, expired or compared. */
function settleBetweenSteps(): void {
  if (!lastInputs || isWorkplaceReplayActive()) return;
  const { proposals, setProposals } = usePartnerProposalStore.getState();
  if (!proposals.some((proposal) => proposal.status === 'open')) return;
  const minute = useOperationsCampaignStore.getState().elapsedMinutes;
  const sessionId = useMaterialFlowStore.getState().sessionId;
  // Another session's cards, or a clock wound back, are the next step's to end.
  if (proposals.some((p) => p.sessionId !== sessionId || p.raisedAtMinute > minute + 1e-9)) return;
  const world = readPlantWorld({ ...lastInputs, arrivedLot: undefined }, proposals);
  const settled = settleOpen(proposals, world, minute);
  if (settled !== proposals) setProposals(settled);
}

/**
 * The step settles cards, and no tick runs while the clock is held. A card
 * whose matter was settled meanwhile (a contract signed in the book, another
 * card's answer, a trial begun) would stay, hold a "Pause for questions" on a
 * question already answered, and take an answer that does nothing. So a change
 * to the plant settles the cards then too, once the change is complete.
 */
let settleQueued = false;
function settleWhileStopped(): void {
  if (settleQueued || !lastInputs) return;
  settleQueued = true;
  queueMicrotask(() => {
    settleQueued = false;
    if (useGameSimulationStore.getState().gameSpeed === 0) settleBetweenSteps();
  });
}
/**
 * From the first step on, not while this module loads: the stores import it
 * (workplaceStore reads `dockState`), so one of them may not exist yet then,
 * and before a step there are no inputs to settle a card with.
 */
let watching = false;
function watchWhileStopped(): void {
  if (watching) return;
  watching = true;
  for (const store of [useOperationsCampaignStore, useBreakdownStore])
    store.subscribe(() => {
      if (useGameSimulationStore.getState().gameSpeed === 0) settleWhileStopped();
    });
  // A trial holds the clock after it writes its first state, so the speed is read later.
  useWorkplaceStore.subscribe(settleWhileStopped);
}

/**
 * The tick's call during a handoff trial, in which nothing is raised and no
 * window closes: a card the plant has settled goes, and every other keeps the
 * minutes it had left, so its answers still work until the trial ends.
 */
export function holdPartnerProposals(minutes: number): void {
  settleBetweenSteps();
  const { proposals, setProposals } = usePartnerProposalStore.getState();
  const waiting = (p: PartnerProposal) => p.status === 'open' && !p.bookedIntake;
  if (!(minutes > 0) || !proposals.some(waiting)) return;
  setProposals(
    proposals.map((p) => (waiting(p) ? { ...p, windowMinutes: p.windowMinutes + minutes } : p))
  );
}

/**
 * The tick's one call: drop another session's proposals, settle what the
 * plant answered by other means, expire windows (the partner's choice runs,
 * stamped at the window's close), raise what the plant now calls for (decided
 * at once where the player delegated the kind), and write the comparison of
 * anything resolved an hour ago. The caller skips it in benchmark runtime and
 * replays, so nothing is raised or expires there.
 */
export function stepPartnerProposals(inputs: PartnerTickInputs): void {
  watchWhileStopped();
  const previous = lastInputs;
  onPlantRollback(() => {
    lastInputs = previous;
  });
  lastInputs = inputs;
  reviewMemory();
  const store = usePartnerProposalStore.getState();
  const sessionId = useMaterialFlowStore.getState().sessionId;
  const minute = useOperationsCampaignStore.getState().elapsedMinutes;
  // A reset plant (new material session, or a campaign clock wound back)
  // ends every proposal of the old one.
  let proposals = store.proposals.filter(
    (proposal) => proposal.sessionId === sessionId && proposal.raisedAtMinute <= minute + 1e-9
  );
  // An ended proposal's bell is acknowledged with it, or the bell's cap would
  // keep it as an open proposal (uiStore isProtectedBellAlert).
  if (proposals.length !== store.proposals.length)
    for (const ended of store.proposals)
      if (ended.status === 'open' && !proposals.includes(ended))
        useUIStore.getState().acknowledgeAlert(`partner-proposal-${ended.id}`);
  let changed = proposals.length !== store.proposals.length;
  // An unsettled mill's road, found out: its cards are priced again.
  const onRoad = stepRoad(proposals, minute);
  if (onRoad !== proposals) {
    proposals = onRoad;
    changed = true;
  }
  // The temper at the rolls follows the campaign's minute (plan item 7.7).
  stepTemper();
  if (
    proposals.length === 0 &&
    store.proposals.length === 0 &&
    !inputs.arrivedLot &&
    !inputs.temperGrain &&
    !needsWorld()
  )
    return;

  let world = readPlantWorld(inputs, proposals);

  // A unit read at its own screen narrows the range on its open card.
  const onReading = proposals.map((proposal) => repriceOnReading(proposal, world.units));
  if (onReading.some((proposal, i) => proposal !== proposals[i])) {
    proposals = onReading;
    changed = true;
  }

  // A contract card follows its forecast, and the bell names the new advice.
  const onForecast = proposals.map((proposal) =>
    repriceOnForecast(proposal, world.capacity?.offers ?? [])
  );
  if (onForecast.some((proposal, i) => proposal !== proposals[i])) {
    for (const [i, proposal] of onForecast.entries())
      if (proposal !== proposals[i])
        ringCapacity(proposal as PartnerProposal<'capacity'>, minutesLeft(proposal, minute));
    proposals = onForecast;
    changed = true;
  }

  // 0. A service that waited for the crew and then could not start did not run.
  // A booked one either began or was overtaken by the failure.
  const corrected = settleBookedServices(refusedAfterWaiting(proposals, world), world);
  if (corrected !== proposals) {
    proposals = corrected;
    changed = true;
  }

  // 1. Answered by other means.
  const settledNow = settleOpen(proposals, world, minute);
  if (settledNow !== proposals) {
    proposals = settledNow;
    changed = true;
  }

  // 2. At intake everyone gets the same unloading slot, even if delegation
  // changed after arrival. Unanswered windows run the partner's choice, or
  // leave things as they are where the kind says silence does (choiceAtClose).
  for (const proposal of proposals) {
    if (!isExpired(proposal, minute)) continue;
    const { bookedIntake: _booked, ...waiting } = proposal;
    const optionId = choiceAtClose(proposal);
    const decidedBy = decidedAtClose(proposal);
    const effect = proposalEffect(proposal.kind, optionId, proposal.facts);
    const ran = runProposalEffect(effect, decidedBy);
    const at = closesAtMinute(proposal);
    proposals = proposals.map((candidate) =>
      candidate.id === proposal.id
        ? withRefusal(resolveProposal(waiting, optionId, decidedBy, at, ran), effect, ran)
        : candidate
    );
    useUIStore.getState().acknowledgeAlert(`partner-proposal-${proposal.id}`);
    // Nothing was decided and nothing ran, so there is no decision to tell.
    if (decidedBy !== 'nobody' && tellsDecision(proposal)) ringDecision(proposal, ran);
    changed = true;
  }
  if (changed) world = readPlantWorld(inputs, proposals);

  // 3. New proposals; a delegated kind is decided at once and the bell says so.
  let sequence = store.sequence;
  const raised = raiseProposals(
    world,
    proposals,
    (index) => `proposal-${String(sequence + index + 1).padStart(5, '0')}`,
    store.settledSubjects
  );
  if (raised.length > 0) {
    sequence += raised.length;
    changed = true;
    for (const proposal of raised) {
      if (delegationOf(proposal, store) === 'decide') {
        const effect = proposalEffect(proposal.kind, proposal.defaultOptionId, proposal.facts);
        const ran = runProposalEffect(effect, 'partner');
        proposals = [
          ...proposals,
          withRefusal(
            resolveProposal(proposal, proposal.defaultOptionId, 'partner', minute, ran),
            effect,
            ran
          ),
        ];
        if (tellsDecision(proposal)) ringDecision(proposal, ran);
      } else {
        proposals = [...proposals, proposal];
        // A routine lot keeps the same slot and can still be challenged or
        // rerouted until then. Only the request for a decision goes quiet.
        if (store.delegation.intake !== 'grade' || !routineIntake(proposal))
          ringProposal(proposal, proposals);
      }
    }
  }

  // 4. An hour after an answer, every answer priced again on what it measured,
  // and filed in what the player and the partner remember.
  let memory = store.memory;
  for (const proposal of proposals) {
    if (!comparisonDue(proposal, minute)) continue;
    // A contract's record waits for the contract itself, which the campaign
    // settles on its own clock.
    if (proposal.kind === 'capacity') {
      const card = proposal as PartnerProposal<'capacity'>;
      if (capacityRunning(card)) continue;
      // Its measurement was lost with an unreadable save: no record beats a guess.
      if (card.resolution?.ran && !capacityOutcome(card, world)) {
        proposals = proposals.map((candidate) =>
          candidate.id === proposal.id ? { ...candidate, status: 'withdrawn' as const } : candidate
        );
        changed = true;
        continue;
      }
    }
    // Run on in an unsettled mill, a unit's record waits to say how long it lasted.
    const unit = proposal.resolution?.optionId === 'run-on' && serviceUnitOf(proposal, world);
    const runningOn =
      unit &&
      unit.failsBetween &&
      !unit.brokenDown &&
      !servicedSince(unit, unitWearAsked(proposal));
    if (runningOn) continue;
    // Measured on the road its trucks met, known to the partner or not.
    const { commitment } = world;
    const met = commitment && { ...commitment, dock: dockAsMet(commitment.dock) };
    const priced = compareProposal(proposal, met ? { ...world, commitment: met } : world, minute);
    const compared = unit && !unit.brokenDown ? priced : withExpectation(priced, met?.dock.road);
    proposals = proposals.map((candidate) => (candidate.id === proposal.id ? compared : candidate));
    writeRecord(compared);
    const { currentShiftKey, reports } = useOperationsCampaignStore.getState();
    memory = fileComparison(memory, compared, {
      session: sessionId,
      // Null only before a plant's first tick.
      shiftKey: currentShiftKey ?? 'day-0-morning',
      latestReport: reports.at(-1)?.id ?? null,
    });
    changed = true;
  }

  if (memory !== store.memory) usePartnerProposalStore.getState().setMemory(memory);
  if (changed) usePartnerProposalStore.getState().setProposals(proposals, sequence);
}

/**
 * Whether the partner's own decision rings the bell. Every decision that does
 * something does. Waiting on an early programme does nothing and is asked
 * again each hour, so it rings nothing; the offer stays in the record. Nor
 * does an agreed answer that leaves a programme, a unit or an order as it was.
 */
function tellsDecision(proposal: PartnerProposal): boolean {
  if (proposal.kind === 'capacity') return proposal.defaultOptionId === 'sign-contract';
  if (proposal.kind === 'size') return proposal.defaultOptionId === 'larger-programme';
  const answer = proposal.defaultOptionId;
  if (proposal.kind === 'programme') return answer !== 'hold';
  if (proposal.kind === 'service') return answer !== 'run-on';
  if (proposal.kind === 'forfeit') return answer !== 'keep';
  return !(proposal.kind === 'commitment' && answer === 'wait');
}

/**
 * Whether the partner decides a proposal at once: the player's setting for its
 * kind where they set one, else the kind's default by the delegation rule, read
 * per incident kind for an incident (plan item 3.5).
 */
function delegationOf(
  proposal: PartnerProposal,
  store: ReturnType<typeof usePartnerProposalStore.getState>
) {
  if (proposal.kind === 'incident' && !(store.delegationChosen ?? []).includes('incident'))
    return incidentDefaultDelegation((proposal as PartnerProposal<'incident'>).facts.incidentKind);
  return Object.prototype.hasOwnProperty.call(store.delegation, proposal.kind)
    ? store.delegation[proposal.kind]
    : 'ask';
}

/** True when the plant may call for a proposal now (so an empty store still looks). */
function needsWorld(): boolean {
  // An open incident may want its two answers (plan item 3.5).
  if (useOperationsCampaignStore.getState().incidents.some((i) => i.phase === 'raised'))
    return true;
  // A truck at the dock for an order: the dispatch kind may have a question.
  if (dispatchWorld().dispatchCycleId) return true;
  if (
    useBreakdownStore.getState().predictiveAlerts.some((a) => !a.acknowledged && a.windowFromWear)
  )
    return true;
  const campaign = useOperationsCampaignStore.getState();
  if (deriveOperationsPlay(campaign).canAcceptNextProgramme) return true;
  // One programme open: taking the next early may be on offer (plan item 3.7).
  return campaign.orders.some(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
}

/**
 * Game minutes for owed flour to be packed at the line's rated speed and
 * tested: three packers at 25 kg a plant second, two plant seconds a game
 * minute, times the line rate (materialFlowStore packer processingRate,
 * simulation/pace.ts), then the bench.
 */
const PACKED_KG_PER_GAME_MINUTE_AT_FULL_RATE = 3 * 25 * 2;

/**
 * The dispatch question as the plant stands (plan item 3.4): a truck at the
 * dock for the active order, which is short of flour that meets its minimum,
 * while tested flour of its product under that minimum is taken by another
 * open order. Null when there is no such question.
 */
function dispatchWorld(): Pick<PlantWorld, 'dispatch' | 'dispatchCycleId' | 'lineQuality'> {
  const campaign = useOperationsCampaignStore.getState();
  const load = campaign.execution.dispatchLoad;
  const docked = useTruckScheduleStore.getState().truckSchedule.shipping.transferReady;
  const lineQuality = useProductionStore.getState().metrics.quality;
  const cycleId =
    docked && (load.status === 'loading' || load.status === 'ready' || load.status === 'held')
      ? load.cycleId
      : null;
  const none = { dispatch: null, dispatchCycleId: cycleId, lineQuality };
  if (!cycleId) return none;
  const orders = shipmentOrdersFrom(campaign.orders);
  const active = orders.find((order) => order.id === campaign.activeOrderId);
  if (!active || active.remainingKg <= 1e-6 || active.product !== load.materialType) return none;
  const stock = useMaterialFlowStore.getState().productionBatches;
  const covered =
    allocateStock([active], stock, active.product, loadableStock).coveredKg.get(active.id) ?? 0;
  const short = active.remainingKg - covered;
  if (short <= 1e-6) return none;
  const others = orders.filter(
    (order) =>
      order.id !== active.id &&
      order.product === active.product &&
      order.remainingKg > 1e-6 &&
      order.minimumQuality < active.minimumQuality
  );
  let heldKg = 0;
  let to: (typeof orders)[number] | null = null;
  for (const batch of stock) {
    if (batch.materialType !== active.product || !loadableStock(batch) || batch.availableKg <= 0)
      continue;
    if (meetsMinimum(batch.qualityScore, active.minimumQuality)) continue;
    const taker = others
      .filter((order) => meetsMinimum(batch.qualityScore, order.minimumQuality))
      .sort(compareDispatchOrder)[0];
    if (!taker) continue;
    heldKg += batch.availableKg;
    if (!to || compareDispatchOrder(taker, to) < 0) to = taker;
  }
  if (!to || heldKg <= 1e-6) return none;
  const order = campaign.orders.find((candidate) => candidate.id === active.id);
  const toOrder = campaign.orders.find((candidate) => candidate.id === to.id);
  if (!order || !toOrder) return none;
  const rawSpeed = useProductionStore.getState().productionSpeed;
  const rate =
    PACKED_KG_PER_GAME_MINUTE_AT_FULL_RATE *
    Math.max(0.05, Number.isFinite(rawSpeed) ? rawSpeed : 0);
  return {
    dispatchCycleId: cycleId,
    lineQuality,
    dispatch: {
      cycleId,
      orderId: active.id,
      customer: order.customer,
      recipeId: order.recipe.id,
      minimumQuality: active.minimumQuality,
      owedKg: active.remainingKg,
      dueInMinutes: active.dueAtMinute - campaign.elapsedMinutes,
      heldKg,
      toOrderId: toOrder.id,
      toCustomer: toOrder.customer,
      toRecipeId: toOrder.recipe.id,
      qualityNow: lineQuality,
      inSpecMinutes: short / rate + BENCH_TEST_MINUTES,
      nextTruckMinutes: NEXT_TRUCK_MINUTES,
    },
  };
}

/** For tests and the card: each option of a proposal priced on its own facts. */
export const pricedOptions = (proposal: PartnerProposal) => priceAll(proposal.kind, proposal.facts);
