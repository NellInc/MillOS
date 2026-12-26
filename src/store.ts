/**
 * Main Store - Backwards Compatibility Layer
 *
 * This file maintains backwards compatibility with the old unified store
 * while delegating to the new domain-specific stores.
 *
 * Migration path:
 * 1. Old code can continue using: import { useMillStore } from './store'
 * 2. New code should use: import { useProductionStore, useUIStore, etc } from './stores'
 * 3. Eventually, this file can be deprecated once all components migrate
 */

import { logger } from './utils/logger';
import { deferPlantPublication } from './systems/plantStep';
import { scadaToStoreMetrics } from './scada/SCADABridge';
import {
  getTagById,
  MILL_FEED_TAG_IDS,
  MILL_THROUGHPUT_TAG_ID,
  OPERATION_TAG_IDS,
  PACKER_FEED_TAG_IDS,
  SILO_LEVEL_TAG_IDS,
  TOTAL_POWER_TAG_ID,
  UTILITY_ASSET_TAG_IDS,
  VEHICLE_TAG_IDS,
} from './scada/tagDatabase';
import {
  vehicleTelemetryRegistry,
  type VehicleTelemetrySnapshot,
} from './simulation/vehicles/vehicleTelemetryRegistry';
import type { AlertData, MachineData } from './types';
import type { Alarm, TagValue } from './scada/types';
import { defineMessages, formatFixed, translate } from './i18n';
import { registerAlertCatalog } from './i18n/alertCopy';
import { storeMessages as msg } from './store.messages';

// Re-export everything from the new stores
export {
  useMillStore,
  useGraphicsStore,
  useGameSimulationStore,
  useProductionStore,
  useSafetyStore,
  useUIStore,
  GRAPHICS_PRESETS,
} from './stores';

// Re-export types
export type { GraphicsQuality, GraphicsSettings } from './stores/graphicsStore';

// =========================================================================
// SCADA Integration
// =========================================================================

import { initializeSCADA, peekSCADAService, shutdownSCADA } from './scada/SCADAService';
import { ALARM_STARTUP_WARMUP_MS } from './scada/AlarmManager';
import { useGameSimulationStore, useProductionStore, useUIStore } from './stores';
import {
  getRecalledStock,
  useMaterialFlowStore,
  type MaterialFlowState,
} from './stores/materialFlowStore';
import {
  incidentHoldsMachineWarning,
  useOperationsCampaignStore,
  type UtilityAssetTelemetry,
} from './stores/operationsCampaignStore';
import {
  useBreakdownStore,
  type MaintenanceWorkOrder,
  type PartsInventory,
} from './stores/breakdownStore';
import { getDispatchQualityStatus, useQCLabStore, type QCLabState } from './stores/qcLabStore';
import { getWearConfig, wearHoldsWarning } from './stores/productionStore';
import { useChronicleStore } from './stores/chronicleStore';
import { getSiteDemandKw } from './utils/energyCalculations';
import { bindRollSpeedSetpoints } from './scada/lineRateSetpoint';
import { shallow } from 'zustand/shallow';
import { isWorkplaceReplayActive } from './simulation/workplaceReplayRuntime';
import { isBenchmarkRuntime } from './runtime/runtimeMode';
import {
  machineBaseTemperature,
  storeOwnedLoad,
  tripHasCooledOff,
  unitHasFeed,
} from './simulation/machineLoad';
import { PLANT_SECONDS_PER_GAME_SECOND, plantSecondsForRealSeconds } from './simulation/pace';

/**
 * kg per plant second as t per GAME hour, the clock the HUD, the daily target
 * and the deadlines are read on (src/simulation/pace.ts): three packers at
 * 25 kg/s read 9 t/h, not 270.
 */
const tonnesPerGameHour = (kgPerPlantSecond: number): number =>
  Number.isFinite(kgPerPlantSecond)
    ? (Math.max(0, kgPerPlantSecond) * 3600 * PLANT_SECONDS_PER_GAME_SECOND) / 1000
    : 0;

// Debounced machine state sync to prevent flooding SCADA with updates
let lastMachineSyncTime = 0;
const MACHINE_SYNC_DEBOUNCE_MS = 200;

/**
 * Alert copy for a SCADA alarm, e.g. '<tag>: 8.0 t, at or below the 10.0 t limit'.
 * Working if: count tags read '1 orders' (not '1.0'), a boolean interlock reads
 * 'off, expected on' (not '0.0 ..., below the 0.5 limit'), and the direction
 * says 'at or' because AlarmManager trips on >= and <=.
 */
export function formatAlarmMessage(alarm: Alarm): string {
  if (alarm.type === 'BAD_QUALITY')
    return translate(msg, 'alarmBadQuality', { tag: alarm.tagName });
  const isLow = alarm.type === 'LO' || alarm.type === 'LOLO';
  const dataType = getTagById(alarm.tagId)?.dataType;
  if (dataType === 'BOOL') {
    const on = alarm.value >= 0.5;
    return translate(msg, 'alarmBool', {
      tag: alarm.tagName,
      state: translate(msg, on ? 'alarmOn' : 'alarmOff'),
      expected: translate(msg, isLow ? 'alarmOn' : 'alarmOff'),
    });
  }
  const isInteger = dataType === 'INT16' || dataType === 'INT32';
  const format = (n: number): string =>
    isInteger && Number.isInteger(n) ? formatFixed(n, 0) : formatFixed(n, 1);
  const value = isInteger ? formatFixed(Math.round(alarm.value), 0) : formatFixed(alarm.value, 1);
  const unit = alarm.unit ? ` ${alarm.unit}` : '';
  const direction = translate(msg, isLow ? 'alarmAtOrBelow' : 'alarmAtOrAbove');
  return translate(msg, 'alarmThreshold', {
    tag: alarm.tagName,
    value,
    unit,
    direction,
    threshold: format(alarm.threshold),
  });
}

/** HI/HIHI/LO/LOLO stay SCADA codes; the two worded types translate. */
function scadaAlarmTypeLabel(type: Alarm['type']): string {
  if (type === 'BAD_QUALITY') return translate(msg, 'alarmTypeBadQuality');
  if (type === 'RATE_OF_CHANGE') return translate(msg, 'alarmTypeRateOfChange');
  return type.replaceAll('_', ' ');
}

/*
 * Keyed bell copy for a SCADA alarm, so a standing row (restored with the
 * session) reads in the language active now. The params are the alarm's raw
 * facts; the tag name is looked up again, since tag names follow the language.
 */
const SCADA_ALARM_ALERT_CATALOG = 'store.scadaAlarm';
type ScadaAlarmCopyParams = {
  tagId: string;
  tagName: string;
  type: string;
  value: number;
  threshold: number;
  unit: string;
};
const alarmFromCopy = (p: ScadaAlarmCopyParams): Alarm =>
  ({
    tagId: p.tagId,
    tagName: getTagById(p.tagId)?.name ?? p.tagName,
    type: p.type as Alarm['type'],
    value: p.value,
    threshold: p.threshold,
    ...(p.unit ? { unit: p.unit } : {}),
  }) as Alarm;
// The same functions serve both languages: each translates through `msg`.
const scadaAlarmLines = {
  title: (p: ScadaAlarmCopyParams) =>
    translate(msg, 'scadaAlertTitle', { type: scadaAlarmTypeLabel(p.type as Alarm['type']) }),
  standing: (p: ScadaAlarmCopyParams) => formatAlarmMessage(alarmFromCopy(p)),
  returned: (p: ScadaAlarmCopyParams) =>
    `${formatAlarmMessage(alarmFromCopy(p))} ${translate(msg, 'alarmReturnedToNormal')}`,
};
registerAlertCatalog(
  SCADA_ALARM_ALERT_CATALOG,
  defineMessages({ en: scadaAlarmLines, 'pt-BR': scadaAlarmLines })
);

const scadaAlarmAlertCopy = (alarm: Alarm, returned: boolean): NonNullable<AlertData['copy']> => ({
  catalog: SCADA_ALARM_ALERT_CATALOG,
  title: 'title',
  message: returned ? 'returned' : 'standing',
  params: {
    tagId: alarm.tagId,
    tagName: alarm.tagName,
    type: alarm.type,
    value: alarm.value,
    threshold: alarm.threshold,
    unit: alarm.unit ?? '',
  },
});

/** A SCADA alarm's bell title, message and keyed copy. */
export function scadaAlarmAlert(alarm: Alarm): Pick<AlertData, 'title' | 'message' | 'copy'> {
  return {
    title: translate(msg, 'scadaAlertTitle', { type: scadaAlarmTypeLabel(alarm.type) }),
    message: formatAlarmMessage(alarm),
    copy: scadaAlarmAlertCopy(alarm, false),
  };
}

/** One alert per alarm occurrence: occurrenceCount rises only when the condition re-enters. */
const alarmOccurrenceKey = (alarm: Alarm): string => `${alarm.id}:${alarm.occurrenceCount ?? 1}`;

/**
 * ISA-18.2: an alert whose alarm returned to normal (RTN_UNACK) or cleared
 * stays listed for acknowledgement but stops holding the safety-critical UI;
 * if the condition re-enters, the same alert stands again.
 * Working if the quiet UI lifts when the condition does, while the alert can
 * still be acknowledged.
 */
export function reconcileReturnedAlarmAlerts(
  alerts: readonly AlertData[],
  alarms: readonly Alarm[],
  /** Tags shelved, suppressed or out of service: their conditions are not judged. */
  disposedTagIds: ReadonlySet<string> = new Set()
): Array<{ id: string; returned: boolean; message: string; copy?: AlertData['copy'] }> {
  const alarmById = new Map(alarms.map((alarm) => [alarm.id, alarm]));
  const changes: Array<{
    id: string;
    returned: boolean;
    message: string;
    copy?: AlertData['copy'];
  }> = [];
  for (const alert of alerts) {
    if (!alert.id.startsWith('scada-') || alert.acknowledged) continue;
    const alarm = alarmById.get(alert.id.slice('scada-'.length));
    // A disposition kept across a reload raises no alarm: absent is not returned.
    const tagId = alert.copy?.params?.tagId;
    if (!alarm && typeof tagId === 'string' && disposedTagIds.has(tagId)) continue;
    const standing = !!alarm && alarm.state !== 'RTN_UNACK';
    if (standing === !alert.returnedToNormal) continue;
    changes.push({
      id: alert.id,
      returned: !standing,
      message:
        alarm && standing
          ? formatAlarmMessage(alarm)
          : `${alert.message} ${translate(msg, 'alarmReturnedToNormal')}`,
      // A keyed row swaps its message key too, or the bell would prefer the
      // standing wording over the 'returned to normal' one.
      ...(alarm && standing
        ? { copy: scadaAlarmAlertCopy(alarm, false) }
        : alert.copy
          ? { copy: { ...alert.copy, message: 'returned' } }
          : {}),
    });
  }
  return changes;
}

/**
 * One acknowledgement per plant alarm. An alarm the operator acknowledged in
 * the SCADA panel acknowledges its bell row, and a bell row the operator
 * acknowledged acknowledges its alarm. (An alarm acknowledged after it
 * returned to normal leaves the alarm list, which a removal for any other
 * reason also does, so only the active ACKED state is read back.)
 */
export function bellRowsAcknowledgedInScada(
  alerts: readonly AlertData[],
  alarms: readonly Alarm[]
): string[] {
  const acked = new Set(alarms.filter((alarm) => alarm.state === 'ACKED').map((alarm) => alarm.id));
  return alerts
    .filter(
      (alert) =>
        alert.id.startsWith('scada-') &&
        !alert.acknowledged &&
        acked.has(alert.id.slice('scada-'.length))
    )
    .map((alert) => alert.id);
}

export function alarmsAcknowledgedFromBell(
  previous: readonly AlertData[],
  next: readonly AlertData[]
): string[] {
  const wasAcked = new Map(previous.map((alert) => [alert.id, alert.acknowledged]));
  return next
    .filter(
      (alert) =>
        alert.id.startsWith('scada-') && alert.acknowledged && wasAcked.get(alert.id) === false
    )
    .map((alert) => alert.id.slice('scada-'.length));
}

/**
 * Whether an alarm rings the HUD bell. The bell carries what the player must
 * act on, which is a matter of consequence, not of priority alone: every alarm
 * on a people or plant tag rings (a MEDIUM warning band is the step before a
 * trip the player can still head off), as does anything HIGH or CRITICAL (a tag
 * with no authored consequence keeps the threshold mapping). A process alarm
 * stays on the SCADA panel (tagDatabase.ts, alarm rationalisation).
 */
export function bellAnnunciates(alarm: Pick<Alarm, 'priority' | 'tagId'>): boolean {
  if (alarm.priority === 'CRITICAL' || alarm.priority === 'HIGH') return true;
  const consequence = getTagById(alarm.tagId)?.consequence;
  return consequence === 'people' || consequence === 'plant';
}

/**
 * Choose the SCADA alarms to raise as UI alerts. `announced` remembers the
 * occurrences already alerted, so an alert the operator dismissed (or that the
 * 10-slot alert list evicted) stays gone while that occurrence stands. Keys of
 * occurrences no longer active are pruned, so a new occurrence alerts again.
 * Working if: X on a SCADA alert sticks, and the next truck visit re-alerts.
 */
export function selectSCADAAlarmsToAlert(
  alarms: readonly Alarm[],
  existingAlertIds: ReadonlySet<string>,
  announced: Set<string>,
  limit = 3
): Alarm[] {
  const current = new Set(alarms.map(alarmOccurrenceKey));
  announced.forEach((key) => {
    if (!current.has(key)) announced.delete(key);
  });

  const toAlert: Alarm[] = [];
  alarms.forEach((alarm) => {
    if (!bellAnnunciates(alarm)) return;
    if (alarm.state !== 'UNACK') return;
    const key = alarmOccurrenceKey(alarm);
    if (announced.has(key)) return;
    if (existingAlertIds.has(`scada-${alarm.id}`)) {
      // Already on screen: this occurrence counts as announced.
      announced.add(key);
      return;
    }
    // Over the per-notify limit: left unannounced so a later notify sends it.
    if (toAlert.length >= limit) return;
    announced.add(key);
    toAlert.push(alarm);
  });
  return toAlert;
}

// The one machine-load formula, shared with the offline machine model.
export { storeOwnedLoad };

export function buildOperationalTelemetry(
  flow: MaterialFlowState,
  parts: PartsInventory,
  qcLab: QCLabState,
  workOrders: MaintenanceWorkOrder[] = [],
  utilityAssets: readonly UtilityAssetTelemetry[] = [],
  vehicleTelemetry: readonly VehicleTelemetrySnapshot[] = [],
  /** Billed site demand (kW), the Energy dashboard's headline; omitted, the tag is not published. */
  siteDemandKw?: number
): Record<string, number> {
  let totalInventoryKg = 0;
  let rawInventoryKg = 0;
  let finishedGoodsKg = 0;

  flow.machineBuffers.forEach((buffer) => {
    buffer.inputBuffer.forEach((material) => {
      totalInventoryKg += material.amount;
    });
    buffer.outputBuffer.forEach((material) => {
      totalInventoryKg += material.amount;
    });
    if (buffer.machineType === 'silo') {
      rawInventoryKg += buffer.outputBuffer
        .filter((material) => material.type === 'wheat_grain' || material.type === 'corn_grain')
        .reduce((sum, material) => sum + material.amount, 0);
    }
    if (buffer.machineType === 'packer') {
      finishedGoodsKg += buffer.outputBuffer
        .filter((material) => material.type === 'flour' || material.type === 'semolina')
        .reduce((sum, material) => sum + material.amount, 0);
    }
  });

  const inTransitKg = flow.network.segments.reduce((sum, segment) => sum + segment.currentLoad, 0);
  const inProcessKg = Math.max(
    0,
    totalInventoryKg - rawInventoryKg - finishedGoodsKg + inTransitKg
  );
  let lastReceiving: MaterialFlowState['manifests'][number] | undefined;
  let lastShipping: MaterialFlowState['manifests'][number] | undefined;
  for (let index = flow.manifests.length - 1; index >= 0; index -= 1) {
    const manifest = flow.manifests[index];
    if (!lastReceiving && manifest.kind === 'receiving') lastReceiving = manifest;
    if (!lastShipping && manifest.kind === 'shipping') lastShipping = manifest;
    if (lastReceiving && lastShipping) break;
  }
  const partsStock = Object.values(parts).reduce((sum, count) => sum + count, 0);
  const activeQualityHolds = flow.productionBatches.filter(
    (batch) => batch.disposition === 'hold' && batch.availableKg > 0
  ).length;
  // Recalled product is scrapped when it is recalled or packed, so a recalled
  // batch is unresolved only while it still holds mass or its recalled lots
  // are still in the plant. Counting every recall ever made held the HI alarm
  // for the rest of the session.
  const recalledStock = getRecalledStock(flow);
  const recalledBatches = flow.productionBatches.filter(
    (batch) =>
      batch.disposition === 'recalled' &&
      (batch.availableKg > 0 ||
        batch.sourceContributions.some((source) => recalledStock.lotIds.has(source.lotId)))
  ).length;
  const openWorkOrders = workOrders.filter(
    (workOrder) => workOrder.phase !== 'returned_to_service'
  );

  const values: Record<string, number> = {
    [OPERATION_TAG_IDS.rawInventory]: rawInventoryKg / 1000,
    [OPERATION_TAG_IDS.inProcess]: inProcessKg / 1000,
    [OPERATION_TAG_IDS.finishedGoods]: finishedGoodsKg / 1000,
    [OPERATION_TAG_IDS.packerFlow]: tonnesPerGameHour(flow.currentPackerFlowRate),
    [OPERATION_TAG_IDS.materialBalanceError]: flow.getMaterialBalance().errorKg,
    [OPERATION_TAG_IDS.lastReceiving]: (lastReceiving?.actualKg ?? 0) / 1000,
    [OPERATION_TAG_IDS.lastShipping]: (lastShipping?.actualKg ?? 0) / 1000,
    [OPERATION_TAG_IDS.partsStock]: partsStock,
    [OPERATION_TAG_IDS.shippingReleased]: getDispatchQualityStatus(qcLab, flow.productionBatches)
      .released
      ? 1
      : 0,
    [OPERATION_TAG_IDS.activeQualityHolds]: activeQualityHolds,
    [OPERATION_TAG_IDS.recalledBatches]: recalledBatches,
    [OPERATION_TAG_IDS.openWorkOrders]: openWorkOrders.length,
    [OPERATION_TAG_IDS.maintenanceDowntime]: openWorkOrders.reduce(
      (sum, workOrder) => sum + workOrder.downtimeSeconds,
      0
    ),
  };

  // Each mill's feed is the grain its rolls processed in the material model
  // over the last few plant seconds, so the Machine Inspector and its trend say
  // what the mill is doing; the combined tag is their sum.
  let millThroughputTph = 0;
  Object.entries(MILL_FEED_TAG_IDS).forEach(([machineId, tagId]) => {
    const feedTph = tonnesPerGameHour(flow.getMachineFeedRate?.(machineId) ?? 0);
    values[tagId] = feedTph;
    millThroughputTph += feedTph;
  });
  values[MILL_THROUGHPUT_TAG_ID] = millThroughputTph;
  // Each silo's level: its stock as a share of its capacity.
  Object.entries(SILO_LEVEL_TAG_IDS).forEach(([machineId, tagId]) => {
    const silo = flow.machineBuffers.get(machineId);
    if (!silo || !(silo.outputCapacity > 0)) return;
    const stockKg = silo.outputBuffer.reduce((sum, material) => sum + material.amount, 0);
    values[tagId] = Math.max(0, Math.min(100, (stockKg / silo.outputCapacity) * 100));
  });
  // Each packing line's feed, on the same window: the three sum to packer flow.
  Object.entries(PACKER_FEED_TAG_IDS).forEach(([machineId, tagId]) => {
    values[tagId] = tonnesPerGameHour(flow.getMachineFeedRate?.(machineId) ?? 0);
  });
  if (siteDemandKw !== undefined && Number.isFinite(siteDemandKw))
    values[TOTAL_POWER_TAG_ID] = Math.max(0, siteDemandKw);

  utilityAssets.forEach((asset) => {
    const tagIds = UTILITY_ASSET_TAG_IDS[asset.id];
    if (!tagIds) return;
    values[tagIds.level] = Math.round(asset.levelPercent * 100) / 100;
    values[tagIds.temperature] = asset.temperatureC;
    values[tagIds.pressure] = asset.pressureBar;
  });

  const phaseCodes: Readonly<Record<string, number>> = {
    idle: 0,
    carrying: 1,
    aligning: 2,
    lowering: 3,
    engaging: 4,
    lifting: 5,
    releasing: 6,
    retracting: 7,
    complete: 8,
    entering: 10,
    slowing: 11,
    turning_in: 12,
    straightening: 13,
    positioning: 14,
    stopping_to_back: 15,
    backing: 16,
    final_adjustment: 17,
    docked: 18,
    preparing_to_leave: 19,
    pulling_out: 20,
    turning_out: 21,
    accelerating: 22,
    leaving: 23,
    'parking-brake': 24,
    chocking: 25,
    'dock-locking': 26,
    'leveler-deploying': 27,
    'door-opening': 28,
    transfer: 29,
    'door-closing': 30,
    'leveler-stowing': 31,
    'dock-unlocking': 32,
    unchocking: 33,
    'departure-ready': 34,
  };
  const stopCodes: Readonly<Record<string, number>> = {
    none: 0,
    'simulation-paused': 1,
    'emergency-stop': 2,
    'route-blocked': 3,
    'vehicle-yield': 4,
    'crossing-reservation': 5,
    'logistics-interlock': 6,
    'load-operation': 7,
    'safety-hold': 8,
    scheduled: 9,
    'vehicle-queue': 10,
    'pedestrian-yield': 11,
  };
  vehicleTelemetry.forEach((vehicle) => {
    const tagIds = VEHICLE_TAG_IDS[vehicle.id as keyof typeof VEHICLE_TAG_IDS];
    if (!tagIds) return;
    values[tagIds.speed] = Math.abs(vehicle.speedMps) * (vehicle.type === 'truck' ? 3.6 : 1);
    values[tagIds.steeringOrArticulation] =
      (vehicle.type === 'truck' ? vehicle.articulationRadians : vehicle.steeringRadians) *
      (180 / Math.PI);
    values[tagIds.phase] = phaseCodes[vehicle.phase] ?? 0;
    values[tagIds.interlock] =
      vehicle.type === 'truck'
        ? Number(vehicle.transferReady)
        : (stopCodes[vehicle.stopReason] ?? 0);
  });

  return values;
}

/**
 * The site demand the campaign bills (UnifiedGameTick, tickCampaign) and the
 * Energy dashboard shows: machines and facility load, times the Chronicle and
 * incident energy multipliers.
 */
function billedSiteDemandKw(): number {
  const game = useGameSimulationStore.getState();
  const campaign = useOperationsCampaignStore.getState();
  const wheatRecipe = campaign.getActiveProductionPlan()?.sourceMaterial === 'wheat_grain';
  return (
    getSiteDemandKw(
      useProductionStore.getState().machines,
      game.gameTime,
      game.emergencyActive,
      // The bill's above-100% penalty (machineLoad lineOverdrive), as UnifiedGameTick bills it.
      useProductionStore.getState().productionSpeed
    ) *
    useChronicleStore.getState().getEffect(wheatRecipe).energyMultiplier *
    campaign.getIncidentEffect().energyMultiplier
  );
}

/** The plant values the SCADA bridge publishes now, read from the live stores. */
export function currentOperationalTelemetry(): Record<string, number> {
  return buildOperationalTelemetry(
    useMaterialFlowStore.getState(),
    useBreakdownStore.getState().partsInventory,
    useQCLabStore.getState().qcLab,
    useBreakdownStore.getState().workOrders,
    useOperationsCampaignStore.getState().utilityAssets,
    vehicleTelemetryRegistry.getAll(),
    billedSiteDemandKw()
  );
}

/**
 * Initialize SCADA system with bidirectional store synchronization.
 *
 * This creates a live connection between:
 * - Zustand store machine states → SCADA simulation adapter
 * - SCADA alarms → Store alerts (for UI notifications)
 * - SCADA critical state → Emergency overlay
 *
 * Call this once at app startup (in App.tsx useEffect).
 */
export function initializeSCADASync(): () => void {
  logger.info('[SCADA Sync] Initializing bidirectional store integration...');

  // Track cleanup functions - accessible from both success and error paths
  const cleanupFunctions: Array<() => void> = [];
  let scadaInitialized = false;
  let initCancelled = false;
  let startedService: Awaited<ReturnType<typeof initializeSCADA>> | null = null;

  // Initialize SCADA service asynchronously
  void initializeSCADA()
    .then(async (service) => {
      // Component unmounted before init finished
      if (initCancelled) {
        if (peekSCADAService() === service) {
          await shutdownSCADA();
        } else {
          await service.stop();
        }
        return;
      }

      logger.info('[SCADA Sync] Service connected, setting up sync...');
      startedService = service;
      scadaInitialized = true;

      // 1. STORE → SCADA: Sync machine states to simulation adapter
      // This ensures SCADA values reflect machine operational status
      // PERFORMANCE FIX: Use selector that returns stable reference (machines array)
      // and let the shallow comparison check if individual machine objects changed
      const pushMachineStates = (machines: MachineData[]): void => {
        lastMachineSyncTime = Date.now();
        if (machines.length === 0) return;
        const machineStates = machines.map((m) => ({
          id: m.id,
          status: m.status,
          metrics: {
            load: m.metrics?.load ?? 50,
            rpm: m.metrics?.rpm ?? 450,
          },
        }));
        service.updateMachineStates(machineStates);
      };
      // A change inside the debounce window schedules one trailing push, so
      // the last status change of a burst still reaches SCADA.
      let trailingMachineSync: ReturnType<typeof setTimeout> | null = null;
      const syncMachinesAfterStep = () => {
        if (deferPlantPublication(syncMachinesAfterStep)) return;
        const machines = useProductionStore.getState().machines;
        const elapsed = Date.now() - lastMachineSyncTime;
        if (elapsed < MACHINE_SYNC_DEBOUNCE_MS) {
          if (trailingMachineSync === null) {
            trailingMachineSync = setTimeout(() => {
              trailingMachineSync = null;
              pushMachineStates(useProductionStore.getState().machines);
            }, MACHINE_SYNC_DEBOUNCE_MS - elapsed);
          }
          return;
        }
        if (trailingMachineSync !== null) {
          clearTimeout(trailingMachineSync);
          trailingMachineSync = null;
        }
        pushMachineStates(machines);
      };
      const unsubMachines = useProductionStore.subscribe(
        (state) => state.machines,
        syncMachinesAfterStep,
        { fireImmediately: true, equalityFn: shallow }
      );
      cleanupFunctions.push(unsubMachines, () => {
        if (trailingMachineSync !== null) {
          clearTimeout(trailingMachineSync);
          trailingMachineSync = null;
        }
      });

      // 2. STORE -> SCADA: publish the conserved material ledger that drives
      // conveyors and truck manifests. The adapter samples these values into
      // history, so overview cards, trends and alarms share one source.
      let operationalSignature = '';
      const syncOperationalTelemetry = (): void => {
        if (deferPlantPublication(syncOperationalTelemetry)) return;
        const values = currentOperationalTelemetry();
        const nextSignature = Object.values(values)
          .map((value) => value.toFixed(3))
          .join(':');
        if (nextSignature === operationalSignature) return;
        operationalSignature = nextSignature;
        service.updateOperationalValues(values);
      };
      const unsubMaterialFlow = useMaterialFlowStore.subscribe(syncOperationalTelemetry);
      const unsubMaintenance = useBreakdownStore.subscribe(syncOperationalTelemetry);
      const unsubQuality = useQCLabStore.subscribe(
        (state) => state.qcLab,
        syncOperationalTelemetry,
        { fireImmediately: true }
      );
      const unsubUtilityAssets = useOperationsCampaignStore.subscribe(syncOperationalTelemetry);
      syncOperationalTelemetry();
      // A stopped line writes the material store once and then stays silent
      // while its feed window drains to zero, so the bridge also samples at the
      // adapter's 1 Hz. The signature check keeps an unchanged plant quiet.
      const operationalPulse = setInterval(syncOperationalTelemetry, 1000);
      cleanupFunctions.push(
        unsubMaterialFlow,
        unsubMaintenance,
        unsubQuality,
        unsubUtilityAssets,
        () => clearInterval(operationalPulse)
      );

      // 2a. STORE <-> SCADA: the mills' roll-speed setpoints are the line rate
      // (lineRateSetpoint.ts, plan item 7.5). Not bound in benchmarks.
      cleanupFunctions.push(bindRollSpeedSetpoints(service));

      // 2b. STORE -> SCADA: while the control-network incident is open, the
      // simulation serves a seeded subset of tags UNCERTAIN, holding their last
      // value, as the incident's history note says; it lets go on resolve.
      // Benchmarks are not play and never degrade.
      let networkKey: string | null = null;
      const syncNetworkDegradation = (): void => {
        if (deferPlantPublication(syncNetworkDegradation)) return;
        const key = isBenchmarkRuntime()
          ? null
          : (useOperationsCampaignStore
              .getState()
              .incidents.find(
                (incident) =>
                  incident.kind === 'control_network_degraded' && incident.phase !== 'resolved'
              )?.id ?? null);
        if (key === networkKey) return;
        networkKey = key;
        service.setNetworkDegradation(key);
      };
      syncNetworkDegradation();
      cleanupFunctions.push(useOperationsCampaignStore.subscribe(syncNetworkDegradation), () => {
        // The service can outlive this sync: never leave it holding a closed incident.
        if (networkKey !== null) service.setNetworkDegradation(null);
        networkKey = null;
      });

      // 3. SCADA → STORE: Sync critical alarms to alerts
      // This displays SCADA alarms in the main UI alert system
      const announcedAlarmOccurrences = new Set<string>();
      // A reload restores the bell, but a fresh AlarmManager raises nothing
      // during its warm-up. Until that has passed (with a sample to spare), an
      // alarm missing from the list is not yet known to have returned, so a
      // restored standing row keeps its wording and raise time.
      const alarmSettleMs = ALARM_STARTUP_WARMUP_MS + 2000;
      const alarmSyncStartedAt = Date.now();
      const reconcileAlarmAlerts = (alarms: readonly Alarm[]): void => {
        const uiStore = useUIStore.getState();
        const settled = Date.now() - alarmSyncStartedAt >= alarmSettleMs;
        const listed = new Set(alarms.map((alarm) => `scada-${alarm.id}`));
        bellRowsAcknowledgedInScada(uiStore.alerts, alarms).forEach((id) =>
          uiStore.acknowledgeAlert(id)
        );
        const disposedTagIds = new Set(
          (service.getSuppressedAlarms?.() ?? []).map((suppression) => suppression.tagId)
        );
        reconcileReturnedAlarmAlerts(useUIStore.getState().alerts, alarms, disposedTagIds).forEach(
          (change) => {
            if (!settled && change.returned && !listed.has(change.id)) return;
            uiStore.setAlertReturnedToNormal(
              change.id,
              change.returned,
              change.message,
              change.copy
            );
          }
        );
      };
      // Nothing may be notified once the warm-up ends; look again then.
      const alarmSettleCheck = setTimeout(() => {
        if (!isWorkplaceReplayActive()) reconcileAlarmAlerts(service.getActiveAlarms());
      }, alarmSettleMs);
      cleanupFunctions.push(() => clearTimeout(alarmSettleCheck));
      const unsubAlarms = service.subscribeToAlarms((alarms) => {
        if (isWorkplaceReplayActive()) return;
        const uiStore = useUIStore.getState();

        // New critical/high occurrences only (3 per notify); dismissed ones stay dismissed.
        const existingAlertIds = new Set(uiStore.alerts.map((a) => a.id));

        reconcileAlarmAlerts(alarms);

        selectSCADAAlarmsToAlert(alarms, existingAlertIds, announcedAlarmOccurrences).forEach(
          (alarm) => {
            uiStore.addAlert({
              id: `scada-${alarm.id}`,
              type: alarm.priority === 'CRITICAL' ? 'critical' : 'warning',
              ...scadaAlarmAlert(alarm),
              timestamp: new Date(alarm.lastOccurrenceAt ?? alarm.timestamp),
              machineId: alarm.machineId,
              acknowledged: false,
            });
          }
        );
      });
      cleanupFunctions.push(unsubAlarms);
      // The bell's acknowledgement of a SCADA row acknowledges the alarm too.
      const unsubBellAcks = useUIStore.subscribe((state, previous) => {
        if (state.alerts === previous.alerts || isWorkplaceReplayActive()) return;
        alarmsAcknowledgedFromBell(previous.alerts, state.alerts).forEach((alarmId) =>
          // The SCADA panel shows it as "Acknowledged by {who}".
          service.acknowledgeAlarm(alarmId, translate(msg, 'bellControlSource'))
        );
      });
      cleanupFunctions.push(unsubBellAcks);

      // 4. SCADA → STORE: Sync real machine metrics for visualization
      // Throttled to 1Hz to avoid extra renders.
      // Throughput is deliberately NOT derived from SCADA here: UnifiedGameTick
      // computes it from the packer mass flow, the single authority SCADA shares.
      // PERFORMANCE FIX: Use batch updates to prevent multiple re-renders per second
      let lastMachineUpdate = 0;
      // MQTT and WebSocket send individual transmitters. Join them before
      // throttling, for at most two bridge periods on this connection. Use
      // local arrival time: the instruments need not share a wall clock.
      const pending = new Map<string, { value: TagValue; received: number }>();
      let trailing: ReturnType<typeof setTimeout> | undefined;
      let connectionStarted: number | undefined;
      const resetSamples = () => {
        pending.clear();
        clearTimeout(trailing);
        trailing = undefined;
        lastMachineUpdate = 0;
      };
      const syncMachines = (valueMap: Map<string, TagValue>, storeOwnsStatus: boolean) => {
        const now = Date.now();
        // Load eases on plant time (10% per plant second, the authored 1 Hz
        // step at standard pace): it drives wear and the energy bill, which
        // run on game time, so it holds while paused and keeps pace with 4x.
        // The first sample adds nothing (the offline model owned load until
        // it); a gap longer than two samples (hidden tab) counts as one, as
        // the game clock resyncs rather than catching up.
        const sampleRealSeconds =
          lastMachineUpdate === 0
            ? 0
            : now - lastMachineUpdate <= 2000
              ? (now - lastMachineUpdate) / 1000
              : 1;
        lastMachineUpdate = now;
        const loadEase =
          1 -
          Math.pow(
            0.9,
            plantSecondsForRealSeconds(
              sampleRealSeconds,
              useGameSimulationStore.getState().gameSpeed
            )
          );

        const store = useProductionStore.getState();
        const machines = store.machines;
        if (machines.length === 0) return;

        const flow = useMaterialFlowStore.getState();
        const alarms = service.getActiveAlarms();
        // In simulation mode the store is the status authority and the adapter
        // only mirrors it: a stopped machine reads 0 RPM, trips LOLO, and
        // writing that alarm back as 'critical' would strand the machine.
        // The control-network incident degrades the SCADA view (panel, alarms,
        // history), not the plant the store owns in simulation mode: a held
        // reading gives way here to the simulation's own figure, so a tripped
        // unit whose temperature is held still cools and comes back while the
        // incident runs. Live mode has no such figure and keeps what it reads.
        if (storeOwnsStatus)
          for (const value of service.getNetworkHeldProcessValues?.() ?? [])
            valueMap.set(value.tagId, value);
        // 'warning' is a running state: a facility stop keeps a trip down.
        const stopHolds = useGameSimulationStore.getState().emergencyActive;
        const breakdowns = useBreakdownStore.getState();
        // A connection Apply resets the AlarmManager and connects again, which
        // starts a fresh warm-up: settle against the later of the two.
        const alarmsSettled =
          now -
            Math.max(alarmSyncStartedAt, service.getConnectionStatus?.().lastConnectTime ?? 0) >=
          alarmSettleMs;

        // Collect all updates first, then apply as a single store write.
        const metricsByMachineId = new Map<string, Partial<MachineData['metrics']>>();
        const statusByMachineId = new Map<string, MachineData['status']>();
        const consumed = new Set<string>();
        let hasAnyChanges = false;

        machines.forEach((machine) => {
          const sync = scadaToStoreMetrics(machine.id, valueMap, alarms, machine.name);
          if (!sync) return;
          if (!storeOwnsStatus && sync.hasGoodConditionData) consumed.add(machine.id);
          // The simulation adapter derives mill feed from the load the store
          // pushed it (writing that back pins mills at 100%), and its silo
          // level is a fixed synthetic baseline. The store keeps owning load,
          // as it does offline.
          if (storeOwnsStatus) {
            sync.metrics.load = storeOwnedLoad(
              machine,
              store.productionSpeed,
              loadEase,
              unitHasFeed(machine, flow)
            );
          }

          if (sync.metrics && Object.keys(sync.metrics).length > 0) {
            const nextMetrics: Partial<MachineData['metrics']> = {};
            (Object.keys(sync.metrics) as Array<keyof typeof sync.metrics>).forEach((k) => {
              const nextValue = sync.metrics[k];
              if (typeof nextValue !== 'number' || !Number.isFinite(nextValue)) return;
              if (machine.metrics[k] !== nextValue) {
                (nextMetrics as Record<string, number>)[k] = nextValue;
              }
            });
            if (Object.keys(nextMetrics).length > 0) {
              metricsByMachineId.set(machine.id, nextMetrics);
              hasAnyChanges = true;
            }
          }

          // The offline model is off while SCADA is live, so the store lifts a
          // metric-only trip here as that model does, on the adapter's reading
          // (a stopped mill cools toward ambient). A wear breakdown or an open
          // repair is cleared by maintenance, and a facility stop holds it.
          if (
            storeOwnsStatus &&
            !stopHolds &&
            machine.status === 'critical' &&
            (machine.metrics.wear ?? 0) < getWearConfig(machine.type).breakdownThreshold &&
            !breakdowns.getBreakdownForMachine(machine.id) &&
            tripHasCooledOff(
              machine.type,
              sync.metrics.temperature ?? machine.metrics.temperature,
              sync.metrics.vibration ?? machine.metrics.vibration
            )
          ) {
            statusByMachineId.set(machine.id, 'warning');
            hasAnyChanges = true;
          }

          // Live mode: SCADA may only escalate a running machine. It never
          // writes its rpm echo ('running'/'idle') or overrides a game-held
          // 'idle' or 'critical'.
          if (
            !storeOwnsStatus &&
            sync.status &&
            sync.status !== machine.status &&
            (machine.status === 'running' || machine.status === 'warning') &&
            (sync.status === 'warning' || sync.status === 'critical')
          ) {
            statusByMachineId.set(machine.id, sync.status);
            hasAnyChanges = true;
          } else if (!storeOwnsStatus && alarmsSettled && sync.hasGoodConditionData) {
            // ...and once no standing alarm on the unit justifies its status,
            // it steps back down, one step per sample: a cooled 'critical' to
            // 'warning' (as a metric-only trip does), then 'warning' to
            // 'running' on the plant's own rule, which the game tick applies
            // only when it owns status. A wear breakdown, an open repair or a
            // facility stop holds a trip; wear or an open incident a warning.
            // Until the warm-up has passed an empty alarm list is not a return.
            const temperature = sync.metrics.temperature ?? machine.metrics.temperature;
            const vibration = sync.metrics.vibration ?? machine.metrics.vibration;
            // As offline: 3 C above the unit's own running temperature.
            const recoveryTemperature = Math.max(
              55,
              machineBaseTemperature(machine.type) +
                ((sync.metrics.load ?? machine.metrics.load ?? 0) / 100) * 20 +
                3
            );
            if (
              machine.status === 'critical' &&
              sync.status !== 'critical' &&
              !stopHolds &&
              (machine.metrics.wear ?? 0) < getWearConfig(machine.type).breakdownThreshold &&
              !breakdowns.getBreakdownForMachine(machine.id) &&
              tripHasCooledOff(machine.type, temperature, vibration)
            ) {
              statusByMachineId.set(machine.id, 'warning');
              hasAnyChanges = true;
            } else if (
              machine.status === 'warning' &&
              sync.status !== 'warning' &&
              sync.status !== 'critical' &&
              temperature < recoveryTemperature &&
              vibration < 3.5 &&
              !wearHoldsWarning(machine) &&
              !incidentHoldsMachineWarning(machine.id)
            ) {
              statusByMachineId.set(machine.id, 'running');
              hasAnyChanges = true;
            }
          }
        });

        // One complete set proves at most one recovery step. A later feed
        // update alone cannot lift a warning using the same evidence.
        for (const id of pending.keys()) {
          const machineId = getTagById(id)?.machineId;
          if (machineId && consumed.has(machineId)) pending.delete(id);
        }

        if (hasAnyChanges) {
          useProductionStore.setState((state) => ({
            machines: state.machines.map((m) => {
              const statusUpdate = statusByMachineId.get(m.id);
              const metricsUpdate = metricsByMachineId.get(m.id);
              if (!statusUpdate && !metricsUpdate) return m;

              return {
                ...m,
                ...(statusUpdate ? { status: statusUpdate } : null),
                ...(metricsUpdate ? { metrics: { ...m.metrics, ...metricsUpdate } } : null),
              };
            }),
          }));
        }

        if (!store.scadaLive) {
          store.setScadaLive(true);
        }
      };
      const flushLive = () => {
        clearTimeout(trailing);
        trailing = undefined;
        if (
          isWorkplaceReplayActive() ||
          !service.getState().connected ||
          service.getConnectionStatus?.().lastConnectTime !== connectionStarted
        ) {
          resetSamples();
          return;
        }
        const now = Date.now();
        const snapshot = new Map<string, TagValue>();
        for (const [id, sample] of pending) {
          if (now - sample.received > 2000 || now < sample.received) pending.delete(id);
          else snapshot.set(id, sample.value);
        }
        if (snapshot.size) syncMachines(snapshot, false);
      };
      const unsubValueSync = service.subscribeToValues((values) => {
        if (!values.length || isWorkplaceReplayActive()) {
          resetSamples();
          return;
        }
        const now = Date.now();
        const mode = service.getMode?.() ?? service.getState().mode;
        // A hybrid fallback mirrors this plant. Its stopped RPM alarms cannot
        // take ownership of the status that caused those readings.
        const source = mode === 'hybrid' ? service.getReadingSource() : mode;
        if (source === 'disconnected') {
          resetSamples();
          return;
        }
        if (source === 'simulation') {
          if (pending.size || trailing !== undefined) resetSamples();
          if (now - lastMachineUpdate >= 1000)
            syncMachines(new Map(values.map((v) => [v.tagId, v])), true);
          return;
        }
        const connectedAt = service.getConnectionStatus?.().lastConnectTime;
        if (connectedAt !== connectionStarted) {
          resetSamples();
          connectionStarted = connectedAt;
        }
        for (const value of values) pending.set(value.tagId, { value, received: now });
        const remaining = 1000 - (now - lastMachineUpdate);
        if (remaining <= 0 || remaining > 1000) flushLive();
        else trailing ??= setTimeout(flushLive, remaining);
      });
      cleanupFunctions.push(unsubValueSync, resetSamples);

      // A connection Apply whose adapter never connects, or a live link that
      // drops, stops every sample without publishing anything. scadaLive must
      // then fall, or the offline machine model stays off and the plant's
      // metrics freeze for the session. The first sample after recovery sets
      // it again. This reads the adapter's link state, not sample age: a
      // healthy REST poll or an on-change broker can be quiet for a minute.
      const liveWatchdog = setInterval(() => {
        const production = useProductionStore.getState();
        if (production.scadaLive && !service.getState().connected) {
          resetSamples();
          production.setScadaLive(false);
        }
      }, 1000);
      cleanupFunctions.push(() => clearInterval(liveWatchdog));

      logger.info('[SCADA Sync] Bidirectional sync established');
    })
    .catch((error) => {
      logger.error('[SCADA Sync] Failed to initialize:', error);
      // Set error state in store to notify the app
      useUIStore.setState({ scadaSyncError: true });
    });

  // Return cleanup function that handles both success and error cases
  return () => {
    logger.info('[SCADA Sync] Shutting down...');
    initCancelled = true;
    // Clean up any subscriptions that were created before error
    cleanupFunctions.forEach((fn) => {
      try {
        fn();
      } catch (cleanupError) {
        logger.error('[SCADA Sync] Error during cleanup:', cleanupError);
      }
    });
    // Only shutdown SCADA if this session still owns the active singleton.
    // A rapid off/on toggle may have installed a newer service while init ran.
    if (scadaInitialized && startedService && peekSCADAService() === startedService) {
      try {
        shutdownSCADA();
      } catch (shutdownError) {
        logger.error('[SCADA Sync] Error during SCADA shutdown:', shutdownError);
      }
    }

    // Mark SCADA as offline in store
    try {
      useProductionStore.getState().setScadaLive(false);
    } catch {
      // ignore store teardown errors
    }
  };
}
