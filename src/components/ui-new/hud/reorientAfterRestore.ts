import { useEffect } from 'react';
import { canFundMitigations } from '../../../chronicle/delegation';
import { answerablePending } from '../../../chronicle/engine';
import { EVENT_DECK } from '../../../chronicle/eventDeck';
import { getRuntimeMode, isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import { isWorkplaceReplayActive } from '../../../simulation/workplaceReplayRuntime';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useIncidentReplayStore } from '../../../stores/incidentReplayStore';
import {
  type CustomerOrder,
  useOperationsCampaignStore,
} from '../../../stores/operationsCampaignStore';
import { useUIStore } from '../../../stores/uiStore';
import { onRestoreFinished, restoreFinishedThisPage } from '../../../systems/restoreLatch';
import { showReturnGuide } from '../onboarding/PlayableShift';

// One restore per page load, so one reorientation: a remount never repeats it.
let reorientedThisPage = false;
let stopWaiting: (() => void) | null = null;
/** Test seam: a new page. */
export const resetReorientation = () => {
  reorientedThisPage = false;
  stopWaiting?.();
  stopWaiting = null;
};

const isOpen = (order: CustomerOrder) =>
  order.status !== 'fulfilled' && order.status !== 'cancelled';
const closedAt = (order: CustomerOrder) =>
  order.completedAtMinute ?? order.forfeitedAtMinute ?? -Infinity;

/**
 * The order the guide picks up on: the one being made, else any still open,
 * else the last to close, whose card reads the programme's result and follows
 * the next order once one is accepted.
 */
export function returnOrder(
  orders: readonly CustomerOrder[],
  activeOrderId: string | null
): CustomerOrder | null {
  return (
    orders.find((order) => order.id === activeOrderId && isOpen(order)) ??
    orders.find(isOpen) ??
    orders.reduce<CustomerOrder | null>(
      (last, order) => (!last || closedAt(order) >= closedAt(last) ? order : last),
      null
    )
  );
}

/**
 * Whether the Chronicle has a decision to put to the player, from its record
 * rather than its dialog, which opens a render later (ChronicleEventHost asks
 * the same three in the same order). One set aside with Think it over waits
 * for nobody. Working if no returning guide shares the screen with a decision.
 */
export function chronicleDecisionWaiting(
  { chronicle, deferredPrompts } = useChronicleStore.getState()
): boolean {
  if (chronicle.status !== 'active') return false;
  const deferred = (key: string) => deferredPrompts.includes(key);
  if (
    chronicle.fire.active &&
    !chronicle.fire.suppressing &&
    !canFundMitigations(chronicle.delegation) &&
    !deferred('fire')
  )
    return true;
  if (chronicle.upkeepShortfall !== null && !deferred(`shortfall-${chronicle.shift}`)) return true;
  return answerablePending(chronicle, EVENT_DECK).some(
    ({ pending }) => !deferred(pending.instanceId)
  );
}

function openReturnGuide(): void {
  const ui = useUIStore.getState();
  if (ui.journeyVisible || !ui.hasSeenIntro) return;
  const { orders, activeOrderId } = useOperationsCampaignStore.getState();
  const order = returnOrder(orders, activeOrderId);
  if (!order) return;
  useUIStore.setState({ journeyVisible: true, journeyOrderId: order.id });
  showReturnGuide(order.id);
}

function reorient(): void {
  if (reorientedThisPage) return;
  reorientedThisPage = true;
  if (
    isBenchmarkRuntime() ||
    getRuntimeMode().artMode ||
    isWorkplaceReplayActive() ||
    useIncidentReplayStore.getState().replayMode
  )
    return;
  if (!chronicleDecisionWaiting()) {
    openReturnGuide();
    return;
  }
  // The decision comes first; the guide follows once it is answered or put off.
  stopWaiting = useChronicleStore.subscribe((state) => {
    if (chronicleDecisionWaiting(state)) return;
    stopWaiting?.();
    stopWaiting = null;
    openReturnGuide();
  });
}

/**
 * A returning player is told what was in progress. Once a saved shift has
 * finished restoring and no guide is on screen, the guide opens compact, once,
 * with the last shift's grade and the charter's shift. The inspection record
 * is kept: the player already had the opening lesson, and wiping it would
 * start one again. Not before a tour still to come (it opens the guide
 * itself), not over a Chronicle decision, and never in a benchmark or a
 * replay. A new game restores nothing, so it never gets here. The operational
 * UI can mount before or after the restore finishes; either way it runs once.
 * Working if a reload shows the compact guide once, with an order open or not,
 * and closing it keeps it closed.
 */
export function useReorientAfterRestore(): void {
  useEffect(() => {
    if (reorientedThisPage) return;
    if (restoreFinishedThisPage()) {
      reorient();
      return;
    }
    return onRestoreFinished(reorient);
  }, []);
}
