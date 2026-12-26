/**
 * PredictiveMaintenancePanel Component
 *
 * UI panel showing:
 * - Active predictions (machines predicted to fail)
 * - Parts inventory status
 * - Maintenance schedule
 */

import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Wrench,
  Package,
  Calendar,
  CheckCircle,
  Clock,
  TrendingUp,
  Play,
  ClipboardCheck,
  RotateCcw,
  Focus,
} from 'lucide-react';
import {
  breakdownDescription,
  MAINTENANCE_PART_PRIORITY,
  missingPartsForOrder,
  predictionMinutesLeft,
  servicePart,
  serviceUnderWay,
  useBreakdownStore,
  type PredictiveAlert,
} from '../../stores/breakdownStore';
import {
  beginUnitService,
  bookUnitServiceForQuiet,
  serviceAwaitingCrew,
  unitServiceMinutes,
} from '../../systems/unitService';
import { selectRestartPending, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { minimumServiceWear, useProductionStore } from '../../stores/productionStore';
import { useUIStore } from '../../stores/uiStore';
import { recordOperatorAction } from '../../stores/operationsCampaignStore';
import { capitalizeIn, formatFixed, translate, useLocale, useT } from '../../i18n';
import { alertText, registerAlertCatalog } from '../../i18n/alertCopy';
import { predictiveMaintenancePanelMessages } from './PredictiveMaintenancePanel.messages';
import { machineInspectorMessages } from '../ui-new/sidebar/MachineInspector.messages';
import { useCrewAway } from '../ui-new/widgets/useCrewAway';
import { productionStoreMessages } from '../../stores/productionStore.messages';
import { failureWindow } from '../../systems/unsettledRuntime';
import { LearningNote } from '../knowledge/LearningNote';

const messages = predictiveMaintenancePanelMessages;
// Lets the bell re-word this panel's notice after a language switch.
const ALERT_CATALOG = 'predictive-maintenance';
registerAlertCatalog(ALERT_CATALOG, messages);

const formatDowntime = (downtimeSeconds: number): string => {
  const s = Number.isFinite(downtimeSeconds) ? Math.max(0, Math.round(downtimeSeconds)) : 0;
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Each action here removes or replaces the control that was pressed. This
 * moves focus, after the commit that does so, to whatever `resolve` returns,
 * so a keyboard user is never dropped on <body>. Call it only for an action
 * that changed state: a call with no re-render would fire on a later one.
 * Working if focus stays in the section the player was working in.
 */
const useFocusAfterAction = () => {
  const pending = useRef<(() => HTMLElement | null | undefined) | null>(null);
  useEffect(() => {
    const resolve = pending.current;
    if (!resolve) return;
    pending.current = null;
    resolve()?.focus();
  });
  return (resolve: () => HTMLElement | null | undefined) => {
    pending.current = resolve;
  };
};

/**
 * The plant also removes controls: the tick closes a restarted work order, a
 * breakdown closes the open prediction, a service elsewhere closes a booking.
 * When the control a keyboard user rests on goes that way, focus moves to
 * `fallback` instead of <body>. Spread the handlers on the section's root.
 * Working if focus stays in the panel when the plant changes it.
 */
const useFocusRescue = (fallback: () => HTMLElement | null | undefined) => {
  const within = useRef(false);
  useEffect(() => {
    if (!within.current) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    within.current = false;
    fallback()?.focus();
  });
  return {
    onFocus: () => {
      within.current = true;
    },
    onBlur: (event: React.FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) within.current = false;
    },
  };
};

// Parts display with low inventory warning
const PartsInventorySection: React.FC = () => {
  const partsInventory = useBreakdownStore((state) => state.partsInventory);
  const hasLowInventory = useBreakdownStore((state) => state.hasLowInventory());
  const t = useT(messages);

  const parts = [
    { key: 'bearings', label: t('partBearings') },
    { key: 'belts', label: t('partBelts') },
    { key: 'filters', label: t('partFilters') },
    { key: 'motors', label: t('partMotors') },
    { key: 'sensors', label: t('partSensors') },
  ] as const;

  return (
    <div className="millos-card rounded-xl p-3.5">
      <div className="flex items-center gap-2 mb-3">
        <Package className="w-4 h-4 text-cyan-300" aria-hidden="true" />
        <h4 className="text-sm font-semibold text-white">{t('partsInventory')}</h4>
        {hasLowInventory && (
          <span className="text-xs border border-amber-400/35 bg-amber-500/15 text-amber-200 tabular-nums px-2 py-0.5 rounded-full">
            {t('low')}
          </span>
        )}
      </div>
      {/* Tiles wrap rather than truncate, so every part name stays readable
          in the narrow sidebar and in pt-BR. Working if no label is clipped. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
        {parts.map(({ key, label }) => {
          const count = partsInventory[key];
          const isLow = count < 3;
          return (
            <div
              key={key}
              className={`text-center px-1.5 py-2 rounded-xl ${
                isLow ? 'bg-red-500/18 border border-red-400/40' : 'millos-well'
              }`}
            >
              <div
                className={`text-lg font-bold tabular-nums ${isLow ? 'text-red-400' : 'text-slate-200'}`}
              >
                {count}
              </div>
              <div className="text-xs leading-tight text-slate-300 break-words">{label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * A prediction's window as what is left of it on the plant clock. Only this
 * line follows the clock, and only when its whole minute changes, so the list
 * is not re-rendered on every tick.
 */
const PredictionWindow: React.FC<{ alert: PredictiveAlert }> = ({ alert }) => {
  const t = useT(messages);
  const minutesLeft = useGameSimulationStore((state) => {
    const remaining = predictionMinutesLeft(alert, { day: state.gameDay, hour: state.gameTime });
    return Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining - 1e-6)) : 0;
  });
  const span = (minutes: number) =>
    minutes >= 120
      ? t('windowHours', { hours: formatFixed(minutes / 60, 1) })
      : t('windowMinutes', { minutes: formatFixed(minutes, 0) });
  // An unsettled mill's unit fails somewhere in a range; a settled one's window is one figure.
  const range = alert.windowFromWear ? failureWindow(alert.machineId, minutesLeft) : null;
  return (
    <span>
      {minutesLeft <= 0
        ? t('windowPassed')
        : t('estimatedWindow', {
            window: range
              ? t('windowRange', { from: span(range[0]), to: span(range[1]) })
              : span(minutesLeft),
          })}
    </span>
  );
};

/** The least wear a service acts on, for each unit still below it: there it would be refused. */
const useMinimumWearFor = (): ReadonlyMap<string, number> => {
  // `id=minimum` for each unit performMaintenance would refuse as still new.
  // A string keeps the selector stable while wear creeps up every tick.
  const belowMinimum = useProductionStore((state) =>
    state.machines
      .filter((m) => m.status !== 'critical' && (m.metrics.wear ?? 0) < minimumServiceWear(m.type))
      .map((m) => `${m.id}=${minimumServiceWear(m.type)}`)
      .join('|')
  );
  return new Map(
    belowMinimum
      .split('|')
      .filter(Boolean)
      .map((entry) => [entry.split('=')[0], Number(entry.split('=')[1])] as const)
  );
};

// Active predictions list
const PredictionsSection: React.FC<{
  onFocusMachine?: (machineId: string) => void;
}> = ({ onFocusMachine }) => {
  const predictiveAlerts = useBreakdownStore((state) => state.predictiveAlerts);
  const quietPredictiveAlert = useBreakdownStore((state) => state.quietPredictiveAlert);
  const maintenanceSchedule = useBreakdownStore((state) => state.maintenanceSchedule);
  const t = useT(messages);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rescue = useFocusRescue(() => headingRef.current);
  const focusAfter = useFocusAfterAction();
  const focusHeading = () => focusAfter(() => headingRef.current);

  const minimumWearFor = useMinimumWearFor();
  const openAlerts = predictiveAlerts.filter((a) => !a.acknowledged);
  // Booked for the quiet spell, or offline for it now. A line an older save
  // listed starts nothing by itself, so Schedule is still offered over it.
  const isBooked = (machineId: string) =>
    maintenanceSchedule.some(
      (task) =>
        task.machineId === machineId &&
        !task.completed &&
        (task.startWhen === 'quiet' || serviceUnderWay(task))
    );
  // What still wants the player: neither read nor booked.
  const waiting = openAlerts.filter((a) => !a.quieted && !isBooked(a.machineId)).length;
  // The prediction stays open until its service begins, so a unit that fails
  // while the booking waits is still the one that was predicted.
  const schedulePrediction = (alert: PredictiveAlert) => {
    if (!bookUnitServiceForQuiet(alert.machineId)) return;
    recordOperatorAction({ kind: 'maintenanceBooked', machine: alert.machineName });
    focusHeading();
  };

  if (openAlerts.length === 0) {
    return (
      <div className="millos-card rounded-xl p-3.5" {...rescue}>
        <div className="flex items-center gap-2 mb-2">
          <TrendingUp className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <h4
            ref={headingRef}
            tabIndex={-1}
            className="text-sm font-semibold text-slate-200 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {t('predictiveAlerts')}
          </h4>
        </div>
        <div className="flex items-center gap-2 text-emerald-400 text-sm py-2">
          <CheckCircle className="w-4 h-4" aria-hidden="true" />
          <span>{t('noPredictedFailures')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="millos-card rounded-xl p-3.5" {...rescue}>
      <div className="flex items-center gap-2 mb-3">
        <AlertTriangle
          className={`w-4 h-4 ${waiting > 0 ? 'text-amber-400' : 'text-slate-300'}`}
          aria-hidden="true"
        />
        <h4
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-semibold text-white rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {t('predictiveAlerts')}
        </h4>
        {waiting > 0 && (
          <span className="text-xs border border-amber-400/35 bg-amber-500/15 text-amber-200 tabular-nums px-2 py-0.5 rounded-full">
            {waiting}
          </span>
        )}
      </div>
      <div className="space-y-2 max-h-[200px] overflow-y-auto overscroll-contain">
        {openAlerts.map((alert) => {
          const booked = isBooked(alert.machineId);
          const settled = booked || alert.quieted === true;
          // A booking on a unit still this new would wait for good.
          const minimumWear = booked ? undefined : minimumWearFor.get(alert.machineId);
          return (
            <div
              key={alert.id}
              className={`millos-well rounded-xl p-2.5 ${settled ? '' : 'border-amber-400/35'}`}
            >
              <div className="text-sm font-medium text-slate-200">{alert.machineName}</div>
              <div className="text-xs text-slate-300">
                {t('failureType', { type: alert.predictedFailureType })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-600">
                <div className="flex items-center gap-1 text-xs text-slate-300 tabular-nums">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <PredictionWindow alert={alert} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {onFocusMachine && (
                    <button
                      type="button"
                      onClick={() => onFocusMachine(alert.machineId)}
                      aria-label={t('inspectUnit', { machine: alert.machineName })}
                      className="inline-flex min-h-11 items-center gap-1 px-2.5 text-xs bg-slate-800 hover:bg-slate-600 text-cyan-200 rounded border border-cyan-500/35 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <Focus className="w-3.5 h-3.5" aria-hidden="true" />
                      {t('inspect')}
                    </button>
                  )}
                  {booked ? (
                    <span role="status" className="flex min-h-11 items-center text-xs text-white">
                      {t('serviceAtQuietSpell')}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => schedulePrediction(alert)}
                      disabled={minimumWear !== undefined}
                      aria-label={t('scheduleFor', { machine: alert.machineName })}
                      className="min-h-11 px-3 text-xs bg-emerald-800 hover:bg-emerald-700 disabled:bg-slate-600 disabled:text-white/90 text-white rounded transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      {t('schedule')}
                    </button>
                  )}
                  {!settled && (
                    <button
                      type="button"
                      onClick={() => {
                        quietPredictiveAlert(alert.id);
                        focusHeading();
                      }}
                      aria-label={t('acknowledgeFor', { machine: alert.machineName })}
                      className="min-h-11 px-3 text-xs bg-blue-800 hover:bg-blue-700 text-white rounded transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      {t('acknowledge')}
                    </button>
                  )}
                </div>
              </div>
              {minimumWear !== undefined && (
                <div className="mt-1 text-[0.6875rem] leading-4 text-slate-300">
                  {t('belowMinimumHint', { minimum: formatFixed(minimumWear, 1) })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Active breakdowns list
const ActiveBreakdownsSection: React.FC<{
  fallbackRef: React.RefObject<HTMLElement | null>;
  onFocusMachine?: (machineId: string) => void;
}> = ({ fallbackRef, onFocusMachine }) => {
  const activeBreakdowns = useBreakdownStore((state) => state.activeBreakdowns);
  const workOrders = useBreakdownStore((state) => state.workOrders);
  const partsInventory = useBreakdownStore((state) => state.partsInventory);
  const startRepair = useBreakdownStore((state) => state.startRepair);
  const verifyRepair = useBreakdownStore((state) => state.verifyRepair);
  const requestMachineRestart = useBreakdownStore((state) => state.requestMachineRestart);
  // The tick holds a requested restart until a facility stop clears.
  const facilityStopped = useGameSimulationStore((state) => state.emergencyActive);
  // Clearing the stop is not enough: the tick waits for RESTART LINE as well.
  const restartPending = useGameSimulationStore(selectRestartPending);
  const t = useT(messages);
  const locale = useLocale();
  const listRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The section goes when its last order closes; the panel title takes focus then.
  const rescue = useFocusRescue(() => headingRef.current ?? fallbackRef.current);
  const focusAfter = useFocusAfterAction();
  // A step that took lands on the next step's button, or on the work order.
  const focusWorkOrder = (breakdownId: string) =>
    focusAfter(() => {
      const card = Array.from(
        listRef.current?.querySelectorAll<HTMLElement>('[data-breakdown-id]') ?? []
      ).find((element) => element.dataset.breakdownId === breakdownId);
      return card?.querySelector<HTMLElement>('button:not([disabled])') ?? card;
    });
  const listParts = (parts: readonly string[]) =>
    parts.map((part) => t('part', { part })).join(', ');

  if (activeBreakdowns.length === 0) {
    return null;
  }

  return (
    <div className="bg-red-900/30 rounded-lg p-3 border border-red-500/30" {...rescue}>
      <div className="flex items-center gap-2 mb-3">
        <Wrench className="w-4 h-4 text-red-400" aria-hidden="true" />
        <h4
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-semibold text-red-300 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {t('activeFaults')}
        </h4>
        <span className="text-xs bg-red-500/30 text-red-300 tabular-nums px-1.5 py-0.5 rounded">
          {activeBreakdowns.length}
        </span>
      </div>
      <div ref={listRef} className="space-y-2">
        {activeBreakdowns.map((breakdown) => {
          const workOrder = workOrders.find((candidate) => candidate.id === breakdown.workOrderId);
          if (!workOrder) return null;
          // What startRepair would refuse on, stock reserved for an order
          // ahead counted as gone; only an order not yet dispatched waits.
          const unavailableParts =
            workOrder.phase === 'diagnosed' || workOrder.phase === 'awaiting_parts'
              ? missingPartsForOrder(workOrders, partsInventory, workOrder)
              : [];
          const phaseLabel = t('phase', { phase: workOrder.phase });
          const safeProgress = Number.isFinite(breakdown.repairProgress)
            ? Math.max(0, Math.min(100, breakdown.repairProgress))
            : 0;
          const safeEstRepairTime = Number.isFinite(breakdown.estimatedRepairTime)
            ? Math.max(0, breakdown.estimatedRepairTime)
            : 0;
          return (
            <div
              key={breakdown.id}
              data-breakdown-id={breakdown.id}
              tabIndex={-1}
              role="group"
              aria-label={breakdown.machineName}
              className="millos-well rounded-xl p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-slate-200">{breakdown.machineName}</div>
                  <div className="text-[0.6875rem] font-mono tabular-nums text-slate-300">
                    {workOrder.id}
                  </div>
                </div>
                <span
                  className={`rounded bg-red-500/20 px-2 py-1 text-xs text-red-300 ${capitalizeIn(locale)}`}
                >
                  {phaseLabel}
                </span>
              </div>
              <div className="text-xs text-slate-300 mt-2">{breakdownDescription(breakdown)}</div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="text-slate-300">
                  {t('service')} <span className="text-amber-300">{t('serviceUnit')}</span>
                </div>
                <div className="text-right text-slate-300">
                  {t('downtime')}{' '}
                  <span className="text-slate-100 tabular-nums">
                    {formatDowntime(workOrder.downtimeSeconds)}
                  </span>
                </div>
              </div>
              <div className="mt-1 text-[0.6875rem] text-slate-300">
                {t('parts', { parts: listParts(workOrder.requiredParts) })}
              </div>
              {unavailableParts.length > 0 && (
                <div role="status" className="mt-1 text-xs text-red-300">
                  {t('awaitingStock', { parts: listParts(unavailableParts) })}
                </div>
              )}
              {safeProgress > 0 && (
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-slate-300">{t('repairProgress')}</span>
                  <span className="text-emerald-300 tabular-nums">{Math.round(safeProgress)}%</span>
                </div>
              )}
              {safeProgress > 0 && (
                <div className="millos-meter-track rounded-full h-1.5 mt-2 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full transition-all motion-reduce:transition-none duration-300"
                    style={{ width: `${safeProgress}%` }}
                  />
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {onFocusMachine && (
                  <button
                    type="button"
                    onClick={() => onFocusMachine(breakdown.machineId)}
                    aria-label={t('inspectUnit', { machine: breakdown.machineName })}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded border border-cyan-500/35 bg-slate-800 px-3 text-xs font-semibold text-cyan-200 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <Focus className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('inspect')}
                  </button>
                )}
                {(workOrder.phase === 'diagnosed' || workOrder.phase === 'awaiting_parts') && (
                  <button
                    type="button"
                    disabled={unavailableParts.length > 0}
                    onClick={() => {
                      if (startRepair(breakdown.id).started) focusWorkOrder(breakdown.id);
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded bg-amber-800 px-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:bg-slate-600 disabled:text-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    {t('dispatchServiceUnit')}
                  </button>
                )}
                {/* The repair runs on the shift clock (breakdownStore.tickDowntime);
                    there is nothing to click until it reaches verification. */}
                {workOrder.phase === 'repairing' && (
                  <div
                    role="status"
                    className="flex min-h-11 items-center gap-2 text-xs text-emerald-300"
                  >
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    {t('repairRemaining', {
                      minutes: formatFixed(
                        Math.max(
                          0,
                          Math.ceil(((100 - safeProgress) / 100) * safeEstRepairTime - 1e-6)
                        ),
                        0
                      ),
                    })}
                  </div>
                )}
                {workOrder.phase === 'verification' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (verifyRepair(breakdown.id)) focusWorkOrder(breakdown.id);
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded bg-cyan-800 px-3 text-xs font-semibold text-white hover:bg-cyan-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    {t('verifyRepair')}
                  </button>
                )}
                {workOrder.phase === 'ready_to_restart' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (requestMachineRestart(breakdown.id)) {
                        recordOperatorAction({ kind: 'restart', machine: breakdown.machineName });
                        focusWorkOrder(breakdown.id);
                      }
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded bg-cyan-700 px-3 text-xs font-semibold text-white hover:bg-cyan-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    {t('restartMachine')}
                  </button>
                )}
                {workOrder.phase === 'restart_requested' && (
                  <div role="status" className="flex min-h-11 items-center text-xs text-cyan-300">
                    {facilityStopped
                      ? t('restartHeldByStop')
                      : restartPending
                        ? t('restartHeldByLine')
                        : t('restartQueued')}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Maintenance schedule section
const ScheduleSection: React.FC<{
  onFocusMachine?: (machineId: string) => void;
}> = ({ onFocusMachine }) => {
  const maintenanceSchedule = useBreakdownStore((state) => state.maintenanceSchedule);
  const partsInventory = useBreakdownStore((state) => state.partsInventory);
  const activeBreakdowns = useBreakdownStore((state) => state.activeBreakdowns);
  const workOrders = useBreakdownStore((state) => state.workOrders);
  // 5.4: asked for while the season's Maintenance is away, it starts when they are back.
  const servicesAwaitingCrew = useBreakdownStore((state) => state.servicesAwaitingCrew);
  const maintenanceBack = useCrewAway('maintenance');
  const inspector = useT(machineInspectorMessages);
  // A booked service takes the one part Maintain would, never one held for a
  // diagnosed repair. Working if Complete and Maintain charge the same.
  const nextServicePart = servicePart(workOrders, partsInventory);
  // performMaintenance returns a critical unit to service whatever the
  // facility state, so Complete is locked for the stop, as Maintain is.
  const facilityStopped = useGameSimulationStore((state) => state.emergencyActive);
  const minimumWearFor = useMinimumWearFor();
  // Each booked unit's type, so Start names its own service minutes.
  const machineTypes = useProductionStore((state) =>
    state.machines.map((m) => `${m.id}=${m.type}`).join('|')
  );
  const machineTypeFor = new Map(
    machineTypes
      .split('|')
      .filter(Boolean)
      .map((entry) => [entry.split('=')[0], entry.split('=')[1]] as const)
  );
  const t = useT(messages);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rescue = useFocusRescue(() => headingRef.current);
  const focusAfter = useFocusAfterAction();
  const pendingTasks = maintenanceSchedule.filter((task) => !task.completed);

  // Starting a booking takes its unit offline for its service minutes on the
  // game clock (D7) and one part now, as Maintain does; the tick brings it back
  // serviced. A machine with an active fault goes through its work order.
  const completeTask = (taskId: string, machineId: string, machineName: string) => {
    if (useGameSimulationStore.getState().emergencyActive) return;
    const maintenance = useBreakdownStore.getState();
    if (maintenance.getBreakdownForMachine(machineId)) return;
    const task = maintenance.maintenanceSchedule.find((candidate) => candidate.id === taskId);
    if (!task || task.completed || serviceUnderWay(task)) return;
    const alreadyWaiting = serviceAwaitingCrew(machineId);
    const result = beginUnitService(machineId);
    // 5.4: waiting for the season's Maintenance is not a refusal; it starts on its
    // return, and asking for it is the player's decision, logged once as Maintain logs it.
    if (!result.started && result.reason === 'awaiting-crew') {
      if (!alreadyWaiting) recordOperatorAction({ kind: 'maintenance', machine: machineName });
      return;
    }
    // The row of a unit in service has no Start, so a busy one is restarting.
    if (!result.started && result.reason === 'busy') {
      const copy = {
        catalog: ALERT_CATALOG,
        title: 'maintenanceNotPerformed',
        message: 'restarting',
        params: { name: machineName },
      };
      useUIStore.getState().addAlert({
        id: `maintenance-skip-${machineId}`,
        type: 'info',
        ...alertText({ title: '', message: '', copy }),
        timestamp: new Date(),
        machineId,
        acknowledged: false,
        copy,
      });
      return;
    }
    if (!result.started) {
      // A refusal says why, so the stock it left untouched is explained.
      const machine = useProductionStore.getState().machines.find((m) => m.id === machineId);
      const why =
        result.reason === 'unknown'
          ? translate(productionStoreMessages, 'maintenanceMachineNotFound')
          : result.reason === 'no-part'
            ? translate(messages, 'partsUnavailableHint')
            : result.reason === 'fault'
              ? translate(messages, 'underRepairHint')
              : result.reason === 'stopped'
                ? translate(messages, 'facilityStopHint')
                : translate(messages, 'belowMinimumHint', {
                    minimum: formatFixed(minimumServiceWear(machine?.type ?? 'ROLLER_MILL'), 1),
                  });
      useUIStore.getState().addAlert({
        id: `maintenance-skip-${machineId}-${Date.now()}`,
        type: 'info',
        title: translate(messages, 'maintenanceNotPerformed'),
        message: `${machineName}: ${why}`,
        timestamp: new Date(),
        machineId,
        acknowledged: false,
      });
      return;
    }
    // The service ran, so it is the player's decision whatever the task does.
    recordOperatorAction({ kind: 'maintenance', machine: machineName });
    focusAfter(() => headingRef.current);
  };

  if (pendingTasks.length === 0) {
    return (
      <div className="millos-card rounded-xl p-3.5" {...rescue}>
        <div className="flex items-center gap-2 mb-2">
          <Calendar className="w-4 h-4 text-cyan-400" aria-hidden="true" />
          <h4
            ref={headingRef}
            tabIndex={-1}
            className="text-sm font-semibold text-slate-200 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {t('scheduledMaintenance')}
          </h4>
        </div>
        <div className="text-sm text-slate-300 py-2">{t('noScheduledMaintenance')}</div>
      </div>
    );
  }

  return (
    <div className="bg-slate-800/50 rounded-lg p-3" {...rescue}>
      <div className="flex items-center gap-2 mb-3">
        <Calendar className="w-4 h-4 text-cyan-400" aria-hidden="true" />
        <h4
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-semibold text-slate-200 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {t('scheduledMaintenance')}
        </h4>
      </div>
      <div className="space-y-2 max-h-[150px] overflow-y-auto overscroll-contain">
        {pendingTasks.map((task) => {
          const partsAvailable = nextServicePart !== undefined;
          const underRepair = activeBreakdowns.some(
            (breakdown) => breakdown.machineId === task.machineId
          );
          if (serviceUnderWay(task)) {
            const safeServiceLeft =
              typeof task.serviceMinutesLeft === 'number' &&
              Number.isFinite(task.serviceMinutesLeft)
                ? Math.max(0, task.serviceMinutesLeft)
                : 0;
            return (
              <div
                key={task.id}
                className="flex items-center justify-between gap-2 bg-slate-700/50 rounded p-2"
              >
                <div className="min-w-0">
                  <div className="text-sm text-slate-200">{task.machineName}</div>
                  <div role="status" className="text-xs text-slate-300">
                    {t('offlineMinutesLeft', {
                      minutes: formatFixed(Math.ceil(safeServiceLeft), 0),
                    })}
                  </div>
                </div>
                {onFocusMachine && (
                  <button
                    type="button"
                    onClick={() => onFocusMachine(task.machineId)}
                    aria-label={t('inspectUnit', { machine: task.machineName })}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded border border-cyan-500/35 bg-slate-800 px-2.5 text-xs text-cyan-200 hover:bg-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <Focus className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('inspect')}
                  </button>
                )}
              </div>
            );
          }
          const awaitingCrew = servicesAwaitingCrew?.includes(task.machineId) === true;
          const minimumWear = minimumWearFor.get(task.machineId);
          const notNeededYet =
            minimumWear !== undefined
              ? t('belowMinimumHint', { minimum: formatFixed(minimumWear, 1) })
              : null;
          return (
            <div
              key={task.id}
              className="flex items-center justify-between gap-2 bg-slate-700/50 rounded p-2"
            >
              <div className="min-w-0">
                <div className="text-sm text-slate-200">{task.machineName}</div>
                {/* No booked hour: nothing acts on it, so it is not shown. */}
                <div role={awaitingCrew ? 'status' : undefined} className="text-xs text-slate-300">
                  {awaitingCrew
                    ? inspector('serviceAwaitingCrew', { time: maintenanceBack ?? '' })
                    : task.startWhen === 'quiet'
                      ? t('atQuietSpell')
                      : t('taskType', { type: task.type })}
                </div>
                {nextServicePart && (
                  <div className="text-[0.6875rem] text-slate-300 truncate">
                    {t('parts', { parts: t('part', { part: nextServicePart }) })}
                  </div>
                )}
                {/* A title is no reason on a phone: every lock on Complete is
                    named on the card, in the title's order. */}
                {underRepair ? (
                  <div className="text-[0.6875rem] leading-4 text-slate-300">
                    {t('underRepairHint')}
                  </div>
                ) : facilityStopped ? (
                  <div className="text-[0.6875rem] leading-4 text-slate-300">
                    {t('facilityStopHint')}
                  </div>
                ) : null}
                {notNeededYet && !underRepair && !facilityStopped && (
                  <div className="text-[0.6875rem] leading-4 text-slate-300">{notNeededYet}</div>
                )}
                {/* With no free part, any one of them would do; each is named,
                    as a work order names what it waits on. */}
                {!partsAvailable && !underRepair && !facilityStopped && !notNeededYet && (
                  <div role="status" className="text-[0.6875rem] leading-4 text-red-300">
                    {t('awaitingStock', {
                      parts: MAINTENANCE_PART_PRIORITY.map((part) => t('part', { part })).join(
                        ', '
                      ),
                    })}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span
                  className={`text-xs px-1.5 py-0.5 rounded ${
                    task.priority === 'high'
                      ? 'bg-red-500/20 text-red-300'
                      : task.priority === 'medium'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-slate-700 text-slate-200'
                  }`}
                >
                  {t('priority', { priority: task.priority })}
                </span>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {onFocusMachine && (
                    <button
                      type="button"
                      onClick={() => onFocusMachine(task.machineId)}
                      aria-label={t('inspectUnit', { machine: task.machineName })}
                      className="inline-flex min-h-11 items-center gap-1 rounded border border-cyan-500/35 bg-slate-800 px-2.5 text-xs text-cyan-200 hover:bg-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <Focus className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('inspect')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => completeTask(task.id, task.machineId, task.machineName)}
                    disabled={
                      awaitingCrew ||
                      underRepair ||
                      facilityStopped ||
                      !partsAvailable ||
                      notNeededYet !== null
                    }
                    aria-label={t('completeMaintenanceOn', { machine: task.machineName })}
                    className="min-h-11 px-3 rounded bg-cyan-700 text-xs font-semibold text-white hover:bg-cyan-600 disabled:bg-slate-600 disabled:text-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {t('startService', {
                      minutes: formatFixed(
                        unitServiceMinutes(machineTypeFor.get(task.machineId) ?? 'ROLLER_MILL'),
                        0
                      ),
                    })}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Main panel component
export const PredictiveMaintenancePanel: React.FC<{
  onFocusMachine?: (machineId: string) => void;
}> = ({ onFocusMachine }) => {
  const t = useT(messages);
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <div className="bg-slate-900/95 rounded-lg border border-slate-700 p-4 w-full">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-700">
        <Wrench className="w-5 h-5 text-blue-400" aria-hidden="true" />
        <h3
          ref={titleRef}
          tabIndex={-1}
          className="text-base font-semibold text-slate-100 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {t('title')}
        </h3>
      </div>

      {/* Sections */}
      <div className="space-y-3">
        <ActiveBreakdownsSection fallbackRef={titleRef} onFocusMachine={onFocusMachine} />
        <PredictionsSection onFocusMachine={onFocusMachine} />
        <PartsInventorySection />
        <ScheduleSection onFocusMachine={onFocusMachine} />
        <LearningNote entryId="predictive-maintenance" />
      </div>
    </div>
  );
};

export default PredictiveMaintenancePanel;
