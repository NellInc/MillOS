import React, { useMemo } from 'react';
import { Activity, Boxes, Cpu, Gauge, MapPin, Route, ShieldCheck } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useProductionStore } from '../../../stores/productionStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { openProgramme } from '../../../stores/programmeCommitment';
import { useSafetyStore } from '../../../stores/safetyStore';
import { AgentCockpit } from './AgentCockpit';
import { WorkplaceLab } from './WorkplaceLab';
import { LearningNote } from '../../knowledge/LearningNote';
import { formatFixed, useT } from '../../../i18n';
import { autonomyPanelMessages } from './AutonomyPanel.messages';
import { plantReadinessIndex } from '../../../simulation/plantReadiness';
import { useRunningThroughput } from '../../../hooks/useRunningThroughput';
import { dispatchFocusMachine, dispatchOpenWorkspace } from '../../../utils/millosNavigation';

const MetricCard: React.FC<{
  label: string;
  value: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = ({ label, value, detail, icon: Icon, accent }) => (
  <div className="millos-well rounded-xl p-3">
    <div className="flex items-center justify-between gap-3">
      <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-slate-300">
        {label}
      </span>
      <Icon className={`h-4 w-4 ${accent}`} aria-hidden="true" />
    </div>
    <div className="mt-2 text-xl font-bold tabular-nums text-white">{value}</div>
    <div className="mt-1 text-xs leading-4 text-slate-300">{detail}</div>
  </div>
);

const StatusLine: React.FC<{
  label: string;
  ready: boolean;
  detail: string;
  action?: React.ReactNode;
}> = ({ label, ready, detail, action }) => (
  <div className="millos-well flex items-start gap-3 rounded-xl p-2.5">
    <span
      className={`mt-1 h-2 w-2 flex-none rounded-full ${
        ready
          ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.55)]'
          : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.55)]'
      }`}
      aria-hidden="true"
    />
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium text-slate-200">{label}</div>
        {action}
      </div>
      <div className="mt-0.5 text-xs leading-4 text-slate-300">{detail}</div>
    </div>
  </div>
);

export const AutonomyPanel: React.FC = () => {
  const t = useT(autonomyPanelMessages);
  const { machines, metrics, dockStatus } = useProductionStore(
    useShallow((state) => ({
      machines: state.machines,
      metrics: state.metrics,
      dockStatus: state.dockStatus,
    }))
  );
  // The goal is the running programme's committed tonnes (D11), as the HUD
  // shows it; with no programme open there is no card.
  const programme = useOperationsCampaignStore(useShallow((state) => openProgramme(state.orders)));
  const { forkliftEmergencyStop, safetyMetrics } = useSafetyStore(
    useShallow((state) => ({
      forkliftEmergencyStop: state.forkliftEmergencyStop,
      safetyMetrics: state.safetyMetrics,
    }))
  );

  const runningAssets = machines.filter((machine) => machine.status === 'running').length;
  const alarmedList = machines.filter(
    (machine) => machine.status === 'warning' || machine.status === 'critical'
  );
  const alarmedAssets = alarmedList.length;
  const primaryAlarmedMachine = useMemo(() => {
    if (alarmedList.length === 0) return null;
    return [...alarmedList].sort((a, b) => {
      const aCrit = a.status === 'critical' ? 1 : 0;
      const bCrit = b.status === 'critical' ? 1 : 0;
      if (bCrit !== aCrit) return bCrit - aCrit;
      const aWear = Number.isFinite(a.metrics?.wear) ? a.metrics.wear : 0;
      const bWear = Number.isFinite(b.metrics?.wear) ? b.metrics.wear : 0;
      return bWear - aWear;
    })[0];
  }, [alarmedList]);
  // 0 while the clock is held: a paused plant packs nothing.
  const shownThroughput = useRunningThroughput();
  const readiness = useMemo(
    () =>
      plantReadinessIndex({
        efficiency: metrics.efficiency,
        uptime: metrics.uptime,
        quality: metrics.quality,
      }),
    [metrics.efficiency, metrics.quality, metrics.uptime]
  );

  return (
    // ContextSidebar clips its body (`flex-1 overflow-clip`), so the panel owns
    // its scroll root like its siblings. Working if the wheel reaches AgentCockpit.
    <div
      className="h-full space-y-4 overflow-y-auto overscroll-contain p-3"
      data-testid="autonomy-panel"
    >
      <WorkplaceLab />
      {/* 5.1: the panel opens on the season's next step; the plant's state and
          the agents sit behind their own disclosure. */}
      <details className="space-y-4">
        <summary className="millos-card millos-card-interactive flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          <span className="rounded-xl border border-cyan-300/25 bg-cyan-400/12 p-2">
            <Cpu className="h-5 w-5 text-cyan-300" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-[-0.015em] text-white">
            {t('plantStateTitle')}
          </span>
        </summary>
        <section className="millos-card mt-4 overflow-hidden rounded-2xl border-cyan-300/25 p-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="text-3xl font-black tracking-[-0.02em] tabular-nums text-cyan-200">
                {formatFixed(readiness, 0)}%
              </div>
              <div className="text-xs uppercase tracking-[0.12em] text-slate-300">
                {t('readinessIndex')}
              </div>
            </div>
            <div className="w-32" aria-hidden="true">
              <div className="millos-meter-track h-2 overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, Number.isFinite(readiness) ? readiness : 0))}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-2" aria-label={t('metricsLabel')}>
          <MetricCard
            label={t('activeAssets')}
            value={`${formatFixed(runningAssets, 0)}/${formatFixed(machines.length, 0)}`}
            detail={t('activeAssetsDetail', { count: alarmedAssets })}
            icon={Activity}
            accent="text-emerald-400"
          />
          <MetricCard
            label={t('throughput')}
            value={formatFixed(shownThroughput, 0)}
            detail={t('throughputDetail')}
            icon={Gauge}
            accent="text-cyan-400"
          />
          {programme && (
            <MetricCard
              label={t('programme')}
              value={`${formatFixed(programme.percent, 1)}%`}
              detail={t('programmeDetail', {
                shipped: formatFixed(programme.shippedT, 1),
                committed: formatFixed(programme.committedT, 1),
              })}
              icon={Boxes}
              accent="text-violet-400"
            />
          )}
          <MetricCard
            label={t('safetyStops')}
            value={formatFixed(safetyMetrics.safetyStops, 0)}
            detail={t('safetyStopsDetail', { count: safetyMetrics.nearMisses })}
            icon={ShieldCheck}
            accent="text-amber-400"
          />
        </section>

        <section className="millos-card rounded-xl p-3">
          <div className="mb-2 flex items-center gap-2">
            <Route className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-300">
              {t('coordinationHeading')}
            </h3>
          </div>
          <div className="space-y-2">
            <StatusLine
              label={t('processControl')}
              ready={alarmedAssets === 0}
              detail={
                alarmedAssets === 0 ? t('processAgree') : t('processHeld', { count: alarmedAssets })
              }
              action={
                primaryAlarmedMachine ? (
                  <button
                    type="button"
                    data-testid="autonomy-focus-alarmed"
                    onClick={() => dispatchFocusMachine(primaryAlarmedMachine.id)}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 text-[0.6875rem] font-medium text-amber-200 transition-colors motion-reduce:transition-none hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    {t('inspectMachine', { machine: primaryAlarmedMachine.name })}
                  </button>
                ) : undefined
              }
            />
            <StatusLine
              label={t('vehicleOrchestration')}
              ready={!forkliftEmergencyStop}
              detail={forkliftEmergencyStop ? t('forkliftsGrounded') : t('forkliftsShare')}
              action={
                forkliftEmergencyStop ? (
                  <button
                    type="button"
                    data-testid="autonomy-open-safety"
                    onClick={() => dispatchOpenWorkspace('safety')}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 text-[0.6875rem] font-medium text-amber-200 transition-colors motion-reduce:transition-none hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {t('openSafety')}
                  </button>
                ) : undefined
              }
            />
            <StatusLine
              label={t('receivingSequence')}
              ready={dockStatus.receiving.status === 'clear'}
              detail={t('receivingDockState', { status: dockStatus.receiving.status })}
            />
            <StatusLine
              label={t('shippingSequence')}
              ready={dockStatus.shipping.status === 'clear'}
              detail={t('shippingDockState', { status: dockStatus.shipping.status })}
            />
          </div>
        </section>

        <LearningNote entryId="autonomous-evidence" />
        <AgentCockpit />
      </details>
    </div>
  );
};

export default AutonomyPanel;
