/**
 * Incidents and intake on the live plant (plan items 3.1, 3.5): the facts an
 * incident proposal is raised on, what an incident answer does, and the bell
 * for both kinds. The proposals themselves are pure
 * (simulation/incidentProposal.ts, simulation/intakeProposal.ts).
 *
 * How the two incident routes are told apart: an incident the plant raised
 * carries `origin: 'plant'` (a started recovery challenge, a bearing that
 * overheated on an ignored wear warning); one the Chronicle raised is in the
 * Chronicle's `ownedIncidents`. Any other (an incident saved before either
 * existed) is offered nothing and keeps the guide's buttons.
 */
import { defineMessages, translate, type Locale } from '../i18n';
import { registerAlertCatalog } from '../i18n/alertCopy';
import {
  DEMURRAGE_COST_PER_HOUR,
  INCIDENT_DEFINITIONS,
  WASTE_COST_PER_KG,
  orderReachable,
  useOperationsCampaignStore,
  type CampaignActor,
  type OperationalIncident,
} from '../stores/operationsCampaignStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { useProductionStore } from '../stores/productionStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { requestBenchTest, useQCLabStore } from '../stores/qcLabStore';
import { useUIStore } from '../stores/uiStore';
import { PART_PRICE, useBreakdownStore } from '../stores/breakdownStore';
import { energyTariffPerKwh, getSiteDemandKw } from '../utils/energyCalculations';
import { grainInShipped } from '../simulation/grainPrice';
import { incidentTitle } from '../stores/incidentText';
import {
  incidentResponse,
  INCIDENT_RESPONSES,
  PLANT_INCIDENT_MINUTES,
} from '../simulation/incidentResponses';
import {
  delayLateCost,
  incidentDefaultDelegation,
  type IncidentFacts,
  type IncidentWorldEntry,
} from '../simulation/incidentProposal';
import type { PartnerProposal, PlantWorld } from '../simulation/partnerProposals';
import { floorProposalMessages as msg } from '../simulation/floorProposals.messages';
import type { PartnerTickInputs, TickHooks } from './partnerProposalRuntime';

export { incidentDefaultDelegation };

const ALERT_CATALOG = 'floorProposals';

/** An incident bell's raw facts: the kind is kept, and worded when the bell renders. */
type IncidentBellParams = { kind?: string; title: string; option: string; window?: number };
/**
 * The floor catalogue, with the incident bells' title worded from the kept
 * kind in each language, as onDeviceOperator.ts words its notices; a bell
 * saved before the kind was kept has none, and shows its stored title.
 * Working if a language switch rewords the whole bell, title included.
 */
const bellCopy = (locale: Locale) => {
  const base = msg[locale];
  const titled = (p: IncidentBellParams) =>
    p.kind ? { ...p, title: incidentTitle({ kind: p.kind, title: p.title }, locale) } : p;
  return {
    ...base,
    bellIncidentProposed: (p: IncidentBellParams) => base.bellIncidentProposed(titled(p)),
    bellIncidentDecided: (p: IncidentBellParams) => base.bellIncidentDecided(titled(p)),
    bellRefused: (p: IncidentBellParams) => base.bellRefused(titled(p)),
  };
};
const bellText = defineMessages({ en: bellCopy('en'), 'pt-BR': bellCopy('pt-BR') });
registerAlertCatalog(ALERT_CATALOG, bellText);

/** The dock as the projection carries it (partnerProposalRuntime DOCK_TURN_MINUTES, DOCK_LOAD_KG). */
const DOCK_TURN_MINUTES = 83;
const DOCK_LOAD_KG = 4450;

const openOrders = () =>
  useOperationsCampaignStore
    .getState()
    .orders.filter((order) => order.status !== 'fulfilled' && order.status !== 'cancelled');

const openMinimums = () =>
  [...new Set(openOrders().map((order) => order.recipe.minimumQuality))].sort((x, y) => y - x);

/** Incident ids the Chronicle raised and restores. */
const chronicleOwned = () =>
  new Set(useChronicleStore.getState().chronicle.ownedIncidents.map((owned) => owned.incidentId));

/**
 * Run once by the physical-session restore (restoreStores), never per tick: an
 * open incident that is neither plant-origin nor owned by
 * the Chronicle has no route out (endPlantIncidents skips it, restoreIncident
 * has nothing to restore). The Chronicle resolves every incident it owns before
 * letting go (releaseHazards), and the builds published up to December 2026 saved
 * that at once and the plant up to 5 s later, so a save left in that gap restores
 * it open. Resolve it again, as its owner already did. Working if no open incident
 * is left without an owner.
 */
export function resolveOrphanIncidents(): void {
  const campaign = useOperationsCampaignStore.getState();
  const open = campaign.incidents.filter(
    (incident) => incident.phase !== 'resolved' && incident.origin !== 'plant'
  );
  if (open.length === 0) return;
  const owned = chronicleOwned();
  for (const incident of open)
    if (!owned.has(incident.id) && campaign.activeChallenge?.incidentId !== incident.id)
      useOperationsCampaignStore.getState().resolveIncident(incident.id, 'controller');
}

/**
 * Run with resolveOrphanIncidents after a restore, for the same save gap: the Chronicle's duct fire is the
 * plant's crisis (source 'chronicle'). The Chronicle hands it back
 * (resolve_fire, releaseHazards), and a save left before the plant's own
 * restores the fire stop with no Chronicle fire left to suppress, and
 * resolveEmergency refuses while a crisis is active. chronicleStore.observe
 * releases only the reverse case, and only while a charter is active.
 */
export function releaseUnheldChronicleFire(): void {
  const crisis = useGameSimulationStore.getState().crisisState;
  if (!crisis.active || crisis.metadata?.source !== 'chronicle') return;
  if (useChronicleStore.getState().chronicle.fire.active) return;
  useGameSimulationStore.getState().resolveCrisis();
}

/** The stamp the line makes now with no incident penalty at all. */
function stampWithoutIncidents(inputs: PartnerTickInputs): number {
  const machines = useProductionStore.getState().machines;
  const incidents = useOperationsCampaignStore.getState().getIncidentEffect().qualityPenalty;
  const chronicle = Math.max(0, inputs.qualityPenalty - incidents);
  return Math.max(0, inputs.qualityOf(machines) - chronicle);
}

function energyCostPerHour(): number {
  const game = useGameSimulationStore.getState();
  const production = useProductionStore.getState();
  const kw = getSiteDemandKw(
    production.machines,
    game.gameTime,
    game.emergencyActive,
    production.productionSpeed
  );
  const raw = kw * energyTariffPerKwh(game.gameTime * 60);
  return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : 0;
}

function delayFacts(inputs: PartnerTickInputs, delayMinutes: number) {
  const campaign = useOperationsCampaignStore.getState();
  const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
  return delayLateCost(
    openOrders().map((order) => {
      const requiredKg = Number.isFinite(order.requiredKg) ? order.requiredKg : 0;
      const shippedKg = Number.isFinite(order.shippedKg) ? order.shippedKg : 0;
      const latePerKgHour = Number.isFinite(order.latePenaltyPerKgHour)
        ? Math.max(0, order.latePenaltyPerKgHour)
        : 0;
      return {
        remainingKg: Math.max(0, requiredKg - shippedKg),
        dueAtMinute: order.dueAtMinute,
        priority: order.priority,
        product: order.recipe.finishedMaterial,
        reachable: orderReachable(order, inputs.bestReachable),
        active: order.id === campaign.activeOrderId,
        latePerKgHour,
      };
    }),
    {
      nextTruckInMinutes:
        shipping.transferReady || shipping.truckDocked
          ? 0
          : Math.max(
              0,
              Number.isFinite(shipping.nextArrivalMinutes) ? shipping.nextArrivalMinutes : 0
            ),
      cycleMinutes: DOCK_TURN_MINUTES,
      capacityKg: DOCK_LOAD_KG,
      truckActive: shipping.truckActive,
    },
    campaign.elapsedMinutes,
    delayMinutes
  );
}

const openSupplierAlerts = () =>
  useQCLabStore
    .getState()
    .qcLab.contaminationAlerts.filter(
      (alert) => alert.type === 'supplier_notification' && alert.resolution === null
    );

/**
 * "Test first" does what it says: every batch the supplier alerts hold goes to
 * the bench for its retest, and the last pass closes the alert, which is what
 * lets trucks load again. Before this each batch waited for its own Retest
 * press in the Overview, and no truck left meanwhile. False while there is an
 * alert and nothing to ask for: flour from its grain is still to be packed.
 */
function retestSupplierHolds(): boolean {
  const alerts = openSupplierAlerts();
  if (alerts.length === 0) return true;
  let asked = false;
  // The one asked for last is tested first, so the oldest goes last.
  for (const batchId of [...new Set(alerts.flatMap((alert) => alert.batchIds ?? []))].reverse())
    asked = requestBenchTest(batchId, 'retest') || asked;
  return asked;
}

/**
 * Flour the open supplier alerts hold, kg, and what the books charge to scrap
 * it: its disposal and the grain in it, which leaves stock held.
 */
function heldBySupplierAlerts(): { kg: number; cost: number } {
  const alerts = openSupplierAlerts();
  if (alerts.length === 0) return { kg: 0, cost: 0 };
  const named = new Set(alerts.flatMap((alert) => alert.batchIds ?? []));
  return useMaterialFlowStore
    .getState()
    .productionBatches.filter(
      (batch) => batch.disposition === 'hold' && (named.has(batch.id) || named.size === 0)
    )
    .reduce(
      (sum, batch) => {
        const kg = Number.isFinite(batch.availableKg) ? Math.max(0, batch.availableKg) : 0;
        const grain = grainInShipped([{ type: batch.materialType, amount: kg }]);
        return { kg: sum.kg + kg, cost: sum.cost + kg * WASTE_COST_PER_KG + grain };
      },
      { kg: 0, cost: 0 }
    );
}

/** The mill a plant-raised hot bearing put down, while the plant is free to end it. */
const bearingMill = (incident: OperationalIncident): string | null =>
  incident.kind === 'bearing_overheat' &&
  incident.origin === 'plant' &&
  // A recovery challenge ends its own incident.
  useOperationsCampaignStore.getState().activeChallenge?.incidentId !== incident.id
    ? incident.affectedMachineId
    : null;

/** Game minutes an answer is priced over: a hot bearing's repair, else the plant's two hours. */
function incidentMinutes(incident: OperationalIncident): number {
  const mill = bearingMill(incident);
  const repair = mill ? useBreakdownStore.getState().getBreakdownForMachine(mill) : undefined;
  if (!repair) return PLANT_INCIDENT_MINUTES;
  const left = repair.estimatedRepairTime * (1 - repair.repairProgress / 100);
  return Number.isFinite(left)
    ? Math.min(PLANT_INCIDENT_MINUTES, Math.max(1, Math.round(left)))
    : PLANT_INCIDENT_MINUTES;
}

/**
 * A hot bearing the plant raised is over once its mill is repaired. It lasted
 * its two hours before, so the sign and the effect stood at a mill already
 * running, for an hour or more. The tick's call, after endPlantIncidents.
 */
export function endRepairedBearings(): void {
  for (const incident of useOperationsCampaignStore.getState().incidents) {
    if (incident.phase !== 'mitigated' || !incident.effectApplied) continue;
    const mill = bearingMill(incident);
    if (mill && !useBreakdownStore.getState().getBreakdownForMachine(mill))
      useOperationsCampaignStore.getState().resolveIncident(incident.id, 'controller');
  }
}

function incidentFacts(
  incident: OperationalIncident,
  origin: 'plant' | 'chronicle',
  inputs: PartnerTickInputs,
  delayMinutes: number
): IncidentFacts {
  const definition = Object.prototype.hasOwnProperty.call(INCIDENT_DEFINITIONS, incident.kind)
    ? INCIDENT_DEFINITIONS[incident.kind].effect
    : { qualityPenalty: 0, energyMultiplier: 1 };
  const delay =
    incident.kind === 'delayed_truck'
      ? delayFacts(inputs, delayMinutes)
      : { lateMinutes: 0, lateCost: 0 };
  const recall =
    incident.kind === 'supplier_contamination' ? heldBySupplierAlerts() : { kg: 0, cost: 0 };
  return {
    incidentId: incident.id,
    incidentKind: incident.kind,
    origin,
    machineId: incident.affectedMachineId,
    qualityPenalty: definition.qualityPenalty,
    energyMultiplier: definition.energyMultiplier,
    minutes: incidentMinutes(incident),
    lineStamp: Math.round(stampWithoutIncidents(inputs) * 10) / 10,
    openMinimums: openMinimums(),
    energyCostPerHour: energyCostPerHour(),
    delayLateMinutes: delay.lateMinutes,
    delayLateCost: delay.lateCost,
    reliefCost: Math.round(DEMURRAGE_COST_PER_HOUR * (delayMinutes / 60) * 100) / 100,
    servicePartPrice: PART_PRICE.filters,
    // A filter change is a part, not a unit service: the sifter keeps running.
    serviceMinutes: 0,
    recallKg: Math.round(recall.kg),
    recallCost: Math.round(recall.cost * 100) / 100,
  };
}

/**
 * The incidents part of the plant world: every open incident, with facts for
 * those raised that take the two answers, and what a record reads an hour on.
 */
export function incidentWorld(
  inputs: PartnerTickInputs,
  hooks: TickHooks | null
): Pick<PlantWorld, 'incidents' | 'incidentOutcome'> {
  const delayMinutes =
    typeof hooks?.shippingDelayMinutes === 'number' && Number.isFinite(hooks.shippingDelayMinutes)
      ? Math.max(0, hooks.shippingDelayMinutes)
      : 0;
  const owned = chronicleOwned();
  const incidents: IncidentWorldEntry[] = useOperationsCampaignStore
    .getState()
    .incidents.filter((incident) => incident.phase !== 'resolved')
    .map((incident) => {
      const origin =
        incident.origin === 'plant' ? 'plant' : owned.has(incident.id) ? 'chronicle' : null;
      return {
        id: incident.id,
        phase: incident.phase,
        response: incidentResponse(incident.kind, incident.response)?.id ?? null,
        facts:
          origin && incident.phase === 'raised'
            ? incidentFacts(incident, origin, inputs, delayMinutes)
            : null,
      };
    });
  return {
    incidents,
    incidentOutcome: {
      lineStamp: Math.round(stampWithoutIncidents(inputs) * 10) / 10,
      openMinimums: openMinimums(),
    },
  };
}

/**
 * Carry out an incident answer. A plant incident is met now (acknowledged and
 * mitigated with the answer's shares; it ends PLANT_INCIDENT_MINUTES on) and
 * the answer's own action runs. A Chronicle incident only takes the answer:
 * nothing is booked, consumed or recalled until it is mitigated on its own
 * route (actOnMetIncidents). False when the answer could not run.
 */
export function runIncidentResponse(
  effect: { incidentId: string; response: string },
  actor: CampaignActor,
  hooks: TickHooks | null
): boolean {
  const campaign = useOperationsCampaignStore.getState();
  const incident = campaign.incidents.find((candidate) => candidate.id === effect.incidentId);
  const response = incident ? incidentResponse(incident.kind, effect.response) : null;
  if (!incident || !response) return false;
  const plant = incident.origin === 'plant';
  if (!plant) return campaign.respondToIncident(incident.id, response.id, actor, false);
  // A filter change needs a filter in stores; with none, the incident is met
  // with its kind's first answer, and the answer reads as not run.
  const filterMissing = response.action === 'filter' && !filterInStores();
  const fallback = Object.prototype.hasOwnProperty.call(INCIDENT_RESPONSES, incident.kind)
    ? INCIDENT_RESPONSES[incident.kind][0]
    : undefined;
  const met = filterMissing ? (fallback ?? response) : response;
  if (!campaign.respondToIncident(incident.id, met.id, actor, true)) return false;
  if (filterMissing) return false;
  return actOn(incident.id, hooks);
}

const filterInStores = () => useBreakdownStore.getState().partsInventory.filters > 0;

/**
 * Whether an answer's action has still to run: once its incident is met, and
 * for the retests after it is over too, because the lab's hold outlasts the
 * incident that raised it.
 */
function actionDue(incident: OperationalIncident): boolean {
  if (incident.responseActed) return false;
  const action = incidentResponse(incident.kind, incident.response)?.action;
  if (action === undefined) return false;
  return incident.phase === 'mitigated' || (action === 'retest' && incident.phase === 'resolved');
}

/**
 * An answered incident's action, once, when it is met: a relief lorry, a
 * filter from stores, the lab's retests, a recall. True when it ran (or there
 * was nothing to do).
 */
function actOn(incidentId: string, hooks: TickHooks | null): boolean {
  const campaign = useOperationsCampaignStore.getState();
  const incident = campaign.incidents.find((candidate) => candidate.id === incidentId);
  const response = incident ? incidentResponse(incident.kind, incident.response) : null;
  if (!incident || !response || !actionDue(incident)) return false;
  // Nothing to test yet: the answer stands, and the next tick asks again.
  if (response.action === 'retest' && !retestSupplierHolds()) return true;
  campaign.markIncidentResponseActed(incidentId);
  switch (response.action) {
    case 'none':
    case 'retest':
      return true;
    case 'relief': {
      const minutes =
        typeof hooks?.shippingDelayMinutes === 'number' &&
        Number.isFinite(hooks.shippingDelayMinutes) &&
        hooks.shippingDelayMinutes > 0
          ? hooks.shippingDelayMinutes
          : 45;
      const taken = hooks ? hooks.cancelShippingDelay(minutes) : 0;
      if (Number.isFinite(taken) && taken > 0)
        useOperationsCampaignStore
          .getState()
          .bookDemurrageCharge(DEMURRAGE_COST_PER_HOUR * (taken / 60));
      return Number.isFinite(taken) && taken > 0;
    }
    case 'filter':
      return useBreakdownStore.getState().consumePart('filters');
    case 'recall': {
      const qc = useQCLabStore.getState();
      const alerts = openSupplierAlerts();
      let recalled = false;
      for (const alert of alerts)
        recalled =
          // The flour it holds, which is what the card prices. Without a scope the
          // recall takes every lot the notice names, which is every silo.
          qc.resolveContaminationAlert(
            alert.id,
            'recalled',
            'Operations campaign controller',
            '',
            alert.batchIds
          ) || recalled;
      return recalled || alerts.length === 0;
    }
  }
}

/**
 * The tick's call: a Chronicle incident whose answer was taken runs that
 * answer's action once it is mitigated on its own route (the Chronicle's or
 * the guide's Mitigate).
 */
export function actOnMetIncidents(hooks: TickHooks | null): void {
  for (const incident of useOperationsCampaignStore.getState().incidents)
    if (
      actionDue(incident) &&
      incidentResponse(incident.kind, incident.response)?.action !== 'none'
    )
      actOn(incident.id, hooks);
}

// ---------------------------------------------------------------------------
// The bell
// ---------------------------------------------------------------------------

/** The incident on the bell: its kind, and its title worded now as the fallback. */
const word = (incident: { incidentKind: string }) => ({
  kind: incident.incidentKind,
  title: incidentTitle({ kind: incident.incidentKind, title: incident.incidentKind }),
});

/*
 * An asked card (`window` set) and a decision that could not run (`warning`)
 * are read once to a screen reader as they are filed; a decision told that
 * ran stays quiet.
 */
function bell(
  id: string,
  intake: boolean,
  key: keyof (typeof msg)['en'],
  params: Record<string, string | number>,
  type: 'info' | 'warning' = 'info'
): void {
  const title = intake ? 'kindIntake' : 'kindIncident';
  const announce = 'window' in params || type === 'warning';
  useUIStore.getState().addAlert({
    id,
    type,
    title: translate(bellText, title),
    message: (translate as (c: unknown, k: string, p: unknown) => string)(bellText, key, params),
    timestamp: new Date(),
    acknowledged: !announce,
    ...(announce ? { announce: 'polite' as const } : {}),
    copy: { catalog: ALERT_CATALOG, title, message: key, params },
  });
}

export function ringIntake(proposal: PartnerProposal<'intake'>): void {
  bell(`partner-proposal-${proposal.id}`, true, 'bellIntakeProposed', {
    fallingNumber: proposal.facts.fallingNumberS,
    moisture: proposal.facts.moisturePct,
    option: proposal.defaultOptionId,
    window: proposal.windowMinutes,
  });
}

export function ringIntakeDecision(proposal: PartnerProposal<'intake'>, ran: boolean): void {
  bell(
    `partner-decided-${proposal.id}`,
    true,
    ran ? 'bellIntakeDecided' : 'bellIntakeRefused',
    {
      option: proposal.bookedIntake?.optionId ?? proposal.defaultOptionId,
      fallingNumber: proposal.facts.fallingNumberS,
    },
    ran ? 'info' : 'warning'
  );
}

export function ringIncident(proposal: PartnerProposal<'incident'>): void {
  bell(`partner-proposal-${proposal.id}`, false, 'bellIncidentProposed', {
    ...word(proposal.facts),
    option: proposal.defaultOptionId,
    window: proposal.windowMinutes,
  });
}

export function ringIncidentDecision(proposal: PartnerProposal<'incident'>, ran: boolean): void {
  bell(
    `partner-decided-${proposal.id}`,
    false,
    ran ? 'bellIncidentDecided' : 'bellRefused',
    { ...word(proposal.facts), option: proposal.defaultOptionId },
    ran ? 'info' : 'warning'
  );
}
