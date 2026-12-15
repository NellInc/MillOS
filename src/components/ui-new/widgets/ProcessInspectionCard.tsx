import { useEffect, useId, useRef, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { formatFixed, useT } from '../../../i18n';
import { useFocusTrap } from '../../../hooks/useFocusTrap';
import {
  inspectionChoiceOrder,
  useProcessInspectionStore,
  type ProcessInspectionKind,
  type ProcessInspectionSubject,
} from '../../../stores/processInspectionStore';
import {
  BREAK_ROLL_DIFFERENTIAL,
  BREAK_ROLL_DIFFERENTIAL_RANGE,
  REDUCTION_ROLL_DIFFERENTIAL_RANGE,
} from '../../../stores/millingSources';
import { LearningNote } from '../../knowledge/LearningNote';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import {
  processInspectionLessons,
  processInspectionMessages,
} from './ProcessInspectionCard.messages';

const buttonClass =
  'min-h-11 rounded-md border border-cyan-300/25 px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-900/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-50';

/** The milling entry each machine's cutaway explains, offered at its last stage. */
const MILLING_ENTRY: Partial<Record<ProcessInspectionKind, string>> = {
  mill: 'milling-break-reduction',
  sifter: 'milling-purifiers',
  silo: 'milling-cleaning-tempering',
  packer: 'milling-baker-needs',
  henhouse: 'farm-henhouse',
};

function closeSubject(id: string, fromWalk = false) {
  const state = useProcessInspectionStore.getState();
  if (state.active?.id === id && state.fromWalk === fromWalk) state.close();
}

/** The other half of borrowInspectionLens. Never put a question over the mechanism. */
export function WalkInspectionCard({ subject }: { subject: ProcessInspectionSubject }) {
  const surface = useRef<HTMLDivElement>(null);
  useFocusTrap(surface as React.RefObject<HTMLElement>, true, () => closeSubject(subject.id, true));
  return (
    <div
      ref={surface}
      role="dialog"
      aria-modal="true"
      aria-label={subject.name}
      tabIndex={-1}
      className="pointer-events-auto fixed inset-0 z-[100] select-none outline-none"
    >
      <div className="absolute bottom-0 right-0 flex h-[50dvh] w-full flex-col overflow-y-auto overscroll-contain border-t border-amber-200/35 bg-[#0b1923] text-slate-100 shadow-2xl min-[680px]:h-full min-[680px]:w-[min(352px,42vw)] min-[680px]:border-l min-[680px]:border-t-0">
        <ProcessInspectionCard subjectId={subject.id} fromWalk />
      </div>
    </div>
  );
}

export function ProcessInspectionCard({
  subjectId,
  fromWalk = false,
}: {
  subjectId?: string;
  fromWalk?: boolean;
}) {
  const {
    available,
    active,
    stage,
    feedback,
    seed,
    run,
    completed,
    liveFillPercent,
    start,
    answer,
    next,
    back,
  } = useProcessInspectionStore(
    useShallow((state) => ({
      available: state.available,
      active: state.fromWalk === fromWalk ? state.active : null,
      stage: state.stage,
      feedback: state.feedback,
      seed: state.seed,
      run: state.run,
      completed: state.completed,
      liveFillPercent: state.liveFillPercent,
      start: state.start,
      answer: state.answer,
      next: state.next,
      back: state.back,
    }))
  );
  const [selectedId, setSelectedId] = useState('');
  const subjects = Object.values(available);
  const id =
    subjectId ??
    active?.id ??
    (Object.prototype.hasOwnProperty.call(available, selectedId) && available[selectedId]
      ? selectedId
      : subjects[0]?.id) ??
    '';
  const subject = Object.prototype.hasOwnProperty.call(available, id) ? available[id] : undefined;
  const persistedCompleted = useKnowledgeStore((state) =>
    Boolean(id && state.completedLessons.has(id))
  );
  const open = Boolean(subject && active?.id === id);
  const t = useT(processInspectionMessages);
  const lessonKind: ProcessInspectionKind =
    subject && Object.prototype.hasOwnProperty.call(processInspectionLessons, subject.kind)
      ? subject.kind
      : 'mill';
  const lesson = useT(processInspectionLessons[lessonKind]);
  const headingId = useId();
  const selectId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const viewButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusToView = useRef(false);
  useEffect(() => {
    if (!fromWalk) return () => closeSubject(id);
  }, [id, fromWalk]);
  useEffect(() => {
    if (open) {
      heading.current?.focus();
    } else if (returnFocusToView.current) {
      returnFocusToView.current = false;
      viewButtonRef.current?.focus();
    }
  }, [open, id, stage]);
  const question = stage === 0 || stage === 2;
  // The silo question reads the level its cutaway draws; the wrong choice is
  // half a silo away, so the two can be told apart at a glance.
  const fill =
    typeof liveFillPercent === 'number' && Number.isFinite(liveFillPercent) ? liveFillPercent : 0;
  const params = {
    breakLow: formatFixed(BREAK_ROLL_DIFFERENTIAL_RANGE[0], 1),
    breakHigh: formatFixed(BREAK_ROLL_DIFFERENTIAL_RANGE[1], 1),
    breakBest: formatFixed(BREAK_ROLL_DIFFERENTIAL, 1),
    reductionLow: formatFixed(REDUCTION_ROLL_DIFFERENTIAL_RANGE[0], 1),
    reductionHigh: formatFixed(REDUCTION_ROLL_DIFFERENTIAL_RANGE[1], 1),
    right: formatFixed(fill, 0),
    wrong: formatFixed(fill >= 50 ? fill - 50 : fill + 50, 0),
  };
  const choices = inspectionChoiceOrder(seed, id, run, stage);
  const millingEntry =
    subject && Object.prototype.hasOwnProperty.call(MILLING_ENTRY, subject.kind)
      ? MILLING_ENTRY[subject.kind]
      : undefined;

  return (
    <section
      className={
        fromWalk
          ? 'my-auto p-5 pb-[max(20px,env(safe-area-inset-bottom))] [&_button]:text-sm [&_legend]:mb-2 [&_legend]:text-base [&_p]:text-sm [&_fieldset_button]:w-full [&_fieldset_button]:text-left'
          : 'rounded-xl border border-white/10 bg-slate-900/40 p-3 text-slate-200'
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {subjectId === undefined ? (
          <>
            <label htmlFor={selectId} className="text-sm font-semibold">
              {t('inspect')}
            </label>
            <select
              id={selectId}
              className="min-h-11 min-w-0 flex-1 rounded-md border border-white/10 bg-slate-900 px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              value={id}
              disabled={subjects.length === 0}
              onChange={(event) => {
                closeSubject(id);
                setSelectedId(event.target.value);
              }}
            >
              {subjects.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </>
        ) : fromWalk ? (
          <>
            <h3 className="font-mono text-sm font-semibold tracking-wide text-amber-200">
              {subject?.name}
            </h3>
            <span className="ml-auto font-mono text-sm tabular-nums text-slate-300">
              {formatFixed(stage + 1, 0)} / {formatFixed(4, 0)}
            </span>
            <div className="flex w-full gap-1" aria-hidden="true">
              {[0, 1, 2, 3].map((step) => (
                <span
                  key={step}
                  className={`h-1 flex-1 rounded-full ${step <= stage ? 'bg-amber-200' : 'bg-white/15'}`}
                />
              ))}
            </div>
          </>
        ) : (
          <h3 className="text-sm font-semibold">{subject?.name ?? t('inspect')}</h3>
        )}
        {subject && (completed.includes(id) || persistedCompleted) && (
          <CircleCheck
            className="h-4 w-4 text-emerald-300"
            role="img"
            aria-label={t('completed')}
          />
        )}
        {!open && (
          <button
            ref={viewButtonRef}
            type="button"
            className={buttonClass}
            disabled={!subject}
            onClick={() => start(id)}
          >
            {t('view')}
          </button>
        )}
      </div>
      {open && (
        <section className="mt-3 space-y-3" aria-labelledby={headingId}>
          <h3
            id={headingId}
            ref={heading}
            tabIndex={-1}
            className={`rounded font-semibold outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${fromWalk ? 'text-xl text-white' : 'text-sm'}`}
          >
            {!fromWalk && `${subject?.name}: `}
            {lesson(`title${stage}`)}
          </h3>
          <p className="text-xs leading-relaxed tabular-nums">{lesson(`text${stage}`, params)}</p>
          {question && (
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium">{lesson(`question${stage}`)}</legend>
              <div className="flex flex-wrap gap-2">
                {choices.map((choice) => (
                  <button
                    type="button"
                    key={choice}
                    className={`${buttonClass} tabular-nums`}
                    onClick={() => answer(choice)}
                  >
                    {lesson(`${choice}${stage}`, params)}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <p role="status" className="text-xs text-cyan-200">
            {feedback === 'correct'
              ? t('correct')
              : feedback === 'retry' && question
                ? lesson(`retry${stage}`)
                : ''}
          </p>
          {stage === 3 && millingEntry && (
            <LearningNote entryId={millingEntry} inlineOnly={fromWalk} />
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} disabled={stage === 0} onClick={back}>
              {t('back')}
            </button>
            <button
              type="button"
              className={
                fromWalk
                  ? `${buttonClass} flex-1 enabled:bg-cyan-200 enabled:text-slate-950 enabled:hover:bg-cyan-100`
                  : buttonClass
              }
              disabled={question && feedback !== 'correct'}
              onClick={() => {
                if (stage === 3) returnFocusToView.current = true;
                next();
              }}
            >
              {t(stage === 3 ? 'finish' : 'next')}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                returnFocusToView.current = true;
                closeSubject(id, fromWalk);
              }}
            >
              {t('close')}
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
