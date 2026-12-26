/**
 * MultiObjectiveDashboard Component
 *
 * The running programme's shipped kilograms, the stamp packed now against the
 * line order's minimum, and site demand against the tariff and the line rate
 * the bill penalises above (plan item 7.9).
 * Toggle: Y key (default OFF)
 */

import React, { useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useShallow } from 'zustand/react/shallow';
import { Activity, Gauge, Zap, Target, TrendingUp, TrendingDown, X } from 'lucide-react';
import { MachineType } from '../../types';
import { useProductionStore } from '../../stores/productionStore';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { openProgramme } from '../../stores/programmeCommitment';
import { useChronicleStore } from '../../stores/chronicleStore';
import {
  energyTariffPerKwh,
  getSiteDemandKw,
  isPeakTariffMinute,
  lineEnergyFactor,
  OVERDRIVE_THRESHOLD_RATE,
} from '../../utils/energyCalculations';

import { formatFixed, formatGrouped, useT } from '../../i18n';
import { dispatchFocusMachine, dispatchOpenWorkspace } from '../../utils/millosNavigation';
import { selectClockMinuteOfDay } from '../../utils/timeFormatting';
import { multiObjectiveDashboardMessages } from './MultiObjectiveDashboard.messages';

// `label` is the objective's identity (compared below); the visible name comes from the catalog.
type ObjectiveLabel = 'Production' | 'Quality' | 'Energy';
const OBJECTIVE_LABEL_KEYS = {
  Production: 'labelProduction',
  Quality: 'labelQuality',
  Energy: 'labelEnergy',
} as const satisfies Record<ObjectiveLabel, string>;

/**
 * Each objective's target is one a rule reads (plan item 7.9, owner's choice):
 * the programme's committed kilograms, the minimum of the order the line works
 * (dispatch reads it, meetsMinimum), and for energy the tariff the bill charges
 * now with the line rate above which it bills the overdrive penalty. The
 * 250 kW, carbon and 98% targets, and the blended score, were read by nothing.
 * Working if every objective named off target is one a rule would act on.
 */
interface ObjectiveMetric {
  label: ObjectiveLabel;
  value: number;
  unit: string;
  icon: React.ReactNode;
  color: string;
  trend: 'up' | 'down' | 'stable';
  /** Whether the rule behind the target is satisfied. */
  met: boolean;
  /** Bar fill, 0-100. */
  progress: number;
  /** The target, worded from the rule's own figures. */
  targetLines: string[];
}

// Static class lookup so Tailwind's JIT scanner sees full literal class strings.
// Interpolated classes (text-${color}-400) are not detectable and silently break.
const OBJECTIVE_COLORS: Record<string, { text: string; bar: string }> = {
  cyan: { text: 'text-cyan-400', bar: 'bg-cyan-500' },
  green: { text: 'text-green-400', bar: 'bg-green-500' },
  amber: { text: 'text-amber-400', bar: 'bg-amber-500' },
};
const DEFAULT_OBJECTIVE_COLOR = { text: 'text-cyan-400', bar: 'bg-cyan-500' };

const clampPercent = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;

export const MultiObjectiveDashboard: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const showMultiObjective = useAIConfigStore((state) => state.showMultiObjective);
  // Open together, the two dashboards sit side by side right of the left column.
  const energyOpen = useAIConfigStore((state) => state.showEnergyDashboard);
  const metricQuality = useProductionStore((state) => state.metrics.quality);
  const machines = useProductionStore((state) => state.machines);
  const lineRate = useProductionStore((state) => state.productionSpeed);
  // The production goal is the running programme's committed kilograms (D11).
  const programme = useOperationsCampaignStore(useShallow((state) => openProgramme(state.orders)));
  // The minimum of the order the line works: the figure dispatch holds flour to.
  const orderMinimum = useOperationsCampaignStore((state) => {
    const order = state.orders.find(
      (candidate) =>
        candidate.id === (state.execution.lineOrderId ?? state.activeOrderId) &&
        candidate.status !== 'fulfilled' &&
        candidate.status !== 'cancelled'
    );
    return order ? order.recipe.minimumQuality : null;
  });
  const clockMinute = useGameSimulationStore(selectClockMinuteOfDay);
  const gameTime = clockMinute / 60;
  const emergencyActive = useGameSimulationStore((state) => state.emergencyActive);
  // The multipliers the campaign bills at and the Energy dashboard shows.
  const incidentEnergy = useOperationsCampaignStore(
    (state) => state.getIncidentEffect().energyMultiplier
  );
  const wheatRecipe = useOperationsCampaignStore(
    (state) => state.getActiveProductionPlan()?.sourceMaterial === 'wheat_grain'
  );
  const chronicleEnergy = useChronicleStore(
    (state) => state.getEffect(wheatRecipe).energyMultiplier
  );
  const t = useT(multiObjectiveDashboardMessages);

  // Side by side with the sidebar open, the two dashboards reach under it at
  // 1280 px. So one closes: the sidebar opening closes this one, and opening
  // this one with the sidebar open closes the energy dashboard.
  // Working if the sidebar and two open dashboards never overlap.
  useEffect(() => {
    if (!showMultiObjective) return;
    const root = document.querySelector('[data-sidebar-visible]');
    if (!root) return;
    const sidebarOpen = () => root.getAttribute('data-sidebar-visible') === 'true';
    if (sidebarOpen() && useAIConfigStore.getState().showEnergyDashboard)
      useAIConfigStore.getState().setShowEnergyDashboard(false);
    const observer = new MutationObserver(() => {
      if (sidebarOpen() && useAIConfigStore.getState().showEnergyDashboard)
        useAIConfigStore.getState().setShowMultiObjective(false);
    });
    observer.observe(root, { attributes: true, attributeFilter: ['data-sidebar-visible'] });
    return () => observer.disconnect();
  }, [showMultiObjective]);

  const objectives = useMemo<ObjectiveMetric[]>(() => {
    // Quality is the stamp packed now (metrics.quality), and a FAIL scores 0:
    // only a missing reading falls back, never a failed one.
    const quality = Number.isFinite(metricQuality) ? metricQuality : 95;
    const hour = gameTime;

    // The site's instantaneous demand (kW), the figure the Energy dashboard
    // shows and the campaign bills: machines at the line rate, standby and
    // facility load, times the incident and Chronicle energy multipliers.
    const safeLineRate = Number.isFinite(lineRate) ? lineRate : 1;
    const rawEnergyKw =
      getSiteDemandKw(
        machines,
        Number.isFinite(gameTime) ? gameTime : 0,
        emergencyActive,
        safeLineRate
      ) *
      (Number.isFinite(incidentEnergy) ? incidentEnergy : 1) *
      (Number.isFinite(chronicleEnergy) ? chronicleEnergy : 1);
    const energyKw = Number.isFinite(rawEnergyKw) ? Math.max(0, rawEnergyKw) : 0;
    const rawOverdrive = lineEnergyFactor(safeLineRate);
    const overdrive = Number.isFinite(rawOverdrive) && rawOverdrive > 0 ? rawOverdrive : 1;
    const energyMet = overdrive <= 1;

    // The production goal is the running programme: kilograms shipped of the
    // kilograms its customers committed (D11). On pace while no order of it is
    // late, the campaign's own word. With no programme open it is not shown.
    const safeShippedKg =
      programme && Number.isFinite(programme.shippedKg) ? Math.max(0, programme.shippedKg) : 0;
    const safeCommittedKg =
      programme && Number.isFinite(programme.committedKg) ? Math.max(0, programme.committedKg) : 0;
    const production: ObjectiveMetric[] = programme
      ? [
          {
            label: 'Production',
            // Whole kilograms, rounded down: a part-shipped kilogram is not in.
            value: Math.floor(safeShippedKg),
            unit: 'kg',
            icon: <Activity className="w-4 h-4" aria-hidden="true" />,
            color: 'cyan',
            trend: programme.late ? 'down' : 'up',
            met: !programme.late,
            progress: clampPercent((safeShippedKg / Math.max(1, safeCommittedKg)) * 100),
            targetLines: [t('target', { target: formatGrouped(safeCommittedKg), unit: 'kg' })],
          },
        ]
      : [];
    // With no order on the line there is no minimum to meet.
    const safeOrderMinimum =
      orderMinimum !== null && Number.isFinite(orderMinimum) ? orderMinimum : null;
    const qualityObjective: ObjectiveMetric[] =
      safeOrderMinimum !== null
        ? [
            {
              label: 'Quality',
              value: quality,
              unit: '',
              icon: <Gauge className="w-4 h-4" aria-hidden="true" />,
              color: 'green',
              trend: quality >= safeOrderMinimum ? 'up' : 'down',
              met: quality >= safeOrderMinimum,
              progress: clampPercent((quality / Math.max(1, safeOrderMinimum)) * 100),
              targetLines: [t('orderMinimum', { minimum: formatFixed(safeOrderMinimum, 0) })],
            },
          ]
        : [];

    return [
      ...production,
      ...qualityObjective,
      {
        label: 'Energy',
        value: Math.round(energyKw * 10) / 10,
        unit: 'kW',
        icon: <Zap className="w-4 h-4" aria-hidden="true" />,
        color: 'amber',
        trend: energyMet ? 'up' : 'down',
        met: energyMet,
        progress: clampPercent(100 / overdrive),
        targetLines: [
          t(isPeakTariffMinute(hour * 60) ? 'tariffPeak' : 'tariffOffPeak', {
            rate: formatFixed(energyTariffPerKwh(hour * 60), 2),
          }),
          t('overdriveLine', {
            threshold: formatFixed(OVERDRIVE_THRESHOLD_RATE * 100, 0),
            rate: formatFixed(safeLineRate * 100, 0),
            factor: formatFixed(overdrive, 2),
          }),
        ],
      },
    ];
  }, [
    metricQuality,
    machines,
    programme,
    orderMinimum,
    gameTime,
    emergencyActive,
    incidentEnergy,
    chronicleEnergy,
    lineRate,
    t,
  ]);

  // The summary names the objectives whose rule is not met, and only those.
  const offTarget = objectives.filter((obj) => !obj.met);

  const handleObjectiveAction = (label: ObjectiveLabel) => {
    if (label === 'Energy') {
      useAIConfigStore.getState().setShowEnergyDashboard(true);
      return;
    }
    if (label === 'Quality') {
      const qualityMachine = [...machines]
        .filter(
          (m) =>
            m.type === MachineType.ROLLER_MILL ||
            m.type === MachineType.PLANSIFTER ||
            m.type === MachineType.PACKER
        )
        .sort((a, b) => {
          const aSev = a.status === 'critical' ? 2 : a.status === 'warning' ? 1 : 0;
          const bSev = b.status === 'critical' ? 2 : b.status === 'warning' ? 1 : 0;
          if (bSev !== aSev) return bSev - aSev;
          return (b.metrics?.wear ?? 0) - (a.metrics?.wear ?? 0);
        })[0];
      if (
        qualityMachine &&
        (qualityMachine.status === 'critical' ||
          qualityMachine.status === 'warning' ||
          (qualityMachine.metrics?.wear ?? 0) >= 35)
      ) {
        dispatchFocusMachine(qualityMachine.id);
        return;
      }
    }
    dispatchOpenWorkspace('overview');
  };

  const OBJECTIVE_ACTION_KEYS: Record<
    ObjectiveLabel,
    'openProduction' | 'openQuality' | 'openEnergy'
  > = {
    Production: 'openProduction',
    Quality: 'openQuality',
    Energy: 'openEnergy',
  };

  if (!showMultiObjective) return null;

  return (
    <motion.div
      role="region"
      aria-label={t('regionLabel')}
      tabIndex={0}
      // Escape closes this before the tour or delivery guide behind it.
      data-escape-layer=""
      initial={reducedMotion ? false : { opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reducedMotion ? undefined : { opacity: 0, x: -20 }}
      transition={reducedMotion ? { duration: 0 } : undefined}
      // At 1280 x 720 it sat over the production tracker and the soundtrack
      // bar. Right of that column, below the HUD and any banner under it, and
      // above the dock, scrolling in itself; right of the energy dashboard
      // when that is open too. Working if it overlaps neither at 1280 x 720.
      className={`fixed left-4 top-20 z-40 max-h-[calc(100dvh-12.5rem)] w-64 overflow-y-auto overscroll-contain rounded-2xl border-cyan-300/25 millos-glass millos-glass-thick millos-glass-scroll focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 lg:top-28 lg:max-h-[calc(100dvh-14.5rem)] ${
        energyOpen ? 'lg:left-[43.5rem]' : 'lg:left-[22rem]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-cyan-200/15 bg-gradient-to-r from-cyan-400/[0.06] to-transparent">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg border border-cyan-300/25 bg-cyan-400/12">
            <Target className="w-4 h-4 text-cyan-300" aria-hidden="true" />
          </div>
          <span className="text-sm font-semibold tracking-[-0.015em] text-white">{t('title')}</span>
        </div>
        <button
          type="button"
          onClick={() => useAIConfigStore.getState().setShowMultiObjective(false)}
          aria-label={t('close')}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-300 transition-colors motion-reduce:transition-none hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Objectives Grid */}
      <div className="p-3 grid grid-cols-2 gap-2">
        {objectives.map((obj) => {
          const colorClasses = Object.prototype.hasOwnProperty.call(OBJECTIVE_COLORS, obj.color)
            ? OBJECTIVE_COLORS[obj.color]
            : DEFAULT_OBJECTIVE_COLOR;
          return (
            <button
              key={obj.label}
              type="button"
              data-testid={`objective-card-${obj.label.toLowerCase()}`}
              onClick={() => handleObjectiveAction(obj.label)}
              aria-label={t(OBJECTIVE_ACTION_KEYS[obj.label])}
              className="millos-well rounded-xl p-2.5 text-left transition-colors motion-reduce:transition-none hover:border-cyan-300/40 hover:bg-[#081c2b]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              data-progress={Math.round(obj.progress)}
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className={colorClasses.text}>{obj.icon}</div>
                {obj.trend === 'up' ? (
                  <TrendingUp className="w-3 h-3 text-green-400" aria-hidden="true" />
                ) : obj.trend === 'down' ? (
                  <TrendingDown className="w-3 h-3 text-red-400" aria-hidden="true" />
                ) : null}
              </div>
              <p className="text-[0.6875rem] text-slate-300 uppercase">
                {t(OBJECTIVE_LABEL_KEYS[obj.label])}
              </p>
              <p className={`text-sm font-mono tabular-nums font-bold ${colorClasses.text}`}>
                {formatGrouped(obj.value)}
                {obj.unit && (
                  <span className="text-[0.6875rem] font-normal text-slate-300 ml-0.5">
                    {obj.unit}
                  </span>
                )}
              </p>
              {/* Progress bar */}
              <div className="millos-meter-track mt-1.5 h-1.5 rounded-full overflow-hidden">
                <motion.div
                  initial={reducedMotion ? false : { width: 0 }}
                  animate={{ width: `${obj.progress}%` }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 0.5 }}
                  className={`h-full ${colorClasses.bar} rounded-full`}
                />
              </div>
              {obj.targetLines.map((line) => (
                <p key={line} className="text-[0.6875rem] text-slate-300 mt-0.5 tabular-nums">
                  {line}
                </p>
              ))}
            </button>
          );
        })}
      </div>

      {/* Trade-off Indicator */}
      <div className="px-3 pb-3">
        <div
          aria-live="polite"
          className={`rounded-xl px-2.5 py-2 text-xs font-medium ${
            offTarget.length === 0
              ? 'border border-emerald-400/30 bg-emerald-500/12 text-emerald-200'
              : 'border border-amber-400/30 bg-amber-500/12 text-amber-200'
          }`}
        >
          {offTarget.length === 0
            ? t('onTarget')
            : t('offTarget', {
                objectives: offTarget.map((obj) => t(OBJECTIVE_LABEL_KEYS[obj.label])).join(', '),
              })}
        </div>
      </div>
    </motion.div>
  );
};
