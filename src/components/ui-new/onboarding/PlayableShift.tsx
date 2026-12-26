import { CapacityTicker, ContractOffer, MillBook, Receipt } from './MillBook';
import {
  FirstContracts,
  FirstTruckGuess,
  FirstTruckVerdict,
  skipFirstInspection,
  useFirstDelivery,
  watchFirstDelivery,
} from './FirstOrderChoices';
import { firstDeliveryLine, firstDeliveryStage } from './firstDeliveryStages';
import { firstOrderMessages } from './FirstOrderChoices.messages';
import { FirstShiftsList } from './FirstShifts';
import { WalkShiftAction } from '../../game/WalkShiftAction';
import { PalletJob } from '../../game/PalletJob';
import { ReceiptPractice } from '../../knowledge/ReceiptPractice';
import { useMobileDetection } from '../../../hooks/useMobileDetection';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { PartnerMatter } from '../../PartnerAgreements';
import {
  choiceAtClose,
  closesAtMinute,
  decidedAtClose,
} from '../../../simulation/partnerProposals';
import { optionName, proposalSubject } from '../../../simulation/partnerProposalText';
import { openProposalCard } from '../../proposalCardFocus';
import { plantClock } from '../../ProposalMissingFact';
import { useWatchQuestion } from '../hud/questionOnScreen';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { Minimize2, X } from 'lucide-react';
import { useUIStore } from '../../../stores/uiStore';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { dispatchOpenWorkspace } from '../../../utils/millosNavigation';
import { formatPlantStamp, quantizeElapsedMinute } from '../../../utils/timeFormatting';
import { useSavedShiftStore } from '../../../stores/savedShiftStore';
import { WayBackButton } from '../../WayBackButton';
import {
  NOTICE_HOLDERS,
  selectChosenPace,
  selectClockHolder,
  selectPaceUnderPause,
  SHIFT_CLOSING_TIME,
  useGameSimulationStore,
  type NoticeHolder,
} from '../../../stores/gameSimulationStore';
import { isPaceGameSpeed, PACE_GAME_SPEEDS, STANDARD_GAME_SPEED } from '../../../simulation/pace';
import { paceMessages } from '../../../simulation/pace.messages';
import { FollowOnNotice, WorkplaceLeaveSeason } from '../widgets/WorkplaceCampaignArchive';
import {
  firstDeliveryFulfilled,
  useWorkplaceStore,
  workplaceHoldsNow,
  workplaceReasonText,
} from '../../../stores/workplaceStore';
import { useWorkplaceHold } from '../../../hooks/useWorkplaceHold';
import { improvementSummary } from '../../../simulation/workplaceImprovement';
import {
  campaignOutcomes,
  campaignTotals,
  formatKg,
  seasonEnded,
  shiftResumable,
  campaignShiftPause,
} from '../../../simulation/workplaceCampaign';
import { displayEventDetail } from '../../../simulation/bilateralWorkplace';
import type {
  WorkplaceProfile,
  WorkplaceState,
  WorkplaceTransitionResult,
} from '../../../types/workplace';
import {
  FIRST_ORDER_ID,
  recordOperatorAction,
  selectProvisionalShiftReport,
  useOperationsCampaignStore,
} from '../../../stores/operationsCampaignStore';
import { useTruckScheduleStore } from '../../../stores/truckScheduleStore';
import { useBreakdownStore } from '../../../stores/breakdownStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { noteCharterOfferOpened } from '../../../chronicle/funnel';
import {
  debriefLayers,
  deriveOperationsPlay,
  nextLayerWorkspace,
  offeredLayers,
  type NextLayer,
  RECOVERY_CHALLENGE_TARGET_KG,
  RECOVERY_CHALLENGE_WINDOW_MINUTES,
} from '../../../simulation/operationsPlay';
import { operationsPlayMessages } from '../../../simulation/operationsPlay.messages';
import { firstShifts } from '../../../simulation/firstShifts';
import { openRush } from '../../../simulation/programmes';
import { LearningNote } from '../../knowledge/LearningNote';
import { ConstraintView, GrainRoute, showGrainStop, YieldTrial } from './GrainRoute';
import {
  deriveDeliveryDeadline,
  deriveDeliveryJourney,
  loadsStillNeeded,
  shownShippedKg,
} from './deliveryJourney';
import { MachineType, type MachineData } from '../../../types';
import type { CustomerOrder, ShiftCampaignReport } from '../../../stores/operationsCampaignStore';
import { formatFixed, formatGrouped, useLocale, useT, upperFirst } from '../../../i18n';
import { keepSigns } from '../../../utils/keepSigns';
import {
  describeAwaitedAnswers,
  decisionAtStake,
  describeOrderOutcome,
  describeShiftGap,
  describeShiftFindings,
  describeShiftOee,
  describeShiftProposals,
  describeShiftPurchases,
  describeShiftTryNext,
  formatShiftDuration,
  nothingDueYet,
  shiftGradeReasons,
  shiftHeadline,
  shiftMargin,
  shiftRiskLabels,
  shiftWindowName,
} from '../../../simulation/shiftReview';
import { playableShiftMessages } from './PlayableShift.messages';
import { openRepairWorkspace } from '../openRepairWorkspace';
import { useProductionStore } from '../../../stores/productionStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { describeDrill, drillsOfShift } from '../../../systems/drillHistory';
import { productPathQuality } from '../../../systems/UnifiedGameTick';
import { chronicleShifts } from '../../../chronicle/schedule';
import { qualityMargins } from '../../../chronicle/margins';
import { grainPenalties } from '../../../chronicle/grainStamp';
import { meetsMinimum } from '../../../simulation/shipmentPlan';
import { focusDockItem } from '../dock/focusDockItem';
import { isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import { customerDisplayName } from '../../../stores/customerNames';
import { shiftPictureWords } from '../../../utils/pictureWords';
import { ResultPictureButton } from '../ResultPictureButton';

const BUTTON =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-cyan-300/30 bg-cyan-400/[0.08] px-3 py-2 text-xs font-semibold text-cyan-100 transition-colors motion-reduce:transition-none hover:border-cyan-300/45 hover:bg-cyan-400/18 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300';
const CARD = 'millos-card rounded-xl p-3.5 text-sm text-slate-200';
// Short, wide screens put the lesson beside the soundtrack and above the dock.
// Working if compact pace remains visible at 844x390 without covering either.
// While the compact layout shows the Inspector (the context sidebar), the card
// is hidden but stays mounted, so the inspection still records: on a phone it
// sat over the Inspector's title and Close, and its own X was what got tapped.
const JOURNEY_FRAME =
  'pointer-events-auto fixed bottom-[11.5rem] left-3 right-3 z-40 max-h-[calc(100dvh-23.5rem)] overflow-y-auto overscroll-contain rounded-2xl border-cyan-300/30 millos-glass millos-glass-thick shadow-2xl sm:left-5 sm:right-auto sm:w-[360px] [@media(min-width:640px)_and_(max-height:500px)]:left-auto [@media(min-width:640px)_and_(max-height:500px)]:right-4 [@media(min-width:640px)_and_(max-height:500px)]:bottom-24 [@media(min-width:640px)_and_(max-height:500px)]:w-[320px] [@media(min-width:640px)_and_(max-height:500px)]:max-h-[calc(100dvh-10rem)] [[data-compact-layout][data-sidebar-visible=true]_&]:hidden';

/**
 * The player's "Compact delivery guide" choice, outside the card: the host
 * unmounts the card for the compact inspector, the phone sheet, walk mode,
 * safety states and the shortcuts modal. It belongs to one guided run (one
 * order id) and is never persisted.
 * Working if an inspection or a panel visit on a phone brings the card back
 * compact, and a new or replayed guided delivery, or closing it, opens expanded.
 */
const useJourneyCompactStore = create<{
  orderId: string | null;
  compact: boolean;
  /** Opened for a player coming back to a saved mill: the card says where they left off. */
  returning: boolean;
}>(() => ({ orderId: null, compact: false, returning: false }));
const resetJourneyCompact = () =>
  useJourneyCompactStore.setState({ orderId: null, compact: false, returning: false });
/** The card's own collapse, for a returning player's guide (hud/reorientAfterRestore). */
export const showReturnGuide = (orderId: string) =>
  useJourneyCompactStore.setState({ orderId, compact: true, returning: true });

/** Where a returning player left off: the last shift's grade, and the charter's shift. */
function ReturnLine() {
  const t = useT(playableShiftMessages);
  const last = useOperationsCampaignStore((s) => s.reports.at(-1));
  const charter = useChronicleStore(
    useShallow((s) => {
      if (s.chronicle.status !== 'active') return null;
      const total = chronicleShifts(s.chronicle.charter);
      return { shift: Math.min(s.chronicle.shift, total), total };
    })
  );
  const parts = [
    last && (last.grade === null ? t('returnUngraded') : t('returnGrade', { grade: last.grade })),
    charter &&
      t('returnCharter', {
        shift: formatFixed(charter.shift, 0),
        total: formatFixed(charter.total, 0),
      }),
  ].filter(Boolean);
  return parts.length ? <p className="mt-1 text-xs text-slate-200">{parts.join(' · ')}</p> : null;
}
// startDeliveryJourney is the only writer that empties the inspection record,
// with a fresh array on every call, so a new empty array marks a new run. The
// watch starts with the first card and stays: a replay can land while the
// card is unmounted. Before any card has mounted there is no choice to reset.
let watchingJourneyRuns = false;
const watchJourneyRuns = () => {
  if (watchingJourneyRuns) return;
  watchingJourneyRuns = true;
  useUIStore.subscribe((state, prev) => {
    if (state.inspectedMachineIds !== prev.inspectedMachineIds && !state.inspectedMachineIds.length)
      resetJourneyCompact();
  });
};

function DeliveryDeadline({
  order,
  elapsedMinutes,
}: {
  order: CustomerOrder | null;
  elapsedMinutes: number;
}) {
  const t = useT(playableShiftMessages);
  const deadline = deriveDeliveryDeadline(order, elapsedMinutes);
  if (!deadline) return null;
  return (
    <p
      aria-label={t('deliveryDeadline')}
      className={`mt-1 text-xs tabular-nums ${deadline.overdue ? 'text-amber-200' : 'text-slate-300'}`}
    >
      {deadline.label}
    </p>
  );
}

// Both the return guide and the handover use the live card, including a
// booked intake answer. Never offer an expired action from a closed report.
function NextDecision() {
  const t = useT(playableShiftMessages);
  const locale = useLocale();
  const proposals = usePartnerProposalStore((s) => s.proposals);
  const next = proposals
    .filter((p) => p.status === 'open')
    .sort((a, b) => closesAtMinute(a) - closesAtMinute(b))[0];
  const remaining = useOperationsCampaignStore((s) =>
    next ? Math.ceil(closesAtMinute(next) - s.elapsedMinutes) : 0
  );
  const onScreen = useWatchQuestion(remaining > 0 ? next?.id : undefined);
  if (!next || remaining <= 0) return null;
  const line = next.bookedIntake
    ? 'bookedDecision'
    : decidedAtClose(next) === 'nobody'
      ? 'unansweredDecision'
      : 'nextDecision';
  return (
    <button
      ref={onScreen}
      type="button"
      className={`${BUTTON} mt-2 w-full text-left tabular-nums`}
      onClick={() => openProposalCard(next.id)}
    >
      {t(line, {
        subject: upperFirst(proposalSubject(next, locale)),
        answer: optionName(next.kind, choiceAtClose(next), locale),
        left: formatShiftDuration(remaining, locale),
      })}
    </button>
  );
}

/** A workplace status line: the stored text, and the result whose keyed reason follows the language. */
type StatusLine = { message: string; result?: WorkplaceTransitionResult };
const statusLineText = (line: StatusLine): string =>
  (line.result && workplaceReasonText(line.result)) || line.message;

const NOTICE_EXIT_LABEL = {
  restoreFailed: 'continueWithoutSave',
  scada: 'resumeClock',
} as const satisfies Record<NoticeHolder, string>;
const NOTICE_EXIT =
  'mt-1 min-h-11 rounded-lg bg-slate-700 px-3 py-1.5 text-left text-xs font-bold text-white hover:bg-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';
const isNoticeHolder = (holder: string): holder is NoticeHolder =>
  (NOTICE_HOLDERS as readonly string[]).includes(holder);

/**
 * Who holds the clock, beside the pace controls. A pace choice the hold
 * refused (D21) re-renders it as the error on that action (`refusal` counts
 * the refusals, so each one is announced). A hold no feature releases carries
 * its own exit here, so nothing can hold the clock with no way out.
 */
export function PaceHoldNote({ refusal = 0 }: { refusal?: number }) {
  const holder = useGameSimulationStore(selectClockHolder);
  const releaseNoticeHold = useGameSimulationStore((s) => s.releaseNoticeHold);
  // Only a refused save has these; a replay that could not be undone holds the
  // clock the same way with nothing to set aside.
  const refusedSave = useSavedShiftStore((s) => (holder === 'restoreFailed' ? s.refused : null));
  const pace = useT(paceMessages);
  // The player's own pauses (a chosen Paused, or P) are never refused and the
  // HUD's paused chip names them with their key: no line here. In Portuguese
  // the P line fell below the guide card's fold at 1280 x 720.
  if (!holder || holder === 'player' || holder === 'shortcut') return null;
  const why = pace(refusedSave?.recordUnread ? 'recordUnread' : `heldBy_${holder}`);
  return (
    <div className="mt-1">
      {refusal > 0 ? (
        <p key={refusal} role="alert" className="text-xs leading-5 font-semibold text-amber-100">
          {why}
        </p>
      ) : (
        <p className="text-xs leading-5 text-amber-200" aria-live="polite">
          {why}
        </p>
      )}
      {isNoticeHolder(holder) && (
        <div className="flex flex-col">
          {refusedSave?.setAside && !refusedSave.noRoom ? (
            <>
              {refusedSave.previous && (
                <button type="button" onClick={refusedSave.previous.load} className={NOTICE_EXIT}>
                  {pace('loadPreviousSave', {
                    when: formatPlantStamp(refusedSave.previous.clock) ?? '',
                  })}
                </button>
              )}
              <button type="button" onClick={refusedSave.setAside} className={NOTICE_EXIT}>
                {pace('setSaveAside')}
              </button>
            </>
          ) : (
            // Part of the scene is missing, so no mill can be saved here, or the
            // browser has no room to set the save aside: these offer it as a file.
            refusedSave && <WayBackButton />
          )}
          <button type="button" onClick={() => releaseNoticeHold(holder)} className={NOTICE_EXIT}>
            {pace(refusedSave ? 'playUnsaved' : NOTICE_EXIT_LABEL[holder])}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Shift pace. `releases` names a feature whose own panel hosts it as that
 * hold's exit (D21); anywhere else a feature's hold refuses the choice.
 */
export function TeachingPace({ releases }: { releases?: 'workplace' } = {}) {
  const choosePace = useGameSimulationStore((s) => s.choosePace);
  const [refusal, setRefusal] = useState(0);
  const t = useT(playableShiftMessages);
  const pace = useT(paceMessages);
  const shown = useGameSimulationStore(selectChosenPace);
  const known = isPaceGameSpeed(shown);
  return (
    <div className="mt-3">
      <label className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
        {t('shiftPace')}
        {/* One time model (src/simulation/pace.ts): a pace scales the clock,
            deadlines, production and vehicles together, so no option needs a
            caveat. Working if every option keeps the first delivery winnable. */}
        <select
          aria-label={t('shiftPace')}
          value={known ? shown : 'custom'}
          onChange={(e) => {
            // A new running pace is the player's decision; a pause to inspect is
            // not (the same rule as the Overview pace buttons).
            const value = Number(e.target.value);
            if (!Number.isFinite(value)) return;
            const before = selectPaceUnderPause(useGameSimulationStore.getState());
            // A feature's hold refuses the choice and is named (D21).
            if (choosePace(value, releases) !== null) {
              setRefusal((count) => count + 1);
              return;
            }
            if (value > 0 && value !== before)
              recordOperatorAction({ kind: 'pace', gameSpeed: value });
          }}
          className="min-h-11 min-w-0 max-w-full rounded-lg border border-cyan-200/15 bg-[#040e17]/90 px-2.5 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {PACE_GAME_SPEEDS.map((value) => (
            <option key={value} value={value}>
              {pace(`pace${value}`)}
            </option>
          ))}
          {!known && <option value="custom">{pace('paceCustom')}</option>}
        </select>
      </label>
      <PaceHoldNote refusal={refusal} />
    </div>
  );
}

/**
 * The layers a completed programme hands over beside the next programme: the
 * cooperative season and the Chronicle charter, each opening its workspace.
 * The charter press is counted by the local playtest funnel where one runs.
 * Working if a completed programme offers both and each opens its workspace.
 */
function NextLayerButtons({ layers }: { layers: readonly NextLayer[] }) {
  const playT = useT(operationsPlayMessages);
  return (
    <>
      {layers.map((layer) => (
        <button
          type="button"
          key={layer}
          className={BUTTON}
          onClick={() => {
            if (layer === 'chronicle') noteCharterOfferOpened();
            dispatchOpenWorkspace(nextLayerWorkspace(layer));
          }}
        >
          {playT(layer === 'season' ? 'layerSeasonLabel' : 'layerCharterLabel')}
        </button>
      ))}
    </>
  );
}

/** Whether a season is being played: its own button has nothing to start. */
const useSeasonRunning = () =>
  useWorkplaceStore((s) => !!s.workplace.campaign && !seasonEnded(s.workplace));

/** The incidents the Chronicle raised: their next action is its Restore controls. */
const ownedIncidentIds = (owned: readonly { incidentId: string }[]) =>
  owned.map((entry) => entry.incidentId);
/** Next actions a finished guide sends to Overview; the rest go to SCADA or the Chronicle. */
const OVERVIEW_NEXT_KINDS: readonly string[] = [
  'quality',
  'programme',
  'acknowledge',
  'mitigate',
  'resume',
  'resolve',
  'repair',
];

export function FirstDeliveryJourney({
  selectedMachine,
  onOpenWorkspace,
  onInspectMachine,
  focusHeadingOnMount = false,
  onHeadingFocused,
}: {
  selectedMachine: MachineData | null;
  onOpenWorkspace: (mode: 'scada' | 'overview') => void;
  /** Selects a machine and flies the camera to it, as a click in the scene does. */
  onInspectMachine?: (machineId: string) => void;
  /** The tour just closed: take focus on this card's heading when it mounts. */
  focusHeadingOnMount?: boolean;
  onHeadingFocused?: () => void;
}) {
  const t = useT(playableShiftMessages);
  const locale = useLocale();
  const ui = useUIStore(
    useShallow((s) => ({
      orderId: s.journeyOrderId,
      inspected: s.inspectedMachineIds.length > 0,
      record: s.recordMachineInspection,
      close: s.setJourneyVisible,
    }))
  );
  const campaign = useOperationsCampaignStore(
    useShallow((s) => ({
      orders: s.orders,
      execution: s.execution,
      activeOrderId: s.activeOrderId,
      constraints: s.constraints,
      incidents: s.incidents,
      elapsedMinutes: quantizeElapsedMinute(s.elapsedMinutes),
      activeChallenge: s.activeChallenge,
      challengeHistory: s.challengeHistory,
    }))
  );
  const shippingTruck = useTruckScheduleStore(
    useShallow((s) => ({
      active: s.truckSchedule.shipping.truckActive,
      docked: s.truckSchedule.shipping.truckDocked,
      nextArrivalMinutes: Number.isFinite(s.truckSchedule.shipping.nextArrivalMinutes)
        ? Math.ceil(s.truckSchedule.shipping.nextArrivalMinutes)
        : 0,
    }))
  );
  // The oldest open work order, so the guide can turn to the repair.
  const fault = useBreakdownStore(
    useShallow((s) => {
      const open = s.workOrders.find((workOrder) => workOrder.phase !== 'returned_to_service');
      return { machineName: open?.machineName ?? '', workOrderId: open?.id ?? '' };
    })
  );
  const order = campaign.orders.find((item) => item.id === ui.orderId) ?? null;
  const rateHeld = useWorkplaceHold('lineRate') !== null;
  const productionSpeed = useProductionStore((s) => s.productionSpeed);
  // The tour's own order asks one thing at a time (firstDeliveryStages): the
  // inspection, the guess about the first truck, then the verdict on it.
  // Working if no stage of that card needs scrolling at 1366x768.
  const firstT = useT(firstOrderMessages);
  const firstDelivery = useFirstDelivery();
  const firstOrder = order?.id === FIRST_ORDER_ID ? order : null;
  const guide = deriveDeliveryJourney(
    order,
    campaign.execution,
    ui.inspected || (firstOrder !== null && !!firstDelivery.skippedInspection),
    shippingTruck,
    fault.workOrderId ? fault : null,
    productionSpeed
  );
  const firstLoadKg = campaign.execution.dispatchLoad.capacityKg;
  const firstStage =
    firstOrder && firstDeliveryStage(guide, firstOrder, firstLoadKg, firstDelivery.guess);
  const firstLine =
    firstStage &&
    firstDeliveryLine(firstStage, guide, campaign.execution, order?.recipe.label ?? '', (value) =>
      formatGrouped(Math.round(Number.isFinite(value) ? value : 0))
    );
  // On the first card a stopped second load says why instead of drawing its bar.
  const truckLoad =
    firstStage === 'guess' || (firstStage === 'gone' && firstLine) ? undefined : guide.loading;
  const questionId = useId();
  const sceneFocused = useJourneyCompactStore((s) => s.compact && s.orderId === ui.orderId);
  const returning = useJourneyCompactStore((s) => s.returning && s.orderId === ui.orderId);
  const setSceneFocused = useCallback(
    (compact: boolean) => useJourneyCompactStore.setState({ orderId: ui.orderId, compact }),
    [ui.orderId]
  );
  useEffect(watchJourneyRuns, []);
  useEffect(watchFirstDelivery, []);
  const expandButton = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const firstFocus = useRef(true);
  useEffect(() => {
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    (sceneFocused ? expandButton : collapseButton).current?.focus();
  }, [sceneFocused]);
  // The tour's last button unmounted with it; this card's heading takes over.
  // Working if Start operating or Skip tour leaves focus on 'Your first delivery'.
  const cardRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lessonRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusHeadingOnMount) return;
    headingRef.current?.focus();
    onHeadingFocused?.();
  }, [focusHeadingOnMount, onHeadingFocused]);
  // The card swaps lesson, receipt and compact forms in place as the order
  // moves on, so the control under keyboard focus can go with the old form
  // (Open SCADA when the order is fulfilled). Focus is read before each commit
  // and handed to the heading if it fell to <body>. Working if Tab carries on
  // from the guide after a fulfilment.
  const focusWasInCard = useRef(false);
  focusWasInCard.current =
    typeof document !== 'undefined' && !!cardRef.current?.contains(document.activeElement);
  useLayoutEffect(() => {
    if (!focusWasInCard.current) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    headingRef.current?.focus();
  });
  // Closing removes the focused control with the card, so focus goes to the
  // dock, unless it was somewhere else (an Escape from the scene keeps it).
  // The scene leaves focus on <body> (the canvas is not focusable), and a
  // focused dock button blocks W A S D, so Escape moves focus only out of the
  // card. Working if W A S D still drive the camera after Escape from the scene.
  const closeJourney = ui.close;
  const closeGuide = useCallback(
    (fromEscape = false) => {
      const active = document.activeElement;
      if (
        cardRef.current?.contains(active) ||
        (!fromEscape && (!active || active === document.body))
      )
        focusDockItem('overview');
      resetJourneyCompact();
      closeJourney(false);
    },
    [closeJourney]
  );
  // A keyboard route to the opening lesson: the host selects a real roller
  // mill and flies to it, so the receipt is the one a click records.
  const inspectTarget = useProductionStore(
    (s) => s.machines.find((machine) => machine.type === MachineType.ROLLER_MILL)?.id ?? null
  );
  const inspectFromCard =
    onInspectMachine && inspectTarget && !ui.inspected
      ? () => {
          onInspectMachine(inspectTarget);
          // The button goes once the inspection is recorded. A desktop sidebar
          // takes focus on the inspector; otherwise the lesson heading does.
          if (useUIStore.getState().panelFocusRequested) return;
          requestAnimationFrame(() => (lessonRef.current ?? headingRef.current)?.focus());
        }
      : null;
  const inspectButton = (className: string) =>
    inspectFromCard && (
      <button type="button" className={className} onClick={inspectFromCard}>
        {t('inspectMill')}
      </button>
    );
  const HEADING_FOCUS =
    'rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300';
  useEffect(() => {
    if (
      selectedMachine &&
      [
        MachineType.SILO,
        MachineType.ROLLER_MILL,
        MachineType.PLANSIFTER,
        MachineType.PACKER,
      ].includes(selectedMachine.type)
    )
      ui.record(selectedMachine.id);
  }, [selectedMachine, ui.record]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Working if Escape closes an open sidebar or inspector before the guide.
      // Bubble phase, after the focused control's own Escape: the open
      // playlist collapses and stops it, and the guide stays.
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        document.querySelector(
          '[role="dialog"], [role="menu"], #context-sidebar, #forklift-inspector, [data-escape-layer]'
        )
      )
        return;
      event.preventDefault();
      // Immediate: another document listener (the sidebar's) must not act too.
      event.stopImmediatePropagation();
      closeGuide(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closeGuide]);
  // Completion keeps its receipt available while yielding the foreground to
  // the live commitment. This projection never advances an order or a truck.
  // Working if a real fulfilment shows its receipt whether or not the
  // inspection step was done; inspection stays a separate milestone.
  // The campaign keeps only its last 30 orders, so a guided order can be
  // trimmed away after many programmes. The guide then follows the live order.
  const guidedOrderGone = ui.orderId !== null && order === null;
  // With every order in there is no active order, so Replay guided delivery
  // opens on none. That is a finished programme, not a customer to choose.
  // Working if the replayed card reads the shift review, not 'Choose a delivery'.
  const programmeDone =
    order === null &&
    campaign.orders.length > 0 &&
    campaign.orders.every((item) => item.status === 'fulfilled' || item.status === 'cancelled');
  // A forfeit closes the commitment even before the next plant tick changes
  // the execution snapshot. Never teach preparation for a closed order.
  const forfeited = order?.status === 'cancelled';
  const completed = forfeited || order?.status === 'fulfilled' || guidedOrderGone || programmeDone;
  const receiptTitle = forfeited ? t('deliveryForfeited') : t('deliveryFulfilled');
  const chronicleOwned = useChronicleStore((s) => s.chronicle.ownedIncidents);
  const play = deriveOperationsPlay(campaign, ownedIncidentIds(chronicleOwned));
  const seasonRunning = useSeasonRunning();
  const currentOrder =
    completed && play.nextAction.kind !== 'programme' && play.activeOrder?.id !== order?.id
      ? play.activeOrder
      : null;
  const currentDeadline = deriveDeliveryDeadline(currentOrder, campaign.elapsedMinutes);
  // Opening Overview for a repair also lands on its maintenance section.
  // A Chronicle-raised incident is restored in the Chronicle workspace.
  const openWorkspace = (mode: 'scada' | 'overview' | 'chronicle') => {
    if (mode === 'chronicle') {
      dispatchOpenWorkspace('chronicle');
      return;
    }
    if (
      mode === 'overview' &&
      (guide.focus === 'maintenance' || (completed && play.nextAction.kind === 'repair'))
    )
      useUIStore.getState().requestMaintenanceFocus();
    onOpenWorkspace(mode);
  };
  const completedWorkspace: 'overview' | 'scada' | 'chronicle' =
    play.nextAction.kind === 'chronicle'
      ? 'chronicle'
      : OVERVIEW_NEXT_KINDS.includes(play.nextAction.kind)
        ? 'overview'
        : 'scada';
  const compactWorkspace = completed ? completedWorkspace : guide.workspace;
  if (completed && !sceneFocused)
    return (
      <section
        ref={cardRef}
        data-shift-guide="receipt"
        aria-label={t('guidedDelivery')}
        className={`${JOURNEY_FRAME} p-4`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className={`mr-auto font-semibold text-white ${HEADING_FOCUS}`}
          >
            {receiptTitle}
          </h2>
          <button
            type="button"
            ref={collapseButton}
            className={BUTTON}
            aria-label={t('compactGuide')}
            aria-expanded={true}
            onClick={() => setSceneFocused(true)}
          >
            <Minimize2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={BUTTON}
            aria-label={t('closeGuide')}
            onClick={() => closeGuide()}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {order && (
          <p className="mt-2 text-sm leading-6 text-slate-200">
            {forfeited && order.forfeitedAtMinute !== undefined
              ? describeOrderOutcome(
                  {
                    ...order,
                    forfeit: {
                      atMinute: order.forfeitedAtMinute,
                      reason: order.forfeitReason ?? 'late',
                      minimum: order.recipe.minimumQuality,
                      best: order.forfeitBestQuality ?? null,
                    },
                  },
                  campaign.elapsedMinutes,
                  locale
                )
              : order.completedAtMinute !== null
                ? describeOrderOutcome(
                    { ...order, completedAtMinute: order.completedAtMinute },
                    campaign.elapsedMinutes,
                    locale
                  )
                : t('fulfilledDispatched', {
                    customer: customerDisplayName(order.customer),
                    kg: formatKg(order.shippedKg),
                  })}
          </p>
        )}
        {firstOrder?.status === 'fulfilled' && firstDelivery.guess != null && (
          <FirstTruckVerdict order={firstOrder} stage="gone" onReceipt />
        )}
        {/* The receipt stays, but the order being made now is the goal on
            screen. Working if a later order reads its customer, shipped of
            required and due time until the programme completes. Not live:
            its kilograms change every tick. */}
        {currentOrder && currentDeadline && (
          <p className="mt-2 text-sm leading-6 text-white">
            {t('currentOrder', {
              customer: customerDisplayName(currentOrder.customer),
              shipped: formatGrouped(shownShippedKg(currentOrder)),
              required: formatGrouped(Math.round(currentOrder.requiredKg)),
              due: currentDeadline.label,
            })}
          </p>
        )}
        {/* Pace stays with the goal it is read against for the rest of the
            day, as on the first-delivery card, never behind the receipt.
            Working if Shift pace is visible at 1366x768 and 1280x657. */}
        <TeachingPace />
        {/* One next-step line (D-012): the workspace the button opens carries
            the detail. Pinned with that button, like the first delivery's
            actions: above the bar, the line went wholly under it in Portuguese
            at 1280x720 (pace label and select on two rows). */}
        <div className="sticky bottom-[-1rem] -mx-4 mt-3 flex flex-wrap gap-2 border-t border-cyan-200/15 bg-slate-950 px-4 pt-3 pb-7 [@media(max-height:500px)]:static [@media(max-height:500px)]:mt-2 [@media(max-height:500px)]:pb-2">
          <p className="w-full text-sm font-semibold text-cyan-100" aria-live="polite">
            {play.nextAction.kind === 'programme' ? t('programmeComplete') : play.nextAction.label}
          </p>
          <button
            type="button"
            className={BUTTON}
            onClick={() => openWorkspace(completedWorkspace)}
          >
            {play.nextAction.kind === 'programme'
              ? t('reviewShiftProgramme')
              : compactWorkspace === 'overview'
                ? t('openOverview')
                : compactWorkspace === 'chronicle'
                  ? t('openChronicle')
                  : t('openScada')}
          </button>
          <NextLayerButtons layers={offeredLayers(play.nextLayers, seasonRunning)} />
        </div>
        {order?.status === 'fulfilled' && (
          <div className="mt-2">
            <WalkShiftAction />
            {/* What the first card no longer asks, kept for after the delivery. */}
            {firstOrder && (
              <>
                <FirstContracts held={rateHeld} />
                <YieldTrial corn={firstOrder.recipe.sourceMaterial === 'corn_grain'} />
              </>
            )}
          </div>
        )}
        {forfeited && <ReceiptPractice topic={order?.qualityFailureKg ? 'quality' : 'dispatch'} />}
        {order && !forfeited && (
          <details className="mt-2 text-xs text-slate-300">
            <summary className="min-h-11 cursor-pointer rounded py-3 text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
              {t('receiptAndLearning')}
            </summary>
            <p className="leading-5">{guide.detail}</p>
            <LearningNote entryId={guide.entryId} />
            <LearningNote entryId={guide.millingEntryId} />
          </details>
        )}
      </section>
    );
  // Keep the live inspection effects mounted while making room for the scene.
  // Working if a scene shortcut reveals the machinery on a phone, selecting it
  // still records the real inspection, and Guide restores the full lesson.
  if (sceneFocused)
    return (
      <section
        ref={cardRef}
        data-shift-guide="compact"
        aria-label={t('guidedDelivery')}
        className={`${JOURNEY_FRAME} p-3`}
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            ref={headingRef}
            tabIndex={-1}
            aria-live="polite"
            className={`min-w-0 flex-1 font-semibold text-white ${HEADING_FOCUS}`}
          >
            {completed ? receiptTitle : guide.title}
          </h2>
          <button
            type="button"
            className={`${BUTTON} shrink-0`}
            ref={expandButton}
            aria-expanded={false}
            aria-label={t('expandGuide')}
            onClick={() => setSceneFocused(false)}
          >
            {t('guide')}
          </button>
          <button
            type="button"
            className={`${BUTTON} shrink-0`}
            aria-label={t('closeGuide')}
            onClick={() => closeGuide()}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {returning && <ReturnLine />}
        {/* Once the first order is in, the compact card carries the same
            current goal as the full one instead of that order's status. */}
        {completed ? (
          <p className="mt-1 text-xs leading-5 text-white">
            {currentOrder && currentDeadline
              ? t('currentOrder', {
                  customer: customerDisplayName(currentOrder.customer),
                  shipped: formatGrouped(shownShippedKg(currentOrder)),
                  required: formatGrouped(Math.round(currentOrder.requiredKg)),
                  due: currentDeadline.label,
                })
              : play.nextAction.kind === 'programme'
                ? t('programmeComplete')
                : play.nextAction.label}
          </p>
        ) : (
          <>
            {/* The compact card names its order, so a player returning to it
                knows which commitment is running. */}
            {order && (
              <p className="mt-1 text-xs text-cyan-200">
                {t('orderLine', {
                  customer: customerDisplayName(order.customer),
                  kg: formatKg(order.requiredKg),
                  product: order.recipe.label,
                })}
              </p>
            )}
            <DeliveryDeadline order={order} elapsedMinutes={campaign.elapsedMinutes} />
            <p className="mt-1 text-xs leading-5 text-slate-300">
              {t('inspectionStatus', {
                inspection: ui.inspected ? t('inspectionRecorded') : t('inspectionWaiting'),
                delivery: t('kgDispatched', { kg: formatKg(order ? shownShippedKg(order) : 0) }),
              })}
            </p>
          </>
        )}
        <TeachingPace />
        <CapacityTicker />
        <NextDecision />
        {!completed && order && guide.view && <GrainRoute />}
        {compactWorkspace && (
          <button
            type="button"
            className={`${BUTTON} mt-2 w-full`}
            onClick={() => openWorkspace(compactWorkspace)}
          >
            {/* Only the quality hold is a QC review; a repair, a choice of
                customer or a return to the order opens Overview for that. */}
            {compactWorkspace === 'overview'
              ? !completed && guide.quality
                ? t('reviewDeliveryQc')
                : t('openOverview')
              : compactWorkspace === 'chronicle'
                ? t('openChronicle')
                : t('openScada')}
          </button>
        )}
        {!completed && inspectButton(`${BUTTON} mt-2 w-full`)}
      </section>
    );
  return (
    <section
      ref={cardRef}
      data-shift-guide="delivery"
      aria-label={t('guidedDelivery')}
      className={`${JOURNEY_FRAME} p-4`}
    >
      <div className="flex items-center justify-between gap-2">
        {/* Replay guide points this card at the live order; only the tour's
            own first order is "your first delivery". */}
        <h2
          ref={headingRef}
          tabIndex={-1}
          className={`mr-auto font-semibold text-white ${HEADING_FOCUS}`}
        >
          {order && order.id !== FIRST_ORDER_ID
            ? t('deliveryFor', { customer: customerDisplayName(order.customer) })
            : t('firstDelivery')}
        </h2>
        <button
          type="button"
          ref={collapseButton}
          className={BUTTON}
          aria-label={t('compactGuide')}
          aria-expanded={true}
          onClick={() => setSceneFocused(true)}
        >
          <Minimize2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={BUTTON}
          aria-label={t('closeGuide')}
          onClick={() => closeGuide()}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-2 text-xs text-cyan-200">
        {order
          ? t('orderLine', {
              customer: customerDisplayName(order.customer),
              kg: formatKg(order.requiredKg),
              product: order.recipe.label,
            })
          : t('awaitingOrder')}
      </p>
      <DeliveryDeadline order={order} elapsedMinutes={campaign.elapsedMinutes} />
      {/* The first card leaves the pace to the HUD's clock, which opens the
          same controls, and keeps only who is holding it. */}
      {firstOrder && firstStage ? (
        <>
          <PaceHoldNote />
          <FirstTruckVerdict
            order={firstOrder}
            stage={firstStage}
            loadsLeft={loadsStillNeeded(firstOrder, campaign.execution.dispatchLoad)}
            loading={!!guide.loading}
          />
        </>
      ) : (
        <>
          <TeachingPace />
          <CapacityTicker />
        </>
      )}
      <h3
        ref={lessonRef}
        id={questionId}
        tabIndex={-1}
        aria-live="polite"
        className={`${firstOrder ? 'mt-2' : 'mt-3'} font-semibold text-white ${HEADING_FOCUS}`}
      >
        {firstStage === 'guess' ? firstT('question') : guide.title}
      </h3>
      {firstOrder ? (
        firstStage === 'guess' ? (
          <FirstTruckGuess order={firstOrder} capacityKg={firstLoadKg} questionId={questionId} />
        ) : (
          firstLine && <p className="mt-2 text-sm leading-5 text-slate-200">{firstLine}</p>
        )
      ) : (
        <p className="mt-2 text-sm leading-6 text-slate-200">{guide.detail}</p>
      )}
      {truckLoad && truckLoad.capacityKg > 0 && (
        <div className={firstOrder ? 'mt-2' : 'mt-3'}>
          <p className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-cyan-100">
            <span>{t('truckLoad')}</span>
            <span className="tabular-nums">
              {t('truckLoadValue', {
                loaded: formatKg(truckLoad.loadedKg),
                capacity: formatKg(truckLoad.capacityKg),
              })}
            </span>
          </p>
          <progress
            aria-label={t('truckLoad')}
            aria-valuetext={t('truckLoadValueText', {
              loaded: formatKg(truckLoad.loadedKg),
              capacity: formatKg(truckLoad.capacityKg),
            })}
            max={truckLoad.capacityKg}
            value={Math.min(
              truckLoad.capacityKg,
              Math.max(0, Number.isFinite(truckLoad.loadedKg) ? truckLoad.loadedKg : 0)
            )}
            className="mt-2 h-2 w-full overflow-hidden rounded-full border-0 bg-slate-700/80 [&::-moz-progress-bar]:bg-cyan-400 [&::-webkit-progress-bar]:bg-slate-700/80 [&::-webkit-progress-value]:bg-cyan-400"
          />
        </div>
      )}
      {(!firstOrder || (firstStage === 'wait' && firstDelivery.guess == null)) && (
        <p className="mt-2 text-xs tabular-nums text-slate-300">
          {t('inspectionStatus', {
            inspection: ui.inspected ? t('inspectionRecorded') : t('inspectionWaiting'),
            delivery:
              order?.status === 'fulfilled'
                ? t('deliveryStatusFulfilled')
                : t('kgDispatched', { kg: formatKg(order ? shownShippedKg(order) : 0) }),
          })}
        </p>
      )}
      {/* A hold stops the first truck: the note says what else can. */}
      {firstOrder && guide.quality && <LearningNote entryId={guide.entryId} />}
      {/* The lesson's next actions stay pinned in the card's scroll box; the
          note and Skip keep their order below. The sticky edge is inset by the
          card's 1rem padding, so the row pins into it and covers it: nothing
          scrolls half-visible beneath the buttons. Working if Show/Open stay
          visible at 1280x657 without scrolling the card, with no text under them.
          On the first card the row is the last thing in the card. */}
      {(guide.view || guide.workspace) && (
        <div
          className={`sticky bottom-[-1rem] -mx-4 flex flex-wrap gap-2 border-t border-cyan-200/15 bg-slate-950 px-4 ${firstOrder ? '-mb-4 mt-2 pt-2 pb-4' : 'mt-3 pt-3 pb-7'} [@media(max-height:500px)]:static [@media(max-height:500px)]:mt-2 [@media(max-height:500px)]:pb-2`}
        >
          {guide.inspect && inspectButton(BUTTON)}
          {guide.view && (
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                // Reuse the actual site camera, without granting an inspection receipt.
                // The host hides this guide during first-person walking.
                if (guide.view && showGrainStop(guide.view)) setSceneFocused(true);
              }}
            >
              {guide.view === 'Milling'
                ? t('showMilling')
                : guide.view === 'Packing'
                  ? t('showPacking')
                  : t('showShipping')}
            </button>
          )}
          {guide.workspace && (
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                if (guide.workspace) openWorkspace(guide.workspace);
              }}
            >
              {guide.workspace === 'scada'
                ? t('openScada')
                : guide.quality
                  ? t('openOverviewQc')
                  : t('openOverview')}
            </button>
          )}
          {firstStage === 'inspect' && (
            <button
              type="button"
              className="min-h-11 rounded-xl px-2 text-xs text-cyan-200 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
              onClick={() => {
                skipFirstInspection();
                requestAnimationFrame(() => (lessonRef.current ?? headingRef.current)?.focus());
              }}
            >
              {firstT('skipInspection')}
            </button>
          )}
        </div>
      )}
      {!firstOrder && (
        <>
          {order && guide.view && (
            <YieldTrial key={order.id} corn={order.recipe.sourceMaterial === 'corn_grain'} />
          )}
          <LearningNote entryId={guide.entryId} />
          <LearningNote entryId={guide.millingEntryId} />
          <button type="button" className={`${BUTTON} mt-3`} onClick={() => closeGuide()}>
            {t('skipGuide')}
          </button>
        </>
      )}
    </section>
  );
}

function WorkingAgreementSummary({
  state,
  onLeft,
}: {
  state: WorkplaceState;
  onLeft?: (message: string, result?: WorkplaceTransitionResult) => void;
}) {
  const t = useT(playableShiftMessages);
  const trial = improvementSummary(state);
  if (trial)
    return (
      <div className="mt-3 space-y-2 border-t border-slate-700 pt-3 text-xs leading-5">
        <h4 className="font-semibold text-white">{t('handoffAgreement')}</h4>
        <p>{trial.next}</p>
        <p>
          {t('trialReceipts', {
            kg: formatKg(trial.actualKg),
            pay: formatFixed(trial.lifetimeWages, 2),
          })}
        </p>
        {trial.remainingKg !== null && (
          <p>{t('trialRemaining', { kg: formatKg(trial.remainingKg) })}</p>
        )}
        <button type="button" className={BUTTON} onClick={() => dispatchOpenWorkspace('autonomy')}>
          {t('reviewAgreement')}
        </button>
      </div>
    );
  if (!state.campaign?.mission) return null;
  const outcome = campaignOutcomes(state);
  const totals = campaignTotals(state);
  return (
    <div className="mt-3 space-y-2 border-t border-slate-700 pt-3 text-xs leading-5">
      <h4 className="font-semibold text-white">{t('linkedAgreement')}</h4>
      <p>
        {t('deliveryOutcome', {
          status: t('deliveryStatus', { status: outcome.delivery.status }),
          deliveredKg: formatKg(outcome.delivery.deliveredKg),
          targetKg: formatKg(outcome.delivery.targetKg),
          customer: customerDisplayName(outcome.delivery.customer),
        })}
      </p>
      {outcome.delivery.deferredKg > 0 && (
        <p>{t('agreedDeferral', { kg: formatKg(outcome.delivery.deferredKg) })}</p>
      )}
      <p>
        {t('remainingCommitment', { kg: formatKg(outcome.delivery.remainingKg) })}
        {outcome.delivery.remainingKg === 0 && t('fullCommitmentDispatched')}
      </p>
      {state.campaign.followOn && (
        <p>
          {t('followOnCredit', {
            customer: customerDisplayName(state.campaign.followOn.customer),
            kg: formatKg(state.campaign.followOn.creditedKg),
          })}
        </p>
      )}
      <FollowOnNotice state={state} />
      <p>
        {t('agreementOutcome', {
          status: t('agreementStatus', { status: outcome.agreement.status }),
          combined: outcome.complete ? t('outcomeComplete') : t('outcomeUnfinished'),
        })}
      </p>
      {/* An incomplete agreement says what settled the shift (a reload's
          safety settle, an objection, a stop), as Autonomy does. */}
      {outcome.agreement.status === 'incomplete' && state.reviewReason && (
        <p>{t('agreementWhy', { reason: displayEventDetail(state.reviewReason) })}</p>
      )}
      {/* A reload, a safety stop or a resolved objection pauses rather than
          ends: say what paused it and where it carries on. */}
      {shiftResumable(state) && (
        <p>
          {t(
            campaignShiftPause(state) === 'safety'
              ? 'agreementPausedBySafety'
              : campaignShiftPause(state) === 'objection'
                ? 'agreementPausedByObjection'
                : 'agreementPausedByReload',
            { minute: formatFixed(state.minute, 0) }
          )}
        </p>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer rounded py-3 text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          {t('individualObligations')}
        </summary>
        {state.members.map((member) => (
          <p key={member.id}>
            {t('memberCurrent', {
              role: t('role', { role: member.role }),
              rest: formatFixed(member.restMinutes, 1),
              owed: formatFixed(member.recoveryOwedMinutes, 1),
            })}
          </p>
        ))}
        {totals.members.map((member) => (
          <p key={member.id}>
            {t('memberCumulative', {
              role: t('role', { role: member.role }),
              extra: formatFixed(member.extraMinutes, 1),
              rest: formatFixed(member.restMinutes, 1),
              owed: formatFixed(member.recoveryOwedMinutes, 1),
            })}
          </p>
        ))}
      </details>
      <p>
        {t('accounts', {
          cash: formatFixed(outcome.accounts.closingCash, 2),
          wages: formatFixed(outcome.accounts.wages, 2),
          compensation: formatFixed(outcome.accounts.compensation, 2),
          improvements: formatFixed(outcome.accounts.improvements, 2),
          allocations: formatFixed(outcome.accounts.allocations, 2),
        })}
      </p>

      <button type="button" className={BUTTON} onClick={() => dispatchOpenWorkspace('autonomy')}>
        {t('reviewAgreement')}
      </button>
      <WorkplaceLeaveSeason onLeft={onLeft} />
    </div>
  );
}

const QUALITY_CEILING = productPathQuality([]);

/** Live line quality stamp against the active commitment's recipe minimum. */
function ActiveOrderSpecMargin({ order }: { order: CustomerOrder }) {
  const t = useT(playableShiftMessages);
  const stamp = useProductionStore((state) => productPathQuality(state.machines));
  const incidentPenalty = useOperationsCampaignStore(
    (state) => state.getIncidentEffect().qualityPenalty
  );
  const chronicle = useChronicleStore((state) =>
    state.chronicle.status === 'active' ? state.chronicle : null
  );
  const grainNow = useMaterialFlowStore((flow) =>
    chronicle ? grainPenalties(flow).now(chronicle) : 0
  );

  const safeIncident = Number.isFinite(incidentPenalty) ? Math.max(0, incidentPenalty) : 0;
  let effectiveStamp = Math.round(Math.max(0, stamp - safeIncident) * 10) / 10;
  if (chronicle) {
    const margins = qualityMargins(chronicle, stamp, safeIncident, () => grainNow);
    const match = margins.find((margin) => margin.recipe === order.recipe.id);
    if (match) effectiveStamp = match.best;
  }

  const minimum = order.recipe.minimumQuality;
  const passing = meetsMinimum(effectiveStamp, minimum);

  let cause: string | null = null;
  if (!passing) {
    const nonWearPenalty = Math.max(0, stamp - effectiveStamp);
    const servicedStamp = Math.round(Math.max(0, QUALITY_CEILING - nonWearPenalty) * 10) / 10;
    if (safeIncident > 0 && meetsMinimum(effectiveStamp + safeIncident, minimum)) {
      cause = t('lineSpecCauseIncident');
    } else if (QUALITY_CEILING > stamp && meetsMinimum(servicedStamp, minimum)) {
      cause = t('lineSpecCauseWear');
    } else if (chronicle && grainNow > 0) {
      cause = t('lineSpecCauseGrain');
    }
  }

  return (
    <p
      data-testid="active-order-spec-margin"
      className={`mt-1.5 inline-flex flex-wrap items-center gap-1 rounded border px-2 py-0.5 text-xs font-mono tabular-nums ${
        passing
          ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
          : 'border-rose-500/45 bg-rose-950/35 text-rose-200'
      }`}
    >
      <span>
        {t(passing ? 'lineSpecPassing' : 'lineSpecShort', {
          stamp: formatFixed(effectiveStamp, 1),
          minimum: formatGrouped(minimum),
        })}
      </span>
      {cause && <span>· {cause}</span>}
    </p>
  );
}

/** Next-action paragraphs that only explain the plant (D-012); not shown. */
const EXPLANATION_ONLY = [
  'dispatchConsequence',
  'productionConsequence',
  'qualityConsequence',
] as const;

export function OperationsPlayCard() {
  const { isCompactLayout } = useMobileDetection();
  const t = useT(playableShiftMessages);
  const playT = useT(operationsPlayMessages);
  // Project only changing campaign references; the panel host never subscribes to ticks.
  const snapshot = useOperationsCampaignStore(
    useShallow((s) => ({
      orders: s.orders,
      activeOrderId: s.activeOrderId,
      execution: s.execution,
      constraints: s.constraints,
      incidents: s.incidents,
      elapsedMinutes: quantizeElapsedMinute(s.elapsedMinutes),
      activeChallenge: s.activeChallenge,
      challengeHistory: s.challengeHistory,
    }))
  );
  // Rates keep their reference while unchanged, and the shift total is read in
  // whole pounds, so the card does not re-render on every tick.
  const costRates = useOperationsCampaignStore((s) => s.costRates);
  const shiftFailureCost = useOperationsCampaignStore((s) =>
    Math.round(
      s.shiftMetrics.latePenalties + s.shiftMetrics.maintenanceCost + s.shiftMetrics.demurrageCost
    )
  );
  // The purchase lines (plan 3.3, 3.8) beside the failure costs, in whole pounds.
  const grainCost = useOperationsCampaignStore((s) => Math.round(s.shiftMetrics.grainCost ?? 0));
  const partsCost = useOperationsCampaignStore((s) => Math.round(s.shiftMetrics.partsCost ?? 0));
  const stockHeld = useOperationsCampaignStore((s) => Math.round(s.shiftMetrics.stockHeld ?? 0));
  const locale = useLocale();
  const focusId = useUIStore((s) => s.operationalFocusId);
  const nextActionRef = useRef<HTMLButtonElement>(null);
  const challengeSummaryRef = useRef<HTMLElement>(null);
  // A tick that completes or fails the run unmounts Abandon as a press does;
  // under focus that dropped a keyboard user to <body>. The stable ref sees the
  // node still focused as it detaches, and the summary takes focus after commit.
  // Working if focus lands on the summary only when it was on Abandon.
  const abandonHadFocus = useRef(false);
  const abandonRef = useCallback((node: HTMLButtonElement | null) => {
    if (!node) return;
    return () => {
      if (node.ownerDocument.activeElement === node) abandonHadFocus.current = true;
    };
  }, []);
  // Consume navigation only after the real control mounts, including lazy and
  // compact panels. Inspection never executes its action or advances the clock.
  // Working if the response is in view/focus and a stale/FPS request is discarded.
  useEffect(() => {
    if (!focusId) return;
    // Let the panel's own modal focus trap capture its return target first.
    const frame = requestAnimationFrame(() => {
      if (useUIStore.getState().operationalFocusId !== focusId) return;
      if (
        !useUIStore.getState().fpsMode &&
        useOperationsCampaignStore
          .getState()
          .incidents.some((incident) => incident.id === focusId && incident.phase !== 'resolved')
      ) {
        nextActionRef.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
        nextActionRef.current?.focus({ preventScroll: true });
      }
      useUIStore.getState().setOperationalFocusId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusId]);
  const workplace = useWorkplaceStore((s) => s.workplace);
  const [profile, setProfile] = useState<WorkplaceProfile>('toe-dip');
  // Kept as the transition result, so its keyed reason re-renders in the
  // language active now (the stored text is the fallback).
  const [missionFeedback, setMissionFeedback] = useState<StatusLine | null>(null);
  const customerHold = useWorkplaceHold('customer');
  const programmeHold = useWorkplaceHold('programme');
  const rateHeld = useWorkplaceHold('lineRate') !== null;
  const seasonRunning = useSeasonRunning();
  const gameSpeed = useGameSimulationStore((s) => s.gameSpeed);
  // Incidents the Chronicle raised are restored there, so the next action
  // routes them to it (deriveOperationsPlay's 'chronicle').
  const chronicleOwned = useChronicleStore((s) => s.chronicle.ownedIncidents);
  const play = deriveOperationsPlay(snapshot, ownedIncidentIds(chronicleOwned));
  // Whole minutes, rounded up: the run can still complete in a part minute.
  const runActive = !!play.challengeProgress;
  useLayoutEffect(() => {
    if (runActive || !abandonHadFocus.current) return;
    abandonHadFocus.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) challengeSummaryRef.current?.focus();
  }, [runActive]);
  const challengeMinutesLeft = useOperationsCampaignStore((s) => {
    if (!s.activeChallenge) return 0;
    const remaining = s.activeChallenge.deadlineMinute - s.elapsedMinutes;
    return Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining)) : 0;
  });
  const awaitingResponse = play.nextAction.kind === 'resume' && gameSpeed > 0;
  const rush = openRush(snapshot.orders);
  const rushDeadline = deriveDeliveryDeadline(rush?.order ?? null, snapshot.elapsedMinutes);
  // Only an isolated dispatch or an empty recipe feed stops work; due, overdue,
  // storage and maintenance constraints call for attention. Working if a
  // critical constraint leads a warning and only real stops read 'Blocked'.
  const leadConstraint =
    play.blockers.find((constraint) => constraint.severity === 'critical') ?? play.blockers[0];
  const hardBlock =
    !!leadConstraint &&
    (leadConstraint.id === 'dispatch-isolated' || leadConstraint.id.startsWith('recipe-feed-'));
  const nextLabel = awaitingResponse ? t('awaitingUpdate') : play.nextAction.label;
  // A programme waits while a handoff trial is measured; the last delivery can
  // turn the focused button into it, so it is inert rather than disabled (as below).
  const programmeHeld = play.nextAction.kind === 'programme' && programmeHold !== null;
  const nextInert = awaitingResponse || programmeHeld;
  // Steps that only open a workspace explained the plant under their button
  // (D-012); the button says where it goes. A block reason or a route state
  // in their place is not one of these, and still shows.
  const explainsOnly = EXPLANATION_ONLY.some((key) => play.nextAction.consequence === playT(key));
  const programmeHintId = useId();
  // The reason a held programme is refused shows when it is pressed, not as
  // a caption under it; a screen reader has it as the button's description.
  const [programmeRefused, setProgrammeRefused] = useState(false);
  useEffect(() => {
    if (!programmeHeld) setProgrammeRefused(false);
  }, [programmeHeld]);
  const challengeHintId = useId();
  // D4: the season is a layer offered after the first delivery, so the opt-in
  // is not on the card while that delivery is the player's own.
  const firstDone = firstDeliveryFulfilled(snapshot.orders);
  const canStartMission =
    workplace.phase === 'idle' &&
    firstDone &&
    !!play.activeOrder &&
    !snapshot.activeChallenge &&
    play.activeOrder.qualityFailureKg === 0 &&
    play.activeOrder.requiredKg > play.activeOrder.shippedKg;
  const startJourney = useUIStore((s) => s.startDeliveryJourney);
  const performNext = () => {
    const state = useOperationsCampaignStore.getState();
    const action = deriveOperationsPlay(
      state,
      ownedIncidentIds(useChronicleStore.getState().chronicle.ownedIncidents)
    ).nextAction;
    if (action.kind === 'acknowledge' && action.targetId)
      state.acknowledgeIncident(action.targetId, 'operator');
    if (action.kind === 'mitigate' && action.targetId)
      state.mitigateIncident(action.targetId, 'operator');
    // The live action is rechecked at click time; the ordinary tick owns clock holds. Inspection never
    // resumes, and a running/custom pace is retained. Working if this explicit
    // choice changes only a paused shift's speed, with consequences processed
    // by the ordinary game tick before controller restoration becomes available.
    if (action.kind === 'resume') {
      const simulation = useGameSimulationStore.getState();
      if (simulation.gameSpeed === 0) simulation.choosePace(STANDARD_GAME_SPEED);
    }
    if (action.kind === 'resolve') state.finishChallengeRecovery('operator');
    if (action.kind === 'programme' && !workplaceHoldsNow().programme)
      state.acceptNextProgramme('operator');
    if (action.kind === 'repair') openRepairWorkspace();
    else if (action.kind === 'chronicle') dispatchOpenWorkspace('chronicle');
    else if (['quality', 'receiving', 'dispatch', 'production'].includes(action.kind)) {
      dispatchOpenWorkspace(action.kind === 'quality' ? 'overview' : 'scada');
    }
  };
  return (
    <section aria-label={t('shiftCommitment')} className={CARD}>
      <h3
        data-overview-section="commitment"
        tabIndex={-1}
        className="scroll-mt-8 rounded font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
      >
        {t('shiftCommitment')}
      </h3>
      {snapshot.orders.some(
        (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
      ) && (
        <label className="mt-2 block text-xs text-slate-300">
          {t('activeCommitment')}
          <select
            value={snapshot.activeOrderId ?? ''}
            disabled={snapshot.activeChallenge !== null || customerHold !== null}
            onChange={(event) => {
              const current = useOperationsCampaignStore.getState();
              if (!current.activeChallenge && !workplaceHoldsNow().customer)
                current.activateOrder(event.target.value, 'operator');
            }}
            className="mt-1 min-h-11 w-full rounded border border-slate-600 bg-slate-800 px-2 text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <option value="" disabled>
              {t('chooseCustomer')}
            </option>
            {snapshot.orders
              .filter((order) => order.status !== 'fulfilled' && order.status !== 'cancelled')
              .map((order) => (
                <option key={order.id} value={order.id}>
                  {customerDisplayName(order.customer)}: {order.recipe.label}
                </option>
              ))}
          </select>
          {/* Only why the select is held; no hint under a free control (D-012). */}
          {(snapshot.activeChallenge || customerHold) && (
            <span className="mt-1 block leading-5">
              {snapshot.activeChallenge
                ? t('switchChallengeHint')
                : customerHold === 'season'
                  ? t('switchReviewHint', {
                      customer: customerDisplayName(play.activeOrder?.customer ?? ''),
                    })
                  : t(customerHold === 'replay' ? 'switchReplayHint' : 'switchHandoffHint')}
            </span>
          )}
        </label>
      )}
      {(() => {
        const openOrders = snapshot.orders.filter(
          (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
        );
        if (openOrders.length < 2) return null;
        const switchLocked = snapshot.activeChallenge !== null || customerHold !== null;
        return (
          <ul
            aria-label={t('openOrdersHeading')}
            data-testid="open-orders-queue"
            className="mt-2 space-y-1.5"
          >
            {openOrders.map((order) => {
              const isActive = order.id === snapshot.activeOrderId;
              const deadline = deriveDeliveryDeadline(order, snapshot.elapsedMinutes);
              return (
                <li
                  key={order.id}
                  data-order-id={order.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                    isActive
                      ? 'border-cyan-400/50 bg-cyan-950/35 text-white'
                      : 'border-slate-700/70 bg-slate-950/45 text-slate-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{customerDisplayName(order.customer)}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[0.6875rem] tabular-nums text-slate-300">
                        {t('orderMinSpec', {
                          minimum: formatGrouped(order.recipe.minimumQuality),
                        })}
                      </span>
                      {typeof order.rushPremiumPercent === 'number' &&
                        order.rushPremiumPercent > 0 && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[0.6875rem] tabular-nums text-amber-200">
                            {t('orderRushTag', {
                              premium: formatFixed(order.rushPremiumPercent, 0),
                            })}
                          </span>
                        )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.6875rem] tabular-nums text-slate-300">
                      <span>{order.recipe.label}</span>
                      <span>
                        {formatKg(shownShippedKg(order))} / {formatKg(order.requiredKg)} kg
                      </span>
                      {!isActive && deadline && (
                        <span className={deadline.overdue ? 'text-rose-300' : 'text-slate-300'}>
                          {deadline.label}
                        </span>
                      )}
                    </div>
                  </div>
                  {isActive ? (
                    <span className="shrink-0 rounded bg-cyan-500/20 px-2 py-1 text-[0.6875rem] font-semibold text-cyan-200">
                      {t('orderActiveBadge')}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={switchLocked}
                      aria-label={t('orderRunNextAria', {
                        customer: customerDisplayName(order.customer),
                      })}
                      onClick={() => {
                        const current = useOperationsCampaignStore.getState();
                        if (!current.activeChallenge && !workplaceHoldsNow().customer)
                          current.activateOrder(order.id, 'operator');
                      }}
                      className="min-h-9 shrink-0 rounded-md border border-slate-600 bg-slate-800 px-2.5 text-[0.6875rem] font-semibold text-slate-100 transition-colors motion-reduce:transition-none hover:bg-slate-700 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      {t('orderRunNext')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        );
      })()}
      {/* The programme's one choice, beside the select that makes it: the
          rush pays more and runs first; a commitment for another product
          first holds it back a truck, past due, at double the penalty.
          Working if the card names the rush, its premium and deadline, that
          risk when another product is open, and a changeover when needed. */}
      {rush && rushDeadline && (
        <p className="mt-2 text-xs leading-5 text-cyan-100">
          {t('rushChoice', {
            customer: customerDisplayName(rush.order.customer),
            premium: formatFixed(rush.order.rushPremiumPercent ?? 0, 0),
            kg: formatGrouped(rush.order.requiredKg),
            product: rush.order.recipe.label,
            due: rushDeadline.label,
          })}
          {rush.deferrable && t('rushDeferRisk')}
          {rush.onlyOnItsGrain &&
            t('rushChangeover', {
              grain: playT('sourceMaterial', { value: rush.order.recipe.sourceMaterial }),
            })}
        </p>
      )}
      <p className="mt-2">
        {play.activeOrder
          ? t('activeOrderProgress', {
              customer: customerDisplayName(play.activeOrder.customer),
              shippedKg: formatKg(shownShippedKg(play.activeOrder)),
              requiredKg: formatKg(play.activeOrder.requiredKg),
            })
          : t('programmeCompleteCurrent')}
      </p>
      <DeliveryDeadline order={play.activeOrder} elapsedMinutes={snapshot.elapsedMinutes} />
      {play.activeOrder && <ActiveOrderSpecMargin order={play.activeOrder} />}
      <ConstraintView order={play.activeOrder} execution={snapshot.execution} />
      <MillBook held={rateHeld} />
      {leadConstraint && (
        <p className="mt-2 text-amber-200">
          {hardBlock ? t('blocked') : t('attention')}: {leadConstraint.label}.{' '}
          {leadConstraint.detail}
        </p>
      )}
      {/* What each failure is costing now, from the rates the tick books.
          Working if an overdue order, an open work order or a held truck shows
          its price on the card before the shift report does. */}
      {(costRates.late > 0 ||
        costRates.maintenance > 0 ||
        costRates.demurrage > 0 ||
        shiftFailureCost > 0) && (
        <div role="group" aria-label={t('failureCosts')} className="mt-2 text-xs leading-5">
          <p className="font-semibold text-amber-100">{t('failureCosts')}</p>
          {costRates.late > 0 && <p>{t('costLate', { rate: formatFixed(costRates.late, 2) })}</p>}
          {costRates.maintenance > 0 && (
            <p>{t('costMaintenance', { rate: formatFixed(costRates.maintenance, 2) })}</p>
          )}
          {costRates.demurrage > 0 && (
            <p>{t('costDemurrage', { rate: formatFixed(costRates.demurrage, 2) })}</p>
          )}
          {shiftFailureCost > 0 && (
            <p className="text-slate-300">
              {t('costShiftTotal', { total: formatGrouped(shiftFailureCost) })}
            </p>
          )}
        </div>
      )}
      {(grainCost !== 0 || partsCost !== 0 || stockHeld !== 0) && (
        <div role="group" aria-label={t('purchases')} className="mt-2 text-xs leading-5">
          <p className="font-semibold text-slate-100">{t('purchases')}</p>
          <p>
            {keepSigns(describeShiftPurchases({ grainCost, partsCost, stockHeld }, locale) ?? '')}
          </p>
        </div>
      )}
      {play.challengeProgress && (
        <div
          role="group"
          aria-label={t('challengeProgress')}
          className="mt-3 border-t border-slate-700 pt-3"
        >
          <p className="text-xs leading-5">
            {t('challengeProgressLine', {
              label: play.challengeProgress.label,
              dispatchedKg: formatKg(play.challengeProgress.dispatchedKg),
              targetKg: formatKg(play.challengeProgress.targetKg),
              minutes: formatFixed(challengeMinutesLeft, 0),
              count: challengeMinutesLeft,
            })}
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-300">
            {awaitingResponse ? t('responseQueued') : play.challengeProgress.instruction}
          </p>
        </div>
      )}
      <p className="mt-2 text-cyan-200">{t('nextLine', { label: nextLabel })}</p>
      {/* Mitigation turns this button into 'Awaiting simulation update' for a
          tick; disabled, it dropped keyboard focus to <body>. It stays
          focusable and inert (performNext rechecks the live action), so the
          next step lands under the focus that pressed it. Working if Enter
          carries a recovery challenge from start to restore. */}
      <button
        type="button"
        ref={nextActionRef}
        className={`${BUTTON} mt-2 aria-disabled:opacity-40`}
        aria-disabled={nextInert || undefined}
        aria-describedby={programmeHeld ? programmeHintId : undefined}
        onClick={() => {
          if (programmeHeld) setProgrammeRefused(true);
          if (!nextInert) performNext();
        }}
      >
        {nextLabel}
      </button>
      {/* An inert press says why, as the debrief's Accept does. */}
      {programmeHeld && (
        <p
          id={programmeHintId}
          role="status"
          hidden={!programmeRefused}
          className="mt-1 text-xs leading-5 text-amber-200"
        >
          {t('acceptNextHint')}
        </p>
      )}
      {firstDone && <WalkShiftAction />}
      {isCompactLayout && (
        <div className="mt-2 [&>div]:rounded-lg">
          <PalletJob />
        </div>
      )}
      {play.nextLayers.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <NextLayerButtons layers={offeredLayers(play.nextLayers, seasonRunning)} />
        </div>
      )}
      {/* What the next action does, after the buttons: before them, the
          programme's long offer pushed the third onward button below the
          fold at 1280 x 657 in Portuguese. */}
      {/* While a response waits, the button says so; no advice replaces the
          effect line (D14). */}
      {!awaitingResponse && !explainsOnly && (
        <p className="mt-2 text-xs leading-5 text-slate-300">{play.nextAction.consequence}</p>
      )}
      <button
        type="button"
        className={`${BUTTON} mt-2`}
        onClick={() => {
          // The host hides the guide while walking; leave walk mode first, as
          // the tour and the number keys do, or the replay shows nothing.
          if (useUIStore.getState().fpsMode) useUIStore.getState().setFpsMode(false);
          startJourney(play.activeOrder?.id ?? null);
          useMobileControlStore.getState().closeMobilePanel();
        }}
      >
        {t('replayGuide')}
      </button>
      {(() => {
        const lastChallenge = snapshot.challengeHistory.at(-1);
        return lastChallenge ? (
          <p className="mt-2 text-xs tabular-nums text-slate-300">
            {t('lastChallenge', {
              status: t('challengeStatus', { status: lastChallenge.status }),
            })}
          </p>
        ) : null;
      })()}
      <WorkingAgreementSummary
        state={workplace}
        onLeft={(message, result) => setMissionFeedback({ message, result })}
      />
      {workplace.phase === 'idle' && firstDone && (
        <div className="mt-3 space-y-2 border-t border-slate-700 pt-3">
          <label className="block text-xs text-slate-300">
            {t('agreementProfile')}
            <select
              aria-label={t('agreementProfile')}
              value={profile}
              onChange={(event) => setProfile(event.target.value as WorkplaceProfile)}
              className="mt-1 min-h-11 w-full rounded border border-slate-600 bg-slate-800 px-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <option value="toe-dip">{t('profileToeDip')}</option>
              <option value="team">{t('profileTeam')}</option>
              <option value="cooperative">{t('profileCooperative')}</option>
            </select>
          </label>
          {/* A tick can block the opt-in (a quality failure booked on the
              order, the last order shipped); inert, not disabled, so it keeps
              keyboard focus. Working if a blocked press starts nothing. */}
          <button
            type="button"
            className={`${BUTTON} aria-disabled:opacity-40`}
            aria-disabled={!canStartMission || undefined}
            onClick={() => {
              if (!canStartMission) return;
              // Review 2: the season's own seed and draw (the store defaults to
              // the idle workplace's), and a start ends only the player's own
              // pause (D-106): a feature's hold stays in place.
              const result = useWorkplaceStore.getState().startMission(profile);
              setMissionFeedback(result.reason ? { message: result.reason, result } : null);
              if (result.changed) {
                useGameSimulationStore.getState().choosePace(STANDARD_GAME_SPEED);
                dispatchOpenWorkspace('autonomy');
              }
            }}
          >
            {t('startCampaign')}
          </button>
        </div>
      )}
      {missionFeedback && (
        <p role="status" className="mt-2 text-xs text-amber-200">
          {statusLineText(missionFeedback)}
        </p>
      )}
      <TeachingPace />
      {/* Starting a challenge disables its button and abandoning one removes
          Abandon, each under the focus that pressed it. Focus goes to the
          challenge's first response, and back to this section on abandon. */}
      <details className="mt-3">
        <summary
          ref={challengeSummaryRef}
          className="min-h-11 cursor-pointer rounded py-3 text-xs font-semibold text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {t('adjustChallenge')}
        </summary>
        {/* The terms each challenge button starts, as a readout (D14). */}
        <p className="mb-2 text-xs leading-5">
          {t('challengeTerms', {
            hours: formatFixed(RECOVERY_CHALLENGE_WINDOW_MINUTES / 60, 0),
            kg: formatGrouped(RECOVERY_CHALLENGE_TARGET_KG),
          })}
        </p>
        {/* A tick blocks these (a batch held for QC, an incident raised), so
            disabled they dropped keyboard focus to <body>. Inert instead, and
            described by the reason; startChallenge rechecks the block. */}
        {play.challenges.map((challenge) => (
          <div key={challenge.id} className="mb-2">
            <button
              type="button"
              className={`${BUTTON} aria-disabled:opacity-40`}
              aria-disabled={!challenge.available || undefined}
              aria-describedby={
                challenge.blockedReason ? `${challengeHintId}-${challenge.id}` : undefined
              }
              onClick={() => {
                if (!challenge.available) return;
                if (useOperationsCampaignStore.getState().startChallenge(challenge.id, 'operator'))
                  nextActionRef.current?.focus();
              }}
            >
              {challenge.label}
            </button>
            {challenge.blockedReason && (
              <p id={`${challengeHintId}-${challenge.id}`} className="mt-1 text-xs text-slate-300">
                {challenge.blockedReason}
              </p>
            )}
          </div>
        ))}
        {play.challengeProgress && (
          <button
            type="button"
            ref={abandonRef}
            className={`${BUTTON} mt-2`}
            onClick={() => {
              useOperationsCampaignStore.getState().abandonChallenge('operator');
              challengeSummaryRef.current?.focus();
            }}
          >
            {t('abandonChallenge')}
          </button>
        )}
      </details>
      <LearningNote entryId="resource-tradeoffs" />
    </section>
  );
}

/**
 * One shift report. A report written by store v3 carries its evidence, so its
 * headline, reasons, order lines, gap and next step render in the reader's
 * language; an older report shows the text it was saved with.
 * Working if a report says which orders were on time, what held the grade
 * back and one thing to try next, in English and in Brazilian Portuguese.
 */
function ShiftReportArticle({
  report,
  provisional = false,
}: {
  report: ShiftCampaignReport;
  provisional?: boolean;
}) {
  const t = useT(playableShiftMessages);
  const locale = useLocale();
  const basis = report.gradeBasis;
  const shift = shiftWindowName(report.shiftKey, report.shiftLabel, locale);
  const reasons = basis ? shiftGradeReasons(basis, locale) : (report.gradeReasons ?? []);
  const summary = basis ? shiftHeadline(basis, report.grade, locale) : report.summary;
  const gap = basis ? describeShiftGap(basis, report.grade, locale) : null;
  const tryNext = basis ? describeShiftTryNext(basis, report.grade, locale) : null;
  const nothingDue = !!basis && nothingDueYet(basis);
  const oeeLine = describeShiftOee(report.metrics, locale);
  const purchasesLine = describeShiftPurchases(report.metrics, locale);
  // The partner's compared proposals, each with who decided and its comparison.
  // Their log lines are listed here once, not again under choices or narration.
  const recorded = describeShiftProposals(report, locale);
  const settled = usePartnerProposalStore((s) => s.proposals);
  const awaited = describeAwaitedAnswers(report, settled, plantClock, locale);
  const proposals = [...recorded, ...awaited];
  const answered =
    awaited.length > 0 ||
    !!report.proposals?.some(
      (record) =>
        record?.resolution?.decidedBy === 'operator' || record?.resolution?.decidedBy === 'agent'
    );
  const findings = describeShiftFindings(report, locale);
  const safetyEvents = useGameSimulationStore((s) => s.safetyEvents);
  const drills = drillsOfShift(safetyEvents, report.shiftKey);
  const decision = !provisional && decisionAtStake(report.proposals, locale);
  const actuals =
    !provisional &&
    [
      report.metrics?.dispatchedKg,
      report.metrics?.maintenanceCost,
      report.metrics?.demurrageCost,
      report.metrics?.latePenalties,
      report.startedAtMinute,
      report.endedAtMinute,
    ].every(Number.isFinite);
  const listedApart = (wording: { key?: string } | null | undefined) =>
    recorded.length > 0 && wording?.key === 'proposalRecord';
  const choices = report.choices?.filter((choice) => !listedApart(choice.wording));
  const narration = report.narration?.filter(
    (_, index) => !listedApart(report.narrationWording?.[index])
  );
  const outcomes = report.orderOutcomes ?? [];
  const qualityLoss = outcomes.some(
    (order) => order.qualityFailureKg > 0 || order.forfeit?.reason === 'unreachable'
  );
  const missedTruck = outcomes.some(
    (order) =>
      order.forfeit?.reason === 'late' ||
      (order.completedAtMinute ?? report.endedAtMinute) > order.dueAtMinute + 1e-6
  );
  const onTimeCount = outcomes.filter(
    (outcome) =>
      !outcome.forfeit &&
      outcome.completedAtMinute !== null &&
      outcome.completedAtMinute <= outcome.dueAtMinute + 1e-6
  ).length;
  // An order still open and not yet due is neither on time nor late.
  const dueCount = outcomes.filter(
    (outcome) =>
      outcome.forfeit ||
      outcome.completedAtMinute !== null ||
      report.endedAtMinute > outcome.dueAtMinute + 1e-6
  ).length;
  const netMargin =
    report.metrics && Number.isFinite(report.metrics.revenue) ? shiftMargin(report.metrics) : null;
  const showScorecard = report.grade !== null || dueCount > 0 || netMargin !== null;
  return (
    <article className="mb-3 border-t border-slate-700 pt-3">
      <h4 className="font-semibold">
        {provisional
          ? report.grade === null
            ? t(
                nothingDue
                  ? 'reportHeadingProvisionalNothingDue'
                  : 'reportHeadingProvisionalUngraded',
                { shift }
              )
            : t('reportHeadingProvisional', { shift, grade: report.grade })
          : report.grade === null
            ? t(nothingDue ? 'reportHeadingNothingDue' : 'reportHeadingUngraded', { shift })
            : t('reportHeading', { shift, grade: report.grade })}
      </h4>
      {report.metrics?.book?.closed.map((b) => (
        <Receipt key={b.start} booking={b} />
      ))}
      {showScorecard && (
        <dl
          data-testid="shift-scorecard"
          className="millos-well mt-2 grid grid-cols-3 gap-1.5 rounded-xl p-2.5 text-center"
        >
          <div>
            <dt className="text-[0.6875rem] uppercase tracking-wider text-slate-300">
              {t('scorecardGrade')}
            </dt>
            <dd
              className={`mt-0.5 font-mono text-sm font-bold ${
                report.grade === 'A'
                  ? 'text-emerald-300'
                  : report.grade === 'B'
                    ? 'text-cyan-300'
                    : report.grade === 'C'
                      ? 'text-amber-300'
                      : report.grade === 'D' || report.grade === 'F'
                        ? 'text-rose-300'
                        : 'text-slate-300'
              }`}
            >
              {report.grade ?? '--'}
            </dd>
          </div>
          <div>
            <dt className="text-[0.6875rem] uppercase tracking-wider text-slate-300">
              {t('scorecardOnTime')}
            </dt>
            <dd className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
              {dueCount > 0 ? `${formatFixed(onTimeCount, 0)}/${formatFixed(dueCount, 0)}` : '--'}
            </dd>
          </div>
          <div>
            <dt className="text-[0.6875rem] uppercase tracking-wider text-slate-300">
              {t('scorecardNet')}
            </dt>
            <dd
              className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                netMargin === null
                  ? 'text-slate-300'
                  : netMargin >= 0
                    ? 'text-emerald-300'
                    : 'text-rose-300'
              }`}
            >
              {netMargin === null
                ? '--'
                : `${netMargin > 0 ? '+' : netMargin < 0 ? '-' : ''}£${formatGrouped(
                    Math.round(Math.abs(netMargin))
                  )}`}
            </dd>
          </div>
        </dl>
      )}
      {decision && (
        <p className="mt-2 text-sm leading-6 text-cyan-100">
          {t('decisionStake', {
            subject: decision.subject,
            answer: decision.answer,
            spread: formatFixed(decision.spread, 2),
          })}
        </p>
      )}
      {actuals && (
        <p className="mt-1 text-xs tabular-nums text-slate-200">
          {t('shiftActuals', {
            kg: formatGrouped(Math.round(report.metrics.dispatchedKg)),
            duration: formatShiftDuration(report.endedAtMinute - report.startedAtMinute, locale),
            cost: formatFixed(
              report.metrics.maintenanceCost +
                report.metrics.demurrageCost +
                report.metrics.latePenalties,
              2
            ),
          })}
        </p>
      )}
      {/* Older C to F reports saved their reasons as the summary too. */}
      {summary !== reasons.join(' ') && (
        <p className="mt-1 text-xs leading-5">{keepSigns(summary)}</p>
      )}
      <ul className="mt-2 list-inside list-disc text-xs leading-5">
        {reasons.map((reason, index) => (
          <li key={index}>{keepSigns(reason)}</li>
        ))}
        {oeeLine && <li>{oeeLine}</li>}
        {purchasesLine && <li>{keepSigns(purchasesLine)}</li>}
      </ul>
      {report.orderOutcomes && report.orderOutcomes.length > 0 && (
        <>
          <h5 className="mt-2 text-xs font-semibold text-white">{t('ordersHeading')}</h5>
          <ul className="list-inside list-disc text-xs leading-5">
            {report.orderOutcomes.map((outcome) => (
              <li key={outcome.id}>
                {describeOrderOutcome(outcome, report.endedAtMinute, locale)}
              </li>
            ))}
          </ul>
        </>
      )}
      {gap && <p className="mt-2 text-xs leading-5">{gap}</p>}
      {tryNext && <p className="mt-1 text-xs leading-5 text-cyan-100">{tryNext}</p>}
      {qualityLoss && <ReceiptPractice topic="quality" />}
      {missedTruck && <ReceiptPractice topic="dispatch" />}
      {proposals.length > 0 && (
        <>
          <h5 className="mt-2 text-xs font-semibold text-white">{t('proposalsHeading')}</h5>
          <ul className="list-inside list-disc text-xs leading-5">
            {proposals.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {findings.length > 0 && (
        <>
          <h5 className="mt-2 text-xs font-semibold text-white">{t('findingsHeading')}</h5>
          <ul className="list-inside list-disc text-xs leading-5">
            {findings.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {drills.length > 0 && (
        <>
          <h5 className="mt-2 text-xs font-semibold text-white">{t('drillsHeading')}</h5>
          <ul className="list-inside list-disc text-xs leading-5 tabular-nums">
            {drills.map((drill) => (
              <li key={drill.id}>{describeDrill(drill)}</li>
            ))}
          </ul>
        </>
      )}
      {choices ? (
        <>
          {/* Answers to the partner stand under its own heading above. */}
          {(choices.length > 0 || !answered) && (
            <h5 className="mt-2 text-xs font-semibold text-white">{t('choicesHeading')}</h5>
          )}
          {choices.length ? (
            <ul className="list-inside list-disc text-xs leading-5">
              {choices.map((choice, index) => (
                <li key={index}>
                  {choice.actor === 'agent'
                    ? t('agentChoice', { message: choice.message })
                    : choice.message}
                </li>
              ))}
            </ul>
          ) : (
            !answered && <p className="text-xs">{t('noChoices')}</p>
          )}
          {narration && narration.length > 0 && (
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer rounded py-3 text-xs text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
                {t('narrationHeading')}
              </summary>
              <ul className="list-inside list-disc text-xs leading-5">
                {narration.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        // Saved before choices were told apart from narration: a log, not decisions.
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer rounded py-3 text-xs text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
            {t('shiftLogHeading')}
          </summary>
          {report.decisions?.length ? (
            <ul className="list-inside list-disc text-xs leading-5">
              {report.decisions.map((decision, index) => (
                <li key={index}>{decision}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs">
              {report.decisions ? t('noDecisions') : t('decisionsNotSaved')}
            </p>
          )}
        </details>
      )}
      {report.openRisks.length > 0 && (
        <p className="text-xs text-amber-200">
          {t('carryForward', {
            // In the reader's language, as the reasons above are.
            risks: (basis ? shiftRiskLabels(basis, locale) : report.openRisks).join('; '),
          })}
        </p>
      )}
    </article>
  );
}

export function ShiftDebrief() {
  const workplace = useWorkplaceStore((s) => s.workplace);
  const programmeHold = useWorkplaceHold('programme');
  const reports = useOperationsCampaignStore((s) => s.reports);
  const unsigned = useChronicleStore((s) => s.chronicle.status === 'unsigned');
  const offering = unsigned && !isBenchmarkRuntime();
  const layers = debriefLayers(reports.length, offering);
  const canNext = useOperationsCampaignStore((s) => deriveOperationsPlay(s).canAcceptNextProgramme);
  const t = useT(playableShiftMessages);
  // Inert, not disabled, so a press can say why (D-012: no caption under it).
  const acceptBlocked = !canNext || programmeHold !== null;
  const acceptHintId = useId();
  const [acceptRefused, setAcceptRefused] = useState(false);
  useEffect(() => {
    if (!acceptBlocked) setAcceptRefused(false);
  }, [acceptBlocked]);
  const open = useOperationsCampaignStore(
    useShallow((s) => ({
      currentShiftKey: s.currentShiftKey,
      currentShiftLabel: s.currentShiftLabel,
      shiftStartedAtMinute: s.shiftStartedAtMinute,
      elapsedMinutes:
        s.elapsedMinutes <= s.shiftStartedAtMinute
          ? s.shiftStartedAtMinute
          : quantizeElapsedMinute(s.elapsedMinutes),
      shiftMetrics: s.shiftMetrics,
      orders: s.orders,
      logbook: s.logbook,
      constraints: s.constraints,
      incidents: s.incidents,
    }))
  );
  // Reports give the live view the same window watermark the saved ones use.
  const provisional = selectProvisionalShiftReport({ ...open, reports });
  const first = offering ? firstShifts(reports, provisional) : null;
  // The shift label, not the clock: this re-renders three times a day, not every tick.
  const currentShift = useGameSimulationStore((s) => s.currentShift);
  // Leaving unmounts the summary that holds the Leave button, so its message
  // lives here, as on the play card, until another season starts.
  // Working if the debrief says the season was left and what it kept.
  const [leftMessage, setLeftMessage] = useState<StatusLine | null>(null);
  const seasonOpen = !!workplace.campaign;
  useEffect(() => {
    if (seasonOpen) setLeftMessage(null);
  }, [seasonOpen]);
  // Accepting disables the pressed button; focus lands on this heading instead.
  const headingRef = useRef<HTMLHeadingElement>(null);
  return (
    <section aria-label={t('savedReports')} className={CARD}>
      <h3
        ref={headingRef}
        data-overview-section="debrief"
        tabIndex={-1}
        className="scroll-mt-8 rounded font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
      >
        {t('shiftDebrief')}
      </h3>
      <NextDecision />
      <PartnerMatter />
      {first && (
        <FirstShiftsList shifts={first}>
          <NextLayerButtons layers={layers} />
        </FirstShiftsList>
      )}
      {reports.length > 1 && (
        <ContractOffer className={`${BUTTON} mt-2 w-full text-left tabular-nums`} />
      )}
      {provisional && <ShiftReportArticle report={provisional} provisional />}
      {/* The newest closed shift is in view; older ones stay one click away.
          Working if a shift that just closed is readable without expanding. */}
      {reports.length === 0 ? (
        <p className="mt-2 text-xs tabular-nums text-slate-300">
          {t('noReports', {
            shift: currentShift,
            time: Object.prototype.hasOwnProperty.call(SHIFT_CLOSING_TIME, currentShift)
              ? SHIFT_CLOSING_TIME[currentShift]
              : SHIFT_CLOSING_TIME.morning,
          })}
        </p>
      ) : (
        <>
          <ShiftReportArticle report={reports[reports.length - 1]} />
          <ResultPictureButton
            kind="shift"
            words={() =>
              shiftPictureWords(
                reports[reports.length - 1],
                usePartnerProposalStore.getState().proposals
              )
            }
            className={`${BUTTON} mt-2 w-full gap-2`}
          />
          {reports.length > 1 && (
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer rounded py-3 text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
                {t('readEarlierReports', {
                  count: reports.length - 1,
                  countText: formatFixed(reports.length - 1, 0),
                })}
              </summary>
              {reports
                .slice(0, -1)
                .reverse()
                .map((report) => (
                  <ShiftReportArticle key={report.id} report={report} />
                ))}
            </details>
          )}
        </>
      )}
      <WorkingAgreementSummary
        state={workplace}
        onLeft={(message, result) => setLeftMessage({ message, result })}
      />
      {leftMessage && (
        <p role="status" className="mt-2 text-xs text-amber-200">
          {statusLineText(leftMessage)}
        </p>
      )}
      {/* The Chronicle is offered on every debrief from the first closed shift
          until a charter is signed: the programme cards' own offer passes in the
          tick the partner takes the next programme. */}
      {layers.length > 0 && !first?.done && (
        <div className="mt-3">
          <NextLayerButtons layers={layers} />
        </div>
      )}
      <button
        type="button"
        className={`${BUTTON} mt-3 aria-disabled:opacity-40`}
        aria-disabled={acceptBlocked || undefined}
        aria-describedby={acceptBlocked ? acceptHintId : undefined}
        onClick={() => {
          if (acceptBlocked) {
            setAcceptRefused(true);
            return;
          }
          if (
            !workplaceHoldsNow().programme &&
            useOperationsCampaignStore.getState().acceptNextProgramme('operator')
          )
            headingRef.current?.focus();
        }}
      >
        {t('acceptNextProgramme')}
      </button>
      {acceptBlocked && (
        <p
          id={acceptHintId}
          role="status"
          hidden={!acceptRefused}
          className="mt-1 text-xs text-amber-200"
        >
          {t('acceptNextHint')}
        </p>
      )}
    </section>
  );
}
