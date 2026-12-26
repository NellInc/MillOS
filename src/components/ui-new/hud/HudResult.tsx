import React, { useEffect, useRef, useState } from 'react';
import { Award, Bell } from 'lucide-react';
import {
  LINE_RESTART_ALERT_ID,
  sanitizeCelebrationEvent,
  useGameSimulationStore,
  type CelebrationEvent,
} from '../../../stores/gameSimulationStore';
import { useUIStore } from '../../../stores/uiStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { useBreakdownStore } from '../../../stores/breakdownStore';
import { useProductionStore, wearHoldsWarning } from '../../../stores/productionStore';
import { openProposalCard } from '../../proposalCardFocus';
import { openMachineService, openRepairWorkspace } from '../openRepairWorkspace';
import { goToWork } from '../goToWork';
import { workSight } from '../../../chronicle/workSites';
import { isPASafetyHeld, useAnnouncementsStore } from '../../../stores/announcementsStore';
import { audioManager } from '../../../utils/audioManager';
import { isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import { createTranslator, formatGrouped, useLocale, type Locale } from '../../../i18n';
import { alertText, keyedText } from '../../../i18n/alertCopy';
import { formatShiftDuration } from '../../../simulation/shiftReview';
import { LiveRegionPortal } from '../../ui/LiveRegionPortal';
import { hudResultMessages } from './HudResult.messages';
import { useReorientAfterRestore } from './reorientAfterRestore';
import type { AlertData } from '../../../types';
import { customerDisplayName } from '../../../stores/customerNames';
import { dispatchOpenWorkspace } from '../../../utils/millosNavigation';
import { settledContractBuyer } from '../../../systems/contractResults';
import { openContractsBook } from '../onboarding/contractsBookFocus';

const RESULT_MS = 6000;
const NOTICE_MS = 5000;
const PROPOSAL_ALERT_PREFIX = 'partner-proposal-';
/** Notices that ask for attention; a success is a record and an info notice a report. */
const NOTICE_TYPES: ReadonlySet<AlertData['type']> = new Set(['critical', 'warning', 'safety']);

type Shown =
  | { kind: 'result'; event: CelebrationEvent; serial: number }
  | { kind: 'notice'; alertId: string; serial: number };

/** The words of a result, in `locale`; null for an entry the HUD does not show. */
export function resultText(event: CelebrationEvent, locale: Locale): string | null {
  const t = createTranslator(hudResultMessages, locale);
  if (event.type === 'order_fulfilled') {
    if (!event.customer || typeof event.value !== 'number' || !Number.isFinite(event.value))
      return null;
    const kg = formatGrouped(Math.round(event.value), undefined, locale);
    const lateMinutes =
      typeof event.lateMinutes === 'number' && Number.isFinite(event.lateMinutes)
        ? event.lateMinutes
        : 0;
    const offSpecKg =
      typeof event.offSpecKg === 'number' && Number.isFinite(event.offSpecKg) ? event.offSpecKg : 0;
    const result =
      lateMinutes > 0
        ? t('fulfilledLate', {
            customer: customerDisplayName(event.customer),
            kg,
            duration: formatShiftDuration(lateMinutes, locale),
          })
        : t('fulfilledOnTime', { customer: customerDisplayName(event.customer), kg });
    return offSpecKg > 0
      ? t('withQualityFailure', {
          result,
          kg: formatGrouped(offSpecKg, undefined, locale),
        })
      : result;
  }
  if (event.type === 'shift_complete') {
    if (!event.grade) return null;
    const shift = /(morning|afternoon|night)$/.exec(event.shiftKey ?? '')?.[1] ?? '';
    return t('shiftGraded', { shift, grade: event.grade });
  }
  // A result filed with its own keyed line (stores/resultNotice.ts).
  if (event.type === 'result') return keyedText(event.line, event.message ?? '') || null;
  // An unlock carries its own words. A daily-target milestone from an older
  // save carried a bag count, and that target is gone (D11).
  if (event.type === 'milestone') return event.value === undefined ? (event.message ?? null) : null;
  return null;
}

/** A win sounds, and shows the medal: an order in on time and to spec, an A or B shift, an unlock, a result filed as one. */
const isWin = (event: CelebrationEvent) =>
  (event.type === 'order_fulfilled' && !event.lateMinutes && !event.offSpecKg) ||
  (event.type === 'shift_complete' && (event.grade === 'A' || event.grade === 'B')) ||
  event.type === 'milestone' ||
  (event.type === 'result' && event.win === true);

// A live region whose text does not change is not read again (AlertSystem's rule).
const NBSP = String.fromCharCode(0xa0);
const reread = (text: string) => (previous: string) =>
  previous.trimEnd() !== text ? text : previous.endsWith(NBSP) ? text : `${text}${NBSP}`;

function HudResultHost({
  compact,
  onFocusMachine,
  children,
}: {
  compact: boolean;
  onFocusMachine?: (machineId: string) => void;
  children?: React.ReactNode;
}) {
  const locale = useLocale();
  const queue = useGameSimulationStore((state) => state.celebrations.milestoneQueue);
  const [shown, setShown] = useState<Shown | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [spoken, setSpoken] = useState('');
  const serial = useRef(0);
  // The emergency banner (EmergencyOverlay) sits under the HUD row while a
  // stop or drill holds; the line goes below it rather than under it.
  const forkliftStop = useSafetyStore((state) => state.forkliftEmergencyStop);
  const emergencyActive = useGameSimulationStore((state) => state.emergencyActive);
  const noticeAlert = useUIStore((state) =>
    shown?.kind === 'notice' ? state.alerts.find((alert) => alert.id === shown.alertId) : undefined
  );
  const openProposalId = usePartnerProposalStore((state) => {
    if (shown?.kind !== 'notice' || !shown.alertId.startsWith(PROPOSAL_ALERT_PREFIX)) return null;
    const id = shown.alertId.slice(PROPOSAL_ALERT_PREFIX.length);
    return state.proposals.some((proposal) => proposal.id === id && proposal.status === 'open')
      ? id
      : null;
  });
  const repairableMachineId = useProductionStore((state) => {
    const machineId = noticeAlert?.machineId;
    if (!machineId) return null;
    const machine = state.machines.find((unit) => unit.id === machineId);
    const faulted =
      Boolean(useBreakdownStore.getState().getBreakdownForMachine(machineId)) ||
      machine?.status === 'critical';
    return faulted || (machine && wearHoldsWarning(machine)) ? machineId : null;
  });

  // Nothing ever read the queue before, so a save holds up to five old entries
  // (daily-target milestones among them). What was queued before this mount
  // is not news, and a reload must raise nothing.
  useEffect(() => {
    useGameSimulationStore.getState().discardCelebrations();
  }, []);

  // Surface unread notices once. A notice filed after mount that asks for
  // attention (the bell's unread rule: not a success, not acknowledged) shows
  // once in this slot; the bell keeps it. Keyed by id and raise time, as
  // AlertSystem reads them, and held in memory only. Visual only: AlertSystem
  // already reads announced notices to screen readers.
  useEffect(() => {
    const raised = (alert: AlertData) => `${alert.id}@${new Date(alert.timestamp).getTime()}`;
    let seen = new Set(useUIStore.getState().alerts.map(raised));
    return useUIStore.subscribe(({ alerts }) => {
      const fresh = alerts.filter(
        (alert) => !seen.has(raised(alert)) && !alert.acknowledged && NOTICE_TYPES.has(alert.type)
      );
      seen = new Set(alerts.map(raised));
      if (fresh.length === 0) return;
      // The bell lists newest first; show them in the order they were filed.
      setNotices((queued) => [...queued, ...fresh.reverse().map((alert) => alert.id)].slice(-5));
    });
  }, []);

  // Each shows for its time; a later arrival does not extend it.
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), shown.kind === 'result' ? RESULT_MS : NOTICE_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  // One at a time: results first, then notices, each shown once and dequeued.
  useEffect(() => {
    if (shown) return;
    const game = useGameSimulationStore.getState();
    const live = game.celebrations.milestoneQueue;
    if (Array.isArray(live) && live.length > 0) {
      // The restore writes the saved queue unsanitised; read each entry through it.
      const event = sanitizeCelebrationEvent(live[0]);
      game.clearCelebration();
      if (event && resultText(event, locale) !== null)
        setShown({ kind: 'result', event, serial: ++serial.current });
      return;
    }
    if (notices.length > 0) {
      const [next, ...rest] = notices;
      setNotices(rest);
      const alert = useUIStore.getState().alerts.find((item) => item.id === next);
      if (alert && !alert.acknowledged)
        setShown({ kind: 'notice', alertId: next, serial: ++serial.current });
    }
  }, [shown, queue, notices, locale]);

  // A win rings the cycle bell (a tone, not the PA voice). A fulfilment and an unlock are read once to screen readers; a
  // shift's grade is already read by its bell notice and PA caption.
  useEffect(() => {
    if (shown?.kind !== 'result') return;
    // The PA's own gates for its bells (audioManager.startPASystem): quiet with
    // the PA set to Off, and under its safety hold, where a bell would say the
    // plant is running. Optional call: suites that mock the audio manager give
    // it a few methods.
    const pa = useAnnouncementsStore.getState();
    if (
      isWin(shown.event) &&
      !audioManager.muted &&
      pa.mode !== 'off' &&
      !isPASafetyHeld(pa.context)
    )
      audioManager.playCycleBell?.();
    if (shown.event.type !== 'shift_complete') {
      const text = resultText(shown.event, locale);
      if (text) setSpoken(reread(text));
    }
    // Keyed on the entry's serial: once per entry shown, not again on a
    // language switch while it shows.
  }, [shown?.serial]);

  const text =
    shown?.kind === 'result'
      ? resultText(shown.event, locale)
      : noticeAlert
        ? alertText(noticeAlert).title
        : null;
  // Its own line under the HUD row, wrapped, never truncated: beside the
  // target at 1280 px it was cut to "Achievemen..." and the win went unread.
  // On a phone it stands in the column under the clock and bell, where the music
  // player hid it once. Working if the whole sentence shows in either language.
  // The medal and its green are for a win: a penalty paid or an order in late
  // looks as a notice does.
  const won = shown?.kind === 'result' && isWin(shown.event);
  const Icon = won ? Award : Bell;
  const routeAction = (() => {
    if (!shown) return null;
    if (shown.kind === 'notice') {
      if (openProposalId) {
        return () => {
          useUIStore.getState().acknowledgeAlert(shown.alertId);
          setShown(null);
          openProposalCard(openProposalId);
        };
      }
      if (shown.alertId === LINE_RESTART_ALERT_ID) {
        return () => {
          setShown(null);
          dispatchOpenWorkspace('safety');
        };
      }
      if (repairableMachineId) {
        return () => {
          useUIStore.getState().acknowledgeAlert(shown.alertId);
          setShown(null);
          const unit = useProductionStore
            .getState()
            .machines.find((machine) => machine.id === repairableMachineId);
          const faulted =
            Boolean(useBreakdownStore.getState().getBreakdownForMachine(repairableMachineId)) ||
            unit?.status === 'critical';
          if (faulted || !onFocusMachine) openRepairWorkspace();
          else openMachineService(repairableMachineId, onFocusMachine);
        };
      }
      return null;
    }
    const { work } = shown.event;
    if (work && workSight(work))
      return () => {
        setShown(null);
        goToWork(work);
      };
    const buyer = settledContractBuyer(shown.event.line);
    if (buyer)
      return () => {
        setShown(null);
        openContractsBook(buyer);
      };
    const target = shown.event.type === 'shift_complete' ? 'overview' : shown.event.open;
    if (target) {
      return () => {
        setShown(null);
        dispatchOpenWorkspace(target);
      };
    }
    return null;
  })();
  const chipClasses = `millos-glass flex min-w-0 max-w-[min(37rem,100%)] items-center gap-1.5 rounded border px-3 py-1.5 text-[0.75rem] font-semibold tabular-nums ${
    won ? 'border-emerald-300/40 text-emerald-100' : 'border-amber-300/40 text-amber-100'
  }`;
  const chip =
    text &&
    shown &&
    (routeAction ? (
      <button
        key={shown.serial}
        type="button"
        data-testid="hud-result"
        data-kind={shown.kind}
        data-actionable="true"
        onClick={routeAction}
        className={`${chipClasses} pointer-events-auto ${compact ? 'min-h-11' : 'min-h-9'} cursor-pointer transition-colors motion-reduce:transition-none hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400`}
      >
        <Icon size={12} className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words text-left">{text}</span>
      </button>
    ) : (
      <div
        key={shown.serial}
        aria-hidden="true"
        data-testid="hud-result"
        data-kind={shown.kind}
        className={chipClasses}
      >
        <Icon size={12} className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">{text}</span>
      </div>
    ));
  return (
    <>
      <LiveRegionPortal>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
          data-testid="hud-result-status"
        >
          {spoken}
        </div>
      </LiveRegionPortal>
      {(chip || children) && (
        <div
          data-hud-notes=""
          className={[
            // One column for the partner's question (children) and the result
            // under it: laid out together, neither can cover the other.
            'pointer-events-none flex flex-col items-center gap-1.5',
            // Compact: rows of the column under the clock and bell, after a
            // stop's title and Release (src/index.css, data-upright-stack).
            compact
              ? 'relative z-[45] w-full'
              : // A window under 80rem across has no room beside the music player
                // (left) or an open workspace (right): below the one, and below a
                // stop's title there (EmergencyOverlay), centred clear of the
                // other. In rem, as no media query counts it, since large
                // interface text takes the room as a smaller window does; the middle
                // of each clamp is far under its first length or far over its last.
                // src/index.css sets its sides beside a card or an open workspace.
                `fixed inset-x-0 z-30 px-4 ${
                  forkliftStop || emergencyActive
                    ? 'top-[6.75rem] [:where(html)_&]:top-[clamp(6.75rem,calc((80rem-100vw)*1000),10.75rem)]'
                    : 'top-14 [:where(html)_&]:top-[clamp(3.5rem,calc((80rem-100vw)*1000),8rem)]'
                }`,
          ].join(' ')}
        >
          {children}
          {chip}
        </div>
      )}
    </>
  );
}

/**
 * The HUD's result slot: a delivered order, a graded shift or an unlock, and
 * once each, a new notice that needs reading. Mounted once for both layouts,
 * so a desktop and compact swap neither loses nor repeats one. Inert in
 * benchmark runs: nothing shows and nothing sounds.
 * Working if fulfilling order-001 shows "Riverside Bakers' Cooperative:
 * 6,000 kg, on time" and reads it once.
 */
export const HudResult: React.FC<{
  compact?: boolean;
  onFocusMachine?: (machineId: string) => void;
  /** Shares the column above the result (HudQuestion). */
  children?: React.ReactNode;
}> = ({ compact = false, onFocusMachine, children }) => {
  useReorientAfterRestore();
  if (isBenchmarkRuntime()) return null;
  return (
    <HudResultHost compact={compact} onFocusMachine={onFocusMachine}>
      {children}
    </HudResultHost>
  );
};
