import { create } from 'zustand';
import { useWindmillLearningStore } from './windmillLearningStore';
import { chronicleChance } from '../chronicle/rng';

export type ProcessInspectionKind = 'mill' | 'sifter' | 'packer' | 'silo' | 'henhouse';
export interface ProcessInspectionSubject {
  id: string;
  kind: ProcessInspectionKind;
  name: string;
}
export type ProcessInspectionStage = 0 | 1 | 2 | 3;
export type ProcessInspectionChoice = 'a' | 'b';

export function hasInspectionTrial(kind: ProcessInspectionKind, stage: ProcessInspectionStage) {
  return (
    (kind === 'mill' && (stage === 1 || stage === 2)) ||
    ((kind === 'sifter' || kind === 'packer') && stage === 2)
  );
}

/** The default seed for answer order; tests and captures may set their own. */
export const PROCESS_INSPECTION_SEED = 0x6d696c6c;

/**
 * The order a lesson question shows its two choices in. Choice `a` answers the
 * first question and `b` the second (the lesson copy's keys); where each sits
 * is drawn from (seed, subject, run), so the right answer is not always in the
 * same place. Working if the position varies by seed and is stable for one.
 */
export function inspectionChoiceOrder(
  seed: number,
  subjectId: string,
  run: number,
  stage: number
): readonly [ProcessInspectionChoice, ProcessInspectionChoice] {
  return chronicleChance(seed, `inspection:${subjectId}`, run * 4 + stage) < 0.5
    ? (['a', 'b'] as const)
    : (['b', 'a'] as const);
}

const owners = new Map<string, Map<symbol, ProcessInspectionSubject>>();
const closed = {
  active: null,
  fromWalk: false,
  stage: 0 as const,
  feedback: 'none' as const,
  run: 0,
  liveFillPercent: null,
  modelProgress: null,
};
interface ProcessInspectionState {
  available: Record<string, ProcessInspectionSubject>;
  active: ProcessInspectionSubject | null;
  /** The cutaway has the walking lens on loan. No orbit flight or spawn. */
  fromWalk: boolean;
  stage: ProcessInspectionStage;
  feedback: 'none' | 'retry' | 'correct';
  seed: number;
  /** Lessons started per subject this session; the active lesson's index is `run`. */
  runs: Record<string, number>;
  run: number;
  /**
   * Subjects whose lesson has been finished this session, each recorded once.
   * Lesson state is not persisted (the cutaway batch's contract), so neither
   * is this record.
   */
  completed: string[];
  /** The open silo cutaway's grain level, to the nearest 10%, as it draws it. */
  liveFillPercent: number | null;
  /** One slow roll revolution, deck passage or gate cycle. Null follows the plant. */
  modelProgress: number | null;
  setModelProgress: (progress: number | null) => void;
  register: (subject: ProcessInspectionSubject) => () => void;
  start: (id: string, origin?: 'walk') => boolean;
  close: () => void;
  answer: (answer: ProcessInspectionChoice) => void;
  next: () => void;
  back: () => void;
  setLiveFillPercent: (percent: number | null) => void;
}

// Each mounted subject owns one lease; readiness never comes from lesson progress.
// Working if releasing one copy preserves the subject until its final owner leaves.
export const useProcessInspectionStore = create<ProcessInspectionState>()((set, get) => ({
  available: {},
  ...closed,
  seed: PROCESS_INSPECTION_SEED,
  runs: {},
  completed: [],
  register: (subject) => {
    const owner = Symbol(subject.id);
    const leases = owners.get(subject.id) ?? new Map<symbol, ProcessInspectionSubject>();
    leases.set(owner, subject);
    owners.set(subject.id, leases);
    set((state) => ({ available: { ...state.available, [subject.id]: subject } }));
    return () => {
      if (!leases.delete(owner)) return;
      const remaining = [...leases.values()].at(-1);
      if (remaining) {
        set((state) => ({ available: { ...state.available, [subject.id]: remaining } }));
        return;
      }
      owners.delete(subject.id);
      set((state) => {
        const available = { ...state.available };
        delete available[subject.id];
        return { available, ...(state.active?.id === subject.id ? closed : {}) };
      });
    };
  },
  start: (id, origin) => {
    const available = get().available;
    if (!Object.prototype.hasOwnProperty.call(available, id)) return false;
    const subject = available[id];
    if (!subject) return false;
    const windmill = useWindmillLearningStore.getState();
    if (
      get().fromWalk ||
      windmill.fromWalk ||
      (origin === 'walk' && (get().active || windmill.open))
    )
      return false;
    if (windmill.open) windmill.close();
    if (get().active?.id !== id) {
      const runs = get().runs;
      const run = Object.prototype.hasOwnProperty.call(runs, id) ? runs[id] : 0;
      set((state) => ({
        ...closed,
        active: subject,
        fromWalk: origin === 'walk',
        run,
        runs: { ...state.runs, [id]: run + 1 },
      }));
    }
    return true;
  },
  close: () => set(closed),
  setModelProgress: (progress) => {
    const { active, stage } = get();
    if (!active || !hasInspectionTrial(active.kind, stage)) return;
    if (progress !== null && !Number.isFinite(progress)) return;
    set({ modelProgress: progress === null ? null : Math.min(1, Math.max(0, progress)) });
  },
  answer: (answer) => {
    const { active, stage, fromWalk, liveFillPercent } = get();
    if (!active || (stage !== 0 && stage !== 2)) return;
    if (fromWalk && active.kind === 'silo' && stage === 0 && liveFillPercent === null) return;
    set({ feedback: answer === (stage === 0 ? 'a' : 'b') ? 'correct' : 'retry' });
  },
  next: () => {
    const { active, stage, feedback, completed } = get();
    if (!active || ((stage === 0 || stage === 2) && feedback !== 'correct')) return;
    if (stage === 3) {
      if (!completed.includes(active.id)) set({ completed: [...completed, active.id] });
      get().close();
    } else
      set({ stage: (stage + 1) as ProcessInspectionStage, feedback: 'none', modelProgress: null });
  },
  back: () => {
    const { active, stage } = get();
    if (active)
      set({
        stage: Math.max(0, stage - 1) as ProcessInspectionStage,
        feedback: 'none',
        modelProgress: null,
      });
  },
  setLiveFillPercent: (percent) => {
    if (percent !== null && !Number.isFinite(percent)) return;
    if (get().liveFillPercent !== percent) set({ liveFillPercent: percent });
  },
}));

/** A panel can disappear on resize while the walk still owns the cutaway. */
export function closePanelLessons() {
  const windmill = useWindmillLearningStore.getState();
  if (windmill.open && !windmill.fromWalk) windmill.close();
  const lesson = useProcessInspectionStore.getState();
  if (lesson.active && !lesson.fromWalk) lesson.close();
}
