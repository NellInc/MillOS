/**
 * How the player has asked the clock to behave beyond its pace: run on until
 * they are needed, stop after this shift, pause for the partner's questions.
 * All off by default. Data only: systems/playRhythm.ts acts on it.
 *
 * Its own store, so none of it is in the physical session record (whose field
 * set is pinned) and nothing about the clock outlives its page (D-049). Only
 * "pause for questions" is saved: it is a preference, not a state of the clock.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeJSONStorage } from './storage';

export interface PlayRhythm {
  /**
   * The pace Run on returns to, or null while it is off. It is on only while
   * the clock runs: every hold and every chosen pace ends it (gameSimulationStore).
   */
  runOnFrom: number | null;
  /** Hold the clock once this shift's report is filed; then off again. */
  stopAfterShift: boolean;
  /** Hold the clock when the partner asks the player something. Saved. */
  pauseForQuestions: boolean;
}

export const usePlayRhythmStore = create<PlayRhythm>()(
  persist(
    (): PlayRhythm => ({ runOnFrom: null, stopAfterShift: false, pauseForQuestions: false }),
    {
      name: 'millos-play-rhythm',
      storage: safeJSONStorage,
      partialize: ({ pauseForQuestions }) => ({ pauseForQuestions }),
      merge: (persisted, current) => ({
        ...current,
        pauseForQuestions:
          persisted !== null &&
          typeof persisted === 'object' &&
          (persisted as Partial<PlayRhythm>).pauseForQuestions === true,
      }),
    }
  )
);
