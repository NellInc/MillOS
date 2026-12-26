/**
 * Whether the view dips a little with each step on foot (art entry H2). The
 * player's own choice, kept between visits; `wantsStillness()` overrides it.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeJSONStorage } from './storage';

export const STEP_RHYTHM_STORAGE_KEY = 'millos-step-rhythm';

interface StepRhythmState {
  on: boolean;
  setOn: (on: boolean) => void;
}

export const useStepRhythm = create<StepRhythmState>()(
  persist((set) => ({ on: true, setOn: (on) => set({ on: on === true }) }), {
    name: STEP_RHYTHM_STORAGE_KEY,
    storage: safeJSONStorage,
    version: 1,
    partialize: ({ on }) => ({ on }),
    merge: (saved, current) => ({
      ...current,
      on: (saved as { on?: unknown } | null | undefined)?.on !== false,
    }),
  })
);
