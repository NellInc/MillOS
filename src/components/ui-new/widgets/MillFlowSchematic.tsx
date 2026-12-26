import React, { useMemo } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, Focus, Workflow } from 'lucide-react';
import { MachineType, type MachineData } from '../../../types';
import { useProductionStore } from '../../../stores/productionStore';
import { useMaterialFlowStore, type MachineBuffer } from '../../../stores/materialFlowStore';
import { getMachineOperationalState } from '../../../simulation/machineMotion';
import { getMachineEnergy } from '../../../utils/energyCalculations';
import { formatFixed, formatGrouped, useT } from '../../../i18n';
import { millFlowSchematicMessages } from './MillFlowSchematic.messages';
import { dispatchOpenDatalinks } from '../../../utils/millosNavigation';

export type StageFlowState = 'faulted' | 'blocked' | 'starved' | 'warning' | 'idle' | 'operating';

export interface MillStageSnapshot {
  step: number;
  type: MachineType;
  guideId: string;
  total: number;
  running: number;
  warning: number;
  critical: number;
  idle: number;
  bufferedKg: number;
  powerKw: number;
  maxWear: number;
  state: StageFlowState;
  focusMachineId: string | null;
  focusMachineName: string | null;
}

export interface MillBottleneck {
  machineId: string;
  machineName: string;
  stageType: MachineType;
  state: Exclude<StageFlowState, 'operating'>;
  wear: number;
}

export interface MillFlowAnalysis {
  stages: MillStageSnapshot[];
  bottleneck: MillBottleneck | null;
}

const STAGE_SPECS = [
  { step: 1, type: MachineType.SILO, guideId: 'milling-cleaning-tempering' },
  { step: 2, type: MachineType.ROLLER_MILL, guideId: 'milling-break-reduction' },
  { step: 3, type: MachineType.PLANSIFTER, guideId: 'milling-purifiers' },
  { step: 4, type: MachineType.PACKER, guideId: 'milling-extraction-ash' },
] as const;

const STATE_PRIORITY: Record<StageFlowState, number> = {
  faulted: 5,
  blocked: 4,
  starved: 3,
  warning: 2,
  idle: 1,
  operating: 0,
};

function safeAmount(amount: number): number {
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
}

function bufferMassKg(buffer: MachineBuffer | undefined): number {
  if (!buffer) return 0;
  let total = 0;
  for (const item of buffer.inputBuffer) total += safeAmount(item.amount);
  for (const item of buffer.outputBuffer) total += safeAmount(item.amount);
  return total;
}

function unitWear(machine: MachineData): number {
  const wear = machine.metrics?.wear;
  return typeof wear === 'number' && Number.isFinite(wear) ? Math.max(0, wear) : 0;
}

function unitFlowState(machine: MachineData, buffer: MachineBuffer | undefined): StageFlowState {
  if (machine.status === 'critical') return 'faulted';
  if (buffer) {
    const op = getMachineOperationalState(machine.status, buffer);
    if (op === 'faulted') return 'faulted';
    // A full storage silo holds grain inventory rather than blocking a processing stage.
    if (op === 'blocked' && machine.type !== MachineType.SILO) return 'blocked';
    if (op === 'starved') return 'starved';
    if (op === 'stopped') return 'idle';
  }
  if (machine.status === 'warning') return 'warning';
  if (machine.status === 'idle') return 'idle';
  return 'operating';
}

function pickUrgentMachine(
  units: readonly MachineData[],
  buffers: ReadonlyMap<string, MachineBuffer>
): { machine: MachineData; state: StageFlowState } | null {
  let chosen: {
    machine: MachineData;
    state: StageFlowState;
    priority: number;
    wear: number;
  } | null = null;
  for (const machine of units) {
    const state = unitFlowState(machine, buffers.get(machine.id));
    const priority = STATE_PRIORITY[state];
    const wear = unitWear(machine);
    if (
      !chosen ||
      priority > chosen.priority ||
      (priority === chosen.priority && wear > chosen.wear)
    ) {
      chosen = { machine, state, priority, wear };
    }
  }
  return chosen ? { machine: chosen.machine, state: chosen.state } : null;
}

/**
 * Pure snapshot of the four live milling zones (Silos -> Roller Mills ->
 * Plansifters -> Packers) and the single highest-priority bottleneck, read
 * directly from machine state and material buffers.
 */
export function analyzeMillFlow(
  machines: readonly MachineData[],
  machineBuffers: ReadonlyMap<string, MachineBuffer>,
  productionSpeed = 1
): MillFlowAnalysis {
  let topBottleneck: { bottleneck: MillBottleneck; priority: number } | null = null;

  const stages: MillStageSnapshot[] = STAGE_SPECS.map((spec) => {
    const units = machines.filter((machine) => machine.type === spec.type);
    let running = 0;
    let idle = 0;
    let warning = 0;
    let critical = 0;

    let bufferedKg = 0;
    let powerKw = 0;
    let maxWear = 0;
    for (const unit of units) {
      const state = unitFlowState(unit, machineBuffers.get(unit.id));
      if (state === 'operating' || state === 'warning') running++;
      if (state === 'warning') warning++;
      if (state === 'idle') idle++;
      if (state === 'faulted') critical++;
      bufferedKg += bufferMassKg(machineBuffers.get(unit.id));
      powerKw += getMachineEnergy(unit, productionSpeed);
      const wear = unitWear(unit);
      if (wear > maxWear) maxWear = wear;
    }

    const urgent = pickUrgentMachine(units, machineBuffers);
    let stageState: StageFlowState = 'operating';
    if (units.length === 0 || idle === units.length) {
      stageState = 'idle';
    } else if (critical > 0) {
      stageState = 'faulted';
    } else if (urgent && urgent.state !== 'operating') {
      // A single idle spare unit alongside flowing units does not stall the stage.
      if (urgent.state === 'idle' && running > 0) {
        stageState = warning > 0 ? 'warning' : 'operating';
      } else {
        stageState = urgent.state;
      }
    }

    if (urgent && stageState !== 'operating') {
      const priority = STATE_PRIORITY[stageState];
      const wear = unitWear(urgent.machine);
      if (
        !topBottleneck ||
        priority > topBottleneck.priority ||
        (priority === topBottleneck.priority && wear > topBottleneck.bottleneck.wear)
      ) {
        topBottleneck = {
          priority,
          bottleneck: {
            machineId: urgent.machine.id,
            machineName: urgent.machine.name,
            stageType: spec.type,
            state: stageState,
            wear,
          },
        };
      }
    }

    return {
      step: spec.step,
      type: spec.type,
      guideId: spec.guideId,
      total: units.length,
      running,
      warning,
      critical,
      idle,
      bufferedKg,
      powerKw,
      maxWear,
      state: stageState,
      focusMachineId: urgent?.machine.id ?? null,
      focusMachineName: urgent?.machine.name ?? null,
    };
  });

  return {
    stages,
    bottleneck: topBottleneck ? (topBottleneck as { bottleneck: MillBottleneck }).bottleneck : null,
  };
}

const STAGE_LABEL_KEY: Record<
  MachineType,
  'stageSilos' | 'stageMills' | 'stageSifters' | 'stagePackers'
> = {
  [MachineType.SILO]: 'stageSilos',
  [MachineType.ROLLER_MILL]: 'stageMills',
  [MachineType.PLANSIFTER]: 'stageSifters',
  [MachineType.PACKER]: 'stagePackers',
  [MachineType.CONTROL_ROOM]: 'stagePackers',
};

const STATE_LABEL_KEY: Record<
  StageFlowState,
  'stateOperating' | 'stateStarved' | 'stateBlocked' | 'stateWarning' | 'stateFaulted' | 'stateIdle'
> = {
  operating: 'stateOperating',
  starved: 'stateStarved',
  blocked: 'stateBlocked',
  warning: 'stateWarning',
  faulted: 'stateFaulted',
  idle: 'stateIdle',
};

const STATE_STYLES: Record<StageFlowState, { dot: string; badge: string; border: string }> = {
  operating: {
    dot: 'bg-emerald-400',
    badge: 'text-emerald-300',
    border: 'border-slate-700/70 hover:border-cyan-400/50',
  },
  warning: {
    dot: 'bg-amber-400',
    badge: 'text-amber-300',
    border: 'border-amber-500/45 hover:border-amber-400/70',
  },
  starved: {
    dot: 'bg-amber-400',
    badge: 'text-amber-300',
    border: 'border-amber-500/45 hover:border-amber-400/70',
  },
  blocked: {
    dot: 'bg-orange-400',
    badge: 'text-orange-300',
    border: 'border-orange-500/45 hover:border-orange-400/70',
  },
  faulted: {
    dot: 'bg-rose-400',
    badge: 'text-rose-300',
    border: 'border-rose-500/55 hover:border-rose-400/80',
  },
  idle: {
    dot: 'bg-slate-400',
    badge: 'text-slate-300',
    border: 'border-slate-700/60 hover:border-slate-500',
  },
};

export const MillFlowSchematic: React.FC<{
  onFocusMachine?: (machineId: string) => void;
}> = React.memo(({ onFocusMachine }) => {
  const machines = useProductionStore((state) => state.machines);
  const productionSpeed = useProductionStore((state) => state.productionSpeed);
  const machineBuffers = useMaterialFlowStore((state) => state.machineBuffers);
  const t = useT(millFlowSchematicMessages);

  const analysis = useMemo(
    () => analyzeMillFlow(machines, machineBuffers, productionSpeed),
    [machines, machineBuffers, productionSpeed]
  );

  if (machines.length === 0) return null;

  const { stages, bottleneck } = analysis;

  return (
    <section
      aria-label={t('heading')}
      data-testid="mill-flow-schematic"
      className="millos-card rounded-xl p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
          <Workflow size={14} className="text-cyan-400" aria-hidden="true" />
          {t('heading')}
        </h3>
        {!bottleneck && (
          <span className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-emerald-300">
            <CheckCircle2 size={12} aria-hidden="true" />
            {t('stateOperating')}
          </span>
        )}
      </div>

      {bottleneck && (
        <div
          data-testid="mill-flow-bottleneck"
          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
            bottleneck.state === 'faulted'
              ? 'border-rose-500/45 bg-rose-950/35 text-rose-100'
              : bottleneck.state === 'idle'
                ? 'border-slate-600/60 bg-slate-900/50 text-slate-200'
                : 'border-amber-500/45 bg-amber-950/30 text-amber-100'
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5 leading-snug">
            <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              {bottleneck.state === 'warning' && bottleneck.wear > 0
                ? t('bottleneckWear', {
                    machine: bottleneck.machineName,
                    state: t(STATE_LABEL_KEY[bottleneck.state]),
                    wear: formatFixed(bottleneck.wear, 0),
                  })
                : t('bottleneckLine', {
                    machine: bottleneck.machineName,
                    state: t(STATE_LABEL_KEY[bottleneck.state]),
                  })}
            </span>
          </span>
          {onFocusMachine && (
            <button
              type="button"
              onClick={() => onFocusMachine(bottleneck.machineId)}
              aria-label={t('focusUnit', { machine: bottleneck.machineName })}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2.5 text-[0.6875rem] font-semibold text-white transition-colors motion-reduce:transition-none hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Focus size={12} aria-hidden="true" />
              {bottleneck.machineName}
            </button>
          )}
        </div>
      )}

      <ol className="grid grid-cols-2 gap-2">
        {stages.map((stage) => {
          const stageName = t(STAGE_LABEL_KEY[stage.type]);
          const stateLabel = t(STATE_LABEL_KEY[stage.state]);
          const styles = STATE_STYLES[stage.state];
          const isBottleneckStage = bottleneck?.stageType === stage.type;
          const canFocus = Boolean(onFocusMachine && stage.focusMachineId);

          return (
            <li
              key={stage.type}
              data-stage-type={stage.type}
              data-stage-state={stage.state}
              className={`millos-well flex flex-col justify-between rounded-xl border p-2.5 transition-colors motion-reduce:transition-none ${styles.border} ${
                isBottleneckStage ? 'ring-1 ring-amber-400/45' : ''
              }`}
            >
              {canFocus && stage.focusMachineId && stage.focusMachineName ? (
                <button
                  type="button"
                  onClick={() => onFocusMachine?.(stage.focusMachineId!)}
                  aria-label={t('focusStage', {
                    stage: stageName,
                    machine: stage.focusMachineName,
                  })}
                  className="w-full min-h-11 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <StageSummary
                    step={stage.step}
                    stageName={stageName}
                    stateLabel={stateLabel}
                    dotClass={styles.dot}
                    badgeClass={styles.badge}
                    runningLabel={t('unitsRunning', {
                      running: formatFixed(stage.running, 0),
                      total: formatFixed(stage.total, 0),
                    })}
                    massLabel={t('bufferedKg', {
                      kg: formatGrouped(Math.round(stage.bufferedKg)),
                    })}
                    powerLabel={t('stagePower', { kw: formatFixed(stage.powerKw, 0) })}
                    maxWear={stage.maxWear}
                    wearLabel={t('stageWear', { wear: formatFixed(stage.maxWear, 0) })}
                  />
                </button>
              ) : (
                <div className="min-h-11">
                  <StageSummary
                    step={stage.step}
                    stageName={stageName}
                    stateLabel={stateLabel}
                    dotClass={styles.dot}
                    badgeClass={styles.badge}
                    runningLabel={t('unitsRunning', {
                      running: formatFixed(stage.running, 0),
                      total: formatFixed(stage.total, 0),
                    })}
                    massLabel={t('bufferedKg', {
                      kg: formatGrouped(Math.round(stage.bufferedKg)),
                    })}
                    powerLabel={t('stagePower', { kw: formatFixed(stage.powerKw, 0) })}
                    maxWear={stage.maxWear}
                    wearLabel={t('stageWear', { wear: formatFixed(stage.maxWear, 0) })}
                  />
                </div>
              )}

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 border-t border-white/5 pt-1">
                <span className="truncate text-[0.6875rem] text-slate-300">
                  {stage.focusMachineName ?? ''}
                </span>
                <button
                  type="button"
                  onClick={() => dispatchOpenDatalinks(stage.guideId)}
                  aria-label={t('openGuide', { stage: stageName })}
                  className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1 rounded px-2 text-[0.6875rem] font-medium text-cyan-300 transition-colors motion-reduce:transition-none hover:bg-cyan-500/15 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <BookOpen size={11} aria-hidden="true" />
                  {t('guideLabel')}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
});

const StageSummary: React.FC<{
  step: number;
  stageName: string;
  stateLabel: string;
  dotClass: string;
  badgeClass: string;
  runningLabel: string;
  massLabel: string;
  powerLabel: string;
  maxWear: number;
  wearLabel: string;
}> = ({
  step,
  stageName,
  stateLabel,
  dotClass,
  badgeClass,
  runningLabel,
  massLabel,
  powerLabel,
  maxWear,
  wearLabel,
}) => (
  <>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span className="inline-flex flex-1 items-center gap-1.5 text-[0.6875rem] font-semibold text-white">
        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-md bg-cyan-400/15 border border-cyan-300/25 font-mono text-[0.6875rem] text-cyan-200">
          {step}
        </span>
        {stageName}
      </span>
      <span className="ml-auto font-mono text-[0.6875rem] tabular-nums text-slate-300">
        {runningLabel}
      </span>
    </div>
    <div className="mt-1 flex items-center justify-between gap-1">
      <span className={`inline-flex items-center gap-1 text-[0.6875rem] font-medium ${badgeClass}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
        {stateLabel}
      </span>
      <span className="font-mono text-[0.6875rem] tabular-nums text-slate-200">{massLabel}</span>
    </div>
    <div className="mt-1 flex items-center justify-between gap-1 text-[0.6875rem] font-mono tabular-nums text-slate-300">
      <span>{powerLabel}</span>
      {maxWear >= 50 && (
        <span className={maxWear >= 80 ? 'text-rose-300 font-semibold' : 'text-amber-300'}>
          {wearLabel}
        </span>
      )}
    </div>
    {maxWear >= 50 && (
      <div
        className="millos-meter-track mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
        aria-hidden="true"
      >
        <div
          className={`h-full rounded-full ${maxWear >= 80 ? 'bg-rose-400' : 'bg-amber-400'}`}
          style={{ width: `${Math.min(100, Math.max(0, maxWear))}%` }}
        />
      </div>
    )}
  </>
);
