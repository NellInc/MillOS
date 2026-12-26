import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Bot } from 'lucide-react';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { questionsForPlayer } from '../../../systems/playRhythm';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { selectClockHolder, useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useIncidentReplayStore } from '../../../stores/incidentReplayStore';
import { useUIStore } from '../../../stores/uiStore';
import { isWorkplaceReplayActive } from '../../../simulation/workplaceReplayRuntime';
import { minutesLeft } from '../../../simulation/partnerProposals';
import { proposalHeadline } from '../../../simulation/partnerProposalText';
import { partnerProposalMessages } from '../../../simulation/partnerProposals.messages';
import { isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import { audioManager } from '../../../utils/audioManager';
import { formatFixed, useLocale, useT } from '../../../i18n';
import type { AlertData } from '../../../types';
import { openProposalCard } from '../../proposalCardFocus';
import { hudQuestionMessages } from './HudQuestion.messages';
import { useFirstUnseen } from './questionOnScreen';

/** The bell id of an asked card; a decision the partner took is `partner-decided-`. */
const ASKED_ALERT_PREFIX = 'partner-proposal-';
/** Opens the partner's cards, on foot as anywhere (useKeyboardShortcuts). */
const CARDS_KEY = 'I';

const subscribePointer = (listener: () => void) => {
  document.addEventListener('pointerlockchange', listener);
  return () => document.removeEventListener('pointerlockchange', listener);
};
const pointerCaptured = () => Boolean(document.pointerLockElement);

/**
 * One soft note as a question arrives, following its bell notice: a repeat
 * offer with the same advice files none, so it makes none. The notice is filed
 * inside the tick, so a pause that answers the question starts after the note.
 * What the bell already holds at mount is no news: a restore fills it before
 * the interface mounts.
 */
function useQuestionTone() {
  useEffect(() => {
    const raised = (alert: AlertData) => `${alert.id}@${new Date(alert.timestamp).getTime()}`;
    let seen = new Set(useUIStore.getState().alerts.map(raised));
    return useUIStore.subscribe(({ alerts }) => {
      const asked = alerts.some(
        (alert) =>
          alert.id.startsWith(ASKED_ALERT_PREFIX) && !alert.acknowledged && !seen.has(raised(alert))
      );
      seen = new Set(alerts.map(raised));
      if (
        !asked ||
        audioManager.muted ||
        isWorkplaceReplayActive() ||
        useIncidentReplayStore.getState().replayMode ||
        selectClockHolder(useGameSimulationStore.getState()) !== null
      )
        return;
      // Optional call: suites that mock the audio manager give it a few methods.
      audioManager.playQuestionTone?.();
    });
  }, []);
}

function HudQuestionLine({ covered }: { covered: boolean }) {
  useQuestionTone();
  const locale = useLocale();
  const t = useT(partnerProposalMessages);
  const tHud = useT(hudQuestionMessages);
  const proposals = usePartnerProposalStore((state) => state.proposals);
  const delegation = usePartnerProposalStore((state) => state.delegation);
  const delegationChosen = usePartnerProposalStore((state) => state.delegationChosen);
  const question = useFirstUnseen(
    useMemo(
      () => questionsForPlayer({ proposals, delegation, delegationChosen }),
      [proposals, delegation, delegationChosen]
    )
  );
  const minutes = useOperationsCampaignStore((state) =>
    question ? Math.ceil(minutesLeft(question, state.elapsedMinutes)) : 0
  );
  const replaying =
    useIncidentReplayStore((state) => state.replayMode) || isWorkplaceReplayActive();
  const captured = useSyncExternalStore(subscribePointer, pointerCaptured);
  const visible = Boolean(question) && minutes > 0 && !covered && !replaying;

  // The question can close while its button holds focus. Focus then goes to the
  // bell, never to <body>; a press hands it to the card instead, and a captured
  // mouse keeps the keys for walking.
  const focused = useRef(false);
  useEffect(() => {
    if (visible || !focused.current) return;
    focused.current = false;
    const active = document.activeElement;
    if (!pointerCaptured() && (!active || active === document.body))
      document.querySelector<HTMLElement>('button[data-notification-bell]')?.focus();
  }, [visible]);

  if (!visible || !question) return null;
  const line = (
    <>
      <Bot size={14} className="shrink-0 text-cyan-300" aria-hidden="true" />
      <span className="min-w-0 break-words text-left">
        <span className="sr-only">{t('bellProposalTitle')}:</span>{' '}
        {proposalHeadline(question, locale)}
        {' · '}
        <span className="whitespace-nowrap">
          {t(question.kind === 'intake' ? 'intakeSlot' : 'timeLeft', {
            minutes: formatFixed(minutes, 0, locale),
          })}
        </span>
      </span>
    </>
  );
  const look =
    'millos-glass flex min-w-0 max-w-[min(37rem,100%)] items-center gap-1.5 rounded border border-cyan-300/50 px-3 py-1.5 text-[0.75rem] font-semibold tabular-nums text-cyan-50';
  return captured ? (
    <div data-testid="hud-question" data-question-id={question.id} className={look}>
      {line}
      <span className="shrink-0 whitespace-nowrap text-amber-200">
        {tHud('pressKey', { key: CARDS_KEY })}
      </span>
    </div>
  ) : (
    <button
      type="button"
      data-testid="hud-question"
      data-question-id={question.id}
      onClick={() => openProposalCard(question.id)}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
      }}
      className={`${look} pointer-events-auto min-h-11 cursor-pointer transition-colors motion-reduce:transition-none hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400`}
    >
      {line}
    </button>
  );
}

/**
 * The partner's waiting question, on one line that stays until it is answered,
 * booked, withdrawn or closed: the first to close of those not in view
 * elsewhere, and the game time left. It stands apart from the result slot, so
 * nothing waits behind it. A lot or kind the player left to the partner is no
 * question. It steps aside while `covered` by a compact sheet. The bell's notice is what a screen reader hears, once.
 * Inert in benchmark runs.
 * Working if an offered programme shows here with its minutes, one press lands
 * on its card, and answering it clears the line.
 */
export const HudQuestion: React.FC<{ covered?: boolean }> = ({ covered = false }) =>
  isBenchmarkRuntime() ? null : <HudQuestionLine covered={covered} />;
