/**
 * EnergyDashboard Component
 *
 * Comprehensive real-time energy usage display with:
 * - Machine energy breakdown by type (Running/Idle)
 * - Energy modifiers (Load Factor, Warning) and service need from wear
 * - Facility base load with time-of-day transitions
 * - Emergency mode indicator
 *
 * Toggle: U key (default OFF)
 */

import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { motion, useDragControls } from 'framer-motion';
import { dispatchFocusMachine } from '../../utils/millosNavigation';
import {
  Zap,
  Sun,
  Moon,
  ThermometerSun,
  Lightbulb,
  Factory,
  AlertTriangle,
  Wrench,
  Gauge,
  Server,
  Shield,
  MapPin,
  X,
} from 'lucide-react';
import {
  getWearConfig,
  minimumServiceWear,
  useProductionStore,
} from '../../stores/productionStore';
import { useGameSimulationStore } from '../../stores';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { useSiteEnergyFactor } from '../../hooks/useSiteEnergyFactor';
import { validMeter } from '../../simulation/shiftMeter';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import {
  MACHINE_ENERGY_CONSUMPTION,
  MACHINE_TYPE_LABELS,
  getMachineEnergyByType,
  getFacilityBaseLoad,
  getEmergencyLoad,
  getMachineEnergy,
  getMachineEnergyDetailed,
  getSiteDemandKw,
  energyTariffPerKwh,
  isPeakTariffMinute,
  lineEnergyFactor,
  SIMULATED_GRID_INTENSITY_KG_PER_KWH,
} from '../../utils/energyCalculations';
import { airBalance } from '../../simulation/airBalance';
import { plantSecondsForGameSeconds } from '../../simulation/pace';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { MILL_FEED_TAG_IDS } from '../../scada/tagDatabase';
import { MachineType } from '../../types';
import { formatFixed, formatGrouped, useT } from '../../i18n';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { energyDashboardMessages } from './EnergyDashboard.messages';
import { clockMinuteOfDay } from '../../utils/timeFormatting';

const millIds = Object.keys(MILL_FEED_TAG_IDS);
const plantSecondsPerHour = plantSecondsForGameSeconds(3600);

function MeterReview() {
  const t = useT(energyDashboardMessages);
  const current = useOperationsCampaignStore((s) => s.shiftMetrics.meter);
  const previous = useOperationsCampaignStore((s) => s.reports.at(-1)?.metrics?.meter);
  const [last, setLast] = React.useState(false);
  const m = last && validMeter(previous) ? previous : current;
  if (!validMeter(m) && !validMeter(previous)) return null;
  const pct = (a: number, b: number) => (b > 0 ? formatFixed((a / b) * 100, 1) + '%' : t('noFlow'));
  const kg = (n: number) => formatFixed(n, 1) + ' kg';
  return (
    <details className="millos-well rounded-xl px-3 text-xs text-slate-200">
      <summary className="cursor-pointer py-3 font-medium text-cyan-300">{t('meter')}</summary>
      {validMeter(previous) && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={last} onChange={(e) => setLast(e.target.checked)} />
          {t('previous')}
        </label>
      )}
      {validMeter(m) && (
        <dl className="grid grid-cols-[1fr_auto] gap-2 pb-4 tabular-nums">
          <dt>{t('meterTime')}</dt>
          <dd>{formatFixed(m.hours, 2)} h</dd>
          <dt>{t('meterSite')}</dt>
          <dd>
            {formatFixed(m.kwh, 2)} kWh · £{formatFixed(m.cost, 2)}
          </dd>
          <dt>{t('grain')}</dt>
          <dd>{kg(m.grainKg)}</dd>
          <dt>{t('shiftSpecific')}</dt>
          <dd>
            {m.grainKg > 0 ? formatFixed((m.kwh * 1000) / m.grainKg, 2) + ' kWh/t' : t('noFlow')}
          </dd>
          <dt>{t('wheat')}</dt>
          <dd>{kg(m.wheatKg)}</dd>
          <dt>{t('millYield')}</dt>
          <dd>
            {kg(m.millFlourKg)} · {pct(m.millFlourKg, m.wheatKg)}
          </dd>
          <dt>{t('bran')}</dt>
          <dd>{kg(m.coProductKg)}</dd>
          <dt>{t('sieveInput')}</dt>
          <dd>{kg(m.sieveFeedKg)}</dd>
          <dt>{t('sieveYield')}</dt>
          <dd>
            {kg(m.screenedKg)} · {pct(m.screenedKg, m.sieveFeedKg)}
          </dd>
          <dt>{t('sieveLoss')}</dt>
          <dd>{kg(m.siftLossKg)}</dd>
          <dt>{t('fanEstimate')}</dt>
          <dd>
            {formatFixed(m.fanKwh, 2)} kWh · £{formatFixed(m.fanCost, 2)}
          </dd>
        </dl>
      )}
    </details>
  );
}

function AirTrial() {
  const t = useT(energyDashboardMessages);
  const [restriction, setRestriction] = React.useState(50);
  const trial = airBalance(10, restriction / 100);
  const clear = airBalance(10, 0);
  return (
    <fieldset className="millos-well rounded-xl p-3 text-xs text-slate-200">
      <legend className="font-medium text-cyan-300">{t('trial')}</legend>
      <label className="flex flex-wrap justify-between">
        <span>{t('restriction')}</span>
        <span className="tabular-nums">{formatFixed(restriction, 0)}%</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={restriction}
          onChange={(event) => setRestriction(event.currentTarget.valueAsNumber)}
          aria-label={t('restriction')}
          aria-valuetext={formatFixed(restriction, 0) + '%'}
          className="h-11 w-full accent-cyan-400"
        />
      </label>
      <table className="w-full text-right tabular-nums">
        <thead className="text-slate-300">
          <tr>
            <th scope="col" className="text-left">
              {t('duct')}
            </th>
            <th scope="col">{t('fan')}</th>
            <th scope="col">t/h</th>
            <th scope="col">kWh/t</th>
          </tr>
        </thead>
        <tbody>
          {[clear, trial].map(({ fanKw, deliveredTph }, index) => (
            <tr
              key={index}
              className={index === 1 && deliveredTph < clear.deliveredTph ? 'text-amber-300' : ''}
            >
              <th scope="row" className="text-left py-1 font-normal">
                {index === 0
                  ? t('clear')
                  : deliveredTph < clear.deliveredTph
                    ? t('choked')
                    : t('trialRow')}
              </th>
              <td>{formatFixed(fanKw, 1)}</td>
              <td>{formatFixed(deliveredTph, 2)}</td>
              <td>{deliveredTph > 0 ? formatFixed(fanKw / deliveredTph, 2) : t('noFlow')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </fieldset>
  );
}

const EnergyDashboardBody: React.FC = () => {
  const t = useT(energyDashboardMessages);
  const reducedMotion = useReducedMotion();
  const machines = useProductionStore((state) => state.machines);
  // The bill's above-100% penalty is keyed on the line rate (machineLoad lineOverdrive).
  const lineRate = useProductionStore((state) => state.productionSpeed);
  // Quantize gameTime to whole plant minutes so the dashboard updates once per
  // simulated minute instead of every sub-minute tick.
  const clockMinute = useGameSimulationStore((state) => clockMinuteOfDay(state.gameTime, 12));
  const gameTime = clockMinute / 60;
  const emergencyActive = useGameSimulationStore((state) => state.emergencyActive);
  // Same roller feed window and game-hour basis as the combined SCADA tag.
  const measuredFeed = useMaterialFlowStore(
    (flow) =>
      (millIds.reduce((sum, id) => sum + flow.getMachineFeedRate(id), 0) * plantSecondsPerHour) /
      1000
  );
  const feedTph = emergencyActive || lineRate <= 0 ? 0 : measuredFeed;
  // The multipliers UnifiedGameTick and tickCampaign apply before billing.
  const energyMultiplier = useSiteEnergyFactor();

  // Closing (its X, Escape, U) unmounts the panel. With focus inside, it would
  // drop to the page body, so it goes back to whatever had it when the panel
  // opened (the settings toggle, a dock button), while that is still there.
  // A layout cleanup runs before the panel leaves the document.
  const regionRef = useRef<HTMLDivElement>(null);
  // Only the header drags: a whole-panel drag sets touch-action: none, so on a
  // phone the panel's scrolling content could not be swiped.
  const dragControls = useDragControls();
  useLayoutEffect(() => {
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : null;
    const region = regionRef.current;
    return () => {
      if (!region?.contains(document.activeElement) || !opener?.isConnected) return;
      if (region.contains(opener)) return;
      opener.focus({ preventScroll: true });
    };
  }, []);

  // Calculate comprehensive energy metrics
  const metrics = useMemo(() => {
    const machineStats = getMachineEnergyByType(machines, lineRate);
    const facilityLoad = getFacilityBaseLoad(gameTime);
    const emergencyLoad = getEmergencyLoad(facilityLoad);
    // The facility rows list what the headline bills: in an emergency, the
    // emergency share of each (getSiteDemandKw), as the machine rows read 0.
    const facilityRows = emergencyActive
      ? {
          lighting: emergencyLoad.lighting,
          hvac: emergencyLoad.hvac,
          other: emergencyLoad.baseSystems,
        }
      : facilityLoad;

    // Calculate totals
    const totalMachineEnergy = machines.reduce((sum, m) => sum + getMachineEnergy(m, lineRate), 0);

    // Count machines with modifiers
    const warningMachines = machines.filter((m) => m.status === 'warning');
    const warningCount = warningMachines.length;
    const topWarningMachine =
      warningMachines.sort((a, b) => (b.metrics?.wear ?? 0) - (a.metrics?.wear ?? 0))[0] ?? null;
    // Service need from wear, the figure the wear tick writes (nothing writes
    // maintenanceCountdown): due from the service point, where efficiency starts
    // to fall and Maintain is offered; overdue from the warning threshold.
    let overdueCount = 0;
    let maintenanceDueCount = 0;
    let topOverdueMachine: (typeof machines)[number] | null = null;
    for (const m of machines) {
      const wear = m.metrics?.wear;
      if (typeof wear !== 'number' || !Number.isFinite(wear)) continue;
      if (wear >= getWearConfig(m.type).warningThreshold) {
        overdueCount++;
        if (!topOverdueMachine || wear > (topOverdueMachine.metrics?.wear ?? 0)) {
          topOverdueMachine = m;
        }
      } else if (wear >= minimumServiceWear(m.type)) maintenanceDueCount++;
    }

    // The machines on the load curve: a warning machine is still running, and
    // its demand follows its load.
    const runningMachines = machines.filter(
      (m) => m.status === 'running' || m.status === 'warning'
    );
    // The share of running demand they bill, from the energy model itself: a
    // unit with no feed falls below the working 70-100% curve toward standby.
    const avgDemandFactor =
      runningMachines.length > 0
        ? runningMachines.reduce(
            (sum, m) => sum + getMachineEnergyDetailed(m, lineRate).loadFactor,
            0
          ) / runningMachines.length
        : 0;

    // Total instantaneous demand: the same figure the campaign bills, with the
    // incident and Chronicle multipliers it is billed at, and unrounded.
    const totalEnergy =
      getSiteDemandKw(machines, gameTime, emergencyActive, lineRate) * energyMultiplier;

    // The tariff tickCampaign bills at this minute of the day (energyCalculations).
    const safeTime = Number.isFinite(gameTime) ? gameTime : 12;
    const hour = ((safeTime % 24) + 24) % 24;
    const isPeakHours = isPeakTariffMinute(hour * 60);
    const rate = energyTariffPerKwh(hour * 60);
    const estimatedCostPerHour = totalEnergy * rate;
    const carbonKgPerHour = totalEnergy * SIMULATED_GRID_INTENSITY_KG_PER_KWH;

    return {
      machineStats,
      facilityRows,
      emergencyLoad,
      totalMachineEnergy,
      totalEnergy,
      warningCount,
      topWarningMachine,
      overdueCount,
      topOverdueMachine,
      maintenanceDueCount,
      avgDemandFactor,
      onLoadCurveCount: runningMachines.length,
      isPeakHours,
      estimatedCostPerHour,
      carbonKgPerHour,
      rate,
      hour,
    };
  }, [machines, gameTime, emergencyActive, energyMultiplier, lineRate]);

  const formatNumber = (n: number, decimals = 1) => formatFixed(n, decimals);

  return (
    <motion.div
      ref={regionRef}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
      transition={reducedMotion ? { duration: 0 } : undefined}
      drag
      dragListener={false}
      dragControls={dragControls}
      dragMomentum={false}
      dragElastic={0.1}
      role="region"
      aria-label={t('regionLabel')}
      // Escape closes this before the tour or delivery guide behind it.
      data-escape-layer=""
      // At 1280 x 720 it covered the soundtrack bar and its last tiles went
      // under the dock. On a desktop it sits right of the left column, below
      // the HUD and any banner, and ends above the dock, scrolling in itself.
      // Working if it overlaps none of them at 1280 x 720 in either language.
      className="fixed left-4 bottom-20 z-40 max-h-[80vh] w-[21rem] overflow-y-auto overscroll-contain rounded-2xl border-cyan-300/25 millos-glass millos-glass-thick millos-glass-scroll lg:bottom-auto lg:left-[22rem] lg:top-28 lg:max-h-[calc(100dvh-14.5rem)]"
    >
      {/* Header - Drag Handle */}
      <div
        data-drag-handle=""
        onPointerDown={(event) => dragControls.start(event)}
        className="flex items-center justify-between px-4 py-3 border-b border-cyan-200/15 cursor-move select-none touch-none sticky top-0 bg-[#061622]/95 backdrop-blur-xl z-10"
      >
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg border border-emerald-300/25 bg-emerald-400/15">
            <Zap className="w-4 h-4 text-emerald-300" aria-hidden="true" />
          </div>
          {/* One line: the clock the HUD already shows and a grip glyph
              made Portuguese wrap it. The whole header is the handle. */}
          <span className="whitespace-nowrap text-sm font-semibold tracking-[-0.015em] text-white">
            {t('title')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[0.6875rem] font-medium ${
              metrics.isPeakHours
                ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {metrics.isPeakHours ? (
              <>
                <Sun className="w-3 h-3" aria-hidden="true" /> {t('peak')}
              </>
            ) : (
              <>
                <Moon className="w-3 h-3" aria-hidden="true" /> {t('offPeak')}
              </>
            )}
          </div>
          <button
            type="button"
            onPointerDownCapture={(e) => e.stopPropagation()}
            onClick={() => useAIConfigStore.getState().setShowEnergyDashboard(false)}
            aria-label={t('close')}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Emergency Mode Banner */}
        {emergencyActive && (
          <div className="p-3 rounded-lg bg-red-500/20 border border-red-500/40">
            <div className="flex items-center gap-2 text-red-400 font-medium text-sm mb-2">
              <Shield className="w-4 h-4" aria-hidden="true" />
              {t('emergencyActive')}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[0.6875rem]">
              <div className="text-center">
                <div className="text-red-300 font-mono tabular-nums">
                  {formatNumber(metrics.emergencyLoad.lighting)} kW
                </div>
                <div className="text-slate-300">{t('emergencyLighting')}</div>
              </div>
              <div className="text-center">
                <div className="text-red-300 font-mono tabular-nums">
                  {formatNumber(metrics.emergencyLoad.hvac)} kW
                </div>
                <div className="text-slate-300">{t('emergencyHvac')}</div>
              </div>
              <div className="text-center">
                <div className="text-red-300 font-mono tabular-nums">
                  {formatNumber(metrics.emergencyLoad.baseSystems)} kW
                </div>
                <div className="text-slate-300">{t('baseSystems')}</div>
              </div>
            </div>
          </div>
        )}

        {/* Total Energy */}
        <div className="millos-well rounded-xl px-4 py-3 text-center">
          <div
            className={`text-3xl font-bold tracking-[-0.02em] tabular-nums ${emergencyActive ? 'text-red-400' : 'text-emerald-300'}`}
          >
            {formatNumber(metrics.totalEnergy)}
            <span className="text-sm font-normal text-slate-300 ml-1">kW</span>
          </div>
          {/* The figure's name, for screen readers: on screen the title and
              the emergency banner already say what it is. */}
          <div className="sr-only">
            {emergencyActive ? t('emergencyDemand') : t('currentDemand')}
          </div>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-1 text-left text-xs text-slate-200 tabular-nums">
            <dt>{t('feed')}</dt>
            <dd className="text-right">{formatFixed(feedTph, 2)} t/h</dd>
            <dt>{t('specific')}</dt>
            <dd className="text-right">
              {feedTph > 0 ? formatFixed(metrics.totalEnergy / feedTph, 1) + ' kWh/t' : t('noFlow')}
            </dd>
          </dl>
        </div>

        <MeterReview />
        <AirTrial />

        {/* Machine Energy by Type */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Factory className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            {t('machineDemand')}
          </div>
          <div className="millos-card rounded-xl overflow-hidden">
            <table className="w-full text-[0.6875rem]">
              <caption className="sr-only">{t('machineDemand')}</caption>
              <thead>
                <tr className="border-b border-cyan-200/12">
                  <th scope="col" className="text-left py-1.5 px-2 text-slate-300 font-normal">
                    {t('colType')}
                  </th>
                  <th scope="col" className="text-center py-1.5 px-1 text-green-400 font-normal">
                    {t('colRunning')}
                  </th>
                  <th scope="col" className="text-center py-1.5 px-1 text-slate-300 font-normal">
                    {t('colIdle')}
                  </th>
                  <th scope="col" className="text-right py-1.5 px-2 text-cyan-400 font-normal">
                    {t('colNow')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {Object.values(MachineType).map((type) => {
                  const consumption = Object.prototype.hasOwnProperty.call(
                    MACHINE_ENERGY_CONSUMPTION,
                    type
                  )
                    ? MACHINE_ENERGY_CONSUMPTION[type]
                    : undefined;
                  if (!consumption) return null;
                  const stat = metrics.machineStats.find((s) => s.type === type);
                  const count = stat ? stat.runningCount + stat.idleCount + stat.warningCount : 0;

                  return (
                    <tr key={type} className="border-b border-cyan-200/8 last:border-0">
                      <td className="py-1.5 px-2 text-slate-200">
                        {Object.prototype.hasOwnProperty.call(MACHINE_TYPE_LABELS, type)
                          ? MACHINE_TYPE_LABELS[type]
                          : type}
                        {count > 0 && (
                          <span className="text-slate-300 tabular-nums ml-1">({count})</span>
                        )}
                      </td>
                      <td className="py-1.5 px-1 text-center font-mono tabular-nums text-green-300">
                        {formatGrouped(consumption.running)}
                      </td>
                      <td className="py-1.5 px-1 text-center font-mono tabular-nums text-slate-300">
                        {formatGrouped(consumption.idle)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-cyan-400">
                        {/* An emergency bills facility load only (getSiteDemandKw). */}
                        {stat && !emergencyActive
                          ? formatNumber(stat.totalEnergy)
                          : formatNumber(0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Energy Modifiers */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Gauge className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
            {t('energyModifiers')}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {/* Load Factor */}
            <div className="millos-well rounded-xl p-2.5">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[0.6875rem] text-slate-300">{t('loadFactor')}</span>
                <span className="text-[0.6875rem] font-mono tabular-nums text-blue-400">
                  {metrics.onLoadCurveCount > 0
                    ? `${Math.min(100, Math.max(0, Number.isFinite(metrics.avgDemandFactor) ? Math.round(metrics.avgDemandFactor * 100) : 0))}%`
                    : t('none')}
                </span>
              </div>
              <div className="millos-meter-track h-1.5 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all motion-reduce:transition-none"
                  // The figure printed above, not the motor load: 94% beside an 80% bar.
                  style={{
                    width: `${Math.min(100, Math.max(0, Number.isFinite(metrics.avgDemandFactor) ? Math.round(metrics.avgDemandFactor * 100) : 0))}%`,
                  }}
                />
              </div>
            </div>

            {/* Warning Status */}
            <div
              className={`millos-well rounded-xl p-2.5 ${
                metrics.warningCount > 0 ? 'border-amber-400/40' : ''
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <AlertTriangle
                  className={`w-3 h-3 ${
                    metrics.warningCount > 0 ? 'text-amber-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[0.6875rem] text-slate-300">{t('warningStatus')}</span>
              </div>
              <div
                className={`text-sm font-mono tabular-nums ${
                  metrics.warningCount > 0 ? 'text-amber-400' : 'text-slate-300'
                }`}
              >
                {metrics.warningCount > 0
                  ? t('warningPenalty', { count: formatFixed(metrics.warningCount, 0) })
                  : t('none')}
              </div>
              {metrics.topWarningMachine && (
                <button
                  type="button"
                  data-testid="energy-focus-warning"
                  onClick={() => dispatchFocusMachine(metrics.topWarningMachine!.id)}
                  className="mt-1 inline-flex min-h-8 items-center gap-1 rounded border border-amber-400/35 bg-amber-500/15 px-1.5 text-[0.6875rem] font-medium text-amber-200 hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {t('inspectUnit', { machine: metrics.topWarningMachine.name })}
                  </span>
                </button>
              )}
            </div>

            {/* Maintenance Due */}
            <div
              className={`millos-well rounded-xl p-2.5 ${
                metrics.maintenanceDueCount > 0 ? 'border-yellow-400/40' : ''
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Wrench
                  className={`w-3 h-3 ${
                    metrics.maintenanceDueCount > 0 ? 'text-yellow-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[0.6875rem] text-slate-300">{t('maintenanceDue')}</span>
              </div>
              <div
                className={`text-sm font-mono tabular-nums ${
                  metrics.maintenanceDueCount > 0 ? 'text-yellow-400' : 'text-slate-300'
                }`}
              >
                {/* A count, not a percentage: the bill charges no penalty for wear. */}
                {metrics.maintenanceDueCount > 0
                  ? formatFixed(metrics.maintenanceDueCount, 0)
                  : t('none')}
              </div>
            </div>

            {/* Overdue Maintenance */}
            <div
              className={`millos-well rounded-xl p-2.5 ${
                metrics.overdueCount > 0 ? 'border-red-400/40' : ''
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Wrench
                  className={`w-3 h-3 ${
                    metrics.overdueCount > 0 ? 'text-red-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[0.6875rem] text-slate-300">{t('overdue')}</span>
              </div>
              <div
                className={`text-sm font-mono tabular-nums ${
                  metrics.overdueCount > 0 ? 'text-red-400' : 'text-slate-300'
                }`}
              >
                {metrics.overdueCount > 0 ? formatFixed(metrics.overdueCount, 0) : t('none')}
              </div>
              {metrics.topOverdueMachine && (
                <button
                  type="button"
                  data-testid="energy-focus-overdue"
                  onClick={() => dispatchFocusMachine(metrics.topOverdueMachine!.id)}
                  className="mt-1 inline-flex min-h-8 items-center gap-1 rounded border border-red-400/35 bg-red-500/15 px-1.5 text-[0.6875rem] font-medium text-red-200 hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {t('inspectUnit', { machine: metrics.topOverdueMachine.name })}
                  </span>
                </button>
              )}
            </div>

            {/* The line rate is the lever on this bill: above 100% a working unit
                draws more than its rating (the same factor the bill applies). */}
            <div
              className={`millos-well rounded-xl p-2.5 ${
                lineEnergyFactor(lineRate) > 1 ? 'border-amber-400/40' : ''
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Gauge
                  className={`w-3 h-3 ${
                    lineEnergyFactor(lineRate) > 1 ? 'text-amber-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[0.6875rem] text-slate-300">{t('lineRate')}</span>
              </div>
              <div
                className={`text-sm font-mono tabular-nums ${
                  lineEnergyFactor(lineRate) > 1 ? 'text-amber-400' : 'text-slate-300'
                }`}
              >
                {t('lineRateValue', {
                  rate: formatFixed(lineRate * 100, 0),
                  factor: formatFixed(lineEnergyFactor(lineRate), 2),
                })}
              </div>
            </div>

            {/* The incident and Chronicle factor the headline is billed at; without
                it the parts below did not add up to the demand above. */}
            {Math.abs(energyMultiplier - 1) > 1e-6 && (
              <div className="millos-well col-span-2 flex items-center justify-between rounded-xl border-sky-400/35 p-2.5">
                <span className="text-[0.6875rem] text-slate-300">{t('siteConditions')}</span>
                <span className="text-sm font-mono tabular-nums text-sky-400">
                  {t('siteFactor', { value: formatFixed(energyMultiplier, 2) })}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Facility Base Load */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Server className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
            {t('facilityBaseLoad')}
          </div>
          <div className="space-y-2">
            {/* Lighting */}
            <div className="millos-card flex items-center justify-between rounded-xl px-2.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-3.5 h-3.5 text-yellow-400" aria-hidden="true" />
                <span className="text-slate-300">{t('lighting')}</span>
              </div>
              <span className="text-yellow-400 font-mono tabular-nums">
                {formatNumber(metrics.facilityRows.lighting)} kW
              </span>
            </div>

            {/* HVAC */}
            <div className="millos-card flex items-center justify-between rounded-xl px-2.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <ThermometerSun className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
                <span className="text-slate-300">{t('hvac')}</span>
              </div>
              <span className="text-orange-400 font-mono tabular-nums">
                {formatNumber(metrics.facilityRows.hvac)} kW
              </span>
            </div>

            {/* Other */}
            <div className="millos-card flex items-center justify-between rounded-xl px-2.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Shield className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span className="text-slate-300">{t('other')}</span>
              </div>
              <span className="text-slate-300 font-mono tabular-nums">
                {formatNumber(metrics.facilityRows.other)} kW
              </span>
            </div>
          </div>
        </div>

        {/* Cost & Carbon */}
        <div className="millos-well rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">{t('simulationCost')}</span>
            <span
              className={`font-mono tabular-nums ${metrics.isPeakHours ? 'text-amber-400' : 'text-emerald-400'}`}
            >
              {t('costPerHour', { value: formatNumber(metrics.estimatedCostPerHour, 2) })}
              <span className="text-[0.6875rem] text-slate-300 ml-1">
                {t('tariff', { rate: formatFixed(metrics.rate, 2) })}
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">{t('carbonRateLabel')}</span>
            <span
              data-testid="energy-dashboard-carbon"
              className="font-mono tabular-nums text-slate-200"
            >
              {t('carbonRateValue', { kg: formatNumber(metrics.carbonKgPerHour, 1) })}
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

// Always mounted (DeferredOperationalUI) but off by default: keep the tick-rate
// subscriptions and metric walks in the body so a hidden dashboard costs nothing.
export const EnergyDashboard: React.FC = () => {
  const show = useAIConfigStore((state) => state.showEnergyDashboard);
  return show ? <EnergyDashboardBody /> : null;
};
