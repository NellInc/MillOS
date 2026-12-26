import { useEffect, useId, useRef, useState } from 'react';
import { CircleCheck, RotateCcw } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { formatFixed, useT } from '../../../i18n';
import { useFocusTrap } from '../../../hooks/useFocusTrap';
import { closeWalkSubject } from '../../../hooks/useWalkLesson';
import { windmillStages, useWindmillLearningStore } from '../../../stores/windmillLearningStore';
import { miniMapMessages } from '../../game/MiniMap.messages';
import { windmillLearningMessages } from './WindmillLearningCard.messages';
import { WindmillLearningCard } from './WindmillLearningCard';
import { FinishedWorks } from './FinishedWorks';
import { GateSample, SieveSample } from './InspectionSample';
import {
  hasInspectionTrial,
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
import { gateClears, modelGateCycle, siftedSample } from '../../../simulation/inspectionSample';
import { LearningNote } from '../../knowledge/LearningNote';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { firstOrderOwed } from '../../../simulation/shipmentPlan';
import { isWorkplaceReplayActive } from '../../../simulation/workplaceReplayRuntime';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import {
  recordOperatorAction,
  useOperationsCampaignStore,
} from '../../../stores/operationsCampaignStore';
import { BENCH_TEST_MINUTES, prioritiseBenchTest, useQCLabStore } from '../../../stores/qcLabStore';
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

/** The actual packer's stock, separate from the lesson's illustrative sack.
 * Follow a requested sample through sealing and assay even as new sacks arrive. */
function PackerSample({ id }: { id: string }) {
  const t = useT(processInspectionMessages);
  const [requested, setRequested] = useState<string | null>(null);
  const receipt = useRef<HTMLParagraphElement>(null);
  const lab = useQCLabStore((s) => s.qcLab);
  const batches = useMaterialFlowStore((s) => s.productionBatches);
  const batch =
    batches.find((b) => b.id === requested && b.packerId === id) ??
    batches.find(
      (b) =>
        b.packerId === id && b.awaitingTest && b.disposition === 'released' && b.availableKg > 0
    );
  const order = useOperationsCampaignStore((s) =>
    batch ? firstOrderOwed(s.orders, batch.materialType) : null
  );
  if (!batch || isWorkplaceReplayActive()) return null;
  const priority = lab.benchFirst;
  const bench = lab.bench;
  const result = batch.awaitingTest
    ? undefined
    : lab.testHistory.filter((test) => test.batchId === batch.id).at(-1);
  const status =
    batch.disposition === 'hold' || batch.disposition === 'recalled'
      ? t('blocked')
      : !batch.awaitingTest
        ? result && result.orderId
          ? t(result.passed ? 'met' : 'missed', { order: result.orderId })
          : t('tested')
        : bench?.batchId === batch.id
          ? t('testing', {
              minutes: formatFixed(Math.ceil((1 - bench.progress) * BENCH_TEST_MINUTES), 0),
            })
          : priority === batch.id
            ? t('nextTest')
            : null;
  return (
    <div className="space-y-1 border-l-2 border-cyan-300 pl-3 text-sm tabular-nums text-cyan-100">
      <p>{t('stock', { batch: batch.id, kg: formatFixed(batch.availableKg, 1) })}</p>
      {batch.awaitingTest &&
        order &&
        batch.qualityScore !== undefined &&
        Number.isFinite(batch.qualityScore) && (
          <p>
            {t('stamp', {
              score: formatFixed(batch.qualityScore, 1),
              order: order.id,
              minimum: formatFixed(order.recipe.minimumQuality, 1),
            })}
          </p>
        )}
      <p role="status" ref={receipt} tabIndex={-1}>
        {status}
      </p>
      {!status && (
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            const now = useQCLabStore.getState().qcLab;
            if (
              isWorkplaceReplayActive() ||
              now.benchFirst !== priority ||
              now.bench?.batchId === batch.id ||
              !useMaterialFlowStore
                .getState()
                .productionBatches.some(
                  (b) => b.id === batch.id && b.packerId === id && b.availableKg > 0
                ) ||
              !prioritiseBenchTest(batch.id)
            )
              return;
            setRequested(batch.id);
            recordOperatorAction({ kind: 'batchTest', batch: batch.id });
            receipt.current?.focus();
          }}
        >
          {priority ? t('replace', { batch: priority }) : t('queue')}
        </button>
      )}
    </div>
  );
}

const fullSample = siftedSample(1);

/** A hand-driven explanation, independent of the mill clock. */
function MechanismTrial({ kind }: { kind: ProcessInspectionKind }) {
  const t = useT(processInspectionMessages);
  const id = useId();
  const slider = useRef<HTMLInputElement>(null);
  const sample = useProcessInspectionStore((s) => s.modelProgress);
  const setSample = useProcessInspectionStore((s) => s.setModelProgress);
  const progress = sample ?? 0;
  const front = progress * BREAK_ROLL_DIFFERENTIAL;
  let label = t('turnModel');
  let reading: string;
  let success = '';
  if (kind === 'sifter') {
    label = t('traceSample');
    const { through, over } = siftedSample(progress);
    if (through === fullSample.through && over === 0) success = t('splitSample');
    reading =
      sample === null
        ? t('trySieve', {
            fine: formatFixed(fullSample.through, 0),
            coarse: formatFixed(fullSample.over, 0),
          })
        : t('screenReading', { through: formatFixed(through, 0), over: formatFixed(over, 0) });
  } else if (kind === 'packer') {
    label = t('cycleGate');
    const cycle = modelGateCycle(progress);
    if (sample === 1) success = t('filledSack');
    reading =
      sample === null
        ? t('tryGate')
        : t(
            cycle === 0
              ? 'shut'
              : gateClears(cycle)
                ? 'flowing'
                : progress < 0.5
                  ? 'opening'
                  : 'closing'
          );
  } else {
    reading = t('readTurns', { front: formatFixed(front, 2), back: formatFixed(progress, 2) });
  }
  const end = (name: string, angle: number, count: number) => (
    <div className="flex flex-1 items-center gap-2">
      <svg aria-hidden="true" viewBox="-26 -26 52 52" className="size-11 shrink-0 text-amber-200">
        <circle r="24" fill="#152b37" stroke="#506976" />
        <g transform={`rotate(${angle})`}>
          <circle
            r="19"
            fill="#263e49"
            pathLength="24"
            stroke="#97b2bc"
            strokeWidth="4"
            strokeDasharray=".64 .36"
          />
          <path d="M-2 -22H2L1 0H-1Z" fill="currentColor" />
        </g>
        <circle r="6" fill="#0a1824" stroke="#64808a" strokeWidth="2" />
        <circle r="2.5" fill="currentColor" />
      </svg>
      <div className="text-xs text-slate-300">
        {name}
        <span className="block font-mono text-base tabular-nums text-white">
          {formatFixed(count, 2)}
        </span>
      </div>
    </div>
  );
  return (
    <div className="rounded-lg border border-slate-600/80 bg-slate-950/40 px-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-amber-200">
          {label}
        </label>
        {kind === 'mill' && <span className="ml-auto text-xs text-slate-300">{t('turns')}</span>}
        <button
          type="button"
          aria-label={t('resetModel')}
          disabled={sample === null}
          className="-mr-2 grid size-11 shrink-0 place-items-center rounded text-cyan-200 focus-visible:outline-2 disabled:text-slate-500"
          onClick={() => {
            slider.current?.focus({ preventScroll: true });
            setSample(null);
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
      </div>
      {kind === 'mill' ? (
        <div className="flex flex-wrap gap-2">
          {end(t('front'), front * 360, front)}
          {end(t('rear'), -progress * 360, progress)}
        </div>
      ) : (
        <>
          {kind === 'sifter' ? (
            <SieveSample progress={progress} />
          ) : (
            <GateSample progress={progress} />
          )}
          <div className="mt-1 grid items-center text-xs tabular-nums text-white">
            <span id={id + '-reading'} className="text-balance">
              {reading}
            </span>
            <span aria-live="polite" className="flex min-h-6 items-center gap-1 text-emerald-200">
              {success && <CircleCheck aria-hidden="true" size={16} />}
              {success}
            </span>
          </div>
        </>
      )}
      <input
        ref={slider}
        id={id}
        type="range"
        min={0}
        max={1}
        step={0.02}
        value={progress}
        aria-describedby={sample === null && kind !== 'mill' ? id + '-reading' : undefined}
        aria-valuetext={sample === null ? undefined : reading}
        onKeyDown={(event) => {
          if (event.key === 'Home' && sample === null) setSample(0);
        }}
        onChange={(event) => setSample(event.currentTarget.valueAsNumber)}
        className="my-1 block h-11 w-full cursor-ew-resize rounded-md accent-amber-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-300"
      />
    </div>
  );
}

// Only the lesson scrolls. Keep the route back to the game in reach, even
// when a short phone cannot fit the question and both answers at once.
const walkStyle =
  'walk-lesson my-auto flex min-h-0 max-h-full flex-col px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] [&_button]:text-sm [&_legend]:mb-2 [&_legend]:text-base [&_p]:text-sm [&_fieldset_button]:w-full [&_fieldset_button]:text-left';

function WalkHeading({ name, stage }: { name: string; stage: number }) {
  return (
    <>
      <h3 className="font-mono text-sm font-semibold tracking-wide text-amber-200">{name}</h3>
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
  );
}

/** The other half of borrowInspectionLens. Never put a question over the mechanism. */
export function WalkInspectionCard({
  subject,
}: {
  subject: ProcessInspectionSubject | 'windmill';
}) {
  const surface = useRef<HTMLDivElement>(null);
  const farm = useT(miniMapMessages);
  const wind = useT(windmillLearningMessages);
  const stage = useWindmillLearningStore((s) => s.stage);
  const name =
    subject === 'windmill'
      ? wind('title')
      : subject.kind === 'henhouse'
        ? farm('henhouse')
        : subject.name;
  useFocusTrap(surface as React.RefObject<HTMLElement>, true, () => closeWalkSubject(subject));
  return (
    <div
      ref={surface}
      role="dialog"
      aria-modal="true"
      aria-label={name}
      tabIndex={-1}
      className="pointer-events-auto fixed inset-0 z-[100] select-none outline-none"
    >
      {/* Keep the canvas in the composite under the bottom sheet. An opaque
          half-height layer can cull the visible half of a flipped GL surface. */}
      <div className="absolute bottom-0 right-0 flex h-[50dvh] w-full flex-col overflow-y-auto overscroll-contain border-t border-amber-200/35 bg-[#0b1923]/98 text-slate-100 shadow-2xl min-[680px]:h-full min-[680px]:w-[min(352px,42vw)] min-[680px]:border-l min-[680px]:border-t-0 min-[680px]:bg-[#0b1923]">
        {subject === 'windmill' ? (
          <section className={walkStyle}>
            <div className="flex flex-wrap items-center gap-2">
              <WalkHeading name={name} stage={windmillStages.indexOf(stage)} />
            </div>
            <WindmillLearningCard fromWalk />
          </section>
        ) : (
          <ProcessInspectionCard subjectId={subject.id} fromWalk />
        )}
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
  const farm = useT(miniMapMessages);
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
  const previousStage = useRef(stage);
  useEffect(() => {
    if (!fromWalk) return () => closeSubject(id);
  }, [id, fromWalk]);
  useEffect(() => {
    if (open) {
      // On first entry the parent trap must see the walking canvas as the
      // opener. Let it focus the heading so a low first answer cannot
      // scroll the opening question out of view on a short screen.
      if (!fromWalk || previousStage.current !== stage) heading.current?.focus();
      previousStage.current = stage;
    } else if (returnFocusToView.current) {
      returnFocusToView.current = false;
      viewButtonRef.current?.focus();
    }
  }, [open, id, stage, fromWalk]);
  const question = stage === 0 || stage === 2;
  // The walking lesson opens before the new section's first frame. Wait for
  // its column, or a fast Enter can score an empty silo before seeing grain.
  const awaitingColumn =
    fromWalk && lessonKind === 'silo' && stage === 0 && liveFillPercent === null;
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
          ? walkStyle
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
          <WalkHeading
            name={subject?.kind === 'henhouse' ? farm('henhouse') : (subject?.name ?? t('inspect'))}
            stage={stage}
          />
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
        <section
          className={fromWalk ? 'mt-2 flex min-h-0 flex-col gap-2' : 'mt-3 space-y-3'}
          aria-labelledby={headingId}
        >
          <div className={fromWalk ? 'walk-reading space-y-2' : 'space-y-3'}>
            <h3
              id={headingId}
              ref={heading}
              tabIndex={fromWalk ? 0 : -1}
              className={`rounded font-semibold outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${fromWalk ? 'text-xl text-white' : 'text-sm'}`}
            >
              {!fromWalk && `${subject?.name}: `}
              {lesson(`title${stage}`)}
            </h3>
            {/* The Inspector lists these itself, beside the machine's status. */}
            {fromWalk && stage === 0 && <FinishedWorks machineId={id} />}
            {fromWalk && subject?.kind === 'packer' && stage === 0 && (
              <PackerSample key={id} id={id} />
            )}
            <p className="text-xs leading-relaxed tabular-nums">{lesson(`text${stage}`, params)}</p>
            {subject && hasInspectionTrial(subject.kind, stage) && (
              <MechanismTrial kind={subject.kind} />
            )}
            {question && (
              <fieldset className="space-y-2" aria-busy={awaitingColumn}>
                <legend className="text-xs font-medium">{lesson(`question${stage}`)}</legend>
                <div className="flex flex-wrap gap-2">
                  {!awaitingColumn &&
                    choices.map((choice) => (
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
          </div>
          <div
            className={
              fromWalk
                ? 'walk-actions flex shrink-0 flex-wrap gap-1.5 [&_button]:px-2'
                : 'flex flex-wrap gap-2'
            }
          >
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
