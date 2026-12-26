import { useProcessInspectionStore } from '../../../stores/processInspectionStore';
import { useEffect, useId, useRef } from 'react';
import { CircleCheck, RotateCcw } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { formatFixed, useT } from '../../../i18n';
import { angularRatios } from '../../models/windmillMechanism';
import {
  useWindmillLearningStore,
  windmillChoiceOrder,
} from '../../../stores/windmillLearningStore';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { LearningNote } from '../../knowledge/LearningNote';
import { windmillLearningMessages as messages } from './WindmillLearningCard.messages';

const buttonClass =
  'min-h-11 rounded-md border border-cyan-300/25 px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-900/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-50';

// A delayed toggle or a panel unmount can arrive after a walking visitor
// has taken over the same model. Only close the panel's own lesson.
function closePanelWindmill() {
  const state = useWindmillLearningStore.getState();
  if (state.open && !state.fromWalk) state.close();
}

function SailTrial() {
  const t = useT(messages);
  const slider = useRef<HTMLInputElement>(null);
  const degrees = useWindmillLearningStore((s) => s.sailDegrees);
  const turn = useWindmillLearningStore((s) => s.turnSails);
  const reading =
    degrees === null
      ? null
      : t('angles', {
          sails: formatFixed(degrees, 0),
          runner: formatFixed(degrees * angularRatios.runner, 0),
        });
  return (
    <div className="flex items-end gap-2">
      <label className="min-w-0 flex-1 text-sm font-medium tabular-nums text-amber-200">
        <span aria-hidden="true">{reading ?? t('turnSails')}</span>
        <input
          type="range"
          ref={slider}
          min={0}
          max={90}
          step={1}
          value={degrees ?? 0}
          aria-label={t('turnSails')}
          aria-valuetext={reading ?? undefined}
          onKeyDown={(event) => {
            if (event.key === 'Home' && degrees === null) turn(0);
          }}
          onChange={(event) => turn(event.currentTarget.valueAsNumber)}
          className="block h-11 w-full cursor-ew-resize rounded-md accent-amber-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-300 [&::-moz-range-track]:bg-slate-500 [&::-webkit-slider-runnable-track]:bg-none [&::-webkit-slider-runnable-track]:bg-slate-500"
        />
      </label>
      <button
        type="button"
        aria-label={t('release')}
        disabled={degrees === null}
        className="grid size-11 shrink-0 place-items-center rounded text-cyan-200 focus-visible:outline-2 disabled:text-slate-500"
        onClick={() => {
          slider.current?.focus({ preventScroll: true });
          turn(null);
        }}
      >
        <RotateCcw aria-hidden="true" size={17} />
      </button>
    </div>
  );
}

export function WindmillLearningCard({ fromWalk = false }: { fromWalk?: boolean }) {
  const t = useT(messages);
  const { ready, open, stage, feedback, seed, run, completed, start, close, answer, next, back } =
    useWindmillLearningStore(
      useShallow((state) => ({
        ready: state.ready,
        open: state.open && state.fromWalk === fromWalk,
        stage: state.stage,
        feedback: state.feedback,
        seed: state.seed,
        run: state.run,
        completed: state.completed,
        start: state.start,
        close: state.close,
        answer: state.answer,
        next: state.next,
        back: state.back,
      }))
    );
  const persistedCompleted = useKnowledgeStore((state) => state.completedLessons.has('windmill'));
  const heading = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusToTrigger = useRef(false);
  const previousStage = useRef(stage);
  const headingId = useId();
  useEffect(() => {
    if (open) {
      if (!fromWalk || previousStage.current !== stage) heading.current?.focus();
      previousStage.current = stage;
    } else if (returnFocusToTrigger.current) {
      returnFocusToTrigger.current = false;
      if (startButtonRef.current && !startButtonRef.current.disabled) {
        startButtonRef.current.focus();
      } else {
        summaryRef.current?.focus();
      }
    }
  }, [fromWalk, open, stage]);
  useEffect(() => {
    if (!fromWalk) return closePanelWindmill;
  }, [fromWalk]);
  const question = stage === 'power' || stage === 'grind';
  const startLesson = () => {
    if (!ready || useProcessInspectionStore.getState().fromWalk) return;
    useProcessInspectionStore.getState().close();
    start();
  };
  const closeAndReturnFocus = () => {
    returnFocusToTrigger.current = !fromWalk;
    close();
  };

  const lesson = open && (
    <section
      className={fromWalk ? 'mt-2 flex min-h-0 flex-col gap-2' : 'mt-3 space-y-3'}
      aria-labelledby={headingId}
    >
      <div className={fromWalk ? 'walk-reading space-y-1.5 min-[680px]:space-y-3' : 'space-y-3'}>
        <h3
          id={headingId}
          ref={heading}
          tabIndex={fromWalk ? 0 : -1}
          className={`rounded font-semibold outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${fromWalk ? 'text-xl text-white' : 'text-sm'}`}
        >
          {!fromWalk && `${t('follow')}: `}
          {t(`${stage}Title`)}
        </h3>
        <p className={fromWalk ? 'leading-5' : 'text-xs leading-relaxed'}>{t(stage)}</p>
        {stage === 'feed' && <p className="text-xs text-cyan-200">{t('path')}</p>}
        <SailTrial />
        {question && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium">{t(`${stage}Question`)}</legend>
            <div className="grid grid-cols-2 gap-2">
              {windmillChoiceOrder(seed, run, stage).map((choice) => (
                <button
                  type="button"
                  key={choice}
                  className={buttonClass}
                  onClick={() => answer(choice)}
                >
                  {t(choice)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <p role="status" className="text-xs text-cyan-200 empty:sr-only">
          {feedback === 'correct'
            ? t('correct')
            : feedback === 'retry' && question
              ? t(`${stage}Retry`)
              : ''}
        </p>
        {stage === 'collect' && <LearningNote entryId="history-windmills" inlineOnly={fromWalk} />}
      </div>
      <div
        className={
          fromWalk
            ? 'walk-actions grid shrink-0 grid-cols-[auto_auto_1fr] gap-1.5 [&_button]:px-2'
            : 'flex flex-wrap gap-2'
        }
      >
        <button type="button" className={buttonClass} disabled={stage === 'power'} onClick={back}>
          {t('back')}
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={question && feedback !== 'correct'}
          onClick={() => {
            if (stage === 'collect') returnFocusToTrigger.current = !fromWalk;
            next();
          }}
        >
          {t(stage === 'collect' ? 'finish' : 'next')}
        </button>
        <button type="button" className={buttonClass} onClick={closeAndReturnFocus}>
          {t('close')}
        </button>
      </div>
    </section>
  );
  if (fromWalk) return lesson || null;

  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 p-3 text-slate-200">
      <details
        open={open}
        onToggle={(event) => {
          if (!event.currentTarget.open) closePanelWindmill();
        }}
      >
        <summary
          ref={summaryRef}
          className="flex min-h-11 cursor-pointer items-center gap-2 rounded text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          onClick={(event) => {
            event.preventDefault();
            if (open) close();
            else startLesson();
          }}
        >
          <span>{t('title')}</span>
          {(completed || persistedCompleted) && (
            <CircleCheck
              className="h-4 w-4 text-emerald-300"
              role="img"
              aria-label={t('completed')}
            />
          )}
        </summary>
        {lesson}
      </details>
      {!open && (
        <button
          ref={startButtonRef}
          type="button"
          className={`${buttonClass} mt-2`}
          disabled={!ready}
          onClick={startLesson}
        >
          {t('start')}
        </button>
      )}
    </div>
  );
}
