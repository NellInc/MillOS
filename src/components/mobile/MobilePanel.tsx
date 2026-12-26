import { closePanelLessons } from '../../stores/processInspectionStore';
import { ProcessInspectionCard } from '../ui-new/widgets/ProcessInspectionCard';
import { WindmillLearningCard } from '../ui-new/widgets/WindmillLearningCard';
import React from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Home,
  Brain,
  Activity,
  Shield,
  Settings,
  Play,
  Pause,
  AlertTriangle,
  Zap,
  TrendingUp,
  CheckCircle,
  Clock,
  Wifi,
  WifiOff,
  Gauge,
  Package,
  FastForward,
  Heart,
  Truck,
  ScrollText,
  Info,
  MessageSquare,
} from 'lucide-react';
import { AboutModal } from '../AboutModal';
import { NoteDialog } from '../feedback/NoteDialog';
import { noteDialogMessages } from '../feedback/NoteDialog.messages';
import { handleRovingKeyDown } from '../../utils/rovingFocus';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { ChroniclePanel } from '../chronicle/ChroniclePanel';
import type { DockMode } from '../ui-new/dock/Dock';
import { useProductionStore } from '../../stores/productionStore';
import { useUIStore } from '../../stores/uiStore';
import {
  selectChosenPace,
  selectPaceUnderPause,
  useGameSimulationStore,
} from '../../stores/gameSimulationStore';
import { computeSafetyScore, useSafetyStore } from '../../stores/safetyStore';
import {
  recordOperatorAction,
  useOperationsCampaignStore,
} from '../../stores/operationsCampaignStore';
import { openProgramme } from '../../stores/programmeCommitment';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { incidentDraft } from '../../stores/incidentDraft';
import { SafetyPanel } from '../ui-new/panels/SafetyPanel';
import { SettingsPanel } from '../ui-new/panels/SettingsPanel';
import { MODAL_SELECTOR } from '../ui/useModalDialogOpen';
import { JevAdvisoryPanel } from '../ui/JevAdvisoryPanel';
import { OnDeviceOperatorRecord } from '../ui/OnDeviceOperatorRecord';
import { DecisionAuthorTag } from '../ui/DecisionAuthorTag';
import { ModelFailureLine } from '../ui/ModelFailureLine';
import { useAISettingsRequest } from '../aiSettingsRoute';
import { WorkplaceLab } from '../ui-new/widgets/WorkplaceLab';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  capitalizeIn,
  formatFixed,
  formatGrouped,
  useLocale,
  useT,
  type Translator,
} from '../../i18n';
import { mobilePanelMessages } from './MobilePanel.messages';
import { useAnswerInView } from './useAnswerInView';
import { aiCommandCenterMessages } from '../AICommandCenter.messages';
import { AISettingsModal } from '../AISettingsModal';
import { PartnerProposalCards } from '../PartnerProposalCards';
import { applyDecisionEffects, decisionCardText } from '../../utils/aiEngine';
import { alertText } from '../../i18n/alertCopy';
import { formatPaceRatio, PACE_GAME_SPEEDS, STANDARD_GAME_SPEED } from '../../simulation/pace';
import { useRunningThroughput } from '../../hooks/useRunningThroughput';
import { paceMessages } from '../../simulation/pace.messages';

import { OperationsPlayCard, PaceHoldNote, ShiftDebrief } from '../ui-new/onboarding/PlayableShift';
import { PlayRhythmChoices } from '../ui-new/hud/PlayRhythmChoices';
import {
  BatchGenealogySection,
  EnergyTariffSection,
  MaintenanceSection,
  ShiftOeeSection,
} from '../ui-new/panels/OverviewPanel';
import { MillFlowSchematic } from '../ui-new/widgets/MillFlowSchematic';
import { plantReadinessIndex } from '../../simulation/plantReadiness';
import { deriveOperationsPlay } from '../../simulation/operationsPlay';
import { REPLAY_GETTING_STARTED_EVENT } from '../ui-new/onboarding/replayGettingStarted';
import { dispatchFocusMachine, MILLOS_NAV_EVENTS } from '../../utils/millosNavigation';
import { formatClockMinute, selectClockMinuteOfDay } from '../../utils/timeFormatting';

interface MobilePanelProps {
  isVisible: boolean;
  content: DockMode | null;
  onClose: () => void;
}

// Animation variants for the panel
const panelVariants = {
  hidden: {
    opacity: 0,
    y: '100%',
    scale: 0.95,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring' as const, damping: 25, stiffness: 300 },
  },
  exit: {
    opacity: 0,
    y: '50%',
    transition: { duration: 0.2 },
  },
};

// Working if reduced-motion panels have no translated or scaled first paint,
// including when the OS preference changes while the app is already open.
const reducedPanelVariants = {
  hidden: { opacity: 0, y: 0, scale: 1 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0 } },
  exit: { opacity: 0, y: 0, scale: 1, transition: { duration: 0 } },
};

// Get icon for panel header
const getPanelIcon = (mode: DockMode) => {
  const iconClass = 'w-5 h-5 shrink-0';
  switch (mode) {
    case 'production':
    case 'overview':
      return <Home className={iconClass} aria-hidden="true" />;
    case 'ai':
      return <Brain className={iconClass} aria-hidden="true" />;
    case 'scada':
      return <Activity className={iconClass} aria-hidden="true" />;
    case 'safety':
      return <Shield className={iconClass} aria-hidden="true" />;
    case 'settings':
      return <Settings className={iconClass} aria-hidden="true" />;
    case 'management':
      return <Heart className={iconClass} aria-hidden="true" />;
    case 'chronicle':
      return <ScrollText className={iconClass} aria-hidden="true" />;
    default:
      return <Home className={iconClass} aria-hidden="true" />;
  }
};

type PanelT = Translator<(typeof mobilePanelMessages)['en']>;

// Get title for panel header
const getPanelTitle = (mode: DockMode, t: PanelT) => {
  switch (mode) {
    case 'production':
      return t('titleProduction');
    case 'overview':
      return t('titleOverview');
    case 'ai':
      return t('titleAi');
    case 'scada':
      return t('titleScada');
    case 'safety':
      return t('titleSafety');
    case 'settings':
      return t('titleSettings');
    case 'management':
      return t('titleManagement');
    case 'chronicle':
      return t('titleChronicle');
    default:
      return t('titlePanel');
  }
};

// Store enums rendered as copy; an unknown value falls back to its old raw form.
const SHIFT_KEYS = {
  morning: 'shiftMorning',
  afternoon: 'shiftAfternoon',
  night: 'shiftNight',
} as const;

const STAGE_KEYS = {
  planning: 'stagePlanning',
  milling: 'stageMilling',
  quality_hold: 'stageQualityHold',
  ready_to_load: 'stageReadyToLoad',
  loading: 'stageLoading',
  ready_to_dispatch: 'stageReadyToDispatch',
  dispatched: 'stageDispatched',
  fulfilled: 'stageFulfilled',
} as const;

const MATERIAL_KEYS = {
  wheat_grain: 'materialWheatGrain',
  corn_grain: 'materialCornGrain',
  flour: 'materialFlour',
  semolina: 'materialSemolina',
} as const;

const formatShift = (shift: string, t: PanelT) => {
  const key = Object.prototype.hasOwnProperty.call(SHIFT_KEYS, shift)
    ? SHIFT_KEYS[shift as keyof typeof SHIFT_KEYS]
    : undefined;
  return key ? t(key) : shift;
};

const formatStage = (stage: string, t: PanelT) => {
  const key = Object.prototype.hasOwnProperty.call(STAGE_KEYS, stage)
    ? STAGE_KEYS[stage as keyof typeof STAGE_KEYS]
    : undefined;
  return key ? t(key) : stage.replaceAll('_', ' ');
};

const formatMaterial = (material: string, t: PanelT) => {
  const key = Object.prototype.hasOwnProperty.call(MATERIAL_KEYS, material)
    ? MATERIAL_KEYS[material as keyof typeof MATERIAL_KEYS]
    : undefined;
  return key ? t(key) : material.replaceAll('_', ' ');
};

// The guided delivery reads the hold from the line, not from the shift card,
// whose alarm and recovery steps outrank quality. Working if the guide's QC
// step unfolds the batches with an alarm up.
const qualityIsNext = () => {
  const state = useOperationsCampaignStore.getState();
  return (
    state.execution.stage === 'quality_hold' ||
    deriveOperationsPlay(state).nextAction.kind === 'quality'
  );
};

// Overview panel content - comprehensive version matching desktop
const MOBILE_PACE_LABELS: Record<number, string> = { 15: '1/2x', 30: '1x', 60: '2x', 120: '4x' };
const OverviewContent: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const focusFloorMachine = React.useCallback(
    (machineId: string) => {
      onClose?.();
      dispatchFocusMachine(machineId);
    },
    [onClose]
  );
  const t = useT(mobilePanelMessages);
  // 0 while the clock is held: a paused plant packs nothing.
  const shownThroughput = useRunningThroughput();
  const pace = useT(paceMessages);
  const locale = useLocale();
  const metrics = useProductionStore((s) => s.metrics);
  const machines = useProductionStore((s) => s.machines);
  const totalBagsProduced = useProductionStore((s) => s.totalBagsProduced);
  const productionSpeed = useProductionStore((s) => s.productionSpeed);

  const clockMinute = useGameSimulationStore(selectClockMinuteOfDay);
  const currentShift = useGameSimulationStore((s) => s.currentShift);
  const gameSpeed = useGameSimulationStore((s) => s.gameSpeed);
  // The same chosen pace and hold note as Shift pace (TeachingPace).
  const chosenPace = useGameSimulationStore(selectChosenPace);
  const choosePace = useGameSimulationStore((s) => s.choosePace);
  const [paceRefusal, setPaceRefusal] = React.useState(0);

  const safetyMetrics = useSafetyStore((s) => s.safetyMetrics);
  const campaignOrders = useOperationsCampaignStore((s) => s.orders);
  // The goal is the running programme's committed tonnes (D11), as the HUD
  // shows it; with no programme open there is no target tile.
  const programme = React.useMemo(() => openProgramme(campaignOrders), [campaignOrders]);
  const campaignIncidents = useOperationsCampaignStore((s) => s.incidents);
  const campaignConstraints = useOperationsCampaignStore((s) => s.constraints);
  const campaignEconomics = useOperationsCampaignStore((s) => s.economics);
  const campaignExecution = useOperationsCampaignStore((s) => s.execution);

  // Machine status counts
  const machineStats = {
    running: machines.filter((m) => m.status === 'running').length,
    warning: machines.filter((m) => m.status === 'warning').length,
    critical: machines.filter((m) => m.status === 'critical').length,
    idle: machines.filter((m) => m.status === 'idle').length,
  };

  // The shift card's lead constraint (a critical stop before any warning), so
  // the two on this sheet never name different ones.
  const constraintBlockers = campaignConstraints.filter(
    (constraint) => constraint.severity !== 'info'
  );
  const leadConstraint =
    constraintBlockers.find((constraint) => constraint.severity === 'critical') ??
    constraintBlockers[0];

  // The one safety score the HUD and the desktop Overview show.
  const safetyScore = computeSafetyScore(safetyMetrics);

  // The quality hold lives in the batch section, folded here to save room.
  // The shift card's quality next action and the guide's QC step land on this
  // sheet, so it opens while quality is the next action and again when that
  // action is pressed here. Working if 'Review the quality hold in Overview'
  // always shows the batches it names.
  const batchRef = React.useRef<HTMLDetailsElement>(null);
  const [batchOpen, setBatchOpen] = React.useState(qualityIsNext);
  React.useEffect(() => {
    let scrollFrame: number | null = null;
    const reveal = (event: Event) => {
      if ((event as CustomEvent<unknown>).detail !== 'overview' || !qualityIsNext()) return;
      setBatchOpen(true);
      if (scrollFrame !== null) cancelAnimationFrame(scrollFrame);
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = null;
        batchRef.current?.scrollIntoView?.({ block: 'start' });
      });
    };
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, reveal);
    return () => {
      if (scrollFrame !== null) cancelAnimationFrame(scrollFrame);
      window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, reveal);
    };
  }, []);

  const hasOpenProposals = usePartnerProposalStore((s) =>
    s.proposals.some((proposal) => proposal.status === 'open')
  );

  return (
    <div className="space-y-3">
      {hasOpenProposals && (
        <div className="[&_button]:min-h-11">
          <PartnerProposalCards show="cards" />
        </div>
      )}
      <OperationsPlayCard />
      <WindmillLearningCard />
      <ProcessInspectionCard />
      <ShiftDebrief />
      <MillFlowSchematic onFocusMachine={focusFloorMachine} />
      <ShiftOeeSection />
      <EnergyTariffSection />
      <details
        ref={batchRef}
        open={batchOpen}
        onToggle={(event) => setBatchOpen(event.currentTarget.open)}
        className="rounded-xl border border-slate-700 p-3"
      >
        <summary className="min-h-11 cursor-pointer rounded py-3 text-sm font-semibold text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          {t('batchTraceability')}
        </summary>
        <BatchGenealogySection />
      </details>
      {/* The repair next action lands here on a phone, as it does in Overview. */}
      <MaintenanceSection onFocusMachine={focusFloorMachine} />
      {/* Time & Speed Controls */}
      <div className="bg-slate-800/50 rounded-lg p-2">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-300" aria-hidden="true" />
            <span className="text-lg font-mono tabular-nums font-bold text-white">
              {formatClockMinute(clockMinute)}
            </span>
            <span className={`text-[0.6875rem] text-slate-300 ${capitalizeIn(locale)}`}>
              {formatShift(currentShift, t)}
            </span>
          </div>
          <span
            className={`text-[0.6875rem] font-bold ${gameSpeed === 0 ? 'text-red-400' : 'text-green-400'}`}
          >
            {gameSpeed === 0 ? t('paused') : formatPaceRatio(gameSpeed)}
          </span>
        </div>
        {/* The same paces and words as Shift pace (src/simulation/pace.ts). */}
        <div className="flex gap-1.5" role="group" aria-label={pace('paceTitle')}>
          {PACE_GAME_SPEEDS.map((value) => (
            <button
              type="button"
              key={value}
              onClick={() => {
                // A new running pace is the player's decision; a pause is not.
                const before = selectPaceUnderPause(useGameSimulationStore.getState());
                // A feature's hold refuses the choice and is named (D21).
                if (choosePace(value) !== null) {
                  setPaceRefusal((count) => count + 1);
                  return;
                }
                if (value > 0 && value !== before)
                  recordOperatorAction({ kind: 'pace', gameSpeed: value });
              }}
              aria-label={pace(`pace${value}`)}
              aria-pressed={chosenPace === value}
              className={`flex-1 min-w-0 min-h-11 py-1.5 rounded text-[0.6875rem] font-bold flex items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                chosenPace === value ? 'bg-orange-700 text-white' : 'bg-slate-700 text-white/70'
              }`}
            >
              {value === 0 ? (
                <Pause className="w-3 h-3" aria-hidden="true" />
              ) : value > STANDARD_GAME_SPEED ? (
                <FastForward className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Play className="w-3 h-3" aria-hidden="true" />
              )}
              {value > 0 && <span aria-hidden="true">{MOBILE_PACE_LABELS[value]}</span>}
            </button>
          ))}
        </div>
        <PlayRhythmChoices onRefused={() => setPaceRefusal((count) => count + 1)} />
        <PaceHoldNote refusal={paceRefusal} />
      </div>

      {/* Production Metrics - 2x2 grid. At the 11 px label floor, four to a
          row leaves 64.5 px at 390 px and 'THROUGHPUT' needs 77.7 px; from
          640 px four fit at 127 px each. */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        <MiniMetric
          label={t('throughput')}
          value={formatGrouped(Math.round(shownThroughput))}
          icon={<Package className="w-3 h-3" aria-hidden="true" />}
          color="cyan"
        />
        {/* One decimal, as SCADA and the desktop Overview: rounded whole, the
            pre-test 99.5 quality read 100% here and 99.5 on every other sheet. */}
        <MiniMetric
          label={t('efficiency')}
          value={`${formatFixed(metrics.efficiency, 1)}%`}
          icon={<TrendingUp className="w-3 h-3" aria-hidden="true" />}
          color="green"
        />
        <MiniMetric
          label={t('uptime')}
          value={`${formatFixed(metrics.uptime, 1)}%`}
          icon={<Gauge className="w-3 h-3" aria-hidden="true" />}
          color="blue"
        />
        <MiniMetric
          label={t('quality')}
          value={`${formatFixed(metrics.quality, 1)}%`}
          icon={<CheckCircle className="w-3 h-3" aria-hidden="true" />}
          color="purple"
        />
      </div>

      {/* Machine Status */}
      <div className="bg-slate-800/50 rounded-lg p-2">
        <div className="text-[0.6875rem] text-slate-300 uppercase tracking-wider mb-1.5">
          {t('machines')}
        </div>
        <div className="grid grid-cols-4 gap-1">
          <MachineStatusBadge label={t('statusRun')} count={machineStats.running} color="green" />
          <MachineStatusBadge label={t('statusWarn')} count={machineStats.warning} color="yellow" />
          <MachineStatusBadge label={t('statusCrit')} count={machineStats.critical} color="red" />
          <MachineStatusBadge label={t('statusIdle')} count={machineStats.idle} color="slate" />
        </div>
      </div>

      {/* Programme commitment + Safety Score side by side */}
      <div className="grid grid-cols-2 gap-2">
        {programme && (
          <div className="bg-slate-800/50 rounded-lg p-2">
            <div className="flex justify-between text-[0.6875rem] mb-1">
              <span className="text-slate-300">{t('programme')}</span>
              {/* One decimal, rounded down, as the desktop Overview: a
                  programme one kilogram short never reads 100%. */}
              <span className="text-cyan-400 font-mono tabular-nums">
                {formatFixed(programme.percent, 1)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-700 rounded-full">
              <div
                className="h-full rounded-full bg-cyan-500"
                style={{
                  width: `${Math.min(100, Math.max(0, Number.isFinite(programme.percent) ? programme.percent : 0))}%`,
                }}
              />
            </div>
            <div className="text-[0.6875rem] tabular-nums text-slate-300 mt-1">
              {t('programmeTonnes', {
                shipped: formatFixed(programme.shippedT, 1),
                committed: formatFixed(programme.committedT, 1),
              })}
            </div>
          </div>
        )}

        {/* Safety Score: the whole row when no programme is open */}
        <div className={`bg-slate-800/50 rounded-lg p-2 ${programme ? '' : 'col-span-2'}`}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[0.6875rem] text-slate-300">{t('safety')}</span>
            <span
              className={`text-sm font-bold font-mono tabular-nums ${
                safetyScore > 90
                  ? 'text-green-400'
                  : safetyScore > 70
                    ? 'text-yellow-400'
                    : 'text-red-400'
              }`}
            >
              {formatFixed(safetyScore, 0)}%
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 text-[0.6875rem]">
            <div className="text-slate-300">
              {t('safetyStops')}{' '}
              <span className="text-slate-300">
                {formatFixed(safetyMetrics?.safetyStops ?? 0, 0)}
              </span>
            </div>
            <div className="text-slate-300">
              {t('daysSinceIncident')}{' '}
              <span className="text-slate-300">
                {formatFixed(safetyMetrics?.daysSinceIncident ?? 0, 0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Total Production */}
      <div className="rounded-lg border border-cyan-500/20 bg-cyan-950/20 p-2">
        <div className="flex items-center justify-between">
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-cyan-300">
            {t('operationsCampaign')}
          </span>
          <span className="font-mono text-[0.6875rem] text-slate-300">
            {t('ordersProgress', {
              done: formatFixed(
                campaignOrders.filter((order) => order.status === 'fulfilled').length,
                0
              ),
              total: formatFixed(campaignOrders.length, 0),
            })}
          </span>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-2 text-[0.6875rem]">
          <div className="text-slate-300">
            {t('activeIncidents')}{' '}
            <span className="font-semibold text-amber-300">
              {formatFixed(
                campaignIncidents.filter((incident) => incident.phase !== 'resolved').length,
                0
              )}
            </span>
          </div>
          <div className="text-slate-300">
            {t('revenue')}{' '}
            <span className="font-semibold text-emerald-300">
              £{formatGrouped(Math.round(campaignEconomics.revenue))}
            </span>
          </div>
        </div>
        <div className="mt-1.5 rounded bg-slate-950/35 p-1.5 text-[0.6875rem]">
          <div className="flex items-center justify-between gap-2">
            <span className={`${capitalizeIn(locale)} text-cyan-200`}>
              {formatStage(campaignExecution.stage, t)}
            </span>
            <span className="font-mono text-slate-300">
              {t('productionSpeedPercent', {
                value: formatFixed(productionSpeed * 100, 0),
              })}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-slate-300">
            <span className="flex items-center gap-1">
              <Truck className="h-3 w-3" aria-hidden="true" /> {t('outbound')}
            </span>
            <span className="font-mono">
              {formatGrouped(Math.round(campaignExecution.dispatchLoad.loadedKg))} /{' '}
              {formatGrouped(Math.round(campaignExecution.dispatchLoad.capacityKg))} kg
            </span>
          </div>
        </div>
        {leadConstraint && (
          <p className="mt-1.5 text-[0.6875rem] text-amber-100">
            {leadConstraint.label}: {leadConstraint.detail}
          </p>
        )}
      </div>

      <div className="text-center py-2 bg-gradient-to-r from-cyan-900/20 to-blue-900/20 rounded-lg border border-cyan-500/20">
        <div className="text-[0.6875rem] text-slate-300">{t('totalBags')}</div>
        <div className="text-xl font-bold font-mono tabular-nums text-cyan-400">
          {formatGrouped(totalBagsProduced)}
        </div>
      </div>
    </div>
  );
};

// Mini metric card for 4-column layout
const MiniMetric: React.FC<{
  label: string;
  value: string | number;
  icon: React.ReactNode;
  color: string;
}> = ({ label, value, icon, color }) => {
  const colorClasses: Record<string, string> = {
    cyan: 'text-cyan-400',
    green: 'text-green-400',
    blue: 'text-blue-400',
    purple: 'text-purple-400',
  };

  const colorClass = Object.prototype.hasOwnProperty.call(colorClasses, color)
    ? colorClasses[color]
    : 'text-slate-300';

  return (
    <div className="bg-slate-800/50 rounded p-1.5 text-center">
      <div className={`${colorClass} flex justify-center mb-0.5`} aria-hidden="true">
        {icon}
      </div>
      <div className={`text-sm font-bold font-mono tabular-nums ${colorClass}`}>{value}</div>
      <div className="break-words text-[0.6875rem] leading-tight text-slate-300 uppercase">
        {label}
      </div>
    </div>
  );
};

// Machine status badge
const MachineStatusBadge: React.FC<{ label: string; count: number; color: string }> = ({
  label,
  count,
  color,
}) => {
  const colorClasses: Record<string, string> = {
    green: 'text-green-400 bg-green-500/10',
    yellow: 'text-yellow-400 bg-yellow-500/10',
    red: 'text-red-400 bg-red-500/10',
    slate: 'text-slate-300 bg-slate-500/10',
  };
  const badgeColor = Object.prototype.hasOwnProperty.call(colorClasses, color)
    ? colorClasses[color]
    : colorClasses.slate;

  return (
    <div className={`${badgeColor} rounded py-1 text-center`}>
      <div className="text-sm font-bold tabular-nums">{formatFixed(count, 0)}</div>
      <div className="break-words text-[0.6875rem] leading-tight uppercase">{label}</div>
    </div>
  );
};

// Settings panel content. Under 768 px this sheet is the only Settings there
// is, so it carries the desktop panel whole, as it does Safety and Chronicle:
// language, the tour, simulation resets, graphics, motion, sound and captions.
const SettingsContent: React.FC = () => {
  const t = useT(mobilePanelMessages);
  const tNote = useT(noteDialogMessages);
  const [showAbout, setShowAbout] = React.useState(false);
  const [showNote, setShowNote] = React.useState(false);
  const productionSpeed = useProductionStore((s) => s.productionSpeed);
  const setProductionSpeed = useProductionStore((s) => s.setProductionSpeed);
  const showZones = useUIStore((s) => s.showZones);
  const setShowZones = useUIStore((s) => s.setShowZones);
  const hasSeenIntro = useUIStore((s) => s.hasSeenIntro);
  // This sheet sits above the tour card, so Replay getting started closes it
  // for the tour to be read. Only the replay's own change does: a sheet opened
  // while the tour is already up stays open.
  // Working if Replay closes the sheet and opening Settings mid-tour does not.
  const sawIntro = React.useRef(hasSeenIntro);
  React.useEffect(() => {
    if (sawIntro.current && !hasSeenIntro) useMobileControlStore.getState().closeMobilePanel();
    sawIntro.current = hasSeenIntro;
  }, [hasSeenIntro]);
  // A replay after an X close changes no store value; it announces itself.
  React.useEffect(() => {
    const close = () => useMobileControlStore.getState().closeMobilePanel();
    window.addEventListener(REPLAY_GETTING_STARTED_EVENT, close);
    return () => window.removeEventListener(REPLAY_GETTING_STARTED_EVENT, close);
  }, []);
  return (
    <>
      <SettingsPanel
        productionSpeed={productionSpeed}
        setProductionSpeed={setProductionSpeed}
        showZones={showZones}
        setShowZones={setShowZones}
      />
      {/* The side panel's footer, About's only door, is not shown on a phone:
          the disclaimer and the PA voice's licence credit were out of reach. */}
      <div className="space-y-2 px-4 pb-4">
        <button
          type="button"
          onClick={() => setShowAbout(true)}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 text-sm text-slate-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Info className="h-4 w-4" aria-hidden="true" />
          {t('aboutMillOS')}
        </button>
        <button
          type="button"
          onClick={() => setShowNote(true)}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 text-sm text-slate-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          {tNote('sendNote')}
        </button>
      </div>
      {/* At the body: inside the sheet (a transformed, scrolling box) the
          modal's fixed centring was the sheet's, and it was clipped by it. */}
      {createPortal(
        <AboutModal isOpen={showAbout} onClose={() => setShowAbout(false)} theme="dark" />,
        document.body
      )}
      <NoteDialog isOpen={showNote} onClose={() => setShowNote(false)} />
    </>
  );
};

// AI Partner panel content. Under 768 px this sheet is the AI workspace, so it
// carries what the desktop AI Partner offers a player: AI settings and an
// answer (Accept, Defer once, Reject) on each card still waiting for one.
// Working if a phone player can pick a model and answer every pending card.
const AIContent: React.FC = () => {
  const t = useT(mobilePanelMessages);
  const card = useT(aiCommandCenterMessages);
  const locale = useLocale();
  const aiDecisions = useProductionStore((s) => s.aiDecisions);
  const recordDecisionResponse = useProductionStore((s) => s.recordDecisionResponse);
  const latestAlert = useUIStore((s) => s.alerts[0]);
  const [activeTab, setActiveTab] = React.useState<'decisions' | 'advisory'>('decisions');
  const [showAISettings, setShowAISettings] = React.useState(false);
  const openSettings = React.useCallback(() => setShowAISettings(true), []);
  useAISettingsRequest(openSettings);
  // Five rows fit the sheet, so cards still waiting for an answer come first
  // (a returned deferral ahead of the rest, as on the desktop): newer settled
  // cards must not push an unanswered one out of reach.
  const recentDecisions = React.useMemo(() => {
    const returned = aiDecisions.filter(
      (decision) =>
        decision.status === 'pending' &&
        decision.response?.disposition === 'deferred' &&
        decision.response.deferralReturned === true
    );
    const pending = aiDecisions.filter(
      (decision) => decision.status === 'pending' && !returned.includes(decision)
    );
    const settled = aiDecisions.filter((decision) => decision.status !== 'pending');
    return [...returned, ...pending, ...settled].slice(0, 5);
  }, [aiDecisions]);

  // Answering removes the pressed button with the card's pending state; focus
  // moves to that card (or the list) rather than dropping to <body>.
  const [refocusDecisionId, setRefocusDecisionId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!refocusDecisionId) return;
    setRefocusDecisionId(null);
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    (
      document.getElementById(`mobile-ai-card-${refocusDecisionId}`) ??
      document.getElementById('mobile-ai-tabpanel')
    )?.focus();
  }, [aiDecisions, refocusDecisionId]);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-4 h-4 text-green-400" aria-hidden="true" />;
      case 'in_progress':
        return (
          <Clock
            className="w-4 h-4 text-amber-400 animate-pulse motion-reduce:animate-none"
            aria-hidden="true"
          />
        );
      case 'pending':
        return <Clock className="w-4 h-4 text-slate-300" aria-hidden="true" />;
      default:
        return <AlertTriangle className="w-4 h-4 text-red-400" aria-hidden="true" />;
    }
  };

  // An asked card's window runs out, so an open one leads the sheet: on a
  // landscape phone its answers sat below the sheet's edge, under the settings
  // and the tabs. With none open the proposals lead Decisions, as on desktop.
  const askedOpen = usePartnerProposalStore((s) =>
    s.proposals.some((proposal) => proposal.status === 'open')
  );
  // The wrapper gives the proposals' buttons a touch-sized height. Leading
  // the sheet, the open cards come alone; who decides each kind stays in
  // Decisions, so its rows do not sit between a card and the tabs.
  // The last card answered takes the leading block with it: focus goes to
  // Decisions, never to <body>.
  const askedWasOpen = React.useRef(askedOpen);
  React.useEffect(() => {
    const was = askedWasOpen.current;
    askedWasOpen.current = askedOpen;
    if (!was || askedOpen) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    document.getElementById('mobile-ai-tabpanel')?.focus();
  }, [askedOpen]);
  const proposalCards = (show: 'all' | 'cards' | 'delegation') => (
    <div className="[&_button]:min-h-11">
      <PartnerProposalCards show={show} />
    </div>
  );

  return (
    <div className="space-y-3">
      {askedOpen && proposalCards('cards')}
      <div className="flex gap-2">
        <div
          role="tablist"
          aria-label={t('aiViews')}
          onKeyDown={(event) => handleRovingKeyDown(event, 'tab')}
          className="flex flex-1 flex-wrap gap-2"
        >
          {(['decisions', 'advisory'] as const).map((tab) => (
            <button
              type="button"
              key={tab}
              role="tab"
              id={`mobile-ai-${tab}-tab`}
              aria-selected={activeTab === tab}
              aria-controls="mobile-ai-tabpanel"
              tabIndex={activeTab === tab ? 0 : -1}
              onClick={() => setActiveTab(tab)}
              className={`min-h-11 flex-1 rounded-lg px-2 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                activeTab === tab ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {tab === 'decisions' ? t('tabDecisions') : t('tabAdvisory')}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={openSettings}
          aria-label={t('aiSettings')}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <ModelFailureLine onOpenSettings={openSettings} />
      <div
        id="mobile-ai-tabpanel"
        role="tabpanel"
        tabIndex={-1}
        aria-labelledby={`mobile-ai-${activeTab}-tab`}
        className="space-y-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {/* Kept mounted while Decisions shows, as on desktop (AICommandCenter), so a
            tab switch keeps the typed incident, the consent, the key (page memory
            only) and a request in flight. */}
        <div
          hidden={activeTab !== 'advisory'}
          className={activeTab === 'advisory' ? 'space-y-3' : 'hidden'}
        >
          <JevAdvisoryPanel
            draft={incidentDraft}
            latestAlert={
              latestAlert
                ? `${alertText(latestAlert).title}\n${alertText(latestAlert).message}`
                : undefined
            }
          />
          <OnDeviceOperatorRecord />
        </div>
        {activeTab === 'advisory' ? null : (
          <>
            {/* The partner's priced proposals lead, as on desktop (plan 3.0),
                unless an open one already leads the sheet. */}
            {proposalCards(askedOpen ? 'delegation' : 'all')}
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Brain className="w-4 h-4" aria-hidden="true" />
              <span>{t('recentDecisions')}</span>
            </div>
            {recentDecisions.length === 0 ? (
              <div className="text-center py-4 text-slate-300 text-sm">{t('noDecisions')}</div>
            ) : (
              <ul className="space-y-2">
                {recentDecisions.map((decision) => {
                  // The card's keyed copy, in the language active now, as on desktop.
                  const text = decisionCardText(decision, locale);
                  return (
                    <li
                      key={decision.id}
                      id={`mobile-ai-card-${decision.id}`}
                      tabIndex={-1}
                      className="bg-slate-800/50 rounded-lg p-2 flex items-start gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      {!decision.id.startsWith('strategic-') && getStatusIcon(decision.status)}
                      <div className="flex-1 min-w-0">
                        {/* Whole, wrapped: cut with an ellipsis, a card could
                            not be judged before answering it. The impact line
                            says what accepting does, as the desktop card does. */}
                        <div className="text-xs text-white break-words">{text.action}</div>
                        <div className="mt-0.5 text-[0.6875rem] text-slate-300 break-words">
                          {text.reasoning}
                        </div>
                        <div className="mt-1 flex items-start gap-1 text-[0.6875rem] text-green-400">
                          <TrendingUp className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="break-words">{text.impact}</span>
                        </div>
                        <DecisionAuthorTag
                          decision={decision}
                          className="mt-1 text-[0.6875rem] text-slate-300"
                        />
                        {decision.status === 'pending' && text.note && (
                          <div className="mt-0.5 text-[0.6875rem] text-slate-300">{text.note}</div>
                        )}
                        {decision.status === 'pending' && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRefocusDecisionId(decision.id);
                                applyDecisionEffects(decision, 'accepted');
                              }}
                              className="inline-flex min-h-11 items-center gap-1 rounded-md bg-emerald-500/15 px-3 text-xs text-emerald-300 hover:bg-emerald-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                            >
                              <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              {card('accept')}
                            </button>
                            {/* A card is deferred once; the engine brings it back. */}
                            {decision.response?.disposition !== 'deferred' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRefocusDecisionId(decision.id);
                                  recordDecisionResponse(decision.id, 'deferred');
                                }}
                                className="inline-flex min-h-11 items-center gap-1 rounded-md bg-amber-500/15 px-3 text-xs text-amber-300 hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                              >
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {card('defer')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRefocusDecisionId(decision.id);
                                recordDecisionResponse(decision.id, 'rejected');
                              }}
                              className="inline-flex min-h-11 items-center gap-1 rounded-md bg-red-500/15 px-3 text-xs text-red-300 hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              {card('reject')}
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
      {/* Portalled: the sheet's transform and backdrop blur would otherwise
          make the full-screen modal a clipped box inside the sheet. */}
      {showAISettings &&
        createPortal(
          <AISettingsModal isOpen onClose={() => setShowAISettings(false)} />,
          document.body
        )}
    </div>
  );
};

// Declared at module scope: defined inside SCADAContent it was a new component
// type every render, so all four cards remounted on each metrics tick.
const MetricCard: React.FC<{
  label: string;
  value: string | number;
  unit: string;
  icon: React.ReactNode;
}> = ({ label, value, unit, icon }) => (
  <div className="bg-slate-800/50 rounded-lg p-2">
    <div className="flex items-center gap-1 text-slate-300 mb-1">
      {icon}
      <span className="text-[0.6875rem]">{label}</span>
    </div>
    <div className="flex flex-wrap items-baseline gap-x-1 text-lg font-bold tabular-nums text-white">
      {value}
      <span className="text-xs text-slate-300">{unit}</span>
    </div>
  </div>
);

// Simulated SCADA panel content
const SCADAContent: React.FC = () => {
  const t = useT(mobilePanelMessages);
  const shownThroughput = useRunningThroughput();
  const locale = useLocale();
  // Quantize metrics to their displayed 1-decimal precision so sub-tenth float
  // ticks never re-render the mobile SCADA sheet unnecessarily.
  const { efficiencyTenths, uptimeTenths, qualityTenths } = useProductionStore(
    useShallow((s) => ({
      efficiencyTenths: Number.isFinite(s.metrics.efficiency)
        ? Math.round(s.metrics.efficiency * 10)
        : 0,
      uptimeTenths: Number.isFinite(s.metrics.uptime) ? Math.round(s.metrics.uptime * 10) : 0,
      qualityTenths: Number.isFinite(s.metrics.quality) ? Math.round(s.metrics.quality * 10) : 0,
    }))
  );
  const scadaLive = useProductionStore((s) => s.scadaLive);
  const campaignExecution = useOperationsCampaignStore((s) => s.execution);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Activity className="w-4 h-4" aria-hidden="true" />
          <span>{t('systemMetrics')}</span>
        </div>
        <div
          className={`flex items-center gap-1 text-xs ${scadaLive ? 'text-green-400' : 'text-slate-300'}`}
        >
          {scadaLive ? (
            <Wifi className="w-3 h-3" aria-hidden="true" />
          ) : (
            <WifiOff className="w-3 h-3" aria-hidden="true" />
          )}
          <span>{scadaLive ? t('telemetryOn') : t('telemetryOff')}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <MetricCard
          label={t('throughput')}
          value={formatGrouped(Math.round(shownThroughput))}
          unit={t('bagsPerHrUnit')}
          icon={<Zap className="w-3 h-3" aria-hidden="true" />}
        />
        <MetricCard
          label={t('efficiency')}
          value={formatFixed(efficiencyTenths / 10, 1)}
          unit="%"
          icon={<TrendingUp className="w-3 h-3" aria-hidden="true" />}
        />
        <MetricCard
          label={t('uptime')}
          value={formatFixed(uptimeTenths / 10, 1)}
          unit="%"
          icon={<Gauge className="w-3 h-3" aria-hidden="true" />}
        />
        <MetricCard
          label={t('quality')}
          value={formatFixed(qualityTenths / 10, 1)}
          unit="%"
          icon={<CheckCircle className="w-3 h-3" aria-hidden="true" />}
        />
      </div>
      <div className="millos-card rounded-xl border-cyan-300/25 p-2.5">
        <div className="flex items-center justify-between text-[0.6875rem]">
          <span className="uppercase text-slate-300">{t('executionRoute')}</span>
          <span className={`${capitalizeIn(locale)} text-cyan-200`}>
            {formatStage(campaignExecution.stage, t)}
          </span>
        </div>
        <div className="mt-1 text-xs font-semibold text-white">
          {t('route', {
            source: campaignExecution.sourceMaterial
              ? formatMaterial(campaignExecution.sourceMaterial, t)
              : t('noSource'),
            product: campaignExecution.finishedMaterial
              ? formatMaterial(campaignExecution.finishedMaterial, t)
              : t('noProduct'),
          })}
        </div>
        <div className="mt-1 text-[0.6875rem] text-slate-300">
          {t('qcStatus', {
            released: Boolean(campaignExecution.qualityReleased),
            kg: formatGrouped(Math.round(campaignExecution.releasedFinishedKg)),
          })}
        </div>
      </div>
    </div>
  );
};

// Autonomous plant status for compact layouts
const ManagementContent: React.FC = () => {
  const t = useT(mobilePanelMessages);
  const shownThroughput = useRunningThroughput();
  // Scalar selectors so continuous machine telemetry and fractional metric ticks
  // do not re-render the Management sheet unless a displayed count or readiness integer flips.
  const activeAssets = useProductionStore((state) =>
    state.machines.reduce((count, machine) => count + (machine.status === 'running' ? 1 : 0), 0)
  );
  const readiness = useProductionStore((state) => Math.round(plantReadinessIndex(state.metrics)));
  const openIncidents = useOperationsCampaignStore((state) =>
    state.incidents.reduce((count, incident) => count + (incident.phase !== 'resolved' ? 1 : 0), 0)
  );

  return (
    <div className="space-y-3">
      <WorkplaceLab />
      <div className="millos-card flex items-center justify-between rounded-xl border-cyan-300/25 p-3.5">
        <div className="flex items-center gap-2">
          <Heart className="h-5 w-5 text-cyan-300" aria-hidden="true" />
          <span className="text-sm font-semibold text-white">{t('autonomousReadiness')}</span>
        </div>
        <span className="font-mono text-lg font-bold tabular-nums text-cyan-300">
          {formatFixed(readiness, 0)}%
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="millos-well rounded-xl p-2.5 text-center">
          <div className="text-sm font-bold tabular-nums text-emerald-300">
            {formatFixed(activeAssets, 0)}
          </div>
          <div className="text-[0.6875rem] text-slate-300">{t('activeAssets')}</div>
        </div>
        <div className="millos-well rounded-xl p-2.5 text-center">
          <div className="text-sm font-bold tabular-nums text-cyan-300">
            {formatGrouped(Math.round(shownThroughput))}
          </div>
          <div className="text-[0.6875rem] text-slate-300">{t('bagsPerHour')}</div>
        </div>
        <div className="millos-well rounded-xl p-2.5 text-center">
          <div
            className={
              openIncidents
                ? 'text-sm font-bold tabular-nums text-amber-400'
                : 'text-sm font-bold tabular-nums text-emerald-400'
            }
          >
            {formatFixed(openIncidents, 0)}
          </div>
          <div className="text-[0.6875rem] text-slate-300">{t('openIncidents')}</div>
        </div>
      </div>
    </div>
  );
};

// Get content based on mode
const getPanelContent = (mode: DockMode | null, onClose?: () => void) => {
  if (!mode) return null;
  switch (mode) {
    case 'production':
    case 'overview':
      return <OverviewContent onClose={onClose} />;
    case 'ai':
      return <AIContent />;
    case 'scada':
      return <SCADAContent />;
    case 'safety':
      return <SafetyPanel />;
    case 'settings':
      return <SettingsContent />;
    case 'management':
      return <ManagementContent />;
    case 'chronicle':
      return <ChroniclePanel />;
  }
};

// On a landscape phone the old 33vh of the SCADA sheet was about 129 px with
// the header, and the AI sheet's bare 70vh overshot 100dvh past the 100 px
// bottom offset, so every sheet takes the capped tall height, upright too.
// Working if SCADA and AI read in full on an 844x390 and a 390x844 phone.
const SHEET_MAX_HEIGHT = 'min(70dvh, calc(100dvh - 116px - env(safe-area-inset-bottom)))';
// Sheets that carry a whole desktop panel pad themselves, so the sheet adds no
// second p-4 around them. Working if Settings and Chronicle have one padding.
const SELF_PADDED_SHEETS: ReadonlySet<DockMode> = new Set<DockMode>([
  'safety',
  'settings',
  'chronicle',
]);

/**
 * Mobile panel component - a bottom sheet capped by SHEET_MAX_HEIGHT
 * Shows simplified versions of sidebar content
 */
const SHEET_KEYS: Readonly<Record<string, DockMode>> = {
  i: 'ai',
  o: 'scada',
  n: 'overview',
  l: 'safety',
  m: 'chronicle',
};

export const MobilePanel: React.FC<MobilePanelProps> = ({ isVisible, content, onClose }) => {
  // Close world inspection on hide, before the panel's exit animation unmounts.
  // Working if no cutaway survives behind a closed compact panel.
  React.useEffect(() => {
    if (!isVisible) closePanelLessons();
  }, [isVisible]);
  React.useEffect(() => closePanelLessons, []);
  const panelRef = React.useRef<HTMLElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  useAnswerInView(bodyRef, isVisible && content !== null);
  const reducedMotion = useReducedMotion();
  const t = useT(mobilePanelMessages);

  // The sheet is mounted only on a compact layout. Widening the window (or
  // turning a tablet) unmounts it; a sheet flag left set would keep hiding the
  // production target card and AI reflections on the desktop layout.
  // Working if no store flag claims a sheet that is not on screen.
  React.useEffect(() => () => useMobileControlStore.getState().closeMobilePanel(), []);

  // Modal behavior: Escape to dismiss, move focus into the panel on open,
  // and restore focus to the previously-focused element on close.
  React.useEffect(() => {
    if (!isVisible || !content) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      // A portalled safety confirmation owns its own keyboard/focus trap.
      const eventDialog = e.target instanceof Element ? e.target.closest('[role="dialog"]') : null;
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        // Focus in the sheet makes the key the sheet's, also while a confirmation
        // that was answered is still fading out.
        (eventDialog
          ? eventDialog !== panelRef.current
          : document.querySelectorAll(MODAL_SELECTOR).length > 1)
      )
        return;
      // Keep Tab trapped even inside an editor. Text, IME and child dialogs
      // own their other keys. Only sheet navigation is allowed through here.
      if (
        e.key !== 'Tab' &&
        e.target instanceof Element &&
        e.target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-owns-keys]'
        )
      )
        return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') {
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
        const key = e.key.toLowerCase();
        if (!Object.hasOwn(SHEET_KEYS, key)) return;
        e.preventDefault();
        if (content === SHEET_KEYS[key]) onClose();
        else useMobileControlStore.getState().openMobilePanel(SHEET_KEYS[key]);
        return;
      }
      if (!panelRef.current) return;

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary:not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.hidden &&
          !element.closest('[hidden], [inert]') &&
          element.getClientRects().length > 0 &&
          // Chromium can retain layout boxes in collapsed details. Only the
          // summary is a Tab stop until that disclosure is opened.
          // Working if both Tab directions wrap through the visible summary,
          // never a control hidden inside a collapsed disclosure.
          !element.matches(
            'details:not([open]) > :not(summary), details:not([open]) > :not(summary) *'
          )
      );
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) {
        e.preventDefault();
        closeButtonRef.current?.focus();
      } else if (
        e.shiftKey &&
        (document.activeElement === first || !panelRef.current.contains(document.activeElement))
      ) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last || !panelRef.current.contains(document.activeElement))
      ) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      // Take over unmounts itself as it opens this sheet, so the control that
      // opened it can be gone (or focus was already on <body>). Land on this
      // sheet's dock item, else Overview, rather than at the top of the page.
      // Working if Tab continues from the dock after Take over's sheet closes.
      const opener =
        previouslyFocused && previouslyFocused !== document.body && previouslyFocused.isConnected
          ? previouslyFocused
          : (document.querySelector<HTMLElement>(`[data-dock-mode="${content}"]`) ??
            document.querySelector<HTMLElement>('[data-dock-mode="overview"]'));
      opener?.focus?.();
    };
  }, [isVisible, content, onClose]);

  return (
    <AnimatePresence>
      {isVisible && content && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.15 }}
            className="fixed inset-0 bg-[#030b14]/55 backdrop-blur-xs z-40 pointer-events-auto"
            onClick={onClose}
          />

          {/* Panel */}
          <motion.aside
            ref={panelRef}
            variants={reducedMotion ? reducedPanelVariants : panelVariants}
            initial={reducedMotion ? false : 'hidden'}
            animate="visible"
            exit="exit"
            className="fixed left-4 right-4 z-50 pointer-events-auto"
            style={{
              bottom: 'max(100px, calc(env(safe-area-inset-bottom) + 90px))',
              maxHeight: SHEET_MAX_HEIGHT,
            }}
            aria-label={t('panelAriaLabel', { title: getPanelTitle(content, t) })}
            role="dialog"
            aria-modal="true"
          >
            <div
              className={`flex flex-col max-h-[min(70dvh,calc(100dvh-116px-env(safe-area-inset-bottom)))] millos-glass millos-glass-thick rounded-2xl overflow-clip`}
            >
              {/* Header */}
              <div className="flex shrink-0 items-center justify-between px-4 py-3 border-b border-cyan-200/15 bg-gradient-to-r from-cyan-400/[0.06] to-transparent">
                <div className="flex min-w-0 items-center gap-2 text-white">
                  {getPanelIcon(content)}
                  <span className="font-semibold tracking-[-0.015em]">
                    {getPanelTitle(content, t)}
                  </span>
                </div>
                <button
                  type="button"
                  ref={closeButtonRef}
                  onClick={onClose}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-white/10 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  aria-label={t('closePanel')}
                >
                  <X className="w-5 h-5 text-slate-300" aria-hidden="true" />
                </button>
              </div>

              {/* Content. `relative` keeps its screen-reader-only texts inside it; placed
                  by the sheet, they let a jump scroll the header away. */}
              <div
                ref={bodyRef}
                className={`relative flex-1 min-h-0 overflow-y-auto overscroll-contain ${SELF_PADDED_SHEETS.has(content) ? '' : 'p-4'}`}
              >
                {getPanelContent(content, onClose)}
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
