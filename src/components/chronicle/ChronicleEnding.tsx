/**
 * The ending (CS1): what the valley came to call the mill, its score and rank,
 * the epilogue, and the next charter. It opens once, by itself, when the last
 * shift closes, and waits for anything that comes first: a stop, a drill, a
 * replay, a modal, a phone sheet, the tour or a walk. Like the decision dialog
 * it is not modal, so the plant's controls and the emergency stop stay in reach.
 */
import { useEffect, useRef } from 'react';
import { ScrollText } from 'lucide-react';
import { currentScore } from '../../chronicle/engine';
import { epilogueSlides } from '../../chronicle/epilogue';
import { localizedMillCharacter } from '../../chronicle/record';
import { formatGrouped, upperFirst, useT } from '../../i18n';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { isWorkplaceReplayActive } from '../../simulation/workplaceReplayRuntime';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useIncidentReplayStore } from '../../stores/incidentReplayStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { dispatchOpenWorkspace } from '../../utils/millosNavigation';
import { chroniclePictureWords } from '../../utils/pictureWords';
import { ResultPictureButton } from '../ui-new/ResultPictureButton';
import { useModalDialogOpen } from '../ui/useModalDialogOpen';
import { PLAYER_OWNED_FOCUS } from './dialogFocus';
import { resultsMessages } from './results.messages';
import { EpilogueList, useRankLabel } from './results';
import { BUTTON, BUTTON_PRIMARY } from './shared';

export function ChronicleEnding({ hidden }: { hidden: boolean }) {
  const due = useChronicleStore((s) => s.endingDue);
  const open = useChronicleStore((s) => s.endingOpen);
  const ended = useChronicleStore((s) => s.chronicle.status === 'ended');
  const showEnding = useChronicleStore((s) => s.showEnding);
  const wanted = ended && (due || open) && !isBenchmarkRuntime();
  const held = useGameSimulationStore(
    (s) =>
      s.emergencyActive || s.emergencyDrillMode || s.crisisState.active || isWorkplaceReplayActive()
  );
  const forkliftStop = useSafetyStore((s) => s.forkliftEmergencyStop);
  const replaying = useIncidentReplayStore((s) => s.replayMode);
  const modal = useModalDialogOpen(wanted);
  const visible = wanted && !hidden && !held && !forkliftStop && !replaying && !modal;
  useEffect(() => {
    if (visible && due) showEnding();
  }, [visible, due, showEnding]);
  return visible ? <EndingDialog /> : null;
}

function EndingDialog() {
  const t = useT(resultsMessages);
  const rankLabel = useRankLabel();
  const state = useChronicleStore((s) => s.chronicle);
  const close = useChronicleStore((s) => s.closeEnding);
  const abandon = useChronicleStore((s) => s.abandon);
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The heading takes the focus, never a button, unless the player is typing;
  // focus the dialog took goes back where it was.
  useEffect(() => {
    const before = document.activeElement;
    if (before instanceof Element && before.closest(PLAYER_OWNED_FOCUS)) return;
    headingRef.current?.focus();
    return () => {
      const active = document.activeElement;
      if (active && active !== document.body && document.contains(active)) return;
      if (before instanceof HTMLElement && document.contains(before)) before.focus();
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      if (!dialogRef.current?.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [close]);

  const score = state.finalScore ?? currentScore(state);
  const result = t('scoreAndRank', {
    score: formatGrouped(score.total),
    rank: rankLabel(score.rank),
  });
  return (
    <div
      data-chronicle-card=""
      className="pointer-events-none fixed inset-x-0 top-14 z-50 flex justify-center px-3 [@media(min-width:640px)_and_(min-height:501px)]:top-24 [@media(max-height:500px)]:top-2"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="chronicle-ending-title"
        className="pointer-events-auto flex max-h-[calc(100dvh-10rem)] w-full max-w-lg flex-col gap-3 rounded-xl border border-cyan-300/40 bg-slate-950 p-4 text-sm text-slate-200 shadow-2xl [@media(min-width:640px)_and_(min-height:501px)]:max-h-[calc(100dvh-14rem)] [@media(max-height:500px)]:max-h-[calc(100dvh-1rem)] [@media(max-height:500px)]:max-w-3xl [@media(max-height:500px)]:p-3"
      >
        <div className="tabular-nums">
          <h2
            id="chronicle-ending-title"
            ref={headingRef}
            tabIndex={-1}
            className="flex items-center gap-2 rounded text-lg font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <ScrollText className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
            {upperFirst(localizedMillCharacter(state).title)}
          </h2>
          <p className="mt-1 text-cyan-200">{result}</p>
          {state.charter && (
            <p className="text-xs text-slate-300">
              {t('valleyNumbered', { number: String(state.charter.seed) })}
            </p>
          )}
        </div>
        <section
          aria-label={t('epilogue')}
          // Scrolls by keyboard, so it takes focus.
          tabIndex={0}
          className="min-h-0 overflow-y-auto overscroll-contain rounded custom-scrollbar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <EpilogueList slides={epilogueSlides(state)} />
        </section>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`${BUTTON_PRIMARY} flex-1`}
            onClick={() => {
              abandon();
              dispatchOpenWorkspace('chronicle');
            }}
          >
            {t('beginAgain')}
          </button>
          <button type="button" className={`${BUTTON} flex-1`} onClick={close}>
            {t('backToMill')}
          </button>
          <ResultPictureButton
            kind="chronicle"
            words={() => chroniclePictureWords(state, result)}
            className={`${BUTTON} flex flex-1 items-center justify-center gap-2 whitespace-nowrap`}
          />
        </div>
      </div>
    </div>
  );
}
