import { create } from 'zustand';
import { chronicleChance } from '../chronicle/rng';

export type WindmillLearningStage = 'power' | 'feed' | 'grind' | 'collect';
type Answer = 'runner' | 'sails' | 'bed';
export const windmillStages: readonly WindmillLearningStage[] = [
  'power',
  'feed',
  'grind',
  'collect',
];
const models = new Set<symbol>();
const closed = {
  open: false,
  fromWalk: false,
  stage: 'power' as const,
  feedback: 'none' as const,
  sailDegrees: null,
};

/** Default seed for windmill choice order; tests and captures may set their own. */
export const WINDMILL_LEARNING_SEED = 0x77696e64;

/**
 * Deterministic per-run choice order for the two windmill cutaway questions,
 * matching ProcessInspectionCard so the right button is not always fixed.
 */
export function windmillChoiceOrder(
  seed: number,
  run: number,
  stage: 'power' | 'grind'
): readonly [Answer, Answer] {
  const pair: readonly [Answer, Answer] =
    stage === 'power' ? ['sails', 'runner'] : ['runner', 'bed'];
  return chronicleChance(seed, 'inspection:windmill', run * 2 + (stage === 'power' ? 0 : 1)) < 0.5
    ? pair
    : [pair[1], pair[0]];
}

interface WindmillLearningState {
  ready: boolean;
  open: boolean;
  fromWalk: boolean;
  stage: WindmillLearningStage;
  sailDegrees: number | null;
  turnSails: (degrees: number | null) => void;
  feedback: 'none' | 'retry' | 'correct';
  seed: number;
  runs: number;
  run: number;
  completed: boolean;
  start: (origin?: 'walk') => boolean;
  close: () => void;
  answer: (answer: Answer) => void;
  next: () => void;
  back: () => void;
  registerModel: () => () => void;
}

// Readiness is a mounted-model lease, never a GPU compilation or progress claim.
// Working if only the last model release closes the lesson, even with repeated cleanup.
export const useWindmillLearningStore = create<WindmillLearningState>()((set, get) => ({
  ready: false,
  ...closed,
  seed: WINDMILL_LEARNING_SEED,
  runs: 0,
  run: 0,
  completed: false,
  start: (origin) => {
    const { ready, open, fromWalk, runs: run } = get();
    if (!ready) return false;
    if (open) return !fromWalk && origin !== 'walk';
    set({ ...closed, open: true, fromWalk: origin === 'walk', run, runs: run + 1 });
    return true;
  },
  close: () => set(closed),
  turnSails: (degrees) => {
    if (!get().open || (degrees !== null && !Number.isFinite(degrees))) return;
    set({ sailDegrees: degrees === null ? null : Math.max(0, Math.min(90, Math.round(degrees))) });
  },
  answer: (answer) => {
    const { open, stage } = get();
    if (!open || (stage !== 'power' && stage !== 'grind')) return;
    set({ feedback: answer === (stage === 'power' ? 'runner' : 'bed') ? 'correct' : 'retry' });
  },
  next: () => {
    const { open, stage, feedback } = get();
    if (!open || ((stage === 'power' || stage === 'grind') && feedback !== 'correct')) return;
    if (stage === 'collect') set({ ...closed, completed: true });
    else {
      const index = windmillStages.indexOf(stage);
      if (index >= 0 && index + 1 < windmillStages.length) {
        set({ stage: windmillStages[index + 1], feedback: 'none', sailDegrees: null });
      }
    }
  },
  back: () => {
    const { open, stage } = get();
    if (open)
      set({
        stage: windmillStages[Math.max(0, windmillStages.indexOf(stage) - 1)],
        feedback: 'none',
        sailDegrees: null,
      });
  },
  registerModel: () => {
    const owner = Symbol('windmill model');
    models.add(owner);
    set({ ready: true });
    return () => {
      if (!models.delete(owner)) return;
      if (models.size === 0) set({ ready: false, ...closed });
    };
  },
}));
